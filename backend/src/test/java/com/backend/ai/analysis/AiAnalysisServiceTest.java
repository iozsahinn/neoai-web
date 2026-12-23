package com.backend.ai.analysis;

import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.ai.analysis.service.AiAnalysisServiceImpl;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.ai.analysis.service.InterruptedAnalysisCleaner;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.entity.UsExamination;
import com.backend.model.repository.UsExaminationRepository;
import com.backend.pacs.ExaminationReference;
import com.backend.pacs.ExaminationService;
import com.backend.pacs.PacsUnavailableException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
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
            analysis.setAnalysisUuid(ID);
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
}
