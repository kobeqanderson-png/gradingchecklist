let rubric;
let latestResultText = "";
let latestVars = null;
let latestCiteResult = null;
let latestRubricResult = null;
const STORAGE_KEYS = {
  rubric: "grader.rubric",
  label: "grader.label",
  ui: "grader.ui"
};

const els = {};

const sampleSubmission = `Participants
Forty undergraduate students were recruited from introductory psychology courses and received course credit. Participants included 20 women and 20 men between 18 and 24 years old. Participants reported normal or corrected-to-normal vision and no history of neurological disorder. The Towson University Institutional Review Board approved all aspects of the research prior to the start of the experiment.

Materials
Participants completed the NeuroInvestigations Virtual Navigation task on a Dell computer with a 30 cm by 53 cm monitor. The virtual environment contained a circular pool, distal cues on the room walls, and a hidden platform. Participants used the keyboard arrow keys to move through the environment.

Procedure
Participants were tested individually. After informed consent, the experimenter read instructions explaining that participants should find the hidden platform as quickly as possible. Each trial began with the participant facing the wall at one of four start points. Participants had 60 s to find the platform and remained on it for 10 s after reaching it. Escape latency was the primary dependent variable. Training consisted of four trials per block followed by a probe test with no platform.

References

Morris, R. G. (1984). Developments of a water-maze procedure for studying spatial learning in the rat. Journal of Neuroscience Methods, 11(1), 47–60.

Vorhees, C. V., & Williams, M. T. (2006). Morris water maze: Procedures for assessing spatial and related forms of learning and memory. Nature Protocols, 1(2), 848–858. https://doi.org/10.1038/nprot.2006.116

Astur, R. S., Ortiz, M. L., & Sutherland, R. J. (1998). A characterization of performance by men and women in a virtual Morris water task. Behavioural Brain Research, 93(1–2), 185–190.`;

document.addEventListener("DOMContentLoaded", async () => {
  cacheElements();
  bindEvents();
  await loadRubric();
  updateWordCount();
  checkServer();
  await loadInitialFileFromQuery();
  if (window.lucide) window.lucide.createIcons();
});

function cacheElements() {
  for (const id of [
    "serverStatus",
    "fileInput",
    "sampleButton",
    "clearButton",
    "studentText",
    "wordCount",
    "fileStatus",
    "formattedPreview",
    "formattedPreviewBody",
    "studyType",
    "strictness",
    "model",
      "appLabel",
      "appLabelInput",
      "largeTextToggle",
      "highContrastToggle",
      "rubricInput",
      "resetRubricButton",
      "rubricStatus",
      "rubricPreview",
      "rubricSummary",
      "rubricIssues",
    "checklistButton",
    "citationButton",
    "rubricList",
    "scoreLine",
    "resultBody",
    "variablesBody",
    "citationBody",
    "reportBody",
    "copyButton",
    "exportButton",
    "printButton",
    "serverStatus"
  ]) {
    els[id] = document.getElementById(id);
  }
}

function bindEvents() {
  els.studentText.addEventListener("input", updateWordCount);
  els.fileInput.addEventListener("change", handleFile);
    els.appLabelInput.addEventListener("input", handleLabelChange);
    els.largeTextToggle.addEventListener("change", handleUiToggle);
    els.highContrastToggle.addEventListener("change", handleUiToggle);
    els.rubricInput.addEventListener("change", handleRubricFile);
    els.resetRubricButton.addEventListener("click", resetRubric);
    loadUiSettings();
    loadAppLabel();
  els.sampleButton.addEventListener("click", () => {
    els.studentText.value = sampleSubmission;
    els.fileStatus.textContent = "Sample loaded";
    hideFormattedPreview();
    updateWordCount();
  });
  els.clearButton.addEventListener("click", clearAll);
  els.checklistButton.addEventListener("click", runChecklist);
  els.citationButton.addEventListener("click", runCitationAudit);
  els.copyButton.addEventListener("click", copyResults);
  els.exportButton.addEventListener("click", exportReport);
  els.printButton.addEventListener("click", () => window.print());

  // Tab switching
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
}

// ── Tab switching ──────────────────────────────────────────────
function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === name);
    b.setAttribute("aria-selected", b.dataset.tab === name ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach(p => {
    p.classList.toggle("active", p.dataset.panel === name);
  });
}

// ── Rubric loading ─────────────────────────────────────────────
async function loadRubric() {
  const stored = localStorage.getItem(STORAGE_KEYS.rubric);
  if (stored) {
    const parsed = parseRubric(stored);
    if (parsed) {
      setRubric(parsed, false);
      return;
    }
  }
  await loadDefaultRubric();
}

async function loadDefaultRubric() {
  const res = await fetch("method-rubric.json");
  const data = await res.json();
  setRubric(data, true);
}

function setRubric(data, isDefault) {
  rubric = normalizeRubric(data);
  renderRubric();
  renderRubricPreview();
  const count = rubric?.criteria?.length || 0;
  if (isDefault) {
    localStorage.removeItem(STORAGE_KEYS.rubric);
    els.rubricStatus.textContent = `Using default rubric. ${count} criteria.`;
  } else {
    localStorage.setItem(STORAGE_KEYS.rubric, JSON.stringify(data));
    const title = data.title || "Custom rubric";
    els.rubricStatus.textContent = `Using ${title}. ${count} criteria.`;
  }
}

function normalizeRubric(data) {
  if (!data || !Array.isArray(data.criteria)) return data;
  const normalized = { ...data };
  normalized.criteria = data.criteria.map((item, index) => {
    const label = String(item.label || item.id || `Criterion ${index + 1}`).trim();
    const keywords = Array.isArray(item.keywords) ? item.keywords.filter(Boolean) : [];
    const appliesRaw = String(item.appliesTo || "both").toLowerCase();
    const appliesTo = ["human", "rodent", "both"].includes(appliesRaw) ? appliesRaw : "both";
    return {
      ...item,
      label,
      keywords,
      appliesTo
    };
  });
  if (!Number.isFinite(normalized.totalPoints)) {
    const sum = normalized.criteria.reduce((total, item) => total + (Number(item.points) || 0), 0);
    if (sum) normalized.totalPoints = sum;
  }
  return normalized;
}

function parseRubric(text) {
  try {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.criteria)) return null;
    return data;
  } catch {
    return null;
  }
}

function handleRubricFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".docx")) {
    showError("Rubric upload must be a .docx file.");
    event.target.value = "";
    return;
  }
  extractDocxDocument(file).then(doc => {
    const parsed = parseRubricDocx(doc.text, file.name);
    if (!parsed) {
      showError("Could not parse rubric. Use a .docx with headings like 'Criterion (10 pts)' and a 'Keywords:' line.");
      return;
    }
    setRubric(parsed, false);
  }).catch(() => {
    showError("Could not read rubric file.");
  });
  event.target.value = "";
}

function resetRubric() {
  loadDefaultRubric();
}

function parseRubricDocx(text, fileName) {
  const blocks = String(text || "").split(/\n{2,}/).map(block => block.trim()).filter(Boolean);
  const criteria = [];

  for (const block of blocks) {
    const lines = block.split("\n").map(line => line.trim()).filter(Boolean);
    if (!lines.length) continue;

    let labelLine = lines[0];
    let label = labelLine;
    let points = null;

    const labelMatch = labelLine.match(/^(.+?)\s*\((\d+)\s*pts?\)$/i);
    if (labelMatch) {
      label = labelMatch[1].trim();
      points = Number(labelMatch[2]);
    } else {
      const ptsMatch = labelLine.match(/^(.*?)(?:\s*[-\u2013\u2014]\s*)?(\d+)\s*pts?$/i);
      if (ptsMatch) {
        label = ptsMatch[1].trim() || labelLine;
        points = Number(ptsMatch[2]);
      }
    }

    let appliesTo = "both";
    let keywords = [];
    let keywordsAuto = false;
    const descriptionParts = [];

    for (const line of lines.slice(1)) {
      if (/^applies\s+to\s*:/i.test(line)) {
        const value = line.split(":").slice(1).join(":").trim().toLowerCase();
        if (value.includes("human")) appliesTo = "human";
        if (value.includes("rodent")) appliesTo = "rodent";
        if (value.includes("both")) appliesTo = "both";
        continue;
      }
      if (/^keywords?\s*:/i.test(line)) {
        const list = line.split(":").slice(1).join(":");
        keywords = list.split(/[;,]/).map(k => k.trim()).filter(Boolean);
        continue;
      }
      if (/^checks?\s*:/i.test(line)) {
        const list = line.split(":").slice(1).join(":").trim();
        if (list) descriptionParts.push(list);
        continue;
      }
      descriptionParts.push(line);
    }

    if (!keywords.length) {
      const fallback = `${label} ${descriptionParts.join(" ")}`;
      keywords = extractKeywords(fallback, 12);
      keywordsAuto = true;
    }

    criteria.push({
      id: slugify(label),
      label,
      points: Number.isFinite(points) ? points : 10,
      appliesTo,
      description: descriptionParts.join(" ") || "",
      keywords,
      keywordsAuto
    });
  }

  if (!criteria.length) return null;

  return {
    course: "",
    title: (fileName || "Custom rubric").replace(/\.docx$/i, ""),
    totalPoints: criteria.reduce((sum, item) => sum + (Number(item.points) || 0), 0) || 100,
    criteria
  };
}

function extractKeywords(text, max = 12) {
  const stop = new Set([
    "the","and","for","with","that","this","from","into","over","under","between","within",
    "were","was","are","is","be","been","being","of","to","in","on","at","by","as","or",
    "an","a","it","its","their","they","them","we","our","you","your","about","section",
    "methods","method","participants","subjects","materials","procedure","results","study","design"
  ]);
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(word => word.length > 3 && !stop.has(word));
  const unique = [];
  for (const word of words) {
    if (!unique.includes(word)) unique.push(word);
    if (unique.length >= max) break;
  }
  return unique;
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "criterion";
}

function loadAppLabel() {
  const saved = localStorage.getItem(STORAGE_KEYS.label);
  const label = saved || "Methods Checklist";
  els.appLabel.textContent = label;
  els.appLabelInput.value = label;
}

function handleLabelChange() {
  const label = els.appLabelInput.value.trim() || "Methods Checklist";
  els.appLabel.textContent = label;
  localStorage.setItem(STORAGE_KEYS.label, label);
}

function loadUiSettings() {
  const saved = localStorage.getItem(STORAGE_KEYS.ui);
  const settings = saved ? JSON.parse(saved) : { largeText: false, highContrast: false };
  els.largeTextToggle.checked = !!settings.largeText;
  els.highContrastToggle.checked = !!settings.highContrast;
  applyUiSettings(settings);
}

function handleUiToggle() {
  const settings = {
    largeText: els.largeTextToggle.checked,
    highContrast: els.highContrastToggle.checked
  };
  localStorage.setItem(STORAGE_KEYS.ui, JSON.stringify(settings));
  applyUiSettings(settings);
}

function applyUiSettings(settings) {
  document.body.classList.toggle("large-text", !!settings.largeText);
  document.body.classList.toggle("high-contrast", !!settings.highContrast);
}

function renderRubric() {
  if (!rubric || !Array.isArray(rubric.criteria)) {
    els.rubricList.innerHTML = "";
    return;
  }
  els.rubricList.innerHTML = rubric.criteria.map(item => {
    const keywords = Array.isArray(item.keywords) ? item.keywords.filter(Boolean) : [];
    const hasKeywords = keywords.length > 0;
    const status = hasKeywords ? (item.keywordsAuto ? "Auto keywords" : "OK") : "Needs keywords";
    const statusClass = hasKeywords && !item.keywordsAuto ? "ok" : "warn";
    const description = item.description ? ` - ${item.description}` : "";
    const keywordText = hasKeywords ? `Keywords: ${keywords.join(", ")}` : "Keywords: none";
    return `
      <div class="rubric-item">
        <div class="rubric-item-head">
          <strong>${escapeHtml(item.label)}</strong>
          <span class="rubric-status ${statusClass}">${escapeHtml(status)}</span>
        </div>
        <span>${escapeHtml(item.appliesTo)}${escapeHtml(description)}</span>
        <span class="rubric-meta">${escapeHtml(keywordText)}</span>
      </div>
    `;
  }).join("");
}

function renderRubricPreview() {
  if (!els.rubricSummary || !els.rubricIssues) return;
  if (!rubric || !Array.isArray(rubric.criteria)) {
    els.rubricSummary.textContent = "No rubric loaded.";
    els.rubricIssues.innerHTML = "";
    return;
  }

  const criteria = rubric.criteria;
  const missingKeywords = criteria.filter(c => !(Array.isArray(c.keywords) && c.keywords.length)).length;
  const autoKeywords = criteria.filter(c => c.keywordsAuto).length;
  const missingLabels = criteria.filter(c => !String(c.label || "").trim()).length;
  const invalidApplies = criteria.filter(c => {
    const value = String(c.appliesTo || "both").toLowerCase();
    return !["human", "rodent", "both"].includes(value);
  }).length;

  const issues = [];
  if (!criteria.length) issues.push({ tag: "Issue", text: "No criteria detected." });
  if (missingLabels) issues.push({ tag: "Issue", text: `${missingLabels} criteria missing a title.` });
  if (missingKeywords) issues.push({ tag: "Issue", text: `${missingKeywords} criteria missing keywords.` });
  if (autoKeywords) issues.push({ tag: "Note", text: `${autoKeywords} criteria used auto keywords. Add a Keywords line for accuracy.` });
  if (invalidApplies) issues.push({ tag: "Note", text: `${invalidApplies} criteria have an unknown Applies to value.` });

  if (!issues.length) {
    els.rubricSummary.textContent = `Criteria: ${criteria.length}. No issues detected.`;
    els.rubricIssues.innerHTML = `<li><span class="issue-tag ok">OK</span><span>No issues detected.</span></li>`;
    return;
  }

  els.rubricSummary.textContent = `Criteria: ${criteria.length}. Review needed.`;
  els.rubricIssues.innerHTML = issues.map(issue => {
    const tagClass = issue.tag === "Issue" ? "" : "ok";
    return `<li><span class="issue-tag ${tagClass}">${escapeHtml(issue.tag)}</span><span>${escapeHtml(issue.text)}</span></li>`;
  }).join("");
}

// ── Server status ──────────────────────────────────────────────
async function checkServer() {
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    serverOnline = res.ok;
  } catch {
    // The checklist still works when opened from disk.
    serverOnline = false;
  }
  els.serverStatus.textContent = "Checklist ready";
  els.serverStatus.className = "status-pill online";
}

function updateWordCount() {
  const words = wordList(els.studentText.value).length;
  els.wordCount.textContent = `${words.toLocaleString()} ${words === 1 ? "word" : "words"}`;
}

async function loadInitialFileFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const filePath = params.get('load');
    if (!filePath) return;
    const res = await fetch(`/api/load?path=${encodeURIComponent(filePath)}`);
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || 'Could not load file from launcher.');
    if (payload.type === 'docx') {
      const bytes = Uint8Array.from(atob(payload.data), c => c.charCodeAt(0));
      const file = new File([bytes], payload.name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      await handleFileObject(file);
    } else {
      els.studentText.value = payload.data || '';
      els.fileStatus.textContent = `Loaded ${payload.name}`;
      hideFormattedPreview();
      updateWordCount();
    }
  } catch (error) {
    showError(error.message);
  }
}

function wordList(text) {
  return text.trim().match(/\b[\w'-]+\b/g) || [];
}

// ── File handling ──────────────────────────────────────────────
async function handleFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  await handleFileObject(file);
  event.target.value = "";
}

async function handleFileObject(file) {
  els.fileStatus.textContent = `Loading ${file.name}`;
  try {
    let loaded = { text: "", html: "" };
    if (file.name.toLowerCase().endsWith(".docx")) {
      loaded = await extractDocxDocument(file);
    } else {
      loaded.text = await file.text();
    }
    els.studentText.value = loaded.text.trim();
    els.fileStatus.textContent = `Loaded ${file.name}`;
    if (loaded.html) {
      showFormattedPreview(loaded.html);
    } else {
      hideFormattedPreview();
    }
    updateWordCount();
  } catch (error) {
    els.fileStatus.textContent = "Could not read file";
    showError(`${error.message} Paste the Methods section into the text box instead.`);
  }
}

async function extractDocxDocument(file) {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const entry = findZipEntry(view, "word/document.xml");
  if (!entry) throw new Error("This Word file did not contain document text.");

  const compressed = buffer.slice(entry.dataStart, entry.dataStart + entry.compressedSize);
  let xmlBuffer;
  if (entry.method === 0) {
    xmlBuffer = compressed;
  } else if (entry.method === 8 && "DecompressionStream" in window) {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    xmlBuffer = await new Response(stream).arrayBuffer();
  } else {
    throw new Error("This browser could not unzip the Word file.");
  }

  const xml = new TextDecoder("utf-8").decode(xmlBuffer);
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  return docxBodyToDocument(doc);
}

function docxBodyToDocument(doc) {
  const body = doc.getElementsByTagName("w:body")[0] || doc.documentElement;
  const textBlocks = [];
  const htmlBlocks = [];

  for (const child of body.childNodes) {
    const name = nodeName(child);
    if (name === "p") {
      const paragraph = docxParagraphToDocument(child);
      if (!paragraph.text.trim()) continue;
      textBlocks.push(paragraph.text);
      htmlBlocks.push(paragraph.html);
    } else if (name === "tbl") {
      const table = docxTableToDocument(child);
      if (!table.text.trim()) continue;
      textBlocks.push(table.text);
      htmlBlocks.push(table.html);
    }
  }

  return {
    text: textBlocks.join("\n\n"),
    html: htmlBlocks.join("")
  };
}

function docxParagraphToDocument(paragraph) {
  const style = paragraphStyle(paragraph);
  const isList = paragraph.getElementsByTagName("w:numPr").length > 0;
  const textParts = [];
  const htmlParts = [];

  for (const run of paragraph.getElementsByTagName("w:r")) {
    const runText = docxRunText(run);
    if (!runText) continue;
    textParts.push(runText);
    htmlParts.push(docxRunHtml(run, runText));
  }

  const text = `${isList ? "- " : ""}${textParts.join("")}`;
  const className = paragraphClass(style, isList);
  return {
    text,
    html: `<p class="${className}">${isList ? "<span>• </span>" : ""}${htmlParts.join("")}</p>`
  };
}

function docxTableToDocument(table) {
  const rows = [...table.getElementsByTagName("w:tr")].map(row => {
    return [...row.getElementsByTagName("w:tc")].map(cell => {
      return [...cell.getElementsByTagName("w:p")].map(p => {
        return docxParagraphToDocument(p).text.replace(/^- /, "").trim();
      }).filter(Boolean);
    });
  });

  const text = rows.map(row => row.map(cell => cell.join(" ")).join(" | ")).join("\n");
  const html = `<table><tbody>${rows.map(row => {
    return `<tr>${row.map(cell => `<td>${cell.map(escapeHtml).join("<br>")}</td>`).join("")}</tr>`;
  }).join("")}</tbody></table>`;
  return { text, html };
}

function docxRunText(run) {
  const parts = [];
  for (const child of run.childNodes) {
    const name = nodeName(child);
    if (name === "t") parts.push(child.textContent || "");
    if (name === "tab") parts.push("\t");
    if (name === "br" || name === "cr") parts.push("\n");
  }
  return parts.join("");
}

function docxRunHtml(run, text) {
  const rPr = run.getElementsByTagName("w:rPr")[0];
  let html = escapeHtml(text).replaceAll("\n", "<br>").replaceAll("\t", "&emsp;");
  if (rPr?.getElementsByTagName("w:u").length) html = `<u>${html}</u>`;
  if (rPr?.getElementsByTagName("w:i").length) html = `<em>${html}</em>`;
  if (rPr?.getElementsByTagName("w:b").length) html = `<strong>${html}</strong>`;
  return html;
}

function paragraphStyle(paragraph) {
  const styleNode = paragraph.getElementsByTagName("w:pStyle")[0];
  return styleNode?.getAttribute("w:val") || styleNode?.getAttribute("val") || "";
}

function paragraphClass(style, isList) {
  const normalized = style.toLowerCase();
  if (normalized.includes("title")) return "doc-title";
  if (normalized.includes("heading")) return "doc-heading";
  if (isList) return "doc-list-item";
  return "doc-paragraph";
}

function nodeName(node) {
  return (node.localName || node.nodeName || "").replace(/^w:/, "");
}

function showFormattedPreview(html) {
  els.formattedPreviewBody.innerHTML = html;
  els.formattedPreview.classList.remove("hidden");
}

function hideFormattedPreview() {
  els.formattedPreviewBody.innerHTML = "";
  els.formattedPreview.classList.add("hidden");
}

function findZipEntry(view, targetName) {
  const eocd = 0x06054b50;
  const central = 0x02014b50;
  const local = 0x04034b50;
  let eocdOffset = -1;
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 66000); i--) {
    if (view.getUint32(i, true) === eocd) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let ptr = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder("utf-8");

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(ptr, true) !== central) return null;
    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(new Uint8Array(view.buffer, ptr + 46, nameLen));

    if (name === targetName) {
      if (view.getUint32(localOffset, true) !== local) return null;
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      return {
        method,
        compressedSize,
        dataStart: localOffset + 30 + localNameLen + localExtraLen
      };
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

// ── Study type detection ───────────────────────────────────────
function selectedStudyType(text) {
  const chosen = els.studyType.value;
  if (chosen !== "auto") return chosen;
  const lower = text.toLowerCase();
  const rodentHits = countHits(lower, ["rat", "rats", "rodent", "iacuc", "colony", "cage"]);
  const humanHits = countHits(lower, ["participant", "participants", "human", "irb", "course credit", "demographics"]);
  if (rodentHits > humanHits) return "rodent";
  if (humanHits > rodentHits) return "human";
  return "unclear";
}

function applicableCriteria(studyType) {
  return rubric.criteria.filter(item => {
    if (item.appliesTo === "both") return true;
    if (studyType === "unclear") return true;
    return item.appliesTo === studyType;
  });
}

// ── Checklist mode ─────────────────────────────────────────────
function runChecklist() {
  if (!rubric) return;
  const text = els.studentText.value.trim();
  if (text.length < 50) {
    showError("Paste a Methods section first.");
    return;
  }

  const studyType = selectedStudyType(text);
  const lower = normalize(text);
  const criteria = applicableCriteria(studyType).map(item => {
    const hits = item.keywords.filter(keyword => lower.includes(normalize(keyword)));
    const coverage = item.keywords.length ? hits.length / item.keywords.length : 0;
    const confidence = Math.min(1, coverage * 1.35);
    const checked = coverage >= 0.5;
    return {
      id: item.id,
      label: item.label,
      checked,
      confidence: Math.round(confidence * 100),
      evidence: hits.length ? `Detected: ${hits.join(", ")}` : "not found",
      feedback: feedbackFor(item, hits)
    };
  });

  const matched = criteria.filter(c => c.checked).length;
  const total = criteria.length;
  const result = {
    studyType,
    checks: { matched, total },
    summary: "Checklist marks criteria as Good or Missing based on rubric keyword evidence. Review context before final decisions.",
    strengths: criteria.filter(c => c.checked).slice(0, 4).map(c => c.label),
    topFixes: criteria.filter(c => !c.checked).slice(0, 5).map(c => `${c.label}: ${c.feedback}`),
    criteria,
    professorNote: "Checklist is a fast completeness screen, not a substitute for instructor judgment."
  };
  renderResult(result, "Checklist");

  // Run extractions + citation audit automatically
  const vars = extractVariables(text);
  latestVars = vars;
  renderExtractions(vars);

  const citeResult = performCitationAudit(text);
  latestCiteResult = citeResult;
  renderCitationAudit(citeResult);

  latestRubricResult = result;
  renderReport(result, citeResult, vars);
}

function feedbackFor(item, hits) {
  const missing = item.keywords.filter(keyword => !hits.includes(keyword)).slice(0, 4);
  if (!missing.length) return "Most expected details were detected. Confirm that they are specific and not just mentioned in passing.";
  return `Look for or add details related to ${missing.join(", ")}.`;
}

// ── AI grading ─────────────────────────────────────────────────
async function gradeWithAI() {
  const text = els.studentText.value.trim();
  if (text.length < 200) {
    showError("Paste a full Methods section before using local AI review.");
    return;
  }
  if (!serverOnline) {
    els.serverStatus.textContent = "Local AI unavailable — using checklist only";
    els.serverStatus.className = "status-pill offline";
    runChecklist();
    return;
  }

  setBusy(true);
  try {
    const res = await fetch("/api/grade", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: els.model.value.trim(),
        submission: text,
        rubric,
        settings: {
          studyType: els.studyType.value,
          strictness: els.strictness.value
        }
      })
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 503) {
        els.serverStatus.textContent = "Local AI unavailable — using checklist only";
        els.serverStatus.className = "status-pill offline";
        runChecklist();
        return;
      }
      throw new Error(data.error || "Local AI review failed.");
    }
    const parsed = parseModelJson(data.text);
    renderResult(parsed, `Local AI - ${data.model}`);

    // Run extractions + citation audit automatically
    const vars = extractVariables(text);
    latestVars = vars;
    renderExtractions(vars);

    const citeResult = performCitationAudit(text);
    latestCiteResult = citeResult;
    renderCitationAudit(citeResult);

    latestRubricResult = parsed;
    renderReport(parsed, citeResult, vars);
  } catch (error) {
    if (error.message?.includes("Failed to fetch") || error.message?.includes("NetworkError")) {
      els.serverStatus.textContent = "Local AI unavailable — using checklist only";
      els.serverStatus.className = "status-pill offline";
      runChecklist();
      return;
    }
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

function parseModelJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("The local AI response was not readable JSON. Try again or use checklist mode.");
  }
}

// ── Render rubric results ──────────────────────────────────────
function renderResult(result, source) {
  const criteria = result.criteria || [];
  const matched = typeof result.checks?.matched === "number"
    ? result.checks.matched
    : criteria.filter(criterionIsChecked).length;
  const total = typeof result.checks?.total === "number" ? result.checks.total : criteria.length;
  const scoreText = total ? `${matched} of ${total} marked Good` : "No checks yet";
  const summaryText = resultSummaryText(result);
  els.scoreLine.textContent = scoreText;

  const strengths = listItems(result.strengths);
  const fixes = listItems(result.topFixes);
  const criteriaHtml = criteria.map(c => {
    const status = criterionIsChecked(c) ? "Good" : "Missing";
    const statusClass = criterionIsChecked(c) ? "" : "is-missing";
    return `
      <article class="criterion">
        <div class="criterion-head">
          <h3>${escapeHtml(c.label || c.id || "Criterion")}</h3>
          <div class="criterion-score ${statusClass}">${status}</div>
        </div>
        <p><strong>Evidence:</strong> <span class="editable-field" contenteditable="true">${escapeHtml(c.evidence || "not found")}</span></p>
        <p><strong>Feedback:</strong> <span class="editable-field" contenteditable="true">${escapeHtml(c.feedback || "Add instructor feedback here.")}</span></p>
      </article>
    `;
  }).join("");

  latestResultText = resultToPlainText(result, source);
  els.resultBody.innerHTML = `
    <div class="score-grid">
      <div class="metric"><span>Source</span><strong>${escapeHtml(source)}</strong></div>
      <div class="metric"><span>Study type</span><strong>${escapeHtml(result.studyType || "unclear")}</strong></div>
      <div class="metric"><span>Criteria marked Good</span><strong>${total ? `${matched}/${total}` : "—"}</strong></div>
    </div>
    <p class="editable-field" contenteditable="true">${escapeHtml(summaryText || "Add or refine the summary here.")}</p>
    <div class="feedback-grid">
      <section>
        <h3>Good</h3>
        <ul class="editable-list" contenteditable="true">${strengths}</ul>
      </section>
      <section>
        <h3>Missing</h3>
        <ul class="editable-list" contenteditable="true">${fixes}</ul>
      </section>
    </div>
    <div class="criteria-list">${criteriaHtml}</div>
    <div class="editable-professor-note" contenteditable="true">
      <strong>Instructor notes:</strong>
      <div>${escapeHtml(result.professorNote || "Add any instructor notes or review context here.")}</div>
    </div>
    <p class="small-note">Click any text above to personalize instructor feedback. The copy button will include your edits.</p>
  `;

  switchTab("rubric");
}

function listItems(items = []) {
  if (!items.length) return `<li contenteditable="true">No major items detected.</li>`;
  return items.map(item => `<li contenteditable="true">${escapeHtml(item)}</li>`).join("");
}

function resultSummaryText(result) {
  if (!result) return "";
  const hasChecklistData = !!result.checks || (result.criteria || []).some(c => typeof c.checked === "boolean");
  if (hasChecklistData) return result.summary || "";
  if (result.score !== undefined || result.percentage !== undefined) {
    return "Checklist results shown below.";
  }
  return result.summary || "";
}

function criterionIsChecked(criterion) {
  if (typeof criterion.checked === "boolean") return criterion.checked;
  if (typeof criterion.pointsEarned === "number" && typeof criterion.pointsPossible === "number") {
    if (!criterion.pointsPossible) return false;
    return criterion.pointsEarned / criterion.pointsPossible >= 0.7;
  }
  if (typeof criterion.rating === "string") {
    return ["excellent", "adequate"].includes(criterion.rating.toLowerCase());
  }
  return false;
}

function resultToPlainText(result, source) {
  const criteria = result.criteria || [];
  const matched = typeof result.checks?.matched === "number"
    ? result.checks.matched
    : criteria.filter(criterionIsChecked).length;
  const total = typeof result.checks?.total === "number" ? result.checks.total : criteria.length;
  const summaryText = resultSummaryText(result);
  const lines = [
    `Source: ${source}`,
    `Criteria marked Good: ${total ? `${matched}/${total}` : "—"}`,
    `Study type: ${result.studyType || "unclear"}`,
    "",
    summaryText || "",
    "",
    "Good:",
    ...(result.strengths || []).map(item => `- ${item}`),
    "",
    "Missing:",
    ...(result.topFixes || []).map(item => `- ${item}`),
    "",
    "Rubric details:"
  ];
  for (const c of criteria) {
    const status = criterionIsChecked(c) ? "Good" : "Missing";
    lines.push(`- ${c.label || c.id}: ${status}`);
    lines.push(`  Evidence: ${c.evidence || "not found"}`);
    lines.push(`  Feedback: ${c.feedback || ""}`);
  }
  if (result.professorNote) lines.push("", `Instructor notes: ${result.professorNote}`);
  return lines.join("\n");
}

// ── Copy / export ──────────────────────────────────────────────
async function copyResults() {
  const text = els.resultBody.innerText.trim() || latestResultText;
  if (!text) return;
  await navigator.clipboard.writeText(text);
  els.copyButton.title = "Copied";
  setTimeout(() => { els.copyButton.title = "Copy feedback"; }, 1200);
}

function exportReport() {
  const report = (latestRubricResult || latestCiteResult || latestVars)
    ? generateInstructorReport(latestRubricResult, latestCiteResult, latestVars)
    : latestResultText;

  if (!report) {
    showError("Nothing to export yet. Run the checklist or citation audit first.");
    return;
  }

  const blob = new Blob([report], { type: "text/plain; charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "checklist-report.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function setBusy(isBusy) {
  if (!els.gradeButton) return;
  els.gradeButton.disabled = isBusy;
  els.gradeButton.querySelector("span").textContent = isBusy ? "Reviewing..." : "Run local AI review";
}

function clearAll() {
  els.studentText.value = "";
  els.fileStatus.textContent = "No file loaded";
  hideFormattedPreview();
  els.scoreLine.textContent = "No checks yet";
  els.resultBody.innerHTML = `<p class="tab-empty">Load or paste a Methods section, then run the checklist.</p>`;
  els.variablesBody.innerHTML = `<p class="tab-empty">Run the checklist or citation audit to extract variables.</p>`;
  els.citationBody.innerHTML = `<p class="tab-empty">Run the citation audit to check reference consistency.</p>`;
  els.reportBody.innerHTML = `<p class="tab-empty">Run the checklist to generate the instructor report.</p>`;
  latestResultText = "";
  latestVars = null;
  latestCiteResult = null;
  latestRubricResult = null;
  switchTab("rubric");
  updateWordCount();
}

function showError(message) {
  els.resultBody.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
  switchTab("rubric");
}

// ── Utility ────────────────────────────────────────────────────
function normalize(text) {
  return String(text).toLowerCase().replace(/\s+/g, " ");
}

function countHits(text, terms) {
  return terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function truncate(str, maxLen) {
  if (!str || str.length <= maxLen) return str || "";
  return str.slice(0, maxLen) + "…";
}

// ══════════════════════════════════════════════════════════════
// FR-3: VARIABLE EXTRACTION
// ══════════════════════════════════════════════════════════════
function extractVariables(text) {
  const result = {
    studentName: null,
    paperTitle: null,
    f1: null,
    f2: null,
    dv: null,
    hypothesis: null
  };

  // Student name: "By Name", "Name:", "Student:", or standalone full name near top
  const namePatterns = [
    /(?:^|\n)\s*(?:by|name|student|author)\s*[:\-]?\s*([A-Z][a-z]+(?: [A-Z][a-z]+)+)/im,
    /(?:^|\n)\s*([A-Z][a-z]+ [A-Z][a-z]+)\s*\n/m
  ];
  for (const pat of namePatterns) {
    const m = text.match(pat);
    if (m) { result.studentName = m[1].trim(); break; }
  }

  // Paper title: "Title:" prefix
  const titleMatch = text.match(/(?:^|\n)\s*title\s*[:\-]\s*(.+?)(?:\n|$)/im);
  if (titleMatch) result.paperTitle = titleMatch[1].trim();

  // Dependent variable
  const dvPatterns = [
    /dependent\s+variable\s+(?:was|is|:)\s*([^.;]{4,80})/i,
    /(?:DV|d\.v\.)\s*(?:was|is|:)\s*([^.;]{4,60})/i,
    /(?:primary\s+)?(?:dependent\s+measure|outcome\s+measure)\s+(?:was|were)\s+(?:the\s+)?([^.;]{4,80})/i,
    /\b(escape\s+latency|thigmotaxis|quadrant\s+time|percent\s+(?:time|correct)|swim\s+speed|path\s+length|latency\s+to\s+(?:find|reach|platform))\b/i
  ];
  for (const pat of dvPatterns) {
    const m = text.match(pat);
    if (m) { result.dv = (m[1] || m[0]).trim(); break; }
  }

  // Factor 1 (between-subjects / independent variable)
  const f1Patterns = [
    /(?:between[- ]subjects?\s+(?:factor|variable|IV)|(?:first|main)\s+(?:independent\s+)?(?:variable|factor)|Factor\s*1|IV\s*1)\s*(?:was|is|:)?\s*([^,;.\n]{3,60})/i,
    /([A-Z]\w+(?:\s+\w+)?)\s+(?:served as|was)\s+(?:the\s+)?between[- ]subjects?\s+(?:factor|variable)/i
  ];
  for (const pat of f1Patterns) {
    const m = text.match(pat);
    if (m) { result.f1 = m[1].trim(); break; }
  }

  // Factor 2 (within-subjects / second factor)
  const f2Patterns = [
    /(?:within[- ]subjects?\s+(?:factor|variable|IV)|(?:second)\s+(?:independent\s+)?(?:variable|factor)|Factor\s*2|IV\s*2)\s*(?:was|is|:)?\s*([^,;.\n]{3,60})/i,
    /([A-Z]\w+(?:\s+\w+)?)\s+(?:served as|was)\s+(?:the\s+)?within[- ]subjects?\s+(?:factor|variable)/i
  ];
  for (const pat of f2Patterns) {
    const m = text.match(pat);
    if (m) { result.f2 = m[1].trim(); break; }
  }

  // Hypothesis
  const hypPatterns = [
    /(?:we\s+)?hypothes[ie](?:s?ed?|z(?:ed?)?)\s+(?:that\s+)?([^.]+\.)/i,
    /(?:we\s+)?predicted\s+(?:that\s+)?([^.]+\.)/i,
    /(?:it\s+was\s+)?expected\s+(?:that\s+)?([^.]+\.)/i
  ];
  for (const pat of hypPatterns) {
    const m = text.match(pat);
    if (m) { result.hypothesis = m[1].trim(); break; }
  }

  return result;
}

// ══════════════════════════════════════════════════════════════
// FR-4: CITATION & REFERENCE CONSISTENCY ENGINE
// ══════════════════════════════════════════════════════════════

// Entry point: run citation audit standalone
function runCitationAudit() {
  const text = els.studentText.value.trim();
  if (text.length < 50) {
    showError("Paste a Methods section first.");
    return;
  }

  const vars = extractVariables(text);
  latestVars = vars;
  renderExtractions(vars);

  const citeResult = performCitationAudit(text);
  latestCiteResult = citeResult;
  renderCitationAudit(citeResult);

  if (latestRubricResult) {
    renderReport(latestRubricResult, citeResult, vars);
  }

  switchTab("citations");
}

// Core audit: extract + cross-check
function performCitationAudit(text) {
  const refResult = extractReferences(text);
  const citations = extractInTextCitations(text);
  return crossCheckCiteRef(citations, refResult.entries, refResult.found);
}

// Extract references section entries
function extractReferences(text) {
  const sectionMatch = text.match(/\n\s*(references?|bibliography|works cited|reference list)\s*\n([\s\S]+)$/i);
  if (!sectionMatch) return { found: false, entries: [] };

  const refText = sectionMatch[2].trim();

  // Split on blank lines or on lines starting with capital letter (new entry)
  const rawEntries = refText
    .split(/\n{2,}|\n(?=[A-Z][a-z])/)
    .map(e => e.replace(/\n\s+/g, " ").replace(/\n/g, " ").trim())
    .filter(e => e.length > 20);

  const entries = [];
  let refId = 1;

  for (const raw of rawEntries) {
    // Must contain a year in parentheses
    if (!/\(\d{4}[a-z]?\)/.test(raw)) continue;

    const yearMatch = raw.match(/\((\d{4}[a-z]?)\)/);
    const year = yearMatch ? parseInt(yearMatch[1]) : null;

    const firstAuthorMatch = raw.match(/^([A-Z][a-z]+(?:-[A-Z][a-z]+)?)/);
    const firstAuthor = firstAuthorMatch ? firstAuthorMatch[1] : null;

    const problems = [];
    if (!year) problems.push("MISSING_YEAR");

    // Check for page range (e.g. 47–60) or DOI/URL
    const hasPages = /\d+\s*[–—\-]\s*\d+/.test(raw);
    const hasDOI = /\bdoi\b|https?:\/\//i.test(raw);
    if (!hasPages && !hasDOI) problems.push("MISSING_PAGES");

    entries.push({
      ref_id: `R${refId++}`,
      raw,
      firstAuthor,
      year,
      key: firstAuthor && year ? `${firstAuthor.toLowerCase()}_${year}` : null,
      status: "NOT_CITED",
      problems
    });
  }

  return { found: true, entries };
}

// Extract in-text citations (APA parenthetical + narrative)
function extractInTextCitations(text) {
  // Strip references section before scanning
  const mainText = text.replace(/\n\s*(?:references?|bibliography|works cited|reference list)\s*\n[\s\S]+$/i, "");

  const seenKeys = new Set();
  const citations = [];
  let citeId = 1;

  // Parenthetical: (Smith, 2020), (Smith & Jones, 2020), (Smith et al., 2020; Jones, 2019)
  const parenPattern = /\(([^)(]{3,140})\)/g;
  let m;
  while ((m = parenPattern.exec(mainText)) !== null) {
    const inner = m[1];
    if (!/\d{4}/.test(inner)) continue;

    // Split compound citations by semicolons
    const parts = inner.split(/\s*;\s*/);
    for (const part of parts) {
      const yearMatch = part.match(/(\d{4}[a-z]?)/);
      if (!yearMatch) continue;
      const year = parseInt(yearMatch[1]);
      if (year < 1900 || year > 2035) continue;

      const authorMatch = part.trim().match(/^([A-Z][a-z]+(?:-[A-Z][a-z]+)?)/);
      if (!authorMatch) continue;
      const firstAuthor = authorMatch[1];

      const key = `${firstAuthor.toLowerCase()}_${year}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      citations.push({
        cite_id: `C${citeId++}`,
        raw: part.trim(),
        firstAuthor,
        year,
        key,
        location: m.index,
        status: "CITED_NO_REF"
      });
    }
  }

  // Narrative: Author (Year) or Author et al. (Year)
  const narrativePattern = /\b([A-Z][a-z]+(?:-[A-Z][a-z]+)?(?:\s+(?:et\s+al\.|and\s+[A-Z][a-z]+|&\s+[A-Z][a-z]+))?)\s+\((\d{4}[a-z]?)\)/g;
  while ((m = narrativePattern.exec(mainText)) !== null) {
    const year = parseInt(m[2]);
    if (year < 1900 || year > 2035) continue;

    const firstAuthor = m[1].replace(/\s+(?:et\s+al\.|and\s+[A-Z][a-z]+|&\s+[A-Z][a-z]+).*$/, "").trim();
    const key = `${firstAuthor.toLowerCase()}_${year}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    citations.push({
      cite_id: `C${citeId++}`,
      raw: `${m[1]} (${m[2]})`,
      firstAuthor,
      year,
      key,
      location: m.index,
      status: "CITED_NO_REF"
    });
  }

  return citations;
}

// Cross-check citations against references
function crossCheckCiteRef(citations, references, refSectionFound) {
  // Build lookup by key
  const refMap = {};
  for (const ref of references) {
    if (ref.key) refMap[ref.key] = ref;
  }

  for (const cite of citations) {
    if (!cite.key) continue;
    const ref = refMap[cite.key];
    if (ref) {
      if (ref.year && cite.year && ref.year !== cite.year) {
        cite.status = "YEAR_MISMATCH";
        ref.status = "MISCITED";
      } else {
        cite.status = "MATCHED";
        ref.status = ref.problems.length > 0 ? "INCOMPLETE_REF" : "CITED_OK";
      }
    }
    // else: stays CITED_NO_REF
  }
  // Unmatched references keep NOT_CITED

  const summary = {
    total_references: references.length,
    total_citations: citations.length,
    ref_not_cited: references.filter(r => r.status === "NOT_CITED").length,
    cite_no_ref: citations.filter(c => c.status === "CITED_NO_REF").length,
    miscited: references.filter(r => r.status === "MISCITED").length,
    incomplete_refs: references.filter(r => r.status === "INCOMPLETE_REF").length,
    refSectionFound
  };

  return { summary, references, citations };
}

// ── Render: Variables tab ──────────────────────────────────────
function renderExtractions(vars) {
  const fields = [
    { key: "studentName", label: "Student Name",            full: false },
    { key: "paperTitle",  label: "Paper Title",             full: true  },
    { key: "f1",          label: "Factor 1 (F1)",           full: false },
    { key: "f2",          label: "Factor 2 (F2)",           full: false },
    { key: "dv",          label: "Dependent Variable (DV)", full: false },
    { key: "hypothesis",  label: "Hypothesis",              full: true  }
  ];

  els.variablesBody.innerHTML = `
    <p class="small-note" style="margin-bottom:12px;">
      Auto-extracted from the submission text. Click any field to edit before copying the report.
    </p>
    <div class="vars-grid">
      ${fields.map(f => `
        <div class="var-item${f.full ? " full-width" : ""}">
          <span class="var-label">${escapeHtml(f.label)}</span>
          <div class="var-value${!vars[f.key] ? " empty" : ""}" contenteditable="true">
            ${vars[f.key] ? escapeHtml(vars[f.key]) : "Not detected — add manually"}
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

// ── Render: Citations tab ──────────────────────────────────────
function renderCitationAudit(result) {
  const { summary, references, citations } = result;

  const noRefNotice = !summary.refSectionFound
    ? `<div class="cite-notice">
         No "References" section was found. Paste the full paper including the reference list for a complete audit.
         In-text citations detected in the text are shown below.
       </div>`
    : "";

  const summaryGrid = `
    <div class="cite-summary">
      <div class="cite-metric">
        <span class="cm-label">References</span>
        <span class="cm-value">${summary.total_references}</span>
      </div>
      <div class="cite-metric">
        <span class="cm-label">In-text Citations</span>
        <span class="cm-value">${summary.total_citations}</span>
      </div>
      <div class="cite-metric ${summary.ref_not_cited > 0 ? "cm-bad" : "cm-ok"}">
        <span class="cm-label">Ref Not Cited</span>
        <span class="cm-value">${summary.ref_not_cited}</span>
      </div>
      <div class="cite-metric ${summary.cite_no_ref > 0 ? "cm-bad" : "cm-ok"}">
        <span class="cm-label">Cite No Ref</span>
        <span class="cm-value">${summary.cite_no_ref}</span>
      </div>
      <div class="cite-metric ${summary.miscited > 0 ? "cm-warn" : "cm-ok"}">
        <span class="cm-label">Miscited</span>
        <span class="cm-value">${summary.miscited}</span>
      </div>
      <div class="cite-metric ${summary.incomplete_refs > 0 ? "cm-warn" : "cm-ok"}">
        <span class="cm-label">Incomplete Refs</span>
        <span class="cm-value">${summary.incomplete_refs}</span>
      </div>
    </div>
  `;

  const refListHtml = references.length > 0
    ? `<div class="cite-section-title">Reference List (${references.length})</div>
       <ul class="cite-list">
         ${references.map(r => `
           <li class="cite-entry">
             <span class="cite-badge ${r.status}">${citeStatusLabel(r.status)}</span>
             <div class="cite-raw">
               <div>${escapeHtml(truncate(r.raw, 130))}</div>
               ${r.problems.length ? `<div class="cite-problem">Issues: ${r.problems.join(", ")}</div>` : ""}
             </div>
           </li>
         `).join("")}
       </ul>`
    : (summary.refSectionFound ? `<p class="tab-empty">No reference entries could be parsed.</p>` : "");

  const citeListHtml = citations.length > 0
    ? `<div class="cite-section-title">In-Text Citations (${citations.length} unique)</div>
       <ul class="cite-list">
         ${citations.map(c => `
           <li class="cite-entry">
             <span class="cite-badge ${c.status === "MATCHED" ? "CITED_OK" : c.status}">${citeStatusLabel(c.status)}</span>
             <div class="cite-raw">${escapeHtml(c.raw)}</div>
           </li>
         `).join("")}
       </ul>`
    : `<p class="tab-empty">No in-text citations were detected.</p>`;

  els.citationBody.innerHTML = noRefNotice + summaryGrid + refListHtml + citeListHtml;
}

function citeStatusLabel(status) {
  const labels = {
    CITED_OK:       "OK",
    NOT_CITED:      "NOT CITED",
    CITED_NO_REF:   "NO REF",
    MISCITED:       "MISCITED",
    YEAR_MISMATCH:  "YEAR ≠",
    INCOMPLETE_REF: "INCOMPLETE",
    MATCHED:        "OK"
  };
  return labels[status] || status;
}

// ── Render: Report tab ─────────────────────────────────────────
function renderReport(rubricResult, citeResult, vars) {
  const report = generateInstructorReport(rubricResult, citeResult, vars);
  els.reportBody.innerHTML = `
    <div class="report-actions">
      <button class="secondary" style="padding:0 14px;min-height:36px;font-size:13px;"
              onclick="copyReportText()">
        Copy report
      </button>
    </div>
    <pre id="reportPre" class="report-pre">${escapeHtml(report)}</pre>
    <p class="small-note">This plain-text report is ready to share or archive. Use the export button to download a .txt file.</p>
  `;
}

// Called from inline onclick in the report tab
function copyReportText() {
  const pre = document.getElementById("reportPre");
  if (!pre) return;
  navigator.clipboard.writeText(pre.textContent.trim());
}

// Generate §6.1 instructor-facing plain-text report
function generateInstructorReport(rubricResult, citeResult, vars) {
  const v = vars || {};
  const name  = v.studentName  || "UNKNOWN";
  const title = v.paperTitle   || "UNKNOWN";
  const f1    = v.f1           || "—";
  const f2    = v.f2           || "—";
  const dv    = v.dv           || "—";
  const hyp   = v.hypothesis   || "—";

  const rubricLines = rubricResult
    ? (rubricResult.criteria || []).map(c => {
        const status = criterionIsChecked(c) ? "Good" : "Missing";
        const evid = c.evidence || "not found";
        return `- ${c.label}: ${status}\n  Evidence: ${truncate(evid, 100)}`;
      }).join("\n")
    : "(No rubric data — run the checklist.)";

  const citeLines = citeResult ? [
    `- References listed: ${citeResult.summary.total_references}`,
    `- In-text citations: ${citeResult.summary.total_citations}`,
    `- Ref not cited: ${citeResult.summary.ref_not_cited}`,
    `- Citations missing reference: ${citeResult.summary.cite_no_ref}`,
    `- Miscited/year mismatches: ${citeResult.summary.miscited}`,
    `- Incomplete references: ${citeResult.summary.incomplete_refs}`
  ].join("\n") : "(Run Citation Audit to populate)";

  const refStatusLines = (citeResult && citeResult.references.length > 0)
    ? citeResult.references.map(r =>
        `- ${truncate(r.raw, 80)} - ${r.status}${r.problems.length ? ` [${r.problems.join(", ")}]` : ""}`
      ).join("\n")
    : "(No references found)";

  const autoNotes = [];
  if (citeResult) {
    if (citeResult.summary.ref_not_cited > 0)
      autoNotes.push(`${citeResult.summary.ref_not_cited} reference(s) listed but never cited in text.`);
    if (citeResult.summary.cite_no_ref > 0)
      autoNotes.push(`${citeResult.summary.cite_no_ref} in-text citation(s) have no matching reference entry.`);
    if (citeResult.summary.miscited > 0)
      autoNotes.push(`${citeResult.summary.miscited} possible year mismatch(es) detected.`);
    if (citeResult.summary.incomplete_refs > 0)
      autoNotes.push(`${citeResult.summary.incomplete_refs} reference(s) appear to be missing pages or DOI.`);
    if (!citeResult.summary.refSectionFound)
      autoNotes.push("No References section detected — paste full paper for a complete audit.");
  }

  const header = (title) => `${title}\n${"-".repeat(title.length)}`;

  return [
    header("Method Section Evaluation"),
    `Student: ${name}`,
    `Title: ${title}`,
    "",
    header("Rubric (Checklist)"),
    rubricLines,
    "",
    header("Extracted Variables"),
    `F1: ${f1}`,
    `F2: ${f2}`,
    `DV: ${dv}`,
    `Hypothesis: ${hyp}`,
    "",
    header("Citation-Reference Consistency"),
    citeLines,
    "",
    header("Reference List Status"),
    refStatusLines,
    "",
    header("Auto Notes"),
    autoNotes.length ? autoNotes.map(n => `- ${n}`).join("\n") : "(None)",
    "",
    header("Instructor Notes"),
    "[Add your notes here]"
  ].join("\n");
}
