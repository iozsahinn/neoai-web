import { useState, useMemo, useRef } from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { LusDecisionTreeViewer } from "../components/LusDecisionTreeViewer";
import { LusProbabilityDistribution } from "../components/LusProbabilityDistribution";
import { LusScenarioBar } from "../components/LusScenarioBar";
import { LusSimulatorControls } from "../components/LusSimulatorControls";
import { useAnalysis } from "../hooks/useAnalysis";
import { findAnalysisId, missingRegionsNote, sourceLabel } from "../utils/analysisResult";
import {
  DEFAULT_AI_PROBABILITIES,
  computeDiagnosisProbabilities
} from "../utils/lusDecisionTreeEngine";
import { findPatientById, getReportById } from "../services/mockApi";
import { resolveReportTarget } from "../utils/reportTarget";
import { getActiveWorkflowContext } from "../utils/workflowState";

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

  // null while the AI result is shown; set once the user moves a slider or picks a scenario
  const [simulatedProbs, setSimulatedProbs] = useState(null);
  const isSimulated = simulatedProbs !== null || analysis.status === "none";
  const nodeProbs = simulatedProbs || analysis.nodeProbabilities || DEFAULT_AI_PROBABILITIES;
  // Default values must never look like a result while the AI is running or has failed
  const hasValues = isSimulated || analysis.status === "completed";
  const [selectedDiagnosisId, setSelectedDiagnosisId] = useState(null);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(true);

  const computationResult = useMemo(() => computeDiagnosisProbabilities(nodeProbs), [nodeProbs]);
  const { topDiagnosis } = computationResult;

  function handleChangeNodeProb(key, nextVal) {
    setSimulatedProbs({ ...nodeProbs, [key]: nextVal });
  }

  // Clearing the selection makes the tree follow the most likely diagnosis again
  function handleApplyValues(values) {
    setSimulatedProbs(values);
    setSelectedDiagnosisId(null);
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
            <span className={`lus-source${isSimulated || analysis.isMock ? " is-not-real" : ""}`} role="status">
              {sourceLabel({ isSimulated, isMock: analysis.isMock })}
            </span>
          ) : null}
          {!isSimulated && missingRegionsNote(analysis.analyzedRegions) ? (
            <p className="lus-patient-summary">{missingRegionsNote(analysis.analyzedRegions)}</p>
          ) : null}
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
          {simulatedProbs && analysis.status === "completed" ? (
            <button type="button" className="lus-button" onClick={() => handleApplyValues(null)}>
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
            <LusScenarioBar nodeProbs={nodeProbs} onApplyScenario={handleApplyValues} />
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
          onApplyScenario={handleApplyValues}
          onReset={() => handleApplyValues(DEFAULT_AI_PROBABILITIES)}
        />
      </section>
    </div>
  );
}
