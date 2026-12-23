package com.backend.pacs;

import com.backend.pacs.dto.ExaminationDetailDTO;
import com.backend.pacs.dto.ExaminationSummaryDTO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.entry;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ExaminationServiceTest {

    private static final LocalDateTime DATE = LocalDateTime.of(2026, 1, 3, 9, 7);

    private PacsGatewayClient gateway;
    private ExaminationService service;

    @BeforeEach
    void setUp() {
        gateway = mock(PacsGatewayClient.class);
        service = new ExaminationService(gateway,
                new PacsGatewayProperties("http://gateway", "http://localhost:8090", "http://pacs-gateway:8000", "key"));
        when(gateway.findStudies("PT-1001"))
                .thenReturn(List.of(new GatewayStudy("1.2.3", "Exam_1001", DATE, List.of("R1", "R2"))));
        when(gateway.prepare("1.2.3")).thenReturn(new GatewayPreparedStudy("1.2.3", 1767430000L, List.of(
                new GatewayPreparedStudy.Video("R1", "ready", "v1", "/files/1.2.3/R1.mp4?s=1", "/files/1.2.3/R1.jpg?s=2", 4.77, 9L),
                new GatewayPreparedStudy.Video("R2", "unsupported", null, null, null, null, null))));
    }

    @Test
    void listsExaminationsWithoutPreparingVideos() {
        assertThat(service.list("PT-1001"))
                .containsExactly(new ExaminationSummaryDTO("Exam_1001", DATE, List.of("R1", "R2")));
        verify(gateway, never()).prepare(any());
    }

    @Test
    void openReturnsPublicLinks() {
        assertThat(service.open("PT-1001", "Exam_1001")).isEqualTo(new ExaminationDetailDTO(
                "Exam_1001", "PT-1001", DATE, 1767430000L, List.of(
                new ExaminationDetailDTO.Video("R1", "Exam_1001-R1", "ready", "v1",
                        "http://localhost:8090/files/1.2.3/R1.mp4?s=1",
                        "http://localhost:8090/files/1.2.3/R1.jpg?s=2", 4.77, 9L),
                new ExaminationDetailDTO.Video("R2", "Exam_1001-R2", "unsupported", null, null, null, null, null))));
    }

    @Test
    void analysisInputUsesAiAddressAndSkipsUnsupported() {
        assertThat(service.prepareForAnalysis("PT-1001", "Exam_1001")).isEqualTo(new AnalysisInput("1.2.3", DATE,
                List.of(new AnalysisInput.Video("R1", "http://pacs-gateway:8000/files/1.2.3/R1.mp4?s=1", "v1"))));
    }

    @Test
    void locateDoesNotPrepareVideos() {
        assertThat(service.locate("PT-1001", "Exam_1001")).isEqualTo(new ExaminationReference("1.2.3", DATE));
        verify(gateway, never()).prepare(any());
    }

    @Test
    void studiesSharingAnAccessionNumberOpenSeparately() {
        when(gateway.findStudies("PT-1001")).thenReturn(List.of(
                new GatewayStudy("1.2.9", "Exam_1001", DATE.plusDays(1), List.of("R1")),
                new GatewayStudy("1.2.3", "Exam_1001", DATE, List.of("R1")),
                new GatewayStudy("1.2.7", "", DATE, List.of("R1")),
                new GatewayStudy("1.2.8", "A/1", DATE, List.of("R1")),
                new GatewayStudy("1.2.5", "Exam_1002", DATE, List.of("R1"))));

        assertThat(service.list("PT-1001")).extracting(ExaminationSummaryDTO::id)
                .containsExactly("1.2.9", "1.2.3", "1.2.7", "1.2.8", "Exam_1002");
        assertThat(service.locate("PT-1001", "1.2.3").studyUid()).isEqualTo("1.2.3");
        assertThatThrownBy(() -> service.locate("PT-1001", "Exam_1001"))
                .isInstanceOf(ExaminationNotFoundException.class);
    }

    @Test
    void studyUidsAreKeyedByExaminationId() {
        assertThat(service.studyUidsByExaminationId("PT-1001")).containsExactly(entry("Exam_1001", "1.2.3"));

        when(gateway.findStudies("PT-1001")).thenReturn(List.of(
                new GatewayStudy("1.2.9", "Exam_1001", DATE, List.of("R1")),
                new GatewayStudy("1.2.3", "Exam_1001", DATE, List.of("R1"))));
        assertThat(service.studyUidsByExaminationId("PT-1001"))
                .containsExactly(entry("1.2.9", "1.2.9"), entry("1.2.3", "1.2.3"));
        verify(gateway, never()).prepare(any());
    }

    @Test
    void examinationOfAnotherPatientIsNotFound() {
        assertThatThrownBy(() -> service.open("PT-1002", "Exam_1001")).isInstanceOf(ExaminationNotFoundException.class);
        verify(gateway, never()).prepare(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"*", "PT-100?", "PT-1001\\PT-1002", "a/b", ""})
    void invalidPatientIdNeverReachesTheGateway(String patientId) {
        assertThatThrownBy(() -> service.list(patientId)).isInstanceOf(InvalidPatientIdException.class);
        assertThatThrownBy(() -> service.open(patientId, "Exam_1001")).isInstanceOf(InvalidPatientIdException.class);
        verify(gateway, never()).findStudies(patientId);
    }
}
