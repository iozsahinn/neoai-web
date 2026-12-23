package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.AdjustmentDTO;
import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.dto.ExaminationAnalysisDTO;
import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.entity.User;
import com.backend.model.entity.UsExamination;
import com.backend.model.repository.UsExaminationRepository;
import com.backend.pacs.ExaminationReference;
import com.backend.pacs.ExaminationService;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;

@Service
public class AiAnalysisServiceImpl implements AiAnalysisService {

    private final UsAiAnalysisRepository analysisRepository;
    private final UsExaminationRepository examinationRepository;
    private final ExaminationService examinationService;
    private final AiModuleIntegrationService aiModuleService;
    private final Executor analysisExecutor;

    public AiAnalysisServiceImpl(UsAiAnalysisRepository analysisRepository,
                                 UsExaminationRepository examinationRepository,
                                 ExaminationService examinationService,
                                 AiModuleIntegrationService aiModuleService,
                                 @Qualifier("analysisExecutor") Executor analysisExecutor) {
        this.analysisRepository = analysisRepository;
        this.examinationRepository = examinationRepository;
        this.examinationService = examinationService;
        this.aiModuleService = aiModuleService;
        this.analysisExecutor = analysisExecutor;
    }

    // Bilerek @Transactional değil: kayıt, arka plandaki iş başlamadan veritabanına yazılmış olmalı
    @Override
    public AnalysisInitiatedDTO startAnalysis(StartAnalysisRequest request) {
        ExaminationReference reference = examinationService.locate(request.patientId(), request.examinationId());

        UsAiAnalysis analysis = new UsAiAnalysis();
        analysis.setExamination(findOrCreateExamination(request, reference));
        analysis.setStatus(AnalysisStatus.PENDING);
        UUID analysisUuid = analysisRepository.save(analysis).getAnalysisUuid();

        analysisExecutor.execute(() ->
                aiModuleService.run(analysisUuid, request.patientId(), request.examinationId()));
        return new AnalysisInitiatedDTO(analysisUuid, AnalysisStatus.PENDING.name());
    }

    @Override
    public List<ExaminationAnalysisDTO> latestByPatient(String patientId) {
        Map<String, String> studyUids = examinationService.studyUidsByExaminationId(patientId);
        if (studyUids.isEmpty()) {
            return List.of();
        }
        Map<String, UsAiAnalysis> latestByStudy = new HashMap<>();
        // En yeni analiz önce gelir, ilk görülen kalır
        analysisRepository.findByExamination_StudyInstanceUidInAndStatusOrderByCreatedAtDesc(
                        studyUids.values(), AnalysisStatus.COMPLETED)
                .forEach(analysis -> latestByStudy.putIfAbsent(analysis.getExamination().getStudyInstanceUid(), analysis));
        return studyUids.entrySet().stream()
                .filter(entry -> latestByStudy.containsKey(entry.getValue()))
                .map(entry -> new ExaminationAnalysisDTO(
                        entry.getKey(), AiAnalysisResultDTO.from(latestByStudy.get(entry.getValue()))))
                .toList();
    }

    @Override
    public AdjustmentDTO saveAdjustment(UUID analysisUuid, Map<String, Object> probabilities, User doctor) {
        Map<String, Double> valid = TreeProbabilities.requireValid(probabilities);
        UsAiAnalysis analysis = findAdjustable(analysisUuid);
        analysis.setAdjustedProbabilities(valid);
        analysis.setAdjustedBy(doctor);
        analysis.setAdjustedAt(LocalDateTime.now());
        analysisRepository.save(analysis);
        return AdjustmentDTO.from(analysis);
    }

    @Override
    public void removeAdjustment(UUID analysisUuid) {
        UsAiAnalysis analysis = findAdjustable(analysisUuid);
        analysis.setAdjustedProbabilities(null);
        analysis.setAdjustedBy(null);
        analysis.setAdjustedAt(null);
        analysisRepository.save(analysis);
    }

    /** Yerine yenisi gelmiş analiz ekranda görünmez; değişiklik ona yazılırsa doktor fark etmeden kaybolurdu. */
    private UsAiAnalysis findAdjustable(UUID analysisUuid) {
        UsAiAnalysis analysis = analysisRepository.findById(analysisUuid)
                .orElseThrow(() -> new EntityNotFoundException("Analysis not found: " + analysisUuid));
        if (analysis.getStatus() != AnalysisStatus.COMPLETED) {
            throw new AnalysisNotAdjustableException("Analysis is not completed.");
        }
        if (analysis.getExamination() != null) {
            analysisRepository.findFirstByExamination_IdAndStatusOrderByCreatedAtDesc(
                            analysis.getExamination().getId(), AnalysisStatus.COMPLETED)
                    .filter(latest -> !latest.getAnalysisUuid().equals(analysisUuid))
                    .ifPresent(latest -> {
                        throw new AnalysisNotAdjustableException("A newer AI result exists.");
                    });
        }
        return analysis;
    }

    private UsExamination findOrCreateExamination(StartAnalysisRequest request, ExaminationReference reference) {
        return examinationRepository.findByStudyInstanceUid(reference.studyUid()).orElseGet(() -> {
            UsExamination examination = new UsExamination();
            examination.setExternalExaminationId(request.examinationId());
            examination.setExternalPatientId(request.patientId());
            examination.setExaminationDate(reference.examinationDate());
            examination.setStudyInstanceUid(reference.studyUid());
            try {
                return examinationRepository.save(examination);
            } catch (DataIntegrityViolationException e) {
                // Aynı muayene için eşzamanlı başka bir istek satırı bizden önce yazdı
                return examinationRepository.findByStudyInstanceUid(reference.studyUid()).orElseThrow(() -> e);
            }
        });
    }
}
