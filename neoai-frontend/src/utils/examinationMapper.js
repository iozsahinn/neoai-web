const REFRESH_MARGIN_SECONDS = 5 * 60;

// "2026-01-03T09:07:00" -> "2026-01-03 09:07", the format the pages sort and print
function formatDate(value) {
  if (!value) {
    return "Unknown date";
  }
  return value.replace("T", " ").slice(0, 16);
}

function formatDuration(seconds) {
  const total = Math.round(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function mapSummary(summary) {
  return { id: summary.id, date: formatDate(summary.date), videoCount: summary.regions.length };
}

// Comments and per-region RDS scores are not in PACS, so they still come from mock data
export function mapExamination(detail, mockRegionDetails) {
  return {
    id: detail.id,
    date: formatDate(detail.date),
    expiresAt: detail.expiresAt,
    videos: detail.videos
      .filter((video) => video.status === "ready")
      .map((video) => {
        const region = video.region.toLowerCase();
        return {
          name: video.name,
          version: video.version,
          region,
          duration: formatDuration(video.durationSeconds),
          thumbnail: video.thumbnailUrl,
          videoUrl: video.url,
          ...mockRegionDetails[region]
        };
      }),
    unsupportedRegions: detail.videos
      .filter((video) => video.status !== "ready")
      .map((video) => video.region.toLowerCase())
  };
}

export function needsRefresh(examination, nowSeconds) {
  return examination.expiresAt - nowSeconds < REFRESH_MARGIN_SECONDS;
}
