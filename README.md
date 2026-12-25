# food-bills-brain

The code behind the hosted File page **https://files.instinct.com/zdm83kulotx6-a-food-and-bills-brain-that** (generation 20), copied as it stands on 25 Dec 2026.

Two layers. Layer 1 is the conversation brain: it owns the dialogue, the state, the questions and the confirmation gate, and it cannot move money. Layer 2 is the food agent: it works a fixed set of food-ordering tools and returns one structured result. The page is the client that runs both in the browser, shows the cards, and records every turn.

## What each file is

| File | What it does |
| --- | --- |
| `src/brain.ts` | Layer 1. Provider config, the model call with its retry and rate-limit handling, the system prompt (18 rules), the envelope parser and normaliser, the state machine, the proposal gate, the idempotency key, the redactor, the eval checks, and a simulated agent used when no key is present. No React, no DOM. |
| `src/food/surface.ts` | Layer 2's world: the 18 food tools (`food_search_menu`, `food_get_restaurant_menu`, `food_update_food_cart`, …) and their fixtures, the saved addresses, and the cart maths. Deterministic, no network. |
| `src/food/agent.ts` | Layer 2's loop: the agent system prompt, the model call, the tool dispatch, the twelve rule checks computed in code, history compaction, and the duplicate-menu guard. Returns `{ result, rules, tokens, model }`. |
| `src/App.tsx` | The page component. Settings (provider, key, optional Worker URL), the subagent strip, the conversation, the confirm card with the rule verdicts, the state panel, the trace and its JSON export. Needs `react` and `@instinct/files` (the platform's UI package). |
| `src/main.tsx` | Mounts `App`. |
| `src/style.css` | The page's styles. |
| `file.json` | The File's config. `origins` is the allowlist a hosted File may reach: Groq and Gemini. A host not listed there fails in the browser with `TypeError: Failed to fetch`, whatever its own CORS says. |
| `test/rules.test.ts` | Headless: drives the real food-agent loop against a scripted model in four response shapes and prints the twelve rule verdicts for each. No network, no key. Run: `tsx test/rules.test.ts`. |
| `test/brain-parser.test.ts` | Headless: the brain's parser against the same four shapes. Run: `tsx test/brain-parser.test.ts`. |
| `test/tokens.ts` | Headless: builds the exact request bodies the page sends and writes them to `/downloads/token-requests.json` for counting. Run: `tsx test/tokens.ts`. |
| `test/e2e.ts` | The food agent against a real provider, using a key read from a file path passed as `argv[2]`. The only file that needs a key. |
| `test/unit.ts` | Small checks on the normaliser, the want-match helper and the state row. |
| `INTEGRATION.md` | The contract between the two layers: brief in, result out, statuses, rules, and the calls the page makes. |
| `package.json` | Only for running the headless tests locally. The hosted page is built by the platform, not by this file. |

## How they fit

```
person's message
      |
      v
App.tsx  --(system prompt + history)-->  brain.ts callModel()  --> provider (Groq)
      |                                        |
      |                                   envelope: intent, reply, state, next
      |                                        |
      |  next = "delegate" and the address is locked in code
      v
  food/agent.ts runAgent()  --(tool calls)-->  food/surface.ts
      |                                        |
      |  result: status, options, cart, question, trace
      |  rules: 12 verdicts computed in code
      v
App.tsx  confirm card + rule verdicts + trace; nothing is placed from this page
```

The brain never sees the tool results directly: it sees the agent's structured result. The page hands the agent's trace to the brain without the per-call arguments, and keeps the full trace for the export.

## Running it from scratch

- Node 22+ and `tsx` for the headless files: `npm install` then `npm run rules`, `npm run tokens`, `npm run parser`, `npm run unit`.
- The two layer modules (`src/brain.ts`, `src/food/*.ts`) have no dependencies at all: no React, no packages. They use `fetch` and nothing else.
- The page needs `react` and `@instinct/files`, which come from the hosting platform. To host it the same way, it is built as an Instinct File: `file.json` plus `src/`, built and published by the platform.
- A key is never in this repo. The page takes it at runtime, holds it in the tab, and sends it only to the provider it names.

## Live Swiggy food path

Food runs go to Swiggy first: `LiveFirstSurface` (`src/food/liveFirstSurface.ts`) sends every tool call through `RemoteSurface` to `/api/swiggy/mcp`, which calls `https://mcp.swiggy.com/food` server-side with the sealed session cookie. The Nagpur directory answers only when Swiggy is not connected or a live call fails in transport; once a run falls back it stays on the directory. Every trace step carries `source` (`swiggy-mcp` or `nagpur-directory`), `fallback` (why), and, for live steps, `raw` (the Swiggy payload). Model calls stay on `/api/llm/chat`. `place_food_order` and `confirm_order` stay blocked unless the server sets `SWIGGY_ALLOW_PLACE_ORDER=true`.

Locally, run it with `vercel dev` (not `vite`), so `/api/*` exists:

1. `.env.local` with `SESSION_SECRET` (16+ random characters) and `GROQ_API_KEY`. Leave `SWIGGY_MCP_CLIENT_ID` unset if Swiggy rejects the `http://localhost:3000/api/swiggy/auth/callback` redirect for the static client; the server then registers one dynamically.
2. `npx vercel dev`, open `http://localhost:3000`, click Connect Swiggy, and sign in with phone and OTP.
3. `npm run live-first` checks the fallback and the money gate headlessly. `SWIGGY_SESSION=<swiggy_session cookie> npx tsx test/swiggy-khamla-live.ts khamla-live.json` captures the raw restaurants and menus for a saved Khamla address, read-only.

## What is real and what is a stub

- Real: every model call, the prompts, the parsing, the gates, the rule checks, the trace.
- Stubbed: the food tools' data (restaurants, menus, carts are fixtures), the UPI step, and the grocery, bills and payments agents. No card here orders food, moves money or reaches an account.
- Provider: Groq, model `openai/gpt-oss-120b`, with the Gemini path still in the source behind `GEMINI_ENABLED = false` in `src/brain.ts` and `src/food/agent.ts`. Turning it back on is one line, and Gemini is already in `file.json`'s origins.

## Where the money gate is

The page cannot place an order. `food_place_food_order` and `food_confirm_order` are refused inside an `order_food` run, the brain may not propose an order without an address the person themselves named, and the confirm card is the only place an amount is agreed. The rule verdicts on that card are information for the person, not a veto: the page shows what failed and the brain's prompt says to name it.
