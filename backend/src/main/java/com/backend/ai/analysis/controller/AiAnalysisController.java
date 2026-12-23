package com.backend.ai.analysis.controller;

import com.backend.ai.analysis.model.dto.AdjustmentDTO;
import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.dto.ExaminationAnalysisDTO;
import com.backend.ai.analysis.model.dto.SaveAdjustmentRequest;
import com.backend.ai.analysis.model.dto.StartAnalysisRequest;
import com.backend.ai.analysis.service.AiAnalysisService;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.ai.analysis.service.AnalysisNotAdjustableException;
import com.backend.model.dto.AnalysisInitiatedDTO;
import com.backend.model.dto.ErrorResponse;
import com.backend.model.entity.User;
import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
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

    @GetMapping
    public List<ExaminationAnalysisDTO> getLatestAnalyses(@RequestParam String patientId) {
        return aiAnalysisService.latestByPatient(patientId);
    }

    @PutMapping("/{uuid}/adjustment")
    public AdjustmentDTO saveAdjustment(@PathVariable UUID uuid, @RequestBody SaveAdjustmentRequest request,
                                        @AuthenticationPrincipal User user) {
        return aiAnalysisService.saveAdjustment(uuid, request.nodeProbabilities(), user);
    }

    @DeleteMapping("/{uuid}/adjustment")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeAdjustment(@PathVariable UUID uuid) {
        aiAnalysisService.removeAdjustment(uuid);
    }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(EntityNotFoundException e) {
        return respond(HttpStatus.NOT_FOUND, e);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleInvalidValues(IllegalArgumentException e) {
        return respond(HttpStatus.BAD_REQUEST, e);
    }

    @ExceptionHandler(AnalysisNotAdjustableException.class)
    public ResponseEntity<ErrorResponse> handleNotAdjustable(AnalysisNotAdjustableException e) {
        return respond(HttpStatus.CONFLICT, e);
    }

    private static ResponseEntity<ErrorResponse> respond(HttpStatus status, RuntimeException e) {
        return ResponseEntity.status(status)
                .body(new ErrorResponse(status.value(), e.getMessage(), System.currentTimeMillis()));
    }
}
