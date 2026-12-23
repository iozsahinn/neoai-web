package com.backend.ai.analysis.model.dto;

/** Muayenenin son tamamlanan analizi. */
public record ExaminationAnalysisDTO(String examinationId, AiAnalysisResultDTO analysis) {
}
