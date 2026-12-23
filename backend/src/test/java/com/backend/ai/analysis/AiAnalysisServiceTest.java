package com.backend.ai.analysis;

import com.backend.ai.analysis.model.dto.AdjustmentDTO;
import com.backend.ai.analysis.model.dto.ExaminationAnalysisDTO;
import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.ai.analysis.service.AiAnalysisServiceImpl;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.ai.analysis.service.InterruptedAnalysisCleaner;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.entity.User;
import com.backend.model.entity.UsExamination;
import com.backend.model.repository.UsExaminationRepository;
import com.backend.pacs.ExaminationReference;
import com.backend.pacs.ExaminationService;
import com.backend.pacs.PacsUnavailableException;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AiAnalysisServiceTest {

    private static final LocalDateTime DATE = LocalDateTime.of(2026, 1, 3, 9, 7);
    private static final UUID ID = UUID.randomUUID();
    private static final StartAnalysisRequest REQUEST = new StartAnalysisRequest("PT-1001", "Exam_1001");

    private final UsAiAnalysisRepository analyses = mock(UsAiAnalysisRepository.class);
    private final UsExaminationRepository examinations = mock(UsExaminationRepository.class);
    private final ExaminationService pacs = mock(ExaminationService.class);
    private final AiModuleIntegrationService module = mock(AiModuleIntegrationService.class);
    private final Executor executor = mock(Executor.class);
    private AiAnalysisServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new AiAnalysisServiceImpl(analyses, examinations, pacs, module, executor);
        when(pacs.locate("PT-1001", "Exam_1001")).thenReturn(new ExaminationReference("1.2.3", DATE));
        when(examinations.save(any())).thenAnswer(call -> call.getArgument(0));
        when(analyses.save(any())).thenAnswer(call -> {
            UsAiAnalysis analysis = call.getArgument(0);
            if (analysis.getAnalysisUuid() == null) {
                analysis.setAnalysisUuid(ID);
            }
            return analysis;
        });
    }

    @Test
    void analysisIsSavedBeforeModuleRuns() {
        AnalysisInitiatedDTO started = service.startAnalysis(REQUEST);

        assertThat(started.getAnalysisId()).isEqualTo(ID);
        assertThat(started.getStatus()).isEqualTo("PENDING");
        ArgumentCaptor<Runnable> job = ArgumentCaptor.forClass(Runnable.class);
        InOrder order = inOrder(analyses, executor);
        order.verify(analyses).save(any());
        order.verify(executor).execute(job.capture());
        verifyNoInteractions(module);
        job.getValue().run();
        verify(module).run(ID, "PT-1001", "Exam_1001");
    }

    @Test
    void createsExaminationRowOnceWithStudyUid() {
        service.startAnalysis(REQUEST);

        ArgumentCaptor<UsExamination> saved = ArgumentCaptor.forClass(UsExamination.class);
        verify(examinations).save(saved.capture());
        assertThat(saved.getValue().getStudyInstanceUid()).isEqualTo("1.2.3");
        assertThat(saved.getValue().getExternalExaminationId()).isEqualTo("Exam_1001");
        assertThat(saved.getValue().getExternalPatientId()).isEqualTo("PT-1001");
        assertThat(saved.getValue().getExaminationDate()).isEqualTo(DATE);

        when(examinations.findByStudyInstanceUid("1.2.3")).thenReturn(Optional.of(saved.getValue()));
        service.startAnalysis(REQUEST);
        verify(examinations).save(any());
    }

    @Test
    void nothingIsSavedWhenPacsIsDown() {
        when(pacs.locate("PT-1001", "Exam_1001")).thenThrow(new PacsUnavailableException(new RuntimeException("x")));

        assertThatThrownBy(() -> service.startAnalysis(REQUEST)).isInstanceOf(PacsUnavailableException.class);
        verify(analyses, never()).save(any());
    }

    @Test
    void startupMarksUnfinishedAnalysesFailed() {
        UsAiAnalysis pending = new UsAiAnalysis();
        pending.setStatus(AnalysisStatus.PENDING);
        UsAiAnalysis processing = new UsAiAnalysis();
        processing.setStatus(AnalysisStatus.PROCESSING);
        List<UsAiAnalysis> unfinished = new ArrayList<>(List.of(pending, processing));
        when(analyses.findByStatusIn(List.of(AnalysisStatus.PENDING, AnalysisStatus.PROCESSING))).thenReturn(unfinished);

        new InterruptedAnalysisCleaner(analyses).failUnfinished();

        assertThat(unfinished).extracting(UsAiAnalysis::getStatus).containsOnly(AnalysisStatus.FAILED);
        verify(analyses).saveAll(unfinished);
    }

    @Test
    void latestResultPerExaminationIsReturned() {
        Map<String, String> studies = new LinkedHashMap<>();
        studies.put("Exam_1001", "1.2.3");
        studies.put("Exam_1002", "4.5.6");
        when(pacs.studyUidsByExaminationId("PT-1001")).thenReturn(studies);
        UsAiAnalysis newer = completed(DATE.plusDays(1));
        UsAiAnalysis older = completed(DATE);
        when(analyses.findByExamination_StudyInstanceUidInAndStatusOrderByCreatedAtDesc(any(), eq(AnalysisStatus.COMPLETED)))
                .thenReturn(List.of(newer, older));

        List<ExaminationAnalysisDTO> result = service.latestByPatient("PT-1001");

        assertThat(result).extracting(ExaminationAnalysisDTO::examinationId).containsExactly("Exam_1001");
        assertThat(result.get(0).analysis().getAnalysisUuid()).isEqualTo(newer.getAnalysisUuid());
        assertThat(result.get(0).analysis().getAdjustment()).isNull();
        // Tarih saat dilimiyle taşınmalı; backend UTC'de, tarayıcı Türkiye saatinde çalışır
        assertThat(result.get(0).analysis().getCreatedAt())
                .isEqualTo(DATE.plusDays(1).atZone(ZoneId.systemDefault()).toInstant());
    }

    @Test
    void patientWithoutExaminationsHasNoResults() {
        when(pacs.studyUidsByExaminationId("PT-9")).thenReturn(Map.of());

        assertThat(service.latestByPatient("PT-9")).isEmpty();
        verifyNoInteractions(analyses);
    }

    @Test
    void adjustmentIsStoredNextToTheAiResult() {
        UsAiAnalysis analysis = stored(completed(DATE));
        Map<String, Object> resultBefore = Map.copyOf(analysis.getResultData());
        Map<String, Object> request = probabilities(0.25);
        request.put("extra", 1);

        AdjustmentDTO saved = service.saveAdjustment(analysis.getAnalysisUuid(), request, doctor("Ahmet", "Yılmaz"));

        assertThat(analysis.getResultData()).isEqualTo(resultBefore);
        assertThat(analysis.getAdjustedProbabilities()).hasSize(8).containsEntry("lungSliding", 0.25)
                .doesNotContainKey("extra");
        assertThat(saved.nodeProbabilities()).isEqualTo(analysis.getAdjustedProbabilities());
        assertThat(saved.adjustedBy()).isEqualTo("Ahmet Yılmaz");
        assertThat(saved.adjustedAt()).isNotNull();
        verify(analyses).save(analysis);
    }

    @Test
    void userNameIsUsedWhenDoctorHasNoFullName() {
        UsAiAnalysis analysis = stored(completed(DATE));

        assertThat(service.saveAdjustment(analysis.getAnalysisUuid(), probabilities(0.25), doctor(null, " "))
                .adjustedBy()).isEqualTo("doctor");
    }

    @Test
    void removingTheAdjustmentKeepsTheAiResult() {
        UsAiAnalysis analysis = stored(completed(DATE));
        Map<String, Object> resultBefore = Map.copyOf(analysis.getResultData());
        service.saveAdjustment(analysis.getAnalysisUuid(), probabilities(0.25), doctor("Ahmet", "Yılmaz"));

        service.removeAdjustment(analysis.getAnalysisUuid());

        assertThat(analysis.getAdjustedProbabilities()).isNull();
        assertThat(analysis.getAdjustedBy()).isNull();
        assertThat(analysis.getAdjustedAt()).isNull();
        assertThat(analysis.getResultData()).isEqualTo(resultBefore);
    }

    static Stream<Map<String, Object>> invalidAdjustments() {
        Map<String, Object> incomplete = probabilities(0.5);
        incomplete.remove("shredSign");
        return Stream.concat(Stream.of(incomplete), Stream.of(1.2, -0.1, Double.NaN, "0.5", true).map(value -> {
            Map<String, Object> invalid = probabilities(0.5);
            invalid.put("bProfile", value);
            return invalid;
        }));
    }

    @ParameterizedTest
    @NullSource
    @MethodSource("invalidAdjustments")
    void invalidAdjustmentIsRejected(Map<String, Object> invalid) {
        UsAiAnalysis analysis = stored(completed(DATE));

        assertThatThrownBy(() -> service.saveAdjustment(analysis.getAnalysisUuid(), invalid, doctor("A", "B")))
                .isInstanceOf(IllegalArgumentException.class);
        verify(analyses, never()).save(any());
    }

    @Test
    void unfinishedAnalysisCannotBeAdjusted() {
        UsAiAnalysis analysis = stored(completed(DATE));
        analysis.setStatus(AnalysisStatus.PROCESSING);

        assertThatThrownBy(() -> service.saveAdjustment(analysis.getAnalysisUuid(), probabilities(0.5), doctor("A", "B")))
                .isInstanceOf(IllegalStateException.class);
        verify(analyses, never()).save(any());
    }

    @Test
    void supersededAnalysisCannotBeAdjusted() {
        UsAiAnalysis old = stored(completed(DATE));
        when(analyses.findFirstByExamination_IdAndStatusOrderByCreatedAtDesc(7L, AnalysisStatus.COMPLETED))
                .thenReturn(Optional.of(completed(DATE.plusDays(1))));

        assertThatThrownBy(() -> service.saveAdjustment(old.getAnalysisUuid(), probabilities(0.5), doctor("A", "B")))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> service.removeAdjustment(old.getAnalysisUuid()))
                .isInstanceOf(IllegalStateException.class);
        verify(analyses, never()).save(any());
    }

    @Test
    void unknownAnalysisIsNotFound() {
        assertThatThrownBy(() -> service.removeAdjustment(UUID.randomUUID()))
                .isInstanceOf(EntityNotFoundException.class);
    }

    private static UsAiAnalysis completed(LocalDateTime createdAt) {
        UsExamination examination = new UsExamination();
        examination.setId(7L);
        examination.setStudyInstanceUid("1.2.3");
        UsAiAnalysis analysis = new UsAiAnalysis();
        analysis.setAnalysisUuid(UUID.randomUUID());
        analysis.setExamination(examination);
        analysis.setStatus(AnalysisStatus.COMPLETED);
        analysis.setCreatedAt(createdAt);
        analysis.setResultData(Map.of("nodeProbabilities", probabilities(0.5)));
        return analysis;
    }

    /** Analiz veritabanında ve muayenenin son sonucu. */
    private UsAiAnalysis stored(UsAiAnalysis analysis) {
        when(analyses.findById(analysis.getAnalysisUuid())).thenReturn(Optional.of(analysis));
        when(analyses.findFirstByExamination_IdAndStatusOrderByCreatedAtDesc(7L, AnalysisStatus.COMPLETED))
                .thenReturn(Optional.of(analysis));
        return analysis;
    }

    private static Map<String, Object> probabilities(double value) {
        Map<String, Object> nodes = new HashMap<>();
        for (String node : List.of("lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
                "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign")) {
            nodes.put(node, value);
        }
        return nodes;
    }

    private static User doctor(String firstName, String lastName) {
        User user = new User();
        user.setUserName("doctor");
        user.setFirstName(firstName);
        user.setLastName(lastName);
        return user;
    }
}
