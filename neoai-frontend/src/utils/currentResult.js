import { DEFAULT_AI_PROBABILITIES } from "./lusDecisionTreeEngine.js";

export const NO_ANALYSIS = { status: "none", nodeProbabilities: null, isMock: false };
export const FAILED = { status: "failed", nodeProbabilities: null, isMock: false };
// The result could not be read; it may well exist
export const UNAVAILABLE = { status: "unavailable", nodeProbabilities: null, isMock: false };

/**
 * Which result counts for an examination.
 * `given`: how the analysis this tab started ended, or null without one.
 * `lookup`: { isLoaded, result } with the examination's last completed analysis, if any.
 */
export function resolveCurrentResult(given, lookup) {
  if (lookup.result) {
    // The tab may remember an analysis that was replaced elsewhere, so the last completed one always wins
    const isPreviousResult =
      given?.status === "failed" && !(new Date(lookup.result.createdAt) > new Date(given.createdAt));
    return { ...lookup.result, isPreviousResult };
  }
  return given || (lookup.isLoaded ? NO_ANALYSIS : UNAVAILABLE);
}

/**
 * Which values the tree shows. `draft` is the change made on this page: { values, analysisId }, with
 * values null after going back to the AI result. A draft counts only for the analysis it was made on:
 * one made before the result arrived is based on defaults and must not pass for the doctor's result.
 */
export function resolveShownValues({ draft, analysis, adjustment }) {
  const analysisId = analysis.status === "completed" ? analysis.analysisId : null;
  const ownDraft = draft?.analysisId === analysisId ? draft : null;
  const changedProbs = ownDraft ? ownDraft.values : adjustment?.nodeProbabilities;
  return {
    nodeProbs: changedProbs || analysis.nodeProbabilities || DEFAULT_AI_PROBABILITIES,
    isAdjusted: Boolean(analysisId && changedProbs),
    // Without a finished analysis there is nothing to attach a change to
    isSimulated: !analysisId && (Boolean(changedProbs) || analysis.status === "none")
  };
}
