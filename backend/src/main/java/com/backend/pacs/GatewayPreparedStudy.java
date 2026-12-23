package com.backend.pacs;

import java.util.List;

/** SSD'ye alınmış muayene. Yollar imzalıdır, başına aracı modülün adresi eklenir. */
record GatewayPreparedStudy(String studyUid, long expiresAt, List<Video> videos) {

    record Video(String region, String status, String version, String videoPath, String thumbnailPath,
                 Double durationSeconds, Long sizeBytes) {
        boolean isReady() {
            return "ready".equals(status);
        }
    }
}
