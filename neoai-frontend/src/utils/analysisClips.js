/** Is the result about the clips that are in PACS now? "unknown" when that cannot be checked. */
export function compareClips(clipVersions, examination) {
  if (!clipVersions || !examination) {
    return "unknown";
  }
  const analysed = Object.entries(clipVersions);
  // Backend names regions "R1", the pages use "r1"
  const current = new Map(examination.videos.map((video) => [video.region.toUpperCase(), video.version]));
  const isSame =
    analysed.length === current.size &&
    analysed.every(([region, version]) => current.get(region.toUpperCase()) === version);
  return isSame ? "match" : "changed";
}
