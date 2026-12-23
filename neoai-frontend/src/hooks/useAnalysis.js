import { useEffect, useState } from "react";
import { fetchLatestAnalyses, getAnalysis } from "../services/analysisApi";
import { toAnalysisResult } from "../utils/analysisResult";

const POLL_INTERVAL_MS = 1000;
const TIMEOUT_MS = 150 * 1000;

const NO_ANALYSIS = { status: "none", nodeProbabilities: null, isMock: false };
const LOADING = { status: "loading", nodeProbabilities: null, isMock: false };
const FAILED = { status: "failed", nodeProbabilities: null, isMock: false };

async function pollUntilFinished(analysisId, isCurrent, onRunning) {
  const deadline = Date.now() + TIMEOUT_MS;
  while (isCurrent() && Date.now() < deadline) {
    try {
      const result = toAnalysisResult(await getAnalysis(analysisId));
      if (result.status !== "running") {
        return result;
      }
      onRunning(result);
    } catch (error) {
      // A refused request will not succeed later; a lost connection might
      if (error.response && error.response.status < 500) {
        return FAILED;
      }
    }
    await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return FAILED;
}

async function findPreviousResult(patientId, examinationId) {
  try {
    return (await fetchLatestAnalyses(patientId)).get(examinationId) || NO_ANALYSIS;
  } catch {
    // Not the same as "never analysed"
    return FAILED;
  }
}

/**
 * The result that counts for an examination: the given analysis once it finishes, otherwise the last
 * completed one. Status: "none", "loading", "running", "completed" or "failed".
 * `isPreviousResult` is true when the given analysis failed and an earlier result is shown instead.
 */
export function useAnalysis({ patientId, examinationId, analysisId }) {
  const key = [patientId, examinationId, analysisId].join("|");
  const [state, setState] = useState({ key: "", result: LOADING });
  const hasTarget = Boolean(patientId && examinationId);

  useEffect(() => {
    if (!hasTarget) {
      return undefined;
    }

    let isCurrent = true;
    const show = (result) => isCurrent && setState({ key, result });

    async function load() {
      const latest = analysisId ? await pollUntilFinished(analysisId, () => isCurrent, show) : NO_ANALYSIS;
      if (latest.status === "completed" || !isCurrent) {
        show(latest);
        return;
      }
      const previous = await findPreviousResult(patientId, examinationId);
      const hasFailed = latest.status === "failed";
      if (previous.status === "completed") {
        show({ ...previous, isPreviousResult: hasFailed });
      } else {
        show(hasFailed ? FAILED : previous);
      }
    }

    load();

    return () => {
      isCurrent = false;
    };
  }, [analysisId, examinationId, hasTarget, key, patientId]);

  if (!hasTarget) {
    return NO_ANALYSIS;
  }
  return state.key === key ? state.result : LOADING;
}
