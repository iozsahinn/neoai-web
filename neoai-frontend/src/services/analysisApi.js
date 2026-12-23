import { api } from "./httpClient";

export async function startAnalysis(patientId, examinationId) {
  const response = await api.post("/api/v1/ai-analysis", { patientId, examinationId });
  return response.data.analysisId;
}

export async function getAnalysis(analysisId) {
  // Polled in the background: the page shows failures itself
  const response = await api.get(`/api/v1/ai-analysis/${analysisId}`, { skipGlobalErrorToast: true });
  return response.data;
}
