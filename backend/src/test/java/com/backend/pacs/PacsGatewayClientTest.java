package com.backend.pacs;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class PacsGatewayClientTest {

    private static final PacsGatewayProperties PROPERTIES =
            new PacsGatewayProperties("http://gateway", "http://public", "http://ai", "key");

    private MockRestServiceServer server;
    private PacsGatewayClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new PacsGatewayClient(builder, PROPERTIES);
    }

    @Test
    void readsStudiesAndSendsServiceKey() {
        server.expect(requestTo("http://gateway/patients/PT-1001/studies"))
                .andExpect(header("X-Service-Key", "key"))
                .andRespond(withSuccess("""
                        [{"studyUid": "1.2.3", "examinationId": "Exam_1001",
                          "dateTime": "2026-01-03T09:07:00", "regions": ["R1", "R2"]}]
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.findStudies("PT-1001")).containsExactly(new GatewayStudy(
                "1.2.3", "Exam_1001", LocalDateTime.of(2026, 1, 3, 9, 7), List.of("R1", "R2")));
    }

    @Test
    void readsPreparedVideos() {
        server.expect(requestTo("http://gateway/studies/1.2.3/prepare"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("X-Service-Key", "key"))
                .andRespond(withSuccess("""
                        {"studyUid": "1.2.3", "expiresAt": 1767430000, "videos": [
                          {"region": "R1", "status": "ready", "version": "abc", "videoPath": "/v", "thumbnailPath": "/t",
                           "durationSeconds": 4.77, "sizeBytes": 293263},
                          {"region": "R2", "status": "unsupported"}]}
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.prepare("1.2.3")).isEqualTo(new GatewayPreparedStudy("1.2.3", 1767430000L, List.of(
                new GatewayPreparedStudy.Video("R1", "ready", "abc", "/v", "/t", 4.77, 293263L),
                new GatewayPreparedStudy.Video("R2", "unsupported", null, null, null, null, null))));
    }

    @Test
    void unreachableGatewayIsReportedAsPacsUnavailable() {
        server.expect(requestTo("http://gateway/patients/PT-1001/studies"))
                .andRespond(withException(new IOException("refused")));

        assertThatThrownBy(() -> client.findStudies("PT-1001")).isInstanceOf(PacsUnavailableException.class);
    }

    @Test
    void gatewayErrorIsReportedAsPacsUnavailable() {
        server.expect(requestTo("http://gateway/studies/1.2.3/prepare"))
                .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

        assertThatThrownBy(() -> client.prepare("1.2.3")).isInstanceOf(PacsUnavailableException.class);
    }

    @Test
    void studyMissingFromPacsIsNotFound() {
        server.expect(requestTo("http://gateway/studies/1.2.3/prepare"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        assertThatThrownBy(() -> client.prepare("1.2.3")).isInstanceOf(ExaminationNotFoundException.class);
    }
}
