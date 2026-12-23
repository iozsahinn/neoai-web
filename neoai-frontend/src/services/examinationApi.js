import { mockRegionDetails } from "../data/mockData";
import { mapExamination, mapSummary, needsRefresh } from "../utils/examinationMapper";
import { api, TOKEN_STORAGE_KEY } from "./httpClient";

// Opened examinations are kept so moving between workflow steps does not ask PACS again
const openedExaminations = new Map();

// The token is part of the key: another user on the same tab must pass the access check again
function cacheKey(patientId, examinationId) {
  return [localStorage.getItem(TOKEN_STORAGE_KEY), patientId, examinationId].join("|");
}

// Callers show these errors in the page, so the global toast is skipped
const requestConfig = { skipGlobalErrorToast: true };

export async function fetchExaminations(patientId) {
  const response = await api.get(`/api/v1/examinations/${encodeURIComponent(patientId)}`, requestConfig);
  return response.data.map(mapSummary);
}

export async function fetchExamination(patientId, examinationId, { force = false } = {}) {
  const key = cacheKey(patientId, examinationId);
  const cached = openedExaminations.get(key);

  if (cached && !force && !needsRefresh(cached, Date.now() / 1000)) {
    return cached;
  }

  const response = await api.get(
    `/api/v1/examinations/${encodeURIComponent(patientId)}/${encodeURIComponent(examinationId)}`,
    requestConfig
  );
  const examination = mapExamination(response.data, mockRegionDetails);
  openedExaminations.set(key, examination);
  return examination;
}

export function describeExaminationError(error) {
  switch (error.response?.status) {
    case 400:
      return "Invalid patient id";
    case 401:
    case 403:
      return "You do not have access to this examination. Try signing in again.";
    case 404:
      return "Examination not found";
    default:
      return "Could not reach PACS";
  }
}
