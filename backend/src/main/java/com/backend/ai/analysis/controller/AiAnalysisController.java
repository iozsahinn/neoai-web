package com.backend.ai.analysis.controller;

import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.service.AiAnalysisService;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.dto.ErrorResponse;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/ai-analysis")
public class AiAnalysisController {

    @Autowired
    private AiAnalysisService aiAnalysisService;

    @Autowired
    private AiModuleIntegrationService aiModuleIntegrationService;

    /** Analizi arka planda başlatır; sonuç dönen kimlikle sorulur. */
    @PostMapping
    public ResponseEntity<AnalysisInitiatedDTO> startAnalysis(@Valid @RequestBody StartAnalysisRequest request) {
        return ResponseEntity.accepted().body(aiAnalysisService.startAnalysis(request));
    }

    @GetMapping("/{uuid}")
    public ResponseEntity<AiAnalysisResultDTO> getAnalysis(@PathVariable UUID uuid) {
        return ResponseEntity.ok(aiModuleIntegrationService.getAnalysis(uuid));
    }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(EntityNotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ErrorResponse(HttpStatus.NOT_FOUND.value(), e.getMessage(), System.currentTimeMillis()));
    }
}
