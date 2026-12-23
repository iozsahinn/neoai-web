package com.backend.ai.analysis.service;

/** Analiz tamamlanmamış ya da yerine yenisi gelmiş; doktor değişikliği ona bağlanamaz. */
public class AnalysisNotAdjustableException extends IllegalStateException {
    public AnalysisNotAdjustableException(String message) {
        super(message);
    }
}
