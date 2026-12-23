package com.backend.pacs;

public class ExaminationNotFoundException extends RuntimeException {
    public ExaminationNotFoundException(String examinationId) {
        super("Examination not found: " + examinationId);
    }
}
