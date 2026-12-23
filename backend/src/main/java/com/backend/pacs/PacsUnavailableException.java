package com.backend.pacs;

public class PacsUnavailableException extends RuntimeException {
    public PacsUnavailableException(Throwable cause) {
        super("Could not reach PACS.", cause);
    }
}
