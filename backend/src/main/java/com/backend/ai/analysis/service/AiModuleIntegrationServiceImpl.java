package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.dto.AiAnalysisResultDTO;
import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import com.backend.pacs.AnalysisInput;
import com.backend.pacs.ExaminationService;
import jakarta.persistence.EntityNotFoundException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
public class AiModuleIntegrationServiceImpl implements AiModuleIntegrationService {

    /** Kurepa ağacının düğümleri; frontend'deki lusDecisionTreeEngine.js ile aynı adlar. */
    private static final List<String> TREE_NODES = List.of(
            "lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
            "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign");

    private final UsAiAnalysisRepository analysisRepository;
    private final ExaminationService examinationService;
    private final AiModuleClient aiModuleClient;

    public AiModuleIntegrationServiceImpl(UsAiAnalysisRepository analysisRepository,
                                          ExaminationService examinationService,
                                          AiModuleClient aiModuleClient) {
        this.analysisRepository = analysisRepository;
        this.examinationService = examinationService;
        this.aiModuleClient = aiModuleClient;
    }

    @Override
    public void run(UUID analysisUuid, String patientId, String examinationId) {
        try {
            update(analysisUuid, AnalysisStatus.PROCESSING, null);
            // Linkler burada alınır ki sırada beklerken süreleri dolmasın
            AnalysisInput input = examinationService.prepareForAnalysis(patientId, examinationId);
            if (input.videos().isEmpty()) {
                throw new IllegalStateException("No playable video");
            }
            Map<String, Object> result = aiModuleClient.analyze(analysisUuid, input);
            requireValidProbabilities(result);
            // Oynatılamayan bölgeler gönderilmez; raporda hangilerinin görülmediği yazılabilsin
            Map<String, Object> stored = new HashMap<>(result);
            stored.put("analyzedRegions", input.videos().stream().map(AnalysisInput.Video::region).toList());
            // PACS'taki video sonradan değişirse sonucun eski videoya ait olduğu anlaşılsın
            stored.put("clipVersions", input.videos().stream()
                    .collect(Collectors.toMap(AnalysisInput.Video::region, AnalysisInput.Video::version)));
            update(analysisUuid, AnalysisStatus.COMPLETED, stored);
        } catch (RuntimeException e) {
            // Hata metni imzalı video linki içerebilir, bu yüzden yalnızca türü yazılır
            log.warn("Analysis {} failed: {}", analysisUuid, e.getClass().getSimpleName());
            update(analysisUuid, AnalysisStatus.FAILED, null);
        }
    }

    @Override
    public AiAnalysisResultDTO getAnalysis(UUID analysisUuid) {
        UsAiAnalysis entity = find(analysisUuid);

        AiAnalysisResultDTO dto = new AiAnalysisResultDTO();
        dto.setAnalysisUuid(entity.getAnalysisUuid());
        dto.setStatus(entity.getStatus());
        if (entity.getStatus() == AnalysisStatus.COMPLETED) {
            dto.setResultData(entity.getResultData());
        }
        return dto;
    }

    private void update(UUID analysisUuid, AnalysisStatus status, Map<String, Object> resultData) {
        UsAiAnalysis analysis = find(analysisUuid);
        analysis.setStatus(status);
        analysis.setResultData(resultData);
        analysisRepository.save(analysis);
    }

    private UsAiAnalysis find(UUID analysisUuid) {
        return analysisRepository.findById(analysisUuid)
                .orElseThrow(() -> new EntityNotFoundException("Analysis not found: " + analysisUuid));
    }

    /** Eksik değer varsayılanla doldurulmaz; uydurma bir tanıya yol açardı. */
    private static void requireValidProbabilities(Map<String, Object> result) {
        if (result == null || !(result.get("nodeProbabilities") instanceof Map<?, ?> probabilities)) {
            throw new IllegalStateException("AI response has no probabilities");
        }
        for (String node : TREE_NODES) {
            // NaN karşılaştırmaları false döndürdüğü için koşul "aralıkta mı" diye sorulur
            if (!(probabilities.get(node) instanceof Number value
                    && value.doubleValue() >= 0 && value.doubleValue() <= 1)) {
                throw new IllegalStateException("AI response has an invalid probability: " + node);
            }
        }
    }
}
