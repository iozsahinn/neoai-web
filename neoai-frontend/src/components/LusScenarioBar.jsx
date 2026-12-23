import { PRESET_SCENARIOS } from "../utils/lusDecisionTreeEngine";

export function LusScenarioBar({ nodeProbs, onApplyScenario }) {
  return (
    <div className="lus-scenarios" role="group" aria-label="Preset clinical scenarios">
      <span className="lus-scenarios-label">Example scenarios</span>
      {Object.values(PRESET_SCENARIOS).map((scenario) => (
        <button
          key={scenario.id}
          type="button"
          className="lus-chip"
          // Applying a scenario stores its values object as is; moving any slider replaces it
          aria-pressed={nodeProbs === scenario.values}
          onClick={() => onApplyScenario(scenario.values)}
        >
          {scenario.label}
        </button>
      ))}
    </div>
  );
}
