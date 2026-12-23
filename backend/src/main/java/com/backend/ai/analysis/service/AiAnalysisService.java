package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.model.dto.AnalysisInitiatedDTO;

public interface AiAnalysisService {
    AnalysisInitiatedDTO startAnalysis(StartAnalysisRequest request);
}
