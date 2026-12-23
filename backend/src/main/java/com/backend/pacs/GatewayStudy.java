package com.backend.pacs;

import java.time.LocalDateTime;
import java.util.List;

/** Aracı modülün listelediği muayene. */
record GatewayStudy(String studyUid, String examinationId, LocalDateTime dateTime, List<String> regions) {
}
