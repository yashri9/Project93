# The contract between the two layers

Layer 1 (`src/brain.ts`) talks to the person and decides what to do. Layer 2 (`src/food/agent.ts`) does the food work and returns data. Neither one speaks for the other: the agent never writes a message to the person, and the brain never calls a food tool.

## Calling the food agent

One `Surface` per order, seeded with the brain's locked address:

```ts
import { Surface } from './food/surface';
import { runAgent as runFoodAgent, TaskBrief, AgentResult, RuleCheck } from './food/agent';

const surface = new Surface(brief.address_id);          // one per order, reused for the place run
const { result, rules, tokens, model } = await runFoodAgent({
    brief,                                              // TaskBrief
    surface,
    provider: 'groq',                                   // 'groq' | 'google' | 'openrouter' | 'xai'
    key,                                                // the key the page holds in the tab
    model: 'openai/gpt-oss-120b',
    onStep: (step) => setSteps((s) => [...s, step]),    // live trace: tool, args, one-line result
    onRetry: (n) => setNote(`Rate limited, retrying in ${n.waitMs}ms (attempt ${n.attempt} of ${n.of})`),
});
```

`TaskBrief`:

```ts
{
  task: 'order_food' | 'place_order' | 'check_order',
  address_id: string,          // locked; every tool call is pinned to it and another address is refused
  want: string,                // the person's own words
  budget_max: number | null,   // hard cap on the cart total, delivery and taxes included
  constraints: string[],
  confirm_before_pay: true,
  confirmed?: { amount: number; address_id: string; payment_method: string }  // place run only
}
```

`AgentResult` - data only, no prose:

```ts
{
  status: 'needs_choice' | 'ready_to_confirm' | 'pending' | 'placed' | 'failed',
  options:     [{ restaurant, item, variant, cart_total, eta_min, rating }],
  alternatives: [...same shape, only after a no_match],
  cart:        { items: [{ name, variant, qty, unit_price, addons? }], total, coupon_applied },
  order:       { order_id, order_status, payment_status } | null,
  question:    string | null,   // only when status is needs_choice
  trace:       [{ n, tool, args, result_summary, data, ok, blocked? }]
}
```

`rules` is twelve `{ id, label, pass, detail }` verdicts computed in code, not by the model: contract shape, address lock, cart-total-only, variant pinning, cart-wipe warning, coupon honesty, coupon best-fit, option totals, no-match not dressed up, stops at confirm, pending is not placed, budget respected. The page shows them on the confirm card and puts the failed ones in the trace; the brain's prompt says to name any that failed and let the person decide.

## What the page does with it

1. `status: 'needs_choice'` - put `result.question` to the person, propose nothing.
2. `status: 'ready_to_confirm'` - show the confirm card with the cart total, the recipient and the address. This is the only place an amount is agreed.
3. `status: 'pending'` - say pending and unconfirmed. Never "paid" or "placed".
4. `status: 'failed'` - say what failed, propose nothing.

The page never places an order from this flow: `food_place_food_order` and `food_confirm_order` are refused inside an `order_food` run, which is rule 6. Placing is a separate call with `task: 'place_order'` and `confirmed` filled from what the person actually agreed to, on the same `Surface`.

## The provider call

Both layers call an OpenAI-compatible `/chat/completions` endpoint with `temperature: 0.2`, `max_tokens: 900`, `stream: false` and `response_format: { type: 'json_object' }`, falling back to no JSON mode if the provider rejects it with a 400 that names it.

- Groq: `https://api.groq.com/openai/v1/chat/completions`, model `openai/gpt-oss-120b`, no fallback chain.
- Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`, kept behind `GEMINI_ENABLED = false`. Do not send OpenRouter's attribution headers to Google: its preflight rejects any header it does not list.
- A 429 is a wait, not a failure. The retry hint is read from the message ("try again in 659.999999ms") and from a `Retry-After` header when the browser can see it, up to five attempts, waits clamped to 250ms-20s. When they run out, the error carries the provider's own limit numbers.
- A reasoning model can return the answer in `message.reasoning` with `content` empty; `messageText()` in both modules reads either. Native `tool_calls` responses are not supported: we never send a `tools` array, so the model has no reason to answer that way.

## Token footprint

Measured on the request bodies the page builds (o200k_base): a fresh brain call is 1,532 input tokens, the brain call after an agent result 1,970, and a five-call food-agent run 1,208 / 1,593 / 2,011 / 2,116 / 2,260. A full order is seven calls and about 12,690 input tokens. At Groq's 8,000 tokens-per-minute tier that is roughly 2.4 minutes of budget, so the retry path does real work there; the request sizes are in `test/tokens.ts`.

## What is a stub

The tools' data (restaurants, menus, carts, bills, payees) is fixtures in `src/food/surface.ts` and `src/brain.ts`. The grocery, bills and payments agents are stubs and their trace steps are tagged `stub: true`. The UPI step is a simulated panel. No card on this page orders food, moves money or reaches an account.
