import { LUS_DIAGNOSES, LUS_NODES } from "../utils/lusDecisionTreeEngine";
import { LusScenarioBar } from "./LusScenarioBar";

export function LusSimulatorControls({
  nodeProbs,
  isOpen,
  onToggle,
  onChangeNodeProb,
  onApplyScenario,
  onReset,
  resetLabel = "Reset to defaults",
  isResetDisabled = false,
  isDisabled = false
}) {
  return (
    <div className="lus-simulator">
      <div className="lus-sim-header">
        <div>
          <h2>AI simulator</h2>
          <p>
            Change how likely each finding is and see all {LUS_DIAGNOSES.length} outcomes update.
          </p>
        </div>
        <div className="lus-sim-actions">
          {isOpen && (
            <button type="button" className="lus-button" onClick={onReset} disabled={isResetDisabled || isDisabled}>
              {resetLabel}
            </button>
          )}
          <button type="button" className="lus-button" aria-expanded={isOpen} onClick={onToggle}>
            {isOpen ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {isOpen && (
        <fieldset className="lus-sim-fields" disabled={isDisabled}>
          <LusScenarioBar nodeProbs={nodeProbs} onApplyScenario={onApplyScenario} />

          <div className="lus-sliders-grid">
            {Object.entries(LUS_NODES).map(([key, node]) => {
              const currentVal = Math.round((nodeProbs[key] ?? 0.5) * 100);
              return (
                <label key={key} className="lus-slider-item" title={node.description}>
                  <span className="lus-slider-meta">
                    <span>{node.label}</span>
                    <strong>{currentVal}%</strong>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={currentVal}
                    onChange={(e) => onChangeNodeProb(key, parseFloat(e.target.value) / 100)}
                    style={{ "--fill": `${currentVal}%` }}
                  />
                  <span className="lus-slider-scale">
                    <span>Absent</span>
                    <span>Present</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
