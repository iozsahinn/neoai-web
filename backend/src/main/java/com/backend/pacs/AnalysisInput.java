package com.backend.pacs;

import java.time.LocalDateTime;
import java.util.List;

/** AI modülüne verilecek muayene: yalnızca oynatılabilir videolar, AI modülünün ulaşabildiği linklerle. */
public record AnalysisInput(String studyUid, LocalDateTime examinationDate, List<Video> videos) {

    /** {@code version}: kaydın PACS'taki kimliği; bölge yeniden çekilirse değişir. */
    public record Video(String region, String url, String version) {
    }
}
