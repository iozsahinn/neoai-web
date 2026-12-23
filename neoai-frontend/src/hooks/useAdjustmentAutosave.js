import { useCallback, useEffect, useRef, useState } from "react";
import { saveAdjustment, trackPendingSave } from "../services/analysisApi";
import { notifyGlobalApiError } from "../services/errorToastBus";
import { createAutosave } from "../utils/autosave";

// `saved` is undefined until this page has saved something, then the stored adjustment or null
const IDLE = { status: "idle", error: null, saved: undefined };

/** Saves the doctor's values for one analysis in the background. Does nothing without an analysis. */
export function useAdjustmentAutosave(analysisId) {
  const autosaveRef = useRef(null);
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    setState(IDLE);
    if (!analysisId) {
      return undefined;
    }

    let isCurrent = true;
    const autosave = createAutosave({
      save: (values) => saveAdjustment(analysisId, values),
      onStatus: (status, { result, error }) => {
        if (isCurrent) {
          setState((current) => ({
            status,
            error: error || null,
            saved: status === "saved" ? result : current.saved
          }));
        }
      }
    });
    autosaveRef.current = autosave;

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        autosave.flush();
      }
    }

    // A request started while the tab closes may be dropped, so the browser asks first
    function handleBeforeUnload(event) {
      if (autosave.hasUnsaved()) {
        event.preventDefault();
        event.returnValue = "";
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      isCurrent = false;
      autosaveRef.current = null;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      trackPendingSave(
        autosave.flush().then(() => {
          // The page that would show the error is gone
          if (autosave.hasUnsaved()) {
            notifyGlobalApiError("The last change to the decision tree could not be saved.");
          }
        })
      );
    };
  }, [analysisId]);

  const schedule = useCallback((values) => autosaveRef.current?.schedule(values), []);
  const flush = useCallback(() => autosaveRef.current?.flush(), []);
  const retry = useCallback(() => autosaveRef.current?.retry(), []);

  return { ...state, schedule, flush, retry };
}
