import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { describeExaminationError, fetchExamination } from "../services/examinationApi";

/**
 * Loads an examination from PACS and renders its children only once it is there, so pages can
 * use it in their initial state. `refresh` asks for new video links.
 */
export function ExaminationGate({ patientId, examinationId, children }) {
  const key = `${patientId}|${examinationId}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: "", examination: null, error: null });

  useEffect(() => {
    let isCurrent = true;
    setResult({ key, examination: null, error: null });

    fetchExamination(patientId, examinationId)
      .then((examination) => isCurrent && setResult({ key, examination, error: null }))
      .catch((error) => isCurrent && setResult({ key, examination: null, error }));

    return () => {
      isCurrent = false;
    };
  }, [attempt, examinationId, key, patientId]);

  const refresh = useCallback(() => {
    fetchExamination(patientId, examinationId, { force: true })
      // Skipped when another examination was opened in the meantime
      .then((examination) => setResult((current) => (current.key === key ? { ...current, examination } : current)))
      .catch(() => {
        // The page keeps working with what it has already loaded
      });
  }, [examinationId, key, patientId]);

  // Right after the examination changes, `result` still belongs to the previous one
  const { examination, error } = result.key === key ? result : { examination: null, error: null };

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
