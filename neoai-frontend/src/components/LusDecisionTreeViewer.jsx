import { useEffect, useMemo, useRef } from "react";
import { LUS_DIAGNOSES } from "../utils/lusDecisionTreeEngine";
import {
  TREE_EDGES,
  TREE_NODES,
  TREE_VIEW,
  computeBranchProbabilities,
  getActiveNodeIds
} from "../utils/lusDecisionTreeLayout";

const DIAGNOSIS_COLORS = Object.fromEntries(LUS_DIAGNOSES.map((diag) => [diag.id, diag.color]));

function formatPercent(probability) {
  return `${Math.round(probability * 100)}%`;
}

export function LusDecisionTreeViewer({ nodeProbs, selectedDiagnosisId, onSelectDiagnosis }) {
  const scrollRef = useRef(null);
  const branches = useMemo(() => computeBranchProbabilities(nodeProbs), [nodeProbs]);
  const activeIds = useMemo(() => getActiveNodeIds(selectedDiagnosisId), [selectedDiagnosisId]);
  const activeColor = DIAGNOSIS_COLORS[selectedDiagnosisId];

  // On narrow screens the tree scrolls sideways; bring the selected diagnosis into view
  useEffect(() => {
    const container = scrollRef.current;
    const leaves = TREE_NODES.filter((node) => node.diagnosisId === selectedDiagnosisId);
    if (!container || leaves.length === 0) return;

    const likeliest = leaves.reduce((a, b) => (branches[b.id].reach > branches[a.id].reach ? b : a));
    container.scrollLeft =
      (likeliest.x / TREE_VIEW.width) * container.scrollWidth - container.clientWidth / 2;
    // Only when the selection changes: moving a slider must not scroll the tree
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDiagnosisId]);

  // SVG paints in document order, so the highlighted branches go last
  const orderedEdges = [...TREE_EDGES].sort(
    (a, b) => Number(activeIds.has(a.id)) - Number(activeIds.has(b.id))
  );

  return (
    <div className="lus-tree" style={{ "--active-color": activeColor }}>
      <div className="lus-tree-heading">
        <h2>Diagnostic pathway</h2>
        <p>Immediate postnatal respiratory distress. Select a diagnosis to trace its path.</p>
      </div>

      <div className="lus-tree-scroll" ref={scrollRef}>
        <svg
          viewBox={`0 0 ${TREE_VIEW.width} ${TREE_VIEW.height}`}
          className="lus-tree-svg"
          role="group"
          aria-label="Neonatal lung ultrasound decision tree"
        >
          {orderedEdges.map((edge) => (
            <path
              key={edge.id}
              d={edge.path}
              className={`lus-branch${activeIds.has(edge.id) ? " active" : ""}`}
              style={{ strokeWidth: 1.5 + branches[edge.id].reach * 14 }}
            />
          ))}

          {TREE_EDGES.map((edge) => (
            <g
              key={edge.id}
              transform={`translate(${edge.labelX}, ${edge.labelY})`}
              className={`lus-branch-label${activeIds.has(edge.id) ? " active" : ""}`}
            >
              <rect x="-54" y="-13" width="108" height="26" rx="13" />
              <text textAnchor="middle" dominantBaseline="central">
                {edge.present ? "Present" : "Absent"}{" "}
                <tspan className="lus-branch-value">{formatPercent(branches[edge.id].probability)}</tspan>
              </text>
            </g>
          ))}

          {TREE_NODES.map((node) => {
            const activeClass = activeIds.has(node.id) ? " active" : "";
            return (
              <foreignObject
                key={node.id}
                x={node.x - node.width / 2}
                y={node.y}
                width={node.width}
                height={node.height}
              >
                {node.type === "leaf" ? (
                  <button
                    type="button"
                    className={`lus-leaf${activeClass}`}
                    style={{ "--leaf-color": DIAGNOSIS_COLORS[node.diagnosisId] }}
                    aria-pressed={node.diagnosisId === selectedDiagnosisId}
                    onClick={() => onSelectDiagnosis(node.diagnosisId)}
                  >
                    <span className="lus-leaf-name">
                      {node.label}
                      {node.detail && <small>{node.detail}</small>}
                    </span>
                    <span className="lus-leaf-value">{formatPercent(branches[node.id].reach)}</span>
                  </button>
                ) : (
                  <div className={`lus-decision${activeClass}`}>{node.label}</div>
                )}
              </foreignObject>
            );
          })}
        </svg>
      </div>

      <footer className="lus-tree-footer">
        <span className="lus-tree-key">
          <svg width="44" height="14" aria-hidden="true">
            <path d="M 0 4 L 44 0 L 44 14 L 0 6 Z" />
          </svg>
          Thicker branch = more likely to be reached
        </span>
        <span><strong>MAS</strong> Meconium Aspiration Syndrome</span>
        <span><strong>TTN</strong> Transient Tachypnea of the Newborn</span>
        <span><strong>RDS</strong> Respiratory Distress Syndrome</span>
        <cite>Based on Kurepa et al., J Perinatol 2018;38:11–22</cite>
      </footer>
    </div>
  );
}
