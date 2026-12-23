import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import {
  Box,
  Button,
  IconButton,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  
  Collapse
} from "@mui/material";
import { ExaminationGate } from "../components/ExaminationGate";
import { describeExaminationError, fetchExaminations } from "../services/examinationApi";
import { fetchLatestAnalyses } from "../services/analysisApi";
import { findPatientById } from "../services/mockApi";
import { describeResultCell } from "../utils/analysisResult";
import { resetExaminationWorkflowSession } from "../utils/resetExaminationWorkflowSession";
import { getActiveWorkflowContext, resetWorkflowAfterStep, setActiveWorkflowContext } from "../utils/workflowState";
import { logSimpleAction, ActionTypes, completeAction } from "../services/actionLogger";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";

const QUERY_PAGE_STATE_KEY = "neoai-query-page-state";

function parseExamDate(value) {
  return new Date(value.replace(" ", "T"));
}

function padDatePart(value) {
  return String(value).padStart(2, "0");
}

function formatDatePart(date) {
  return `${padDatePart(date.getDate())}-${padDatePart(date.getMonth() + 1)}-${date.getFullYear()}`;
}

function formatExamDate(value) {
  const parsedDate = parseExamDate(value);

  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  const [, timePart] = value.split(" ");

  return timePart ? `${formatDatePart(parsedDate)} ${timePart}` : formatDatePart(parsedDate);
}

function parseDisplayDate(value) {
  const normalizedValue = value.trim();

  if (!normalizedValue) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedValue)) {
    const parsedDate = new Date(`${normalizedValue}T00:00:00`);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
  }

  const match = normalizedValue.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);

  if (!match) {
    return null;
  }

  const [, day, month, year] = match;
  const parsedDate = new Date(`${year}-${padDatePart(month)}-${padDatePart(day)}T00:00:00`);

  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function normalizeDisplayDate(value) {
  const parsedDate = parseDisplayDate(value);

  return parsedDate ? formatDatePart(parsedDate) : value;
}

function formatInputDateValue(date) {
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
}

function normalizeInputDateValue(value) {
  const parsedDate = parseDisplayDate(value);

  return parsedDate ? formatInputDateValue(parsedDate) : "";
}

function getEndOfDay(date) {
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay;
}

function getInitialPageState() {
  const rawValue = window.sessionStorage.getItem(QUERY_PAGE_STATE_KEY);

  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue);
  } catch {
    window.sessionStorage.removeItem(QUERY_PAGE_STATE_KEY);
    return null;
  }
}

// Examinations come from PACS; names are still mock data, so unknown patients show their id
async function loadPatient(patientId) {
  const examinations = await fetchExaminations(patientId);

  if (examinations.length === 0) {
    return null;
  }

  const knownPatient = findPatientById(patientId);
  return { id: knownPatient?.id || patientId, name: knownPatient?.name, examinations };
}

const LOADING_RESULTS = { status: "loading", byExamination: new Map() };
// A lung report: the active one may belong to a pulse oximeter or ECG examination
const LUNG_REPORT_ID = "REP-2001";

function ResultCell({ examinationId, status, result, onOpen }) {
  const { kind, summary } = describeResultCell({ status, result });
  if (kind === "none") {
    return (
      <button type="button" className="result-link is-empty" disabled>
        No result
      </button>
    );
  }
  // Not red: the examination may well have a result
  if (kind !== "result") {
    return { loading: "…", error: "Could not load" }[kind];
  }
  // The doctor's result comes first: it is the one that counts in the end
  const rows = [
    { source: "Doctor", top: summary.doctor },
    { source: "AI", top: summary.ai }
  ].filter(({ top }) => top);

  return (
    <button type="button" className="result-link" onClick={onOpen} title="Open decision tree">
      <span className="result-link-rows">
        {rows.map(({ source, top }) => (
          <span key={source} className="result-link-row">
            <span className="result-link-source">{source}</span>{" "}
            <span className="result-link-diagnosis">{top.diagnosis}</span>{" "}
            <span className="result-link-probability">{top.probability}</span>{" "}
          </span>
        ))}
      </span>
      <ChevronRightRoundedIcon className="result-link-arrow" fontSize="small" aria-hidden="true" />
      <span className="result-link-hint">, open result of {examinationId}</span>
    </button>
  );
}

export function PatientQueryWorkflowPage() {
  const navigate = useNavigate();
  const savedPageState = getInitialPageState();
  const [query, setQuery] = useState(savedPageState?.query || "PT-1001");
  const [patient, setPatient] = useState(null);
  const [results, setResults] = useState(LOADING_RESULTS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const latestSearchRef = useRef(0);
  const [expandedExaminationId, setExpandedExaminationId] = useState(savedPageState?.expandedExaminationId || "");
  const [resultSize, setResultSize] = useState(savedPageState?.resultSize || 10);
  const [currentPage, setCurrentPage] = useState(savedPageState?.currentPage || 1);
  const [examinationSearch, setExaminationSearch] = useState(savedPageState?.examinationSearch || "");
  const [sortConfig, setSortConfig] = useState(savedPageState?.sortConfig || { key: "date", direction: "desc" });
  const [dateRange, setDateRange] = useState(() => ({
    start: normalizeInputDateValue(savedPageState?.dateRange?.start || ""),
    end: normalizeInputDateValue(savedPageState?.dateRange?.end || "")
  }));

  window.sessionStorage.setItem(
    QUERY_PAGE_STATE_KEY,
    JSON.stringify({
      query,
      expandedExaminationId,
      resultSize,
      currentPage,
      examinationSearch,
      sortConfig,
      dateRange
    })
  );

  // Resolves to true when the patient was found, or null when a newer search replaced this one
  async function searchPatient(patientId) {
    latestSearchRef.current += 1;
    const searchId = latestSearchRef.current;
    setIsLoading(true);
    setLoadError("");

    let found = null;
    let errorMessage = "";
    try {
      found = await loadPatient(patientId);
    } catch (error) {
      errorMessage = describeExaminationError(error);
    }

    if (searchId !== latestSearchRef.current) {
      return null;
    }

    setPatient(found);
    setLoadError(errorMessage);
    setIsLoading(false);
    if (found) {
      loadResults(patientId, searchId);
    }
    return Boolean(found);
  }

  // The list does not wait for the saved results
  async function loadResults(patientId, searchId) {
    setResults(LOADING_RESULTS);
    let loaded;
    try {
      loaded = { status: "ready", byExamination: await fetchLatestAnalyses(patientId) };
    } catch {
      loaded = { status: "error", byExamination: new Map() };
    }
    if (searchId === latestSearchRef.current) {
      setResults(loaded);
    }
  }

  function handleOpenResult(patientId, examinationId) {
    const { analysisId } = results.byExamination.get(examinationId);
    setActiveWorkflowContext({ patientId, examinationId, analysisId });
    navigate(`/decision-tree/${LUNG_REPORT_ID}`, { state: { patientId, examinationId } });
  }

  useEffect(() => {
    searchPatient(query.trim());
    return () => {
      latestSearchRef.current += 1;
    };
    // Runs once: shows the last searched patient when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    const patientId = query.trim();

    if (!patientId) {
      return;
    }

    setExpandedExaminationId("");
    setCurrentPage(1);
    
    const actionLog = logSimpleAction(
      `Patient Query: ${query}`,
      ActionTypes.PATIENT_QUERY,
      `Searching for patient with ID ${query}`,
      { patientId: query }
    );
    
    const isFound = await searchPatient(patientId);

    if (isFound === false) {
      completeAction(actionLog.id, "FAILED");
    } else {
      completeAction(actionLog.id, "SUCCEEDED");
    }
  }

  const filteredExaminations = useMemo(() => {
    if (!patient) {
      return [];
    }

    const normalizedSearch = examinationSearch.trim().toLowerCase();
    const startDate = parseDisplayDate(dateRange.start);
    const endDate = parseDisplayDate(dateRange.end);
    const inclusiveEndDate = endDate ? getEndOfDay(endDate) : null;

    return [...patient.examinations]
      .filter((examination) => examination.id.toLowerCase().includes(normalizedSearch))
      .filter((examination) => {
        const examDate = parseExamDate(examination.date);

        if (startDate && examDate < startDate) {
          return false;
        }

        if (inclusiveEndDate && examDate > inclusiveEndDate) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        let comparison = 0;

        if (sortConfig.key === "id") {
          comparison = left.id.localeCompare(right.id);
        } else if (sortConfig.key === "date") {
          // Undated examinations count as the oldest
          comparison = (parseExamDate(left.date).getTime() || 0) - (parseExamDate(right.date).getTime() || 0);
        } else if (sortConfig.key === "videos") {
          comparison = left.videoCount - right.videoCount;
        }

        return sortConfig.direction === "asc" ? comparison : -comparison;
      });
  }, [patient, examinationSearch, sortConfig, dateRange]);

  const totalResults = filteredExaminations.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / resultSize));
  const activePage = Math.min(currentPage, totalPages);
  const paginatedExaminations = filteredExaminations.slice((activePage - 1) * resultSize, activePage * resultSize);
  const showingStart = totalResults > 0 ? (activePage - 1) * resultSize + 1 : 0;
  const showingEnd = Math.min(activePage * resultSize, totalResults);

  function handleSort(columnKey) {
    setCurrentPage(1);
    setSortConfig((current) => {
      if (current.key === columnKey) {
        return {
          key: columnKey,
          direction: current.direction === "asc" ? "desc" : "asc"
        };
      }

      return {
        key: columnKey,
        direction: "asc"
      };
    });
  }

  function handleDateRangeChange(field, value) {
    setCurrentPage(1);
    setDateRange((current) => ({ ...current, [field]: value }));
  }

  function handleContinue(patientId, examinationId) {
    const actionLog = logSimpleAction(
      `Open Examination: ${examinationId}`,
      "EXAMINATION_OPENED",
      `Opening examination ${examinationId} for patient ${patientId}`,
      { patientId, examinationId }
    );
    
    try {
      const activeWorkflowContext = getActiveWorkflowContext();
      const isSameExamination =
        activeWorkflowContext?.patientId === patientId && activeWorkflowContext?.examinationId === examinationId;

      if (isSameExamination) {
        setActiveWorkflowContext({ patientId, examinationId, reportId: activeWorkflowContext.reportId });
        completeAction(actionLog.id, "SUCCEEDED");
        return;
      }

      resetExaminationWorkflowSession(patientId, examinationId);
      setActiveWorkflowContext({ patientId, examinationId });
      resetWorkflowAfterStep(patientId, examinationId, 1);
      completeAction(actionLog.id, "SUCCEEDED");
    } catch (error) {
      completeAction(actionLog.id, "FAILED");
    }
  }

  function getSortIndicator(columnKey) {
    if (sortConfig.key !== columnKey) {
      return "|";
    }

    return sortConfig.direction === "asc" ? "^" : "v";
  }

  return (
    <Stack spacing={3}>
      <Paper
        sx={{
          p: 3.5,
          borderRadius: 1,
          border: "1px solid rgba(148, 197, 255, 0.12)",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.2)"
        }}
      >
        <Stack spacing={2.5}>
          <Box>
            <Typography
              variant="overline"
              sx={{ color: "text.secondary", letterSpacing: "0.14em", fontWeight: 700 }}
            >
              Patient lookup
            </Typography>
            <Typography variant="h4">Search patient records</Typography>
          </Box>

          <Box
            component="form"
            onSubmit={handleSubmit}
            sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) auto" }, gap: 1.75 }}
          >
            <TextField
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Enter patient id"
              fullWidth
            />
            <Button type="submit" variant="contained" startIcon={<SearchRoundedIcon />} sx={{ minHeight: 56, px: 3 }}>
              Search
            </Button>
          </Box>
        </Stack>
      </Paper>

      {patient && !isLoading ? (
        <Paper
          sx={{
            p: 3.5,
            borderRadius: 1,
            border: "1px solid rgba(148, 197, 255, 0.12)",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.2)"
          }}
        >
          <Stack spacing={2.5}>
            <Box>
              <Typography
                variant="overline"
                sx={{ color: "text.secondary", letterSpacing: "0.14em", fontWeight: 700 }}
              >
                Patient data
              </Typography>
              <Typography variant="h4">
                {patient.name ? `${patient.name} - ${patient.id}` : patient.id}
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", lg: "180px minmax(0, 1fr) minmax(320px, 420px)" },
                gap: 2
              }}
            >
              <FormControl fullWidth>
                <InputLabel id="results-per-page-label">Show results</InputLabel>
                <Select
                  labelId="results-per-page-label"
                  label="Show results"
                  value={resultSize}
                  sx={{
                    color: "text.primary",
                    "& .MuiSelect-icon": {
                      color: "text.primary"
                    }
                  }}
                  onChange={(event) => {
                    setResultSize(Number(event.target.value));
                    setCurrentPage(1);
                  }}
                  MenuProps={{
                    PaperProps: {
                      sx: {
                        bgcolor: "background.paper",
                        color: "text.primary",
                        border: "1px solid rgba(47, 200, 216, 0.22)",
                        boxShadow: "0 18px 40px rgba(0, 0, 0, 0.32)",
                        "& .MuiMenuItem-root": {
                          color: "text.primary",
                          "&:hover": {
                            bgcolor: "rgba(88, 166, 255, 0.14)"
                          },
                          "&.Mui-selected": {
                            bgcolor: "rgba(47, 200, 216, 0.18)",
                            color: "text.primary"
                          },
                          "&.Mui-selected:hover": {
                            bgcolor: "rgba(47, 200, 216, 0.26)"
                          }
                        }
                      }
                    }
                  }}
                >
                  <MenuItem value={10}>10</MenuItem>
                  <MenuItem value={20}>20</MenuItem>
                  <MenuItem value={30}>30</MenuItem>
                  <MenuItem value={40}>40</MenuItem>
                  <MenuItem value={50}>50</MenuItem>
                </Select>
              </FormControl>

              <TextField
                label="Search by examination id"
                value={examinationSearch}
                onChange={(event) => {
                  setExaminationSearch(event.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search examination id"
                fullWidth
              />

              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 1.5 }}>
                <TextField
                  label="Start date"
                  value={dateRange.start}
                  onChange={(event) => handleDateRangeChange("start", event.target.value)}
                  type="date"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: dateRange.end || undefined, lang: "en-GB" }}
                  fullWidth
                />
                <TextField
                  label="End date"
                  value={dateRange.end}
                  onChange={(event) => handleDateRangeChange("end", event.target.value)}
                  type="date"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: dateRange.start || undefined, lang: "en-GB" }}
                  fullWidth
                />
              </Box>
            </Box>

            <TableContainer component={Box} sx={{ overflowX: "auto" }}>
              <Table>
                <TableHead>
                  <TableRow >
                    <TableCell padding="none" size="small"></TableCell>
                    <TableCell>
                      <Button color="inherit" onClick={() => handleSort("id")} sx={{ px: 0, fontWeight: 700 }}>
                        Examination id
                        <Box component="span" sx={{ ml: 0.75, color: "primary.main" }}>
                          {getSortIndicator("id")}
                        </Box>
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Button color="inherit" onClick={() => handleSort("date")} sx={{ px: 0, fontWeight: 700 }}>
                        Date
                        <Box component="span" sx={{ ml: 0.75, color: "primary.main" }}>
                          {getSortIndicator("date")}
                        </Box>
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Button color="inherit" onClick={() => handleSort("videos")} sx={{ px: 0, fontWeight: 700 }}>
                        Videos
                        <Box component="span" sx={{ ml: 0.75, color: "primary.main" }}>
                          {getSortIndicator("videos")}
                        </Box>
                      </Button>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Result</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedExaminations.map((examination) => {
                    const isExpanded = expandedExaminationId === examination.id;

                    return (
                      <Fragment key={examination.id}>
                        <TableRow 
                          hover  
                          sx={{ '& > *': { borderBottom: 'unset' } }}
                        >
                          <TableCell  padding="none" 
                              sx={{ 
                                width: "1%",          // shrink column width to fit content
                                whiteSpace: "nowrap"  // prevent wrapping
                              }}
                          >
                            <IconButton
                              aria-label="expand row"
                              size="small"
                              onClick={() =>
                                  setExpandedExaminationId((current) =>
                                    current === examination.id ? "" : examination.id
                                  )
                                }
                            >
                              {isExpanded ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
                            </IconButton>
                          </TableCell>
                          <TableCell>{examination.id}</TableCell>
                          <TableCell>{formatExamDate(examination.date)}</TableCell>
                          <TableCell>{examination.videoCount}
                          </TableCell>
                          <TableCell>
                            <ResultCell
                              examinationId={examination.id}
                              status={results.status}
                              result={results.byExamination.get(examination.id)}
                              onOpen={() => handleOpenResult(patient.id, examination.id)}
                            />
                          </TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell colSpan={5} style={{ paddingBottom: 0, paddingTop: 0 }}>
                            <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                              <Box sx={{ margin: 1 }}>
                                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                                  <Typography fontWeight={700}>Videos</Typography>
                                   <Button
                                     component={Link}
                                     to={`/selection/${patient.id}/${examination.id}`}
                                     onClick={() => handleContinue(patient.id, examination.id)}
                                     variant="contained"
                                   >
                                    Continue
                                  </Button>
                                </Box>

                                <ExaminationGate patientId={patient.id} examinationId={examination.id} alwaysFresh>
                                  {({ examination: opened }) => (
                                <TableContainer component={Box} sx={{ overflowX: "auto" }}>
                                  <Table size="small">
                                    <TableHead>
                                      <TableRow>
                                        <TableCell>Thumbnail</TableCell>
                                        <TableCell>Video Name</TableCell>
                                        <TableCell>Region</TableCell>
                                        <TableCell>Duration</TableCell>
                                        <TableCell>Description</TableCell>
                                      </TableRow>
                                    </TableHead>
                                    <TableBody>
                                      {opened.videos.map((video) => (
                                        <TableRow key={video.name}>
                                          <TableCell>
                                            <Box
                                              component="img"
                                              alt={`${video.name} thumbnail`}
                                              src={video.thumbnail}
                                              sx={{
                                                width: 72,
                                                height: 72,
                                                borderRadius: 1,
                                                objectFit: "cover",
                                                border: "1px solid rgba(148, 197, 255, 0.12)"
                                              }}
                                            />
                                          </TableCell>
                                          <TableCell>{video.name}</TableCell>
                                          <TableCell>{video.region.toUpperCase()}</TableCell>
                                          <TableCell>{video.duration}</TableCell>
                                          <TableCell>{video.comment}</TableCell>
                                        </TableRow>
                                      ))}
                                      {opened.unsupportedRegions.map((region) => (
                                        <TableRow key={region}>
                                          <TableCell />
                                          <TableCell>Unsupported format</TableCell>
                                          <TableCell>{region.toUpperCase()}</TableCell>
                                          <TableCell>-</TableCell>
                                          <TableCell>-</TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                </TableContainer>
                                  )}
                                </ExaminationGate>
                              </Box>
                            </Collapse>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
              <Typography color="text.secondary">
                Showing {showingStart}-{showingEnd} of {totalResults}
              </Typography>

              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ ml: "auto" }}>
                <Button
                  variant="outlined"
                  disabled={activePage === 1}
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                >
                  Previous
                </Button>
                <Typography color="text.secondary">
                  Page {activePage} / {totalPages}
                </Typography>
                <Button
                  variant="outlined"
                  disabled={activePage === totalPages}
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                >
                  Next
                </Button>
              </Stack>
            </Box>
          </Stack>
        </Paper>
      ) : (
        <Paper
          sx={{
            p: 3.5,
            borderRadius: 1,
            border: "1px solid rgba(148, 197, 255, 0.12)",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.2)"
          }}
        >
          {isLoading ? (
            <Typography role="status">Loading examinations from PACS…</Typography>
          ) : loadError ? (
            <Box role="alert">
              <Typography variant="h4" gutterBottom>
                {loadError}
              </Typography>
              <Button variant="outlined" onClick={() => searchPatient(query.trim())}>
                Try again
              </Button>
            </Box>
          ) : (
            <Box role="alert">
              <Typography variant="h4" gutterBottom>
                No patient was found for this ID.
              </Typography>
              <Typography color="text.secondary">
                Use the sample ids `PT-1001` or `PT-1002` to explore the workflow.
              </Typography>
            </Box>
          )}
        </Paper>
      )}
    </Stack>
  );
}
