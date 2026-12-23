import { LUS_NODES } from "./lusDecisionTreeEngine.js";

// Returns the tree's node probabilities, or null when the result cannot be trusted.
// Missing values are never replaced by defaults: that would show a made-up diagnosis.
export function extractNodeProbabilities(resultData) {
  const probabilities = resultData?.nodeProbabilities;
  const nodeIds = Object.keys(LUS_NODES);
  const isValid = nodeIds.every((id) => {
    const value = probabilities?.[id];
    return typeof value === "number" && value >= 0 && value <= 1;
  });

  return isValid ? Object.fromEntries(nodeIds.map((id) => [id, probabilities[id]])) : null;
}

// The active workflow may already belong to another examination than the one on the page
export function findAnalysisId(target, workflowContext) {
  const isSameExamination =
    workflowContext?.patientId === target.patientId && workflowContext?.examinationId === target.examinationId;
  return (isSameExamination && workflowContext.analysisId) || null;
}

// Regions PACS could not deliver as video are left out of the analysis
export function missingRegionsNote(analyzedRegions) {
  if (!Array.isArray(analyzedRegions)) {
    return "";
  }
  const missing = ["R1", "R2", "R3", "R4", "R5", "R6"].filter((region) => !analyzedRegions.includes(region));
  return missing.length > 0 ? `Not analysed: ${missing.join(", ")}` : "";
}

export function sourceLabel({ isSimulated, isMock }) {
  if (isSimulated) {
    return "Simulated values";
  }
  return isMock ? "Mock AI result" : "AI result";
}
