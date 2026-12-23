package com.backend.ai.analysis;

import com.backend.ai.analysis.controller.AiAnalysisController;
import com.backend.ai.analysis.model.dto.AdjustmentDTO;
import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.dto.ExaminationAnalysisDTO;
import com.backend.ai.analysis.service.AiAnalysisService;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.ai.analysis.service.AnalysisNotAdjustableException;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AiAnalysisControllerTest {

    private static final UUID ID = UUID.fromString("3f2b8c1e-0000-4000-8000-000000000001");
    private static final AdjustmentDTO ADJUSTMENT = new AdjustmentDTO(
            Map.of("lungSliding", 0.25), "Ahmet Yılmaz", Instant.parse("2026-12-20T07:15:00Z"));

    private AiAnalysisService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(AiAnalysisService.class);
        AiAnalysisController controller = new AiAnalysisController();
        ReflectionTestUtils.setField(controller, "aiAnalysisService", service);
        ReflectionTestUtils.setField(controller, "aiModuleIntegrationService", mock(AiModuleIntegrationService.class));
        mvc = MockMvcBuilders.standaloneSetup(controller).build();
    }

    private static MockHttpServletRequestBuilder save() {
        return put("/api/v1/ai-analysis/{id}/adjustment", ID).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nodeProbabilities\": {\"lungSliding\": 0.25}}");
    }

    @Test
    void listsLatestResultsOfAPatient() throws Exception {
        AiAnalysisResultDTO analysis = new AiAnalysisResultDTO();
        analysis.setAnalysisUuid(ID);
        analysis.setAdjustment(ADJUSTMENT);
        when(service.latestByPatient("PT-1001")).thenReturn(List.of(new ExaminationAnalysisDTO("Exam_1001", analysis)));

        mvc.perform(get("/api/v1/ai-analysis").param("patientId", "PT-1001")).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].examinationId").value("Exam_1001"))
                .andExpect(jsonPath("$[0].analysis.adjustment.adjustedBy").value("Ahmet Yılmaz"));
    }

    @Test
    void savesAndRemovesTheAdjustment() throws Exception {
        when(service.saveAdjustment(eq(ID), eq(Map.of("lungSliding", 0.25)), any())).thenReturn(ADJUSTMENT);

        mvc.perform(save()).andExpect(status().isOk())
                .andExpect(jsonPath("$.nodeProbabilities.lungSliding").value(0.25));
        mvc.perform(delete("/api/v1/ai-analysis/{id}/adjustment", ID)).andExpect(status().isNoContent());
    }

    @Test
    void errorsHaveTheirOwnStatus() throws Exception {
        when(service.saveAdjustment(any(), any(), any()))
                .thenThrow(new IllegalArgumentException("x"))
                .thenThrow(new EntityNotFoundException("x"))
                .thenThrow(new AnalysisNotAdjustableException("x"));
        mvc.perform(save()).andExpect(status().isBadRequest());
        mvc.perform(save()).andExpect(status().isNotFound());
        mvc.perform(save()).andExpect(status().isConflict());

        doThrow(new AnalysisNotAdjustableException("x")).when(service).removeAdjustment(ID);
        mvc.perform(delete("/api/v1/ai-analysis/{id}/adjustment", ID)).andExpect(status().isConflict());
    }
}
