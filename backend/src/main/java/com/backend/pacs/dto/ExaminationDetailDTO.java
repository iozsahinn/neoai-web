package com.backend.pacs.dto;

import java.time.LocalDateTime;
import java.util.List;

/** {@code expiresAt}: linklerin geçerliliğinin bittiği an, epoch saniye. */
public record ExaminationDetailDTO(String id, String patientId, LocalDateTime date, long expiresAt, List<Video> videos) {

    /** Oynatılamayan kayıtta {@code status} "unsupported" olur, link alanları boş kalır. */
    public record Video(String region, String name, String status, String url, String thumbnailUrl,
                        Double durationSeconds, Long sizeBytes) {
    }
}
