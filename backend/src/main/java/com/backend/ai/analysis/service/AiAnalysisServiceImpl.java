package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.entity.UsExamination;
import com.backend.model.repository.UsExaminationRepository;
import com.backend.pacs.ExaminationReference;
import com.backend.pacs.ExaminationService;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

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
