package com.backend.pacs;

import java.time.LocalDateTime;

/** Muayenenin PACS'taki değişmez kimliği ve tarihi. */
public record ExaminationReference(String studyUid, LocalDateTime examinationDate) {
}
