# Evals — Layer 1 conversation brain

Added 25 Dec 2026. Mirror of the Google Sheet **Layer 1 Brain — Evals**
(https://docs.google.com/spreadsheets/d/157s218wghwYmxWizdZrHzOgBVK1VKkbJoZiG3u5Isas),
which stays the human-editable source. This folder is the code-side copy so
scripts, runs and checks live next to the brain they test.

## Files

| File | What |
| --- | --- |
| `spec.md` | Definition of correct: intents, state fields, decisions, never-rules |
| `scripts.json` | Eval scripts S001–S003, all from real conversations (no invented scripts) |
| `run-log.csv` | Scored runs: S001 FAIL, S002 PASS, S003 FAIL (baseline PASS 33%) |
| `checks.md` | Deterministic check catalogue, incl. proposed `execute_after_cancel` |
| `taxonomy.md` | Failure modes grouped from the 3 runs, counted |
| `run.ts` | Offline harness: validates scripts/run-log, unit-tests guardrails, scores an exported trace JSON |

## The loop

1. Run a session in the page; export the trace JSON.
2. Score it: `npx tsx evals/run.ts --trace path/to/trace.json`
   (or `node evals/run.ts --trace ...` on Node 22+).
3. Add a row to `run-log.csv` (and the Sheet): intent/decision/state Y/N,
   guardrail violation, loop, parse failure, turns, human PASS/FAIL, open code.
4. Group open codes in `taxonomy.md`; fix the biggest bucket first.
5. Re-run the same script. PASS rate must move; no fix ships without a re-run.
6. Every real failure becomes a new script in `scripts.json`. The set only grows.

Rules: code for safety (guardrails block, not just detect), prompt for
understanding, evals for proof. Guardrail violations target zero.

## Harness status / TODO

`run.ts` is offline and deterministic: no network, no API key. It does **not**
drive a live conversation, because the turn orchestration (`brainTurn`, confirm,
cancel) lives in `src/App.tsx` (React), not in `src/brain.ts`. To run scripts
end-to-end headlessly, extract that orchestration into a framework-free module
(e.g. `src/session.ts`) that both `App.tsx` and this harness import, with the
model call and agent adapter injected. Until then, live runs happen in the page
and are scored here from the exported trace.

Known critical bug the harness flags: **execute after cancel** (S003) —
see `taxonomy.md`.
