import { useState, useMemo, useRef } from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { LusDecisionTreeViewer } from "../components/LusDecisionTreeViewer";
import { LusProbabilityDistribution } from "../components/LusProbabilityDistribution";
import { LusScenarioBar } from "../components/LusScenarioBar";
import { LusSimulatorControls } from "../components/LusSimulatorControls";
import { useAdjustmentAutosave } from "../hooks/useAdjustmentAutosave";
import { useAnalysis } from "../hooks/useAnalysis";
import { useClipCheck } from "../hooks/useClipCheck";
import {
  adjustmentNote,
  findAnalysisId,
  formatDateTime,
  missingRegionsNote,
  sourceLabel
} from "../utils/analysisResult";
import { resolveShownValues } from "../utils/currentResult";
import {
  DEFAULT_AI_PROBABILITIES,
  computeDiagnosisProbabilities
} from "../utils/lusDecisionTreeEngine";
import { findPatientById, getReportById } from "../services/mockApi";
import { resolveReportTarget } from "../utils/reportTarget";
import { getActiveWorkflowContext } from "../utils/workflowState";

const CLIP_NOTICES = {
  changed: "This result belongs to earlier videos.",
  unknown: "Could not check whether the videos have changed."
};

function SaveState({ status, error, onRetry }) {
  if (status === "error") {
    const isOutdated = error?.response?.status === 409;
    return (
      <span className="lus-save-state is-error" role="status">
        {isOutdated ? "Not saved. A newer AI result exists. Open the examination again." : "Could not save"}
        {isOutdated ? null : (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        )}
      </span>
    );
  }
  const text = { saving: "Saving…", saved: "Saved", unsaved: "Not saved" }[status];
  return text ? (
    <span className="lus-save-state" role="status">
      {text}
    </span>
  ) : null;
}

export function LusDecisionTreePage() {
  const { reportId = "REP-2001" } = useParams();
  const location = useLocation();
  const simulatorRef = useRef(null);

  const report = useMemo(() => getReportById(reportId), [reportId]);
  const workflowContext = getActiveWorkflowContext();
  const { patientId, examinationId, isLus } = resolveReportTarget(location.state, workflowContext, report);
  const patient = useMemo(() => findPatientById(patientId || ""), [patientId]);
  const analysis = useAnalysis({
    patientId: isLus ? patientId : null,
    examinationId,
    analysisId: findAnalysisId({ patientId, examinationId }, workflowContext)
  });

  const clipState = useClipCheck({ patientId, examinationId, analysis });

  // Changes are stored next to a finished AI result; without one there is nothing to attach them to
  const analysisId = analysis.status === "completed" ? analysis.analysisId : null;
  const autosave = useAdjustmentAutosave(analysisId);
  const adjustment = autosave.saved === undefined ? analysis.adjustment : autosave.saved;

  // What the user did on this page: { values, analysisId }. Values are null after going back to the AI result.
  const [draft, setDraft] = useState(null);
  const { nodeProbs, isAdjusted, isSimulated } = resolveShownValues({ draft, analysis, adjustment });
  // Until the result is there, a change would start from default values
  const isWaiting = analysis.status === "loading" || analysis.status === "running";
  const saveStatus = isSimulated ? "unsaved" : autosave.status;
  // Default values must never look like a result while the AI is running or has failed
  const hasValues = isSimulated || analysis.status === "completed";
  const [selectedDiagnosisId, setSelectedDiagnosisId] = useState(null);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(true);

  const computationResult = useMemo(() => computeDiagnosisProbabilities(nodeProbs), [nodeProbs]);
  const { topDiagnosis } = computationResult;

  function applyValues(values) {
    setDraft({ values, analysisId });
    autosave.schedule(values);
  }

  function handleChangeNodeProb(key, nextVal) {
    applyValues({ ...nodeProbs, [key]: nextVal });
  }

  // Clearing the selection makes the tree follow the most likely diagnosis again
  function handleApplyScenario(values) {
    applyValues(values);
    setSelectedDiagnosisId(null);
  }

  function handleBackToAi() {
    handleApplyScenario(null);
    autosave.flush();
  }

  function handleOpenSimulator() {
    setIsSimulatorOpen(true);
    simulatorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="page-stack lus-page">
      <header className="lus-page-header">
        <div>
          <h1>Lung ultrasound decision tree</h1>
          <p className="lus-patient-summary">
            {patient?.name ? <strong>{patient.name} </strong> : null}({patientId}) &bull; {examinationId} &bull; Report{" "}
            {reportId}
          </p>
          {hasValues ? (
            <>
              <span
                className={`lus-source${isSimulated || isAdjusted || analysis.isMock ? " is-not-real" : ""}`}
                role="status"
              >
                {sourceLabel({ isSimulated, isAdjusted, isMock: analysis.isMock })}
              </span>
              <SaveState status={saveStatus} error={autosave.error} onRetry={autosave.retry} />
            </>
          ) : null}
          {analysisId ? (
            <p className="lus-patient-summary">
              {[
                `Analysed ${formatDateTime(analysis.createdAt)}`,
                missingRegionsNote(analysis.analyzedRegions),
                // While a change is being saved, the stored name and time are not about it yet
                isAdjusted && adjustment && (!draft || autosave.status === "saved") ? adjustmentNote(adjustment) : ""
              ]
                .filter(Boolean)
                .join(" • ")}
            </p>
          ) : null}
          {analysis.isPreviousResult ? (
            <p className="lus-notice">The latest analysis failed. Showing the previous result.</p>
          ) : null}
          {CLIP_NOTICES[clipState] ? <p className="lus-notice">{CLIP_NOTICES[clipState]}</p> : null}
        </div>

        {hasValues ? (
          <button
            type="button"
            className="lus-top-result"
            style={{ "--diag-color": topDiagnosis.color }}
            onClick={() => setSelectedDiagnosisId(null)}
            title="Show this path in the tree"
          >
            <span>
              <span className="lus-eyebrow">Most likely</span>
              <span className="lus-top-name">{topDiagnosis.name}</span>
            </span>
            <strong>{topDiagnosis.formattedPercent}</strong>
          </button>
        ) : null}

        <div className="lus-header-actions">
          {isAdjusted ? (
            <button type="button" className="lus-button" onClick={handleBackToAi}>
              Back to AI result
            </button>
          ) : null}
          <button type="button" className="lus-button" onClick={handleOpenSimulator}>
            Open simulator
          </button>
          <Link
            to={`/report/${reportId}`}
            state={{ ...location.state, patientId, examinationId }}
            className="lus-button"
          >
            Go to report
          </Link>
        </div>
      </header>

      {hasValues ? (
        <>
          <section className="panel lus-panel">
            <LusScenarioBar nodeProbs={nodeProbs} onApplyScenario={handleApplyScenario} />
            <LusDecisionTreeViewer
              nodeProbs={nodeProbs}
              selectedDiagnosisId={selectedDiagnosisId || topDiagnosis.id}
              onSelectDiagnosis={setSelectedDiagnosisId}
            />
          </section>

          <section className="panel lus-panel">
            <LusProbabilityDistribution
              computationResult={computationResult}
              selectedDiagnosisId={selectedDiagnosisId}
              onSelectDiagnosis={setSelectedDiagnosisId}
            />
          </section>
        </>
      ) : (
        <section className="panel lus-panel" role="status">
          {analysis.status === "failed" ? (
            <>
              <h2>AI analysis failed</h2>
              <p>No probabilities are available for this examination. Run the analysis again, or use the simulator.</p>
            </>
          ) : analysis.status === "unavailable" ? (
            <>
              <h2>Could not load the saved result</h2>
              <button type="button" className="lus-button" onClick={analysis.retry}>
                Try again
              </button>
            </>
          ) : (
            <h2>{analysis.status === "loading" ? "Loading the saved result…" : "AI analysis is running…"}</h2>
          )}
        </section>
      )}

      <section className="panel lus-panel" ref={simulatorRef}>
        <LusSimulatorControls
          nodeProbs={nodeProbs}
          isOpen={isSimulatorOpen}
          onToggle={() => setIsSimulatorOpen((open) => !open)}
          onChangeNodeProb={handleChangeNodeProb}
          onApplyScenario={handleApplyScenario}
          // Default values must not be saved as the doctor's result
          onReset={analysisId ? handleBackToAi : () => handleApplyScenario(DEFAULT_AI_PROBABILITIES)}
          resetLabel={analysisId ? "Back to AI result" : undefined}
          isResetDisabled={Boolean(analysisId) && !isAdjusted}
          isDisabled={isWaiting}
        />
      </section>
    </div>
  );
}
