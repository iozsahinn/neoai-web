function storageKey(patientId, examinationId) {
  return `neoai-clips:${patientId}:${examinationId}`;
}

// Changes when a region is scanned again, added or removed in PACS
export function clipSignature(examination) {
  return examination.videos.map((video) => `${video.region}=${video.version}`).join("|");
}

/** Stores which clips the doctor is working with. Returns true when they differ from last time. */
export function rememberClips(patientId, examinationId, examination) {
  const key = storageKey(patientId, examinationId);
  const previous = window.sessionStorage.getItem(key);
  const current = clipSignature(examination);
  window.sessionStorage.setItem(key, current);
  return previous !== null && previous !== current;
}
