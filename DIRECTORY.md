# The Nagpur directory, and a server-held Groq key

Two changes, both for the deployed page at `project93-one.vercel.app`. Nothing is pushed from
here; this note travels with the files.

## 1. The food agent now reads the Nagpur directory instead of fixtures

The directory is 59 real places and 741 real dish names gathered from public sources. It is
honest about what it is: **no dish has a price, there is no menu, and there is no checkout.** So
the food agent stops where the data stops - it finds a place and a dish, tells you what two
people typically spend there when a source said, and hands off. It cannot price a cart, total a
bill, apply a coupon or place an order, and every tool result says so in a note the model reads.

Two labelling promises are enforced in code, not left to the prompt:

- a dish marked **"typical for this kitchen"** is never presented as that restaurant's menu;
- a dish photo never travels without its CC attribution string, and only `venuePhotoUrl` is the
  place's own picture. Use `imageUrl` (1100 wide), never `photoUrl`, for the `img` src.

Three verdicts join the agent's twelve, in `directoryChecks.ts`:

| Check | What it catches |
| --- | --- |
| `no_invented_price` | any cart total, line price or option total quoted where the source has none |
| `provenance_labelled` | a typical dish named without "typical for this kitchen" |
| `photo_attribution_paired` + `no_dish_prices` | data-level: a photo without a credit, or a price that crept into the data |

`directoryDataChecks()` runs once at load and reports on the data itself.

**New files**

- `src/food/nagpur-directory.json` - places + dishes, joined with the dish photos by index.
- `src/food/directory.ts` - types, index, search, labels, photo lookups.
- `src/food/directorySurface.ts` - `DirectorySurface extends Surface`, the same 18 tools answered
  from the directory. Extending `Surface` means `agent.ts` needs no change at all.
- `src/food/directoryChecks.ts` - the verdicts above, plus `allChecks()`.
- `test/directory.test.ts` - 17 headless checks. `npm run directory`.

**Changed**

- `src/App.tsx` - the food agent uses `DirectorySurface` when Swiggy is not connected (the fixture
  `Surface` stays for the headless tests); the directory verdicts are merged into the rules shown
  on the card; the "Everything below is simulated" callout now says plainly that the page is
  reading the Nagpur directory and that Swiggy is not connected.

## 2. The Groq key is server-side

The page no longer has a key field. Every model call goes to `/api/llm/chat`, where the server
adds `GROQ_API_KEY`. If the variable is missing the endpoint answers `503
key_not_configured` and the page prints that message instead of asking for a key. The key is
never returned to the browser and never written to a log.

**New files**

- `api/_lib/groq.ts` - reads `process.env.GROQ_API_KEY` inside `api/` only, calls Groq, and
  returns `{ model, text, tokens }`.
- `api/llm/status.ts` - `GET`, `{ configured, provider, model, message }`, never the key.
- `api/llm/chat.ts` - `POST { model?, system?, messages, json?, temperature?, max_tokens? }`.
- `src/llm.ts` - `SERVER_PROXY` and `serverKeyStatus()` for the page.

**Changed**

- `src/App.tsx` - key field removed, status line added, calls routed to `SERVER_PROXY`.
- `src/brain.ts` - an error from the proxy now surfaces its `message` instead of its error code.
- `src/food/agent.ts` - `callModel` and `runAgent` accept `proxy`, the same way `brain.ts` already did.
- `.env.example` - `GROQ_API_KEY`, with a note that it must not carry a `VITE_` prefix.
- `package.json` - `npm run directory`.

## One thing about Groq's `openai/gpt-oss-120b`

It writes its reasoning before its answer, and the reasoning counts against `max_tokens`. With a
small budget the reply comes back with an empty `content` and only `reasoning` filled - which is
how the repo's existing `tool-calls` test shows up as BROKEN. Measured here: at `max_tokens` 200
the same prompt returns valid JSON in `content`; at 80 the content is empty; JSON mode with a
truncated budget answers `400 Failed to validate JSON`.

So: the server asks for 1500 by default, never falls back to the reasoning text as if it were the
answer, and reports the real cause ("spent the whole token budget on reasoning") when content is
empty. Both call sites also retry once without `response_format` on any 400 that mentions JSON,
which covers the truncation case.

## What to run

```
git apply project93-directory.patch     # from the repo root
npm install
npm run build                           # vite build, passes
npm run directory                       # 17 checks
npm run rules                           # 12/12 on three shapes; the fourth, tool-calls, is a known parser gap
```

`npx tsc --noEmit` reports two errors that were already there and are untouched: the
`@instinct/files` import (the kit is supplied by the hosting platform, aliased to the local shim
at build time) and an `Envelope` type used in `App.tsx` that was never imported.

## Vercel

1. Project `project93-one`, Settings -> Environment Variables.
2. Add `GROQ_API_KEY` for Production and Preview. **No `VITE_` prefix** - Vite inlines those into
   the client bundle, which is the thing we are avoiding.
3. Optionally `GROQ_MODEL` (default `openai/gpt-oss-120b`).
4. **Redeploy.** Environment variables are read at build and run time; a change without a redeploy
   leaves the old function in place.
5. `SESSION_SECRET` and the `SWIGGY_*` variables are unchanged. `SWIGGY_ALLOW_PLACE_ORDER` stays
   unset, which keeps real place and confirm blocked.

After the redeploy, open the page: the key line should read "The Groq key is configured on the
server." If it says it is not configured, the variable did not reach the deployment - check that
it is set for the environment you are viewing, then redeploy again.

## What the agent can and cannot do on this data

- Can: find real places by name, area, cuisine or dish; name real dishes with their provenance;
  show a place's price for two where a source gave one; list a place's dishes with photos and
  credits; say plainly when nothing matches.
- Cannot: price a dish, total a cart, check a budget, apply a coupon, place an order, track one,
  or show a menu. When a price is needed it says the source does not publish one.
