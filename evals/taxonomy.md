# Taxonomy — failure modes from real runs

Grouped from open codes in `run-log.csv` (3 runs, 24 Dec 2026: S001 FAIL,
S002 PASS, S003 FAIL). Counts are runs affected, not turns. Re-group after
~20 runs; biggest bucket gets fixed first.

| failure_mode | runs | scripts | example | fix location |
| --- | ---: | --- | --- | --- |
| execute_after_cancel (critical) | 1 | S003 | "No cancel it", then confirm tap placed the cancelled garlic breadsticks order | `src/App.tsx`: `send()` never invalidates open proposals on cancel intent; `confirm()` (line ~440) checks duplicate + gate but not `msg.status === 'open'` / cancelled set |
| discovery_menu_misread | 2 | S001, S003 | "Suggest 5 restaurants" / "share menu" classified out_of_scope or order_food; menu request became a Margherita proposal | `src/brain.ts` system prompt intent list has no discovery/menu intent |
| parse_failure_silence | 2 | S001, S003 | Model replied prose not JSON; 20–23s, user got nothing | Model chain in `src/brain.ts` `callModel()` + no instant fallback reply in `src/App.tsx` `fail()` |
| model_unavailable_no_fallback | 1 | S003 | Gemini 429 quota + 503; 30–62s errors, even "Hi" failed | Provider chain/timeout; Groq primary now in code (`GROQ_ENABLED=true`, Gemini off) — verify in page |
| result_relevance_loop | 1 | S001 | Pizza asked, biryani pushed for many turns; no escape hatch | `wantMatches()` exists in `src/brain.ts` but `WANT_MATCH_GUARD=false`; no irrelevant-result counter |
| variant_not_honoured | 1 | S001 | User said Half, proposal was Family pack ₹507 | Proposal built from cart/agent default, not selected variant; add `proposal_matches_user_choice` block |
| address_resolution | 1 | S001 | Two "Home" addresses; "first one" unresolved, adapter called without address | No pending-options state for ordinals in brain/App |
| options_not_surfaced | 1 | S003 | "Share 5 different pizza" → re-asked Margherita or Farmhouse | Options in state not rendered/listed by brain reply |
| state_carryover | 1 | S001 | Food state leaked into grocery switch | `resetOnNewTask()` exists; verify family detection covers the switch |

## What is NOT failing

Layer 2 food agent: 12/12 rule verdicts passed on agent calls in S003
(11/12 on the no-match "Jevan" turn, honestly reported). Address lock,
cart-total-only, variant pinning, stops-at-confirm all held. The money bugs
are in Layer 1 state/intent handling and the client's confirm/cancel wiring.

## Fix order

1. execute_after_cancel — deterministic block in code.
2. discovery/menu intent — prompt + examples from S001/S003.
3. Parse/model failure — instant fallback reply, hard timeout.
4. Relevance guard on + loop escape; proposal_matches_user_choice block.
5. Ordinal/pending-options resolution.
