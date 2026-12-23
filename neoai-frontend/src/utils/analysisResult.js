import { LUS_NODES, computeDiagnosisProbabilities } from "./lusDecisionTreeEngine.js";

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

export function sourceLabel({ isSimulated, isAdjusted, isMock }) {
  if (isSimulated) {
    return "Simulated values";
  }
  if (isAdjusted) {
    return "Adjusted by doctor";
  }
  return isMock ? "Mock AI result" : "AI result";
}

/** Turns the backend's analysis into what the pages show. The doctor's values never replace the AI's. */
export function toAnalysisResult(dto) {
  if (dto.status === "FAILED") {
    return { status: "failed", nodeProbabilities: null, isMock: false, createdAt: dto.createdAt };
  }
  if (dto.status !== "COMPLETED") {
    return { status: "running", nodeProbabilities: null, isMock: false };
  }

  const nodeProbabilities = extractNodeProbabilities(dto.resultData);
  if (!nodeProbabilities) {
    return { status: "failed", nodeProbabilities: null, isMock: false };
  }
  return {
    status: "completed",
    analysisId: dto.analysisUuid,
    nodeProbabilities,
    isMock: dto.resultData.isMock !== false,
    analyzedRegions: dto.resultData.analyzedRegions,
    clipVersions: dto.resultData.clipVersions,
    createdAt: dto.createdAt,
    adjustment: toAdjustment(dto.adjustment)
  };
}

export function toAdjustment(dto) {
  const nodeProbabilities = extractNodeProbabilities(dto);
  return nodeProbabilities ? { nodeProbabilities, adjustedBy: dto.adjustedBy, adjustedAt: dto.adjustedAt } : null;
}

// The backend sends UTC instants; the doctor reads them in local time
export function formatDateTime(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return "Unknown date";
  }
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

export function adjustmentNote({ adjustedBy, adjustedAt }) {
  return `Adjusted by ${adjustedBy || "a deleted user"}, ${formatDateTime(adjustedAt)}`;
}

// "Confirmed PTX" next to "AI" reads as if someone had confirmed the AI's result
const LIST_NAMES = { confirmed_ptx: "Pneumothorax", possible_ptx: "Possible pneumothorax" };

function topDiagnosis(nodeProbabilities) {
  const { id, badge, percentage } = computeDiagnosisProbabilities(nodeProbabilities).topDiagnosis;
  return { diagnosis: LIST_NAMES[id] || badge, probability: `${percentage}%` };
}

/** The top diagnosis of each source for the examination list, or null when there is no usable AI result. */
export function summarizeResult(result) {
  if (result?.status !== "completed") {
    return null;
  }
  return {
    ai: topDiagnosis(result.nodeProbabilities),
    doctor: result.adjustment ? topDiagnosis(result.adjustment.nodeProbabilities) : null
  };
}

/** What the "Result" cell of an examination shows; a failed lookup is not "never analysed". */
export function describeResultCell({ status, result }) {
  if (status !== "ready") {
    return { kind: status, summary: null };
  }
  const summary = summarizeResult(result);
  return { kind: summary ? "result" : "none", summary };
}
