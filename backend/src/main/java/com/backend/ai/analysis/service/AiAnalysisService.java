package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.AdjustmentDTO;
import com.backend.ai.analysis.model.dto.ExaminationAnalysisDTO;
import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.entity.User;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface AiAnalysisService {
    AnalysisInitiatedDTO startAnalysis(StartAnalysisRequest request);

    /** Hastanın analiz edilmiş muayeneleri, her biri son tamamlanan analiziyle. */
    List<ExaminationAnalysisDTO> latestByPatient(String patientId);

    /** Doktorun değerlerini AI sonucuna dokunmadan yanına yazar. */
    AdjustmentDTO saveAdjustment(UUID analysisUuid, Map<String, Object> probabilities, User doctor);

    void removeAdjustment(UUID analysisUuid);
}
