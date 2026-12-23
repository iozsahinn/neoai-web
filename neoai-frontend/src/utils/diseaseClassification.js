import { adjustmentNote, missingRegionsNote, sourceLabel } from "./analysisResult.js";
import { computeDiagnosisProbabilities } from "./lusDecisionTreeEngine.js";

const STATUS_NOTES = {
  none: "No AI result",
  loading: "Loading the saved result…",
  running: "AI analysis is running…",
  failed: "AI analysis failed",
  unavailable: "Could not load the saved result"
};

const CLIP_NOTES = {
  changed: "This result belongs to earlier videos. Run the analysis again.",
  unknown: "This result cannot be checked against the current videos. Run the analysis again."
};

function toRows(nodeProbabilities) {
  return computeDiagnosisProbabilities(nodeProbabilities).rankedResults.map((item) => ({
    id: item.id,
    label: item.name,
    probability: item.formattedPercent
  }));
}

/** The classification section of the report. The page and the PDF both draw exactly this. */
export function buildClassification(analysis, clipState) {
  if (analysis.status !== "completed") {
    return [{ title: "AI result", note: STATUS_NOTES[analysis.status], rows: [] }];
  }
  // Old results must not stand next to frames of new clips
  if (clipState !== "match") {
    return [{ title: "AI result", note: CLIP_NOTES[clipState], rows: [] }];
  }

  const sections = [
    {
      title: "AI result",
      note: [sourceLabel({ isMock: analysis.isMock }), missingRegionsNote(analysis.analyzedRegions)]
        .filter(Boolean)
        .join(". "),
      rows: toRows(analysis.nodeProbabilities)
    }
  ];
  if (analysis.adjustment) {
    sections.push({
      title: "Doctor's result",
      note: adjustmentNote(analysis.adjustment),
      rows: toRows(analysis.adjustment.nodeProbabilities)
    });
  }
  return sections;
}
