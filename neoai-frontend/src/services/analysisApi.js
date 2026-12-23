import { toAdjustment, toAnalysisResult } from "../utils/analysisResult";
import { api } from "./httpClient";

// Saves still running when the doctor left the decision tree. Reads wait for them, so the report
// never shows the values from before the last change.
let pendingSaves = Promise.resolve();

export function trackPendingSave(promise) {
  pendingSaves = Promise.allSettled([pendingSaves, promise]);
}

export async function startAnalysis(patientId, examinationId) {
  const response = await api.post("/api/v1/ai-analysis", { patientId, examinationId });
  return response.data.analysisId;
}

export async function getAnalysis(analysisId) {
  await pendingSaves;
  // Polled in the background: the page shows failures itself
  const response = await api.get(`/api/v1/ai-analysis/${analysisId}`, { skipGlobalErrorToast: true });
  return response.data;
}

/** The latest completed analysis of each of the patient's examinations, by examination id. */
export async function fetchLatestAnalyses(patientId) {
  await pendingSaves;
  const response = await api.get("/api/v1/ai-analysis", { params: { patientId }, skipGlobalErrorToast: true });
  return new Map(
    response.data
      .map(({ examinationId, analysis }) => [examinationId, toAnalysisResult(analysis)])
      .filter(([, result]) => result.status === "completed")
  );
}

/** Saves the doctor's values next to the AI result; null removes them. */
export async function saveAdjustment(analysisId, nodeProbabilities) {
  const url = `/api/v1/ai-analysis/${analysisId}/adjustment`;
  // The page shows the save state itself
  const config = { skipGlobalErrorToast: true };
  if (nodeProbabilities === null) {
    await api.delete(url, config);
    return null;
  }
  const response = await api.put(url, { nodeProbabilities }, config);
  return toAdjustment(response.data);
}
