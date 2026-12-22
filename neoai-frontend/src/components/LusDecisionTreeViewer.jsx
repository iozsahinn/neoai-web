import { useMemo } from "react";

export function LusDecisionTreeViewer({
  nodeProbs,
  resultsMap,
  selectedDiagnosisId,
  onSelectDiagnosis
}) {
  const activeDiagId = selectedDiagnosisId;

  // Active path node checks based on selected diagnosis
  const activePaths = useMemo(() => {
    if (!activeDiagId) return new Set();
    const set = new Set();
    switch (activeDiagId) {
      case "normal":
        set.add("path_root_present");
        set.add("path_left_a_present");
        break;
      case "mas":
        set.add("path_root_present");
        set.add("path_left_a_absent");
        set.add("path_b_prof_absent");
        break;
      case "ttn":
        set.add("path_root_present");
        set.add("path_left_a_absent");
        set.add("path_b_prof_present");
        set.add("path_dlp_present");
        break;
      case "pneumonia":
        // Preserved sliding path
        set.add("path_root_present");
        set.add("path_left_a_absent");
        set.add("path_b_prof_present");
        set.add("path_dlp_absent");
        // Non-sliding consolidation path
        set.add("path_root_absent");
        set.add("path_right_a_absent");
        set.add("path_bc_absent");
        set.add("path_ss_present");
        break;
      case "confirmed_ptx":
        set.add("path_root_absent");
        set.add("path_right_a_present");
        set.add("path_lp_present");
        break;
      case "possible_ptx":
        set.add("path_root_absent");
        set.add("path_right_a_present");
        set.add("path_lp_absent");
        break;
      case "rds":
        set.add("path_root_absent");
        set.add("path_right_a_absent");
        set.add("path_bc_present");
        break;
      case "atelectasis":
        set.add("path_root_absent");
        set.add("path_right_a_absent");
        set.add("path_bc_absent");
        set.add("path_ss_absent");
        break;
      default:
        break;
    }
    return set;
  }, [activeDiagId]);

  function formatProb(p) {
    return `${Math.round((p ?? 0) * 100)}%`;
  }

  // Branch lines data matching the wide, spacious clinical flowchart layout
  const connectorPaths = [
    // 1. Root -> Left / Right A lines
    {
      id: "path_root_present",
      d: "M 860 88 L 450 140",
      label: "Present",
      prob: formatProb(nodeProbs.lungSliding),
      badgeX: 655,
      badgeY: 114
    },
    {
      id: "path_root_absent",
      d: "M 980 88 L 1350 140",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.lungSliding),
      badgeX: 1165,
      badgeY: 114
    },

    // 2. Left A lines -> B profile / Normal lung
    {
      id: "path_left_a_absent",
      d: "M 400 196 L 280 250",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.aLinesSlidingPresent),
      badgeX: 340,
      badgeY: 223
    },
    {
      id: "path_left_a_present",
      d: "M 500 196 L 690 250",
      label: "Present",
      prob: formatProb(nodeProbs.aLinesSlidingPresent),
      badgeX: 595,
      badgeY: 223
    },

    // 3. B profile -> MAS / Double lung point
    {
      id: "path_b_prof_absent",
      d: "M 230 306 L 120 380",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.bProfile),
      badgeX: 175,
      badgeY: 343
    },
    {
      id: "path_b_prof_present",
      d: "M 330 306 L 390 380",
      label: "Present",
      prob: formatProb(nodeProbs.bProfile),
      badgeX: 360,
      badgeY: 343
    },

    // 4. Double lung point -> TTN / Pneumonia
    {
      id: "path_dlp_present",
      d: "M 340 436 L 280 530",
      label: "Present",
      prob: formatProb(nodeProbs.doubleLungPoint ?? 0.65),
      badgeX: 310,
      badgeY: 483
    },
    {
      id: "path_dlp_absent",
      d: "M 440 436 L 490 530",
      label: "Absent",
      prob: formatProb(1 - (nodeProbs.doubleLungPoint ?? 0.65)),
      badgeX: 465,
      badgeY: 483
    },

    // 5. Right A lines -> Lung point / Bilateral consolidation (Direct)
    {
      id: "path_right_a_present",
      d: "M 1300 196 L 1070 250",
      label: "Present",
      prob: formatProb(nodeProbs.aLinesSlidingAbsent),
      badgeX: 1185,
      badgeY: 223
    },
    {
      id: "path_right_a_absent",
      d: "M 1400 196 L 1560 250",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.aLinesSlidingAbsent),
      badgeX: 1480,
      badgeY: 223
    },

    // 6. Lung point -> Confirmed PTX / Possible PTX
    {
      id: "path_lp_present",
      d: "M 1020 306 L 920 380",
      label: "Present",
      prob: formatProb(nodeProbs.lungPoint),
      badgeX: 970,
      badgeY: 343
    },
    {
      id: "path_lp_absent",
      d: "M 1100 306 L 1120 380",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.lungPoint),
      badgeX: 1110,
      badgeY: 343
    },

    // 7. Bilateral consolidation -> RDS / Shred sign
    {
      id: "path_bc_present",
      d: "M 1500 306 L 1340 380",
      label: "Present",
      prob: formatProb(nodeProbs.bilateralConsolidation),
      badgeX: 1420,
      badgeY: 343
    },
    {
      id: "path_bc_absent",
      d: "M 1620 306 L 1670 380",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.bilateralConsolidation),
      badgeX: 1645,
      badgeY: 343
    },

    // 8. Shred sign -> Pneumonia / Atelectasis
    {
      id: "path_ss_present",
      d: "M 1620 438 L 1570 530",
      label: "Present",
      prob: formatProb(nodeProbs.shredSign),
      badgeX: 1595,
      badgeY: 484
    },
    {
      id: "path_ss_absent",
      d: "M 1720 438 L 1790 530",
      label: "Absent",
      prob: formatProb(1 - nodeProbs.shredSign),
      badgeX: 1755,
      badgeY: 484
    }
  ];

  // Hollow upward arrow helper for severity callouts
  function renderUpwardArrow(x, startY, endY) {
    return (
      <path
        d={`M ${x} ${startY} L ${x} ${endY + 14} M ${x - 8} ${endY + 14} L ${x} ${endY} L ${x + 8} ${endY + 14} Z`}
        className="lus-arrow-up"
      />
    );
  }

  return (
    <div className="lus-diagram-wrapper">
      <div className="lus-diagram-titlebar">
        <h2>ULTRASONOGRAFİ: Algoritmalar</h2>
        <span className="lus-diagram-caption">
          Neonatal Lung Ultrasound Decision Tree &amp; Probabilistic Engine (Spacious Layout)
        </span>
      </div>

      <div className="lus-flowchart-container">
        <svg
          viewBox="0 0 1920 980"
          className="lus-flowchart-svg"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            {/* Standard directional arrow marker */}
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#64748b" />
            </marker>

            {/* Glowing active path arrow marker */}
            <marker
              id="arrow-active"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#38bdf8" />
            </marker>

            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#38bdf8" floodOpacity="0.8" />
            </filter>
          </defs>

          {/* ================= SVG CONNECTOR PATHS ================= */}
          <g className="lus-svg-paths">
            {connectorPaths.map((cp) => {
              const isActive = activePaths.has(cp.id);
              return (
                <g key={cp.id} className={`path-group${isActive ? " active-path" : ""}`}>
                  <path
                    d={cp.d}
                    className={`flow-path${isActive ? " active" : ""}`}
                    markerEnd={`url(#${isActive ? "arrow-active" : "arrow"})`}
                  />
                  {/* Branch condition tag badge on the connector */}
                  <g transform={`translate(${cp.badgeX}, ${cp.badgeY})`}>
                    <rect
                      x="-38"
                      y="-12"
                      width="76"
                      height="24"
                      rx="6"
                      className={`path-badge-rect${isActive ? " active" : ""}`}
                    />
                    <text
                      x="0"
                      y="4"
                      textAnchor="middle"
                      className={`path-badge-text${isActive ? " active" : ""}`}
                    >
                      {cp.label}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Upward arrows from Severity Boxes into Outcome Boxes */}
            {renderUpwardArrow(120, 480, 432)}
            {renderUpwardArrow(280, 630, 582)}
            {renderUpwardArrow(490, 630, 582)}
            {renderUpwardArrow(1340, 480, 432)}
            {renderUpwardArrow(1570, 630, 582)}
            {renderUpwardArrow(1790, 630, 582)}
          </g>

          {/* ================= NODES VIA FOREIGN OBJECTS ================= */}
          <g className="lus-svg-nodes">
            {/* 1. ROOT: Lung sliding */}
            <foreignObject x="820" y="30" width="200" height="58">
              <div className="flow-box decision-node root-node">
                <span className="node-title">Lung sliding</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.lungSliding)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.lungSliding)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 2. Left Wing: A lines */}
            <foreignObject x="360" y="140" width="180" height="56">
              <div className="flow-box decision-node">
                <span className="node-title">A lines</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.aLinesSlidingPresent)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.aLinesSlidingPresent)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 3. Left Wing: Normal lung (Outcome) */}
            <foreignObject x="610" y="250" width="160" height="52">
              <div
                className={`flow-box outcome-node normal-node${activeDiagId === "normal" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("normal")}
              >
                <span className="outcome-title">Normal lung</span>
                <span className="outcome-pill">{formatProb(resultsMap.normal)}</span>
              </div>
            </foreignObject>

            {/* 4. Left Wing: B profile */}
            <foreignObject x="190" y="250" width="180" height="56">
              <div className="flow-box decision-node">
                <span className="node-title">B profile</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.bProfile)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.bProfile)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 5. Left Wing: MAS (Outcome) */}
            <foreignObject x="50" y="380" width="140" height="52">
              <div
                className={`flow-box outcome-node mas-node${activeDiagId === "mas" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("mas")}
              >
                <span className="outcome-title">MAS</span>
                <span className="outcome-pill">{formatProb(resultsMap.mas)}</span>
              </div>
            </foreignObject>

            {/* MAS Severity Callout */}
            <foreignObject x="35" y="480" width="170" height="120">
              <div className="flow-severity-callout">
                Severity ranges from nonspecific B-profile to irregular subpleural consolidations with air bronchograms
              </div>
            </foreignObject>

            {/* 6. Left Wing: Double lung point (Decision) */}
            <foreignObject x="290" y="380" width="200" height="56">
              <div className="flow-box decision-node dlp-node">
                <span className="node-title">Double lung point</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.doubleLungPoint ?? 0.65)}</span>
                  <span className="p-chip neg">-{formatProb(1 - (nodeProbs.doubleLungPoint ?? 0.65))}</span>
                </div>
              </div>
            </foreignObject>

            {/* 7. Left Wing: TTN (Outcome) */}
            <foreignObject x="210" y="530" width="140" height="52">
              <div
                className={`flow-box outcome-node ttn-node${activeDiagId === "ttn" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("ttn")}
              >
                <span className="outcome-title">TTN</span>
                <span className="outcome-pill">{formatProb(resultsMap.ttn)}</span>
              </div>
            </foreignObject>

            {/* TTN Severity Callout */}
            <foreignObject x="195" y="630" width="170" height="110">
              <div className="flow-severity-callout">
                Severity ranges from the mild B-profile +/- 'double lung point' to the 'white lung'
              </div>
            </foreignObject>

            {/* 8. Left Wing: Pneumonia (Preserved Sliding Outcome) */}
            <foreignObject x="415" y="530" width="150" height="52">
              <div
                className={`flow-box outcome-node pneumonia-node${activeDiagId === "pneumonia" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("pneumonia")}
              >
                <span className="outcome-title">Pneumonia</span>
                <span className="outcome-pill">{formatProb(resultsMap.pneumoniaSliding ?? resultsMap.pneumonia)}</span>
              </div>
            </foreignObject>

            {/* Left Pneumonia Severity Callout */}
            <foreignObject x="402" y="630" width="175" height="120">
              <div className="flow-severity-callout">
                B-profile without double lung point: subpleural consolidation or dynamic air bronchograms (Sliding preserved)
              </div>
            </foreignObject>

            {/* 9. Right Wing: A lines */}
            <foreignObject x="1260" y="140" width="180" height="56">
              <div className="flow-box decision-node">
                <span className="node-title">A lines</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.aLinesSlidingAbsent)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.aLinesSlidingAbsent)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 10. Right Wing: Lung point */}
            <foreignObject x="980" y="250" width="180" height="56">
              <div className="flow-box decision-node">
                <span className="node-title">Lung point</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.lungPoint)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.lungPoint)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 11. Right Wing: Confirmed Pneumothorax (Outcome) */}
            <foreignObject x="830" y="380" width="180" height="54">
              <div
                className={`flow-box outcome-node ptx-confirmed-node${activeDiagId === "confirmed_ptx" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("confirmed_ptx")}
              >
                <span className="outcome-title">Confirmed Pneumothorax</span>
                <span className="outcome-pill">{formatProb(resultsMap.confirmed_ptx)}</span>
              </div>
            </foreignObject>

            {/* 12. Right Wing: Possible Pneumothorax (Outcome) */}
            <foreignObject x="1020" y="380" width="200" height="56">
              <div
                className={`flow-box outcome-node ptx-possible-node${activeDiagId === "possible_ptx" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("possible_ptx")}
              >
                <span className="outcome-title mini">Possible Pneumothorax,<br />+ Stratosphere sign</span>
                <span className="outcome-pill">{formatProb(resultsMap.possible_ptx)}</span>
              </div>
            </foreignObject>

            {/* 13. Right Wing: Bilateral/uniform consolidation (Direct from Right A lines - Absent) */}
            <foreignObject x="1450" y="250" width="220" height="56">
              <div className="flow-box decision-node">
                <span className="node-title">Bilateral/uniform consolidation</span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.bilateralConsolidation)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.bilateralConsolidation)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 14. Right Wing: RDS (Outcome) */}
            <foreignObject x="1270" y="380" width="140" height="52">
              <div
                className={`flow-box outcome-node rds-node${activeDiagId === "rds" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("rds")}
              >
                <span className="outcome-title">RDS</span>
                <span className="outcome-pill">{formatProb(resultsMap.rds)}</span>
              </div>
            </foreignObject>

            {/* RDS Severity Callout */}
            <foreignObject x="1255" y="480" width="175" height="120">
              <div className="flow-severity-callout">
                Severity ranges from B-profile to 'white lung' with static air bronchograms and lung pulse sign
              </div>
            </foreignObject>

            {/* 15. Right Wing: Shred sign */}
            <foreignObject x="1560" y="380" width="220" height="58">
              <div className="flow-box decision-node">
                <span className="node-title mini">
                  Shred sign and/or dynamic<br />air/fluid bronchograms
                </span>
                <div className="node-probs-row">
                  <span className="p-chip pos">+{formatProb(nodeProbs.shredSign)}</span>
                  <span className="p-chip neg">-{formatProb(1 - nodeProbs.shredSign)}</span>
                </div>
              </div>
            </foreignObject>

            {/* 16. Right Wing: Pneumonia (Non-sliding Outcome) */}
            <foreignObject x="1495" y="530" width="150" height="52">
              <div
                className={`flow-box outcome-node pneumonia-node${activeDiagId === "pneumonia" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("pneumonia")}
              >
                <span className="outcome-title">Pneumonia</span>
                <span className="outcome-pill">{formatProb(resultsMap.pneumoniaNonSliding ?? resultsMap.pneumonia)}</span>
              </div>
            </foreignObject>

            {/* Right Pneumonia Severity Callout */}
            <foreignObject x="1470" y="630" width="195" height="130">
              <div className="flow-severity-callout">
                Irregular pleura present. B-profile present if reactive edema.
                <br />
                <strong>NOTE:</strong> 25% of pneumonias have lung sliding present.
              </div>
            </foreignObject>

            {/* 17. Right Wing: Atelectasis (Outcome) */}
            <foreignObject x="1720" y="530" width="140" height="52">
              <div
                className={`flow-box outcome-node atelectasis-node${activeDiagId === "atelectasis" ? " selected" : ""}`}
                onClick={() => onSelectDiagnosis("atelectasis")}
              >
                <span className="outcome-title">Atelectasis</span>
                <span className="outcome-pill">{formatProb(resultsMap.atelectasis)}</span>
              </div>
            </foreignObject>

            {/* Atelectasis Severity Callout */}
            <foreignObject x="1700" y="630" width="185" height="125">
              <div className="flow-severity-callout">
                Severity ranges from consolidation with static air bronchograms to 'white lung' with lung pulse sign
              </div>
            </foreignObject>

            {/* Legend Box in Bottom-Left */}
            <foreignObject x="60" y="800" width="380" height="140">
              <div className="flow-legend-box">
                <h4>LUS - IMMEDIATE POSTNATAL RESPIRATORY DISTRESS</h4>
                <p><strong>MAS</strong> – Meconium Aspiration Syndrome</p>
                <p><strong>TTN</strong> – Transient Tachypnea of Newborn</p>
                <p><strong>RDS</strong> – Respiratory Distress Syndrome</p>
              </div>
            </foreignObject>
          </g>

          {/* Bottom Citation Text */}
          <text x="960" y="910" textAnchor="middle" className="flow-citation-text">
            Neonatal Lung Ultrasound Clinical Decision Support Engine &bull; NeoAI LUS Framework
          </text>
        </svg>
      </div>
    </div>
  );
}
