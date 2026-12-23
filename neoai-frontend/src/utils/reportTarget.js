// Pulse oximeter and ECG examinations live in mock data, not in PACS
function isLungExamination(examinationId) {
  return !/^E?PO_/.test(examinationId || "");
}

// Decides which examination a report or decision tree page is about.
// Route state is lost on reload; the active workflow is kept in session storage.
export function resolveReportTarget(routeState, workflowContext, report) {
  const isLus = isLungExamination(report?.examinationId);
  const candidates = [routeState, workflowContext, report];
  const target = candidates.find(
    (candidate) =>
      candidate?.patientId && candidate?.examinationId && isLungExamination(candidate.examinationId) === isLus
  );
  return { patientId: target?.patientId, examinationId: target?.examinationId, isLus };
}
