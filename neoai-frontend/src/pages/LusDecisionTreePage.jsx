import { useState, useMemo, useRef } from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { LusDecisionTreeViewer } from "../components/LusDecisionTreeViewer";
import { LusProbabilityDistribution } from "../components/LusProbabilityDistribution";
import { LusScenarioBar } from "../components/LusScenarioBar";
import { LusSimulatorControls } from "../components/LusSimulatorControls";
import {
  DEFAULT_AI_PROBABILITIES,
  computeDiagnosisProbabilities
} from "../utils/lusDecisionTreeEngine";
import { findPatientById, getExaminationByIds, getReportById } from "../services/mockApi";

export function LusDecisionTreePage() {
  const { reportId = "REP-2001" } = useParams();
  const location = useLocation();
  const simulatorRef = useRef(null);

  const report = useMemo(() => getReportById(reportId), [reportId]);
  const patientId = location.state?.patientId || report?.patientId || "P-101";
  const examinationId = location.state?.examinationId || report?.examinationId || "EX-1001";
  const patient = useMemo(() => findPatientById(patientId), [patientId]);
  const examination = useMemo(() => getExaminationByIds(patientId, examinationId), [examinationId, patientId]);

  const [nodeProbs, setNodeProbs] = useState(DEFAULT_AI_PROBABILITIES);
  const [selectedDiagnosisId, setSelectedDiagnosisId] = useState(null);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(true);

  const computationResult = useMemo(() => computeDiagnosisProbabilities(nodeProbs), [nodeProbs]);
  const { topDiagnosis } = computationResult;

  function handleChangeNodeProb(key, nextVal) {
    setNodeProbs((prev) => ({
      ...prev,
      [key]: nextVal
    }));
  }

  // Clearing the selection makes the tree follow the most likely diagnosis again
  function handleApplyValues(values) {
    setNodeProbs(values);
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
            <strong>{patient?.fullName || "Infant Doe"}</strong> ({patient?.id || patientId}) &bull;{" "}
            {examination?.type || "Neonatal LUS"} &bull; Report {reportId}
          </p>
        </div>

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

        <div className="lus-header-actions">
          <button type="button" className="lus-button" onClick={handleOpenSimulator}>
            Open simulator
          </button>
          <Link to={`/report/${reportId}`} className="lus-button">
            Go to report
          </Link>
        </div>
      </header>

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
