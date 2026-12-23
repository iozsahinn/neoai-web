package com.backend.pacs.dto;

import java.time.LocalDateTime;
import java.util.List;

public record ExaminationSummaryDTO(String id, LocalDateTime date, List<String> regions) {
}
