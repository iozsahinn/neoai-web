package com.backend.ai.analysis.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** AI'dan ya da doktordan gelen Kurepa ağacı olasılıklarını denetler. */
final class TreeProbabilities {

    /** Kurepa ağacının düğümleri; frontend'deki lusDecisionTreeEngine.js ile aynı adlar. */
    private static final List<String> TREE_NODES = List.of(
            "lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
            "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign");

    private TreeProbabilities() {
    }

    /** Yalnızca 8 düğümü döner. Eksik değer varsayılanla doldurulmaz; uydurma bir tanıya yol açardı. */
    static Map<String, Double> requireValid(Object value) {
        if (!(value instanceof Map<?, ?> probabilities)) {
            throw new IllegalArgumentException("Probabilities are missing");
        }
        Map<String, Double> valid = new LinkedHashMap<>();
        for (String node : TREE_NODES) {
            // NaN karşılaştırmaları false döndürdüğü için koşul "aralıkta mı" diye sorulur
            if (!(probabilities.get(node) instanceof Number number
                    && number.doubleValue() >= 0 && number.doubleValue() <= 1)) {
                throw new IllegalArgumentException("Invalid probability: " + node);
            }
            valid.put(node, number.doubleValue());
        }
        return valid;
    }
}
