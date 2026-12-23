export function LusProbabilityDistribution({
  computationResult,
  selectedDiagnosisId,
  onSelectDiagnosis
}) {
  const { rankedResults, resultsMap, topDiagnosis } = computationResult;
  const activeDiagnosis = rankedResults.find((diag) => diag.id === selectedDiagnosisId) || topDiagnosis;

  return (
    <div className="lus-results">
      <article className="lus-detail" style={{ "--diag-color": activeDiagnosis.color }}>
        <span className="lus-eyebrow">
          {activeDiagnosis.id === topDiagnosis.id ? "Most likely diagnosis" : "Selected diagnosis"}
        </span>
        <div className="lus-detail-title">
          <h2>{activeDiagnosis.name}</h2>
          <strong>{activeDiagnosis.formattedPercent}</strong>
        </div>

        <h3>Decision path</h3>
        <p>{activeDiagnosis.pathDescription}</p>
        {activeDiagnosis.id === "pneumonia" && (
          <p>
            Reached by two paths: {(resultsMap.pneumoniaSliding * 100).toFixed(1)}% with lung sliding,{" "}
            {(resultsMap.pneumoniaNonSliding * 100).toFixed(1)}% without.
          </p>
        )}

        <h3>Severity and literature findings</h3>
        <p>{activeDiagnosis.severityNote}</p>
        {activeDiagnosis.chartNotes?.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </article>

      <div className="lus-distribution">
        <h2>All outcomes</h2>
        <div className="lus-bars">
          {rankedResults.map((diag) => (
            <button
              key={diag.id}
              type="button"
              className="lus-bar-row"
              style={{ "--diag-color": diag.color }}
              aria-pressed={diag.id === activeDiagnosis.id}
              onClick={() => onSelectDiagnosis(diag.id)}
            >
              <span className="lus-bar-name">{diag.name}</span>
              <span className="lus-bar-track">
                <span className="lus-bar-fill" style={{ width: `${diag.probability * 100}%` }} />
              </span>
              <span className="lus-bar-percent">{diag.formattedPercent}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
