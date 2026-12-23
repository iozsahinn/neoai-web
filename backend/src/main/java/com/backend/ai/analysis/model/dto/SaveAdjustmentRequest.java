package com.backend.ai.analysis.model.dto;

import java.util.Map;

public record SaveAdjustmentRequest(Map<String, Object> nodeProbabilities) {
}
