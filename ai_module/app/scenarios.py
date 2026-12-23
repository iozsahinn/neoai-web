"""Mock sonuçlar. Değerler neoai-frontend/src/utils/lusDecisionTreeEngine.js içindeki PRESET_SCENARIOS ile aynıdır.

Her değer bulgunun "var" olma olasılığıdır ve ağaçta o düğüme gelinmiş olması koşuluna bağlıdır:
bProfile, "sliding var ve A-line yok" durumundaki olasılıktır.
"""

import hashlib

NODES = ("lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
         "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign")

SCENARIOS = tuple(dict(zip(NODES, values)) for values in (
    (0.08, 0.10, 0.20, 0.20, 0.05, 0.05, 0.92, 0.40),  # rds
    (0.96, 0.94, 0.10, 0.10, 0.15, 0.02, 0.05, 0.05),  # normal
    (0.90, 0.08, 0.92, 0.88, 0.10, 0.05, 0.20, 0.15),  # ttn
    (0.02, 0.10, 0.10, 0.10, 0.95, 0.82, 0.05, 0.10),  # ptx
    (0.40, 0.10, 0.85, 0.08, 0.06, 0.05, 0.15, 0.89),  # pneumonia
))


def choose_scenario(study_uid: str) -> dict[str, float]:
    """Aynı muayene hep aynı senaryoyu alır."""
    return SCENARIOS[int(hashlib.sha256(study_uid.encode()).hexdigest(), 16) % len(SCENARIOS)]
