package com.backend.pacs;

public class InvalidPatientIdException extends RuntimeException {
    public InvalidPatientIdException() {
        super("Invalid patient id.");
    }
}
