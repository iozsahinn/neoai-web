import { useEffect, useState } from "react";
import { getAnalysis } from "../services/analysisApi";
import { extractNodeProbabilities } from "../utils/analysisResult";

const POLL_INTERVAL_MS = 1000;
const TIMEOUT_MS = 150 * 1000;

const NO_ANALYSIS = { status: "none", nodeProbabilities: null, isMock: false };
const RUNNING = { status: "running", nodeProbabilities: null, isMock: false };
const FAILED = { status: "failed", nodeProbabilities: null, isMock: false };

function toResult(analysis) {
  if (analysis.status === "FAILED") {
    return FAILED;
  }
  if (analysis.status !== "COMPLETED") {
    return RUNNING;
  }

  const nodeProbabilities = extractNodeProbabilities(analysis.resultData);
  return nodeProbabilities
    ? {
        status: "completed",
        nodeProbabilities,
        isMock: analysis.resultData.isMock !== false,
        analyzedRegions: analysis.resultData.analyzedRegions
      }
    : FAILED;
}

/** Follows an AI analysis until it finishes. Status: "none", "running", "completed" or "failed". */
export function useAnalysis(analysisId) {
  const [state, setState] = useState({ analysisId: null, result: NO_ANALYSIS });

  useEffect(() => {
    if (!analysisId) {
      return undefined;
    }

    let isCurrent = true;
    let timerId;
    const deadline = Date.now() + TIMEOUT_MS;

    async function poll() {
      let result = RUNNING;
      try {
        result = toResult(await getAnalysis(analysisId));
      } catch (error) {
        // A refused request will not succeed later; a lost connection might
        if (error.response && error.response.status < 500) {
          result = FAILED;
        }
      }

      if (!isCurrent) {
        return;
      }
      if (result === RUNNING && Date.now() < deadline) {
        timerId = window.setTimeout(poll, POLL_INTERVAL_MS);
        return;
      }
      setState({ analysisId, result: result === RUNNING ? FAILED : result });
    }

    poll();

    return () => {
      isCurrent = false;
      window.clearTimeout(timerId);
    };
  }, [analysisId]);

  if (!analysisId) {
    return NO_ANALYSIS;
  }
  return state.analysisId === analysisId ? state.result : RUNNING;
}
