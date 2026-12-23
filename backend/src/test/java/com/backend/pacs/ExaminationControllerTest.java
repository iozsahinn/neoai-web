package com.backend.pacs;

import com.backend.pacs.dto.ExaminationDetailDTO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExaminationControllerTest {

    private ExaminationService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(ExaminationService.class);
        mvc = MockMvcBuilders.standaloneSetup(new ExaminationController(service))
                .setControllerAdvice(new PacsExceptionHandler()).build();
    }

    @Test
    void opensExamination() throws Exception {
        when(service.open("PT-1001", "Exam_1001")).thenReturn(new ExaminationDetailDTO(
                "Exam_1001", "PT-1001", LocalDateTime.of(2026, 1, 3, 9, 7), 1767430000L, List.of()));

        mvc.perform(get("/api/v1/examinations/PT-1001/Exam_1001")).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("Exam_1001"))
                .andExpect(jsonPath("$.expiresAt").value(1767430000L));
    }

    @Test
    void gatewayDownReturns503() throws Exception {
        when(service.list("PT-1001")).thenThrow(new PacsUnavailableException(new RuntimeException("x")));

        mvc.perform(get("/api/v1/examinations/PT-1001")).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("Could not reach PACS."));
    }

    @Test
    void invalidPatientIdReturns400() throws Exception {
        when(service.list("*")).thenThrow(new InvalidPatientIdException());

        mvc.perform(get("/api/v1/examinations/*")).andExpect(status().isBadRequest());
    }

    @Test
    void missingExaminationReturns404() throws Exception {
        when(service.open("PT-1001", "Exam_9")).thenThrow(new ExaminationNotFoundException("Exam_9"));

        mvc.perform(get("/api/v1/examinations/PT-1001/Exam_9")).andExpect(status().isNotFound());
    }
}
