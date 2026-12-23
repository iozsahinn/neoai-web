package com.backend.ai.analysis.model.dto;

import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.model.entity.User;

import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Doktorun simülatörde değiştirdiği değerler; AI sonucundan ayrı durur. */
public record AdjustmentDTO(Map<String, Double> nodeProbabilities, String adjustedBy, Instant adjustedAt) {

    /** Değişiklik yoksa {@code null}. */
    public static AdjustmentDTO from(UsAiAnalysis analysis) {
        if (analysis.getAdjustedProbabilities() == null) {
            return null;
        }
        return new AdjustmentDTO(analysis.getAdjustedProbabilities(), nameOf(analysis.getAdjustedBy()),
                analysis.getAdjustedAt().atZone(ZoneId.systemDefault()).toInstant());
    }

    private static String nameOf(User user) {
        if (user == null) {
            return null; // hesap silinmiş
        }
        String fullName = Stream.of(user.getFirstName(), user.getLastName())
                .filter(name -> name != null && !name.isBlank())
                .collect(Collectors.joining(" "));
        return fullName.isEmpty() ? user.getUsername() : fullName;
    }
}
