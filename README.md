# PSYC.314 Methods Grader

A local, professor-friendly browser tool for grading Methods sections against the supplied `Method Rubric.docx` guidance.

## Run

Easiest option on Windows: double-click `Start-Methods-Grader.cmd`.

Make sure Node.js is installed and available on your PATH before running the script.

Manual option from this folder:

```powershell
node server.js
```

Then open:

```text
http://localhost:8765
```

The checklist mode works without an API key. Local AI grading uses a local Ollama server on `http://127.0.0.1:11434` and does not require a remote API key.

Make sure Ollama is installed and the local server is running before clicking the local AI grader button.

## What It Does

- Accepts pasted Methods text, `.txt`, or `.docx` files.
- Shows a formatted preview for uploaded `.docx` files while keeping clean text available for grading.
- Auto-detects rodent vs. human Methods sections, or lets the professor choose.
- Grades with a rubric derived from the Word document:
  - Study fit
  - Rodent subjects or human participants
  - Rodent apparatus or human materials
  - Procedure
  - Operational definitions and variables
  - Clarity and scientific style
- Provides a score, strengths, priority fixes, criterion-level feedback, copy, and print.

## Notes For Use

Local AI grading is meant to assist the professor, not replace final judgment. Checklist mode is only a completeness screen based on rubric keyword coverage.
