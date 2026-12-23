package com.backend.ai.analysis.model.dto;

import jakarta.validation.constraints.NotBlank;

public record StartAnalysisRequest(
        @NotBlank(message = "Patient id cannot be blank") String patientId,
        @NotBlank(message = "Examination id cannot be blank") String examinationId) {
}
