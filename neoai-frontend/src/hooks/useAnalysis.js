import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchLatestAnalyses, getAnalysis } from "../services/analysisApi";
import { toAnalysisResult } from "../utils/analysisResult";
import { FAILED, NO_ANALYSIS, UNAVAILABLE, resolveCurrentResult } from "../utils/currentResult";

const POLL_INTERVAL_MS = 1000;
const TIMEOUT_MS = 150 * 1000;

const LOADING = { status: "loading", nodeProbabilities: null, isMock: false };

async function pollUntilFinished(analysisId, isCurrent, onRunning) {
  const deadline = Date.now() + TIMEOUT_MS;
  let outcome = FAILED;
  while (isCurrent() && Date.now() < deadline) {
    try {
      const result = toAnalysisResult(await getAnalysis(analysisId));
      if (result.status !== "running") {
        return result;
      }
      onRunning(result);
      outcome = FAILED;
    } catch (error) {
      // The tab can remember an analysis that was deleted since; that is the same as not having one
      if (error.response?.status === 404) {
        return null;
      }
      // A refused request will not succeed later; a lost connection might
      if (error.response && error.response.status < 500) {
        return UNAVAILABLE;
      }
      outcome = UNAVAILABLE;
    }
    await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return outcome;
}

async function findLastCompleted(patientId, examinationId) {
  try {
    return { isLoaded: true, result: (await fetchLatestAnalyses(patientId)).get(examinationId) };
  } catch {
    return { isLoaded: false };
  }
}

/**
 * The result that counts for an examination: its last completed analysis, after waiting for the given
 * one to finish. Status: "none", "loading", "running", "completed", "failed" or "unavailable".
 * `isPreviousResult` is true when the given analysis failed and an earlier result is shown instead.
 */
export function useAnalysis({ patientId, examinationId, analysisId }) {
  const [attempt, setAttempt] = useState(0);
  const key = [patientId, examinationId, analysisId, attempt].join("|");
  const [state, setState] = useState({ key: "", result: LOADING });
  const hasTarget = Boolean(patientId && examinationId);

  useEffect(() => {
    if (!hasTarget) {
      return undefined;
    }

    let isCurrent = true;
    const show = (result) => isCurrent && setState({ key, result });

    async function load() {
      const given = analysisId ? await pollUntilFinished(analysisId, () => isCurrent, show) : null;
      if (isCurrent) {
        show(resolveCurrentResult(given, await findLastCompleted(patientId, examinationId)));
      }
    }

    load();

    return () => {
      isCurrent = false;
    };
  }, [analysisId, examinationId, hasTarget, key, patientId]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const result = !hasTarget ? NO_ANALYSIS : state.key === key ? state.result : LOADING;
  return useMemo(() => ({ ...result, retry }), [result, retry]);
}
