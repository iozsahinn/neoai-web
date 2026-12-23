package com.backend.pacs;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.function.Supplier;

/** Aracı modülle konuşur. Video verisi buradan geçmez, yalnızca liste ve linkler gelir. */
public class PacsGatewayClient {

    private final RestClient restClient;

    public PacsGatewayClient(RestClient.Builder builder, PacsGatewayProperties properties) {
        this.restClient = builder
                .baseUrl(properties.baseUrl())
                .defaultHeader("X-Service-Key", properties.serviceKey())
                .build();
    }

    List<GatewayStudy> findStudies(String patientId) {
        return call(() -> restClient.get()
                .uri("/patients/{patientId}/studies", patientId)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {
                }));
    }

    GatewayPreparedStudy prepare(String studyUid) {
        try {
            return call(() -> restClient.post()
                    .uri("/studies/{studyUid}/prepare", studyUid)
                    .retrieve()
                    .body(GatewayPreparedStudy.class));
        } catch (PacsUnavailableException e) {
            if (e.getCause() instanceof HttpClientErrorException.NotFound) {
                throw new ExaminationNotFoundException(studyUid);
            }
            throw e;
        }
    }

    private static <T> T call(Supplier<T> request) {
        try {
            return request.get();
        } catch (RestClientException e) {
            throw new PacsUnavailableException(e);
        }
    }
}
