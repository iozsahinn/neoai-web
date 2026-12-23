/**
 * Drawing data for the LUS decision tree: where each box sits and which finding each branch depends on.
 * Diagnosis probabilities come from lusDecisionTreeEngine.js; this file only derives how likely
 * each branch is to be reached, which the diagram shows as line thickness.
 */

export const TREE_VIEW = { width: 1600, height: 730 };

const LEVEL_TOP = 20;
const LEVEL_GAP = 156;
const DECISION_HEIGHT = 52;
const LEAF_HEIGHT = 74;

// x is the horizontal center of the box, level is its row (0 = root)
const BOXES = [
  { id: "sliding", type: "decision", level: 0, x: 757, width: 190, label: "Lung sliding", probKey: "lungSliding" },

  { id: "aLeft", type: "decision", level: 1, x: 430, width: 150, label: "A lines", probKey: "aLinesSlidingPresent" },
  { id: "aRight", type: "decision", level: 1, x: 1083, width: 150, label: "A lines", probKey: "aLinesSlidingAbsent" },

  { id: "bProfile", type: "decision", level: 2, x: 235, width: 150, label: "B profile", probKey: "bProfile" },
  { id: "lungPoint", type: "decision", level: 2, x: 887, width: 150, label: "Lung point", probKey: "lungPoint" },
  { id: "consolidation", type: "decision", level: 2, x: 1278, width: 210, label: "Bilateral / uniform consolidation", probKey: "bilateralConsolidation" },

  { id: "doubleLungPoint", type: "decision", level: 3, x: 365, width: 180, label: "Double lung point", probKey: "doubleLungPoint" },
  { id: "shredSign", type: "decision", level: 3, x: 1409, width: 230, label: "Shred sign and/or dynamic air/fluid bronchograms", probKey: "shredSign" },

  { id: "normal", type: "leaf", level: 2, x: 626, width: 160, label: "Normal lung", diagnosisId: "normal" },
  { id: "mas", type: "leaf", level: 3, x: 104, width: 160, label: "MAS", diagnosisId: "mas" },
  { id: "ttn", type: "leaf", level: 4, x: 278, width: 160, label: "TTN", diagnosisId: "ttn" },
  { id: "pneumoniaSliding", type: "leaf", level: 4, x: 452, width: 160, label: "Pneumonia", diagnosisId: "pneumonia" },
  { id: "confirmedPtx", type: "leaf", level: 3, x: 800, width: 160, label: "Confirmed Pneumothorax", diagnosisId: "confirmed_ptx" },
  { id: "possiblePtx", type: "leaf", level: 3, x: 974, width: 160, label: "Possible Pneumothorax", detail: "+ Stratosphere sign", diagnosisId: "possible_ptx" },
  { id: "rds", type: "leaf", level: 3, x: 1148, width: 160, label: "RDS", diagnosisId: "rds" },
  { id: "pneumoniaNonSliding", type: "leaf", level: 4, x: 1322, width: 160, label: "Pneumonia", diagnosisId: "pneumonia" },
  { id: "atelectasis", type: "leaf", level: 4, x: 1496, width: 160, label: "Atelectasis", diagnosisId: "atelectasis" }
];

export const TREE_NODES = BOXES.map((box) => ({
  ...box,
  height: box.type === "leaf" ? LEAF_HEIGHT : DECISION_HEIGHT,
  y: LEVEL_TOP + box.level * LEVEL_GAP
}));

const nodesById = Object.fromEntries(TREE_NODES.map((node) => [node.id, node]));

// Ordered from the root down, so a parent's reach is always known before its children's
const BRANCHES = [
  { from: "sliding", to: "aLeft", present: true },
  { from: "sliding", to: "aRight", present: false },
  { from: "aLeft", to: "bProfile", present: false },
  { from: "aLeft", to: "normal", present: true },
  { from: "aRight", to: "lungPoint", present: true },
  { from: "aRight", to: "consolidation", present: false },
  { from: "bProfile", to: "mas", present: false },
  { from: "bProfile", to: "doubleLungPoint", present: true },
  { from: "lungPoint", to: "confirmedPtx", present: true },
  { from: "lungPoint", to: "possiblePtx", present: false },
  { from: "consolidation", to: "rds", present: true },
  { from: "consolidation", to: "shredSign", present: false },
  { from: "doubleLungPoint", to: "ttn", present: true },
  { from: "doubleLungPoint", to: "pneumoniaSliding", present: false },
  { from: "shredSign", to: "pneumoniaNonSliding", present: true },
  { from: "shredSign", to: "atelectasis", present: false }
];

export const TREE_EDGES = BRANCHES.map((branch) => {
  const parent = nodesById[branch.from];
  const child = nodesById[branch.to];
  const startY = parent.y + parent.height;
  const middleY = (startY + child.y) / 2;

  return {
    ...branch,
    id: child.id,
    path: `M ${parent.x} ${startY} C ${parent.x} ${middleY}, ${child.x} ${middleY - 14}, ${child.x} ${child.y}`,
    labelX: child.x,
    labelY: child.y - 26
  };
});

/**
 * probability: chance of taking this branch once its parent box is reached.
 * reach: chance of arriving at the child box from the root (product along the path).
 */
export function computeBranchProbabilities(nodeProbs) {
  const branches = {};

  for (const edge of TREE_EDGES) {
    const present = Math.max(0, Math.min(1, nodeProbs[nodesById[edge.from].probKey]));
    const probability = edge.present ? present : 1 - present;
    const parentReach = branches[edge.from]?.reach ?? 1;
    branches[edge.id] = { probability, reach: parentReach * probability };
  }

  return branches;
}

/** Ids of every box between the root and the diagnosis. Pneumonia has two leaves, so both paths are included. */
export function getActiveNodeIds(diagnosisId) {
  const active = new Set();

  for (const leaf of TREE_NODES.filter((node) => node.diagnosisId === diagnosisId)) {
    let currentId = leaf.id;
    while (currentId) {
      active.add(currentId);
      const parentEdge = TREE_EDGES.find((edge) => edge.to === currentId);
      currentId = parentEdge?.from;
    }
  }

  return active;
}
