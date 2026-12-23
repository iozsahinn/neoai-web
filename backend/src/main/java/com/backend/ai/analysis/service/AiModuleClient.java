package com.backend.ai.analysis.service;

import com.backend.pacs.AnalysisInput;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** AI modülüne videoların kendisini değil linklerini gönderir. */
public class AiModuleClient {

    private final RestClient restClient;

    public AiModuleClient(RestClient.Builder builder, String moduleUrl) {
        this.restClient = builder.baseUrl(moduleUrl).build();
    }

    private record AnalyzeRequest(UUID analysisId, String studyUid, List<AnalysisInput.Video> videos) {
    }

    public Map<String, Object> analyze(UUID analysisUuid, AnalysisInput input) {
        return restClient.post()
                .uri("/analyze")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new AnalyzeRequest(analysisUuid, input.studyUid(), input.videos()))
                .retrieve()
                .body(new ParameterizedTypeReference<>() {
                });
    }
}
