package com.backend.ai.analysis.service;

import com.backend.ai.analysis.model.entity.AnalysisStatus;
import com.backend.ai.analysis.model.entity.UsAiAnalysis;
import com.backend.ai.analysis.repository.UsAiAnalysisRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Backend kapanınca yarım kalan analizleri açılışta FAILED yapar, yoksa ekran sonucu sonsuza dek bekler.
 * İstek kabul edilmeden önce çalışır. Aynı anda tek backend çalıştığını varsayar.
 */
@Component
public class InterruptedAnalysisCleaner {

    private final UsAiAnalysisRepository analysisRepository;

    public InterruptedAnalysisCleaner(UsAiAnalysisRepository analysisRepository) {
        this.analysisRepository = analysisRepository;
    }

    @PostConstruct
    public void failUnfinished() {
        List<UsAiAnalysis> unfinished = analysisRepository.findByStatusIn(
                List.of(AnalysisStatus.PENDING, AnalysisStatus.PROCESSING));
        unfinished.forEach(analysis -> analysis.setStatus(AnalysisStatus.FAILED));
        analysisRepository.saveAll(unfinished);
    }
}
