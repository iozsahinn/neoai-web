import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { acknowledgeClipChange, describeExaminationError, fetchExamination } from "../services/examinationApi";

/**
 * Loads an examination from PACS and renders its children only once it is there, so pages can
 * use it in their initial state. `refresh` asks PACS again and resolves to the examination, or to
 * null when that failed. `alwaysFresh` skips the copy kept from an earlier visit.
 */
export function ExaminationGate({ patientId, examinationId, alwaysFresh = false, children }) {
  const key = `${patientId}|${examinationId}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: "", examination: null, error: null });

  useEffect(() => {
    let isCurrent = true;
    setResult({ key, examination: null, error: null });

    fetchExamination(patientId, examinationId, { force: alwaysFresh })
      .then((examination) => isCurrent && setResult({ key, examination, error: null }))
      .catch((error) => isCurrent && setResult({ key, examination: null, error }));

    return () => {
      isCurrent = false;
    };
  }, [alwaysFresh, attempt, examinationId, key, patientId]);

  const refresh = useCallback(() => {
    return fetchExamination(patientId, examinationId, { force: true })
      .then((examination) => {
        // Skipped when another examination was opened in the meantime
        setResult((current) => (current.key === key ? { ...current, examination } : current));
        return examination;
      })
      // The page keeps working with what it has already loaded
      .catch(() => null);
  }, [examinationId, key, patientId]);

  // Right after the examination changes, `result` still belongs to the previous one
  const { examination, error } = result.key === key ? result : { examination: null, error: null };

  if (examination?.clipsChanged) {
    return (
      <div className="page-stack">
        <section className="panel" role="alert">
          <h2>The videos of this examination changed in PACS</h2>
          <p>Frames and AI results from the earlier videos were cleared. Select frames again.</p>
          <Link
            className="secondary-button"
            to={`/selection/${patientId}/${examinationId}`}
            onClick={() => {
              acknowledgeClipChange(patientId, examinationId);
              setResult((current) => ({ ...current }));
            }}
          >
            Open new videos
          </Link>
        </section>
      </div>
    );
  }

  if (examination) {
    return children({ examination, refresh });
  }

  if (error) {
    return (
      <div className="page-stack">
        <section className="panel" role="alert">
          <h2>{describeExaminationError(error)}</h2>
          <button className="secondary-button" type="button" onClick={() => setAttempt((count) => count + 1)}>
            Try again
          </button>{" "}
          <Link className="secondary-button" to="/query">
            Back to query
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <section className="panel" role="status">
        <p>Loading examination from PACS…</p>
      </section>
    </div>
  );
}
