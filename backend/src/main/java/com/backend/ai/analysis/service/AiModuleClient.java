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

    private record AnalyzeRequest(UUID analysisId, String studyUid, List<Video> videos) {
        record Video(String region, String url) {
        }
    }

    public Map<String, Object> analyze(UUID analysisUuid, AnalysisInput input) {
        List<AnalyzeRequest.Video> videos = input.videos().stream()
                .map(video -> new AnalyzeRequest.Video(video.region(), video.url()))
                .toList();
        return restClient.post()
                .uri("/analyze")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new AnalyzeRequest(analysisUuid, input.studyUid(), videos))
                .retrieve()
                .body(new ParameterizedTypeReference<>() {
                });
    }
}
