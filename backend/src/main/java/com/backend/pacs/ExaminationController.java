package com.backend.pacs;

import com.backend.pacs.dto.ExaminationDetailDTO;
import com.backend.pacs.dto.ExaminationSummaryDTO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/examinations")
public class ExaminationController {

    private final ExaminationService examinationService;

    public ExaminationController(ExaminationService examinationService) {
        this.examinationService = examinationService;
    }

    @GetMapping("/{patientId}")
    public List<ExaminationSummaryDTO> listExaminations(@PathVariable String patientId) {
        return examinationService.list(patientId);
    }

    /** Muayeneyi açar: videolar PACS'tan SSD'ye alınır, süreli linkleri döner. */
    @GetMapping("/{patientId}/{examinationId}")
    public ExaminationDetailDTO openExamination(@PathVariable String patientId, @PathVariable String examinationId) {
        return examinationService.open(patientId, examinationId);
    }
}
