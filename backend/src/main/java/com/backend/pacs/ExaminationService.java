package com.backend.pacs;

import com.backend.pacs.dto.ExaminationDetailDTO;
import com.backend.pacs.dto.ExaminationSummaryDTO;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Muayenelerin kaynağı PACS'tır; videolar muayene açılınca SSD'ye alınır. */
@Service
public class ExaminationService {

    // PACS aramasında * ve ? joker karakterdir; kabul edilirse başka hastalar da listelenir
    private static final Pattern PATIENT_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    // Muayene kimliği adres çubuğunda ve API yolunda kullanılır
    private static final Pattern URL_SAFE_ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");

    private final PacsGatewayClient gateway;
    private final PacsGatewayProperties properties;

    public ExaminationService(PacsGatewayClient gateway, PacsGatewayProperties properties) {
        this.gateway = gateway;
        this.properties = properties;
    }

    public List<ExaminationSummaryDTO> list(String patientId) {
        List<GatewayStudy> studies = studiesOf(patientId);
        return studies.stream()
                .map(study -> new ExaminationSummaryDTO(idOf(study, studies), study.dateTime(), study.regions()))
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
                        video.version(),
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

    /** Hastanın muayene kimlikleri ve PACS'taki karşılıkları, PACS sırasıyla. */
    public Map<String, String> studyUidsByExaminationId(String patientId) {
        List<GatewayStudy> studies = studiesOf(patientId);
        Map<String, String> studyUids = new LinkedHashMap<>();
        studies.forEach(study -> studyUids.put(idOf(study, studies), study.studyUid()));
        return studyUids;
    }

    public AnalysisInput prepareForAnalysis(String patientId, String examinationId) {
        GatewayStudy study = find(patientId, examinationId);
        List<AnalysisInput.Video> videos = gateway.prepare(study.studyUid()).videos().stream()
                .filter(GatewayPreparedStudy.Video::isReady)
                .map(video -> new AnalysisInput.Video(
                        video.region(), properties.aiUrl() + video.videoPath(), video.version()))
                .toList();
        return new AnalysisInput(study.studyUid(), study.dateTime(), videos);
    }

    private GatewayStudy find(String patientId, String examinationId) {
        List<GatewayStudy> studies = studiesOf(patientId);
        return studies.stream()
                .filter(study -> idOf(study, studies).equals(examinationId))
                .findFirst()
                .orElseThrow(() -> new ExaminationNotFoundException(examinationId));
    }

    /**
     * Okunaklı olduğu için accession number kullanılır. Ama PACS onun tekil olduğunu garanti etmez;
     * boşsa ya da hastanın iki kaydında aynıysa yanlış muayene açılmasın diye StudyInstanceUID'ye dönülür.
     */
    private static String idOf(GatewayStudy study, List<GatewayStudy> studies) {
        String accession = study.examinationId();
        boolean isUnique = studies.stream().filter(other -> accession.equals(other.examinationId())).count() == 1;
        return isUnique && URL_SAFE_ID.matcher(accession).matches() ? accession : study.studyUid();
    }

    private List<GatewayStudy> studiesOf(String patientId) {
        if (!PATIENT_ID.matcher(patientId).matches()) {
            throw new InvalidPatientIdException();
        }
        return gateway.findStudies(patientId);
    }
}
