import { useEffect, useState } from "react";
import { fetchExamination } from "../services/examinationApi";
import { compareClips } from "../utils/analysisClips";

/** Compares an analysis with the clips in PACS now: null while checking, then see compareClips. */
export function useClipCheck({ patientId, examinationId, analysis }) {
  const analysisId = analysis.status === "completed" ? analysis.analysisId : null;
  const [check, setCheck] = useState({ analysisId: null, clipState: null });

  useEffect(() => {
    if (!analysisId) {
      return undefined;
    }
    let isCurrent = true;
    const show = (clipState) => isCurrent && setCheck({ analysisId, clipState });

    fetchExamination(patientId, examinationId, { force: true })
      .then((examination) => show(compareClips(analysis.clipVersions, examination)))
      .catch(() => show("unknown"));

    return () => {
      isCurrent = false;
    };
    // An analysis never changes its clips, so its id is enough
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId, examinationId, patientId]);

  return check.analysisId === analysisId ? check.clipState : null;
}
