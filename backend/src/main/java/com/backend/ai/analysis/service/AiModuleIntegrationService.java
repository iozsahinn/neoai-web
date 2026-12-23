package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;

import java.util.UUID;

public interface AiModuleIntegrationService {
    /** Analizi sonuna kadar yürütür; hata olursa kaydı FAILED yapar. */
    void run(UUID analysisUuid, String patientId, String examinationId);

    AiAnalysisResultDTO getAnalysis(UUID analysisUuid);
}
