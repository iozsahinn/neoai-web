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

export function sourceLabel({ isSimulated, isMock }) {
  if (isSimulated) {
    return "Simulated values";
  }
  return isMock ? "Mock AI result" : "AI result";
}
