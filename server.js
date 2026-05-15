const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 8765);
const ROOT = __dirname;
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');
const MAX_BODY = 2_500_000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Submission is too large. Try a shorter excerpt or paste only the Method section."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function outputTextFromOllamaResponse(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  return '';
}

function validateLocalPath(requestPath) {
  try {
    const resolved = path.resolve(requestPath);
    const root = WORKSPACE_ROOT.toLowerCase();
    if (!resolved.toLowerCase().startsWith(root)) return null;
    return resolved;
  } catch {
    return null;
  }
}

async function handleLoad(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const filePath = url.searchParams.get('path');
  if (!filePath) {
    return send(res, 400, JSON.stringify({ error: 'Missing path query parameter.' }));
  }

  const decoded = decodeURIComponent(filePath);
  const validated = validateLocalPath(decoded);
  if (!validated) {
    return send(res, 400, JSON.stringify({ error: 'Invalid or unauthorized file path.' }));
  }

  try {
    const stat = await fs.promises.stat(validated);
    if (!stat.isFile()) {
      return send(res, 404, JSON.stringify({ error: 'Path is not a file.' }));
    }

    const name = path.basename(validated);
    if (validated.toLowerCase().endsWith('.docx')) {
      const data = await fs.promises.readFile(validated);
      return send(res, 200, JSON.stringify({ type: 'docx', name, data: data.toString('base64') }));
    }

    const text = await fs.promises.readFile(validated, 'utf8');
    return send(res, 200, JSON.stringify({ type: 'text', name, data: text }));
  } catch (error) {
    return send(res, 500, JSON.stringify({ error: error.message || 'Unable to read file.' }));
  }
}

function buildGraderPrompt(rubric, settings) {
  return [
    "You are grading an undergraduate psychology Methods section for a professor.",
    "Use the supplied rubric only. Be firm, consistent, and helpful.",
    "Do not invent details that are not in the student text.",
    "If a detail is implied but not explicit, mark it as partial rather than full credit.",
    `Study type requested: ${settings.studyType || "auto-detect"}.`,
    `Strictness from 1 to 5: ${settings.strictness || 3}.`,
    `Total points: ${rubric.totalPoints}.`,
    "Return only valid JSON matching this shape:",
    JSON.stringify({
      score: "number from 0 to total points",
      percentage: "number from 0 to 100",
      studyType: "rodent, human, mixed, or unclear",
      summary: "one concise paragraph",
      strengths: ["specific strengths"],
      topFixes: ["highest-impact revisions"],
      criteria: [
        {
          id: "rubric criterion id",
          label: "rubric label",
          pointsEarned: "number",
          pointsPossible: "number",
          rating: "excellent, adequate, partial, missing, or not_applicable",
          evidence: "specific evidence from the paper or 'not found'",
          feedback: "brief actionable feedback"
        }
      ],
      professorNote: "short private note about grading confidence and any concerns"
    }),
    "Rubric JSON:",
    JSON.stringify(rubric)
  ].join("\n\n");
}

const gradingResponseSchema = {
  type: "object",
  properties: {
    score: { type: "number" },
    percentage: { type: "number" },
    studyType: { type: "string" },
    summary: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    topFixes: { type: "array", items: { type: "string" } },
    criteria: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          pointsEarned: { type: "number" },
          pointsPossible: { type: "number" },
          rating: { type: "string" },
          evidence: { type: "string" },
          feedback: { type: "string" }
        },
        required: ["id", "label", "pointsEarned", "pointsPossible", "rating", "evidence", "feedback"]
      }
    },
    professorNote: { type: "string" }
  },
  required: ["score", "percentage", "studyType", "summary", "strengths", "topFixes", "criteria", "professorNote"]
};

async function handleGrade(req, res) {
  try {
    const raw = await readBody(req);
    const payload = JSON.parse(raw || "{}");

    const rubric = payload.rubric;
    const submission = String(payload.submission || "").trim();
    if (!rubric || !Array.isArray(rubric.criteria)) {
      send(res, 400, JSON.stringify({ error: "Rubric data was missing." }));
      return;
    }
    if (submission.length < 200) {
      send(res, 400, JSON.stringify({ error: "Paste a full Methods section before grading with local AI." }));
      return;
    }

    const model = String(payload.model || "llama2").trim();
    const body = {
      model,
      messages: [
        { role: "system", content: buildGraderPrompt(rubric, payload.settings || {}) },
        { role: "user", content: `Student Methods section:\n\n${submission}` }
      ],
      temperature: 0.2,
      max_tokens: 2000,
      stream: false
    };

    const ollamaRes = await fetch(`http://127.0.0.1:11434/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });

    const data = await ollamaRes.json().catch(() => ({}));
    if (!ollamaRes.ok) {
      const message = data.error?.message || `Local AI returned ${ollamaRes.status}.`;
      send(res, ollamaRes.status, JSON.stringify({ error: message }));
      return;
    }

    const text = outputTextFromOllamaResponse(data);
    if (!text) {
      send(res, 502, JSON.stringify({ error: "Local AI returned no grade text. Try again or use checklist mode." }));
      return;
    }

    send(res, 200, JSON.stringify({ text, model }));
  } catch (error) {
    send(res, 500, JSON.stringify({ error: error.message || "Something went wrong while grading." }));
  }
}

async function isOllamaAvailable() {
  try {
    const response = await fetch("http://127.0.0.1:11434/v1/models", { method: "GET" });
    return response.ok;
  } catch {
    return false;
  }
}

async function handleStatus(req, res) {
  const ready = await isOllamaAvailable();
  if (ready) {
    send(res, 200, JSON.stringify({ status: "ready" }));
    return;
  }

  send(res, 503, JSON.stringify({ status: "offline" }));
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const fullPath = path.resolve(ROOT, "." + requested);

  if (!fullPath.startsWith(ROOT)) {
    send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      send(res, 404, "Not found", "text/plain; charset=utf-8");
      return;
    }
    send(res, 200, data, MIME[path.extname(fullPath)] || "application/octet-stream");
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/grade") {
    handleGrade(req, res);
    return;
  }
  if (req.method === "GET" && req.url === "/api/status") {
    handleStatus(req, res);
    return;
  }
  if (req.method === "GET" && req.url?.startsWith('/api/load')) {
    handleLoad(req, res);
    return;
  }
  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }
  send(res, 405, "Method not allowed", "text/plain; charset=utf-8");
});

server.listen(PORT, () => {
  console.log(`Methods Grader is running at http://localhost:${PORT}`);
});
