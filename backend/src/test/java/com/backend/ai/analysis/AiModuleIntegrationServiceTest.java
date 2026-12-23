package com.backend.ai.analysis;

import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.ai.analysis.service.AiModuleClient;
import com.backend.ai.analysis.service.AiModuleIntegrationServiceImpl;
import com.backend.pacs.AnalysisInput;
import com.backend.pacs.ExaminationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.MediaType;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class AiModuleIntegrationServiceTest {

    private static final UUID ID = UUID.randomUUID();
    private static final AnalysisInput INPUT = new AnalysisInput("1.2.3", LocalDateTime.of(2026, 1, 3, 9, 7),
            List.of(new AnalysisInput.Video("R1", "http://ai/files/R1.mp4?signature=x", "v1")));

    private final UsAiAnalysisRepository analyses = mock(UsAiAnalysisRepository.class);
    private final ExaminationService pacs = mock(ExaminationService.class);
    private final AiModuleClient client = mock(AiModuleClient.class);
    private final UsAiAnalysis analysis = new UsAiAnalysis();
    private final List<AnalysisStatus> savedStatuses = new ArrayList<>();
    private AiModuleIntegrationServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new AiModuleIntegrationServiceImpl(analyses, pacs, client);
        analysis.setAnalysisUuid(ID);
        analysis.setStatus(AnalysisStatus.PENDING);
        when(analyses.findById(ID)).thenReturn(Optional.of(analysis));
        when(analyses.save(any())).thenAnswer(call -> {
            savedStatuses.add(call.<UsAiAnalysis>getArgument(0).getStatus());
            return call.getArgument(0);
        });
        when(pacs.prepareForAnalysis("PT-1001", "Exam_1001")).thenReturn(INPUT);
    }

    private static Map<String, Object> result(Map<String, Object> changes, String... removed) {
        Map<String, Object> nodes = new HashMap<>();
        for (String node : List.of("lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
                "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign")) {
            nodes.put(node, 0.5);
        }
        nodes.putAll(changes);
        nodes.keySet().removeAll(List.of(removed));
        Map<String, Object> result = new HashMap<>();
        result.put("isMock", true);
        result.put("nodeProbabilities", nodes);
        return result;
    }

    private void run() {
        service.run(ID, "PT-1001", "Exam_1001");
    }

    @Test
    void successStoresResultAndCompletes() {
        Map<String, Object> result = result(Map.of("lungSliding", 0, "shredSign", 1));
        when(client.analyze(ID, INPUT)).thenReturn(result);

        run();

        assertThat(savedStatuses).containsExactly(AnalysisStatus.PROCESSING, AnalysisStatus.COMPLETED);
        AiAnalysisResultDTO dto = service.getAnalysis(ID);
        assertThat(dto.getStatus()).isEqualTo(AnalysisStatus.COMPLETED);
        assertThat(dto.getResultData()).containsAllEntriesOf(result).containsEntry("analyzedRegions", List.of("R1"));
        assertThat(dto.getResultData()).containsEntry("clipVersions", Map.of("R1", "v1"));
    }

    static Stream<Map<String, Object>> invalidResults() {
        return Stream.of(
                result(Map.of(), "shredSign"),
                result(Map.of("bProfile", 1.2)),
                result(Map.of("bProfile", -0.1)),
                result(Map.of("bProfile", Double.NaN)),
                result(Map.of("bProfile", "0.5")),
                Map.of("isMock", true));
    }

    @ParameterizedTest
    @MethodSource("invalidResults")
    void invalidProbabilitiesFail(Map<String, Object> invalid) {
        when(client.analyze(ID, INPUT)).thenReturn(invalid);

        run();

        assertFailed();
    }

    @Test
    void emptyModuleResponseFails() {
        when(client.analyze(ID, INPUT)).thenReturn(null);

        run();

        assertFailed();
    }

    @Test
    void moduleErrorFails() {
        when(client.analyze(ID, INPUT)).thenThrow(new ResourceAccessException("refused"));

        run();

        assertFailed();
    }

    @Test
    void noReadyVideoFailsWithoutCallingModule() {
        when(pacs.prepareForAnalysis("PT-1001", "Exam_1001"))
                .thenReturn(new AnalysisInput("1.2.3", INPUT.examinationDate(), List.of()));

        run();

        assertFailed();
        verifyNoInteractions(client);
    }

    @Test
    void clientSendsTheAgreedRequest() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://module/analyze"))
                .andExpect(content().json("""
                        {"analysisId": "%s", "studyUid": "1.2.3",
                         "videos": [{"region": "R1", "url": "http://ai/files/R1.mp4?signature=x"}]}
                        """.formatted(ID), JsonCompareMode.STRICT))
                .andRespond(withSuccess("{\"isMock\": true}", MediaType.APPLICATION_JSON));

        assertThat(new AiModuleClient(builder, "http://module").analyze(ID, INPUT)).containsEntry("isMock", true);
    }

    private void assertFailed() {
        assertThat(savedStatuses).containsExactly(AnalysisStatus.PROCESSING, AnalysisStatus.FAILED);
        assertThat(analysis.getResultData()).isNull();
    }
}
