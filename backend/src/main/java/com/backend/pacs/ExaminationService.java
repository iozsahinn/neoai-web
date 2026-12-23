package com.backend.pacs;

import com.backend.pacs.dto.ExaminationDetailDTO;
import com.backend.pacs.dto.ExaminationSummaryDTO;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.regex.Pattern;

/** Muayenelerin kaynağı PACS'tır; videolar muayene açılınca SSD'ye alınır. */
@Service
public class ExaminationService {

    // PACS aramasında * ve ? joker karakterdir; kabul edilirse başka hastalar da listelenir
    private static final Pattern PATIENT_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final PacsGatewayClient gateway;
    private final PacsGatewayProperties properties;

    public ExaminationService(PacsGatewayClient gateway, PacsGatewayProperties properties) {
        this.gateway = gateway;
        this.properties = properties;
    }

    public List<ExaminationSummaryDTO> list(String patientId) {
        return studiesOf(patientId).stream()
                .map(study -> new ExaminationSummaryDTO(study.examinationId(), study.dateTime(), study.regions()))
                .toList();
    }

    public ExaminationDetailDTO open(String patientId, String examinationId) {
        GatewayStudy study = find(patientId, examinationId);
        GatewayPreparedStudy prepared = gateway.prepare(study.studyUid());
        List<ExaminationDetailDTO.Video> videos = prepared.videos().stream()
                .map(video -> new ExaminationDetailDTO.Video(
                        video.region(),
                        examinationId + "-" + video.region(),
                        video.status(),
                        video.isReady() ? properties.publicUrl() + video.videoPath() : null,
                        video.isReady() ? properties.publicUrl() + video.thumbnailPath() : null,
                        video.durationSeconds(),
                        video.sizeBytes()))
                .toList();
        return new ExaminationDetailDTO(examinationId, patientId, study.dateTime(), prepared.expiresAt(), videos);
    }

    /** Videoları hazırlamadan muayenenin PACS'taki kimliğini bulur. */
    public ExaminationReference locate(String patientId, String examinationId) {
        GatewayStudy study = find(patientId, examinationId);
        return new ExaminationReference(study.studyUid(), study.dateTime());
    }

    public AnalysisInput prepareForAnalysis(String patientId, String examinationId) {
        GatewayStudy study = find(patientId, examinationId);
        List<AnalysisInput.Video> videos = gateway.prepare(study.studyUid()).videos().stream()
                .filter(GatewayPreparedStudy.Video::isReady)
                .map(video -> new AnalysisInput.Video(video.region(), properties.aiUrl() + video.videoPath()))
                .toList();
        return new AnalysisInput(study.studyUid(), study.dateTime(), videos);
    }

    private GatewayStudy find(String patientId, String examinationId) {
        return studiesOf(patientId).stream()
                .filter(study -> study.examinationId().equals(examinationId))
                .findFirst()
                .orElseThrow(() -> new ExaminationNotFoundException(examinationId));
    }

    private List<GatewayStudy> studiesOf(String patientId) {
        if (!PATIENT_ID.matcher(patientId).matches()) {
            throw new InvalidPatientIdException();
        }
        return gateway.findStudies(patientId);
    }
}
