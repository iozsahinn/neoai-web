package com.backend.pacs;

import com.backend.model.dto.ErrorResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class PacsExceptionHandler {

    @ExceptionHandler(PacsUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleUnavailable(PacsUnavailableException e) {
        return respond(HttpStatus.SERVICE_UNAVAILABLE, e);
    }

    @ExceptionHandler(ExaminationNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(ExaminationNotFoundException e) {
        return respond(HttpStatus.NOT_FOUND, e);
    }

    @ExceptionHandler(InvalidPatientIdException.class)
    public ResponseEntity<ErrorResponse> handleInvalidPatientId(InvalidPatientIdException e) {
        return respond(HttpStatus.BAD_REQUEST, e);
    }

    private static ResponseEntity<ErrorResponse> respond(HttpStatus status, RuntimeException e) {
        return ResponseEntity.status(status)
                .body(new ErrorResponse(status.value(), e.getMessage(), System.currentTimeMillis()));
    }
}
