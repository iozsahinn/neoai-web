package com.backend.ai.analysis.model.dto;

import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class AiAnalysisResultDTO {

    private UUID analysisUuid;
    private AnalysisStatus status;

    // AI'dan gelen verileri map'leyeceğimiz alan
    private Map<String, Object> resultData;

    private Instant createdAt;

    // Doktor değiştirmediyse null
    private AdjustmentDTO adjustment;

    public static AiAnalysisResultDTO from(UsAiAnalysis analysis) {
        AiAnalysisResultDTO dto = new AiAnalysisResultDTO();
        dto.setAnalysisUuid(analysis.getAnalysisUuid());
        dto.setStatus(analysis.getStatus());
        if (analysis.getCreatedAt() != null) {
            dto.setCreatedAt(analysis.getCreatedAt().atZone(ZoneId.systemDefault()).toInstant());
        }
        if (analysis.getStatus() == AnalysisStatus.COMPLETED) {
            dto.setResultData(analysis.getResultData());
            dto.setAdjustment(AdjustmentDTO.from(analysis));
        }
        return dto;
    }
}
