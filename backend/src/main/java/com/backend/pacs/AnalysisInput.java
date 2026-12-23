package com.backend.pacs;

import java.time.LocalDateTime;
import java.util.List;

/** AI modülüne verilecek muayene: yalnızca oynatılabilir videolar, AI modülünün ulaşabildiği linklerle. */
public record AnalysisInput(String studyUid, LocalDateTime examinationDate, List<Video> videos) {

    public record Video(String region, String url) {
    }
}
