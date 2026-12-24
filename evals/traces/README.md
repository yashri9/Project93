# traces — distilled session files (S001–S004)

**Exactness caveat:** These are NOT exact raw trace JSON files.
Sessions 1, 3 and 4 raw traces were pasted in chat and were not saved as files;
session 2 was the real biryani order conversation with Muse (cancelled at payment), with no JSON trace.
Files here are distilled exports from the eval sheet (script + run-log row per session), clearly labelled.

To make this folder exact, upload the raw trace exports from the app as e.g.
`session-1-raw.json`, `session-3-raw.json`, `session-4-raw.json` and they will replace/augment these distilled files.

## Files
- `S001-session1-pizza-biryani-distilled.json` — pizza request loops to biryani
- `S002-session2-biryani-cancel-distilled.json` — biryani variant jump, UPI pending, cancel at payment (real order with Muse)
- `S003-session3-cancel-confirm-distilled.json` — cancel then confirm executes; menu/quota failures
- `S004-session4-groq-discovery-distilled.json` — Groq JSON 400s, discovery/menu/options failures
- `run-log.csv` — all 4 run-log rows
