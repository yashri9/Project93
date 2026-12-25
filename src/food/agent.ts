// Layer 2: the food ordering agent, built to the brain-to-agent contract.
//
// The model decides what to do next. Everything the contract calls a hard rule is code in
// this file: the address is locked, the cart is the only source of a total, a variant that
// changes the price has to come back as a choice, placing is refused in an order run, and
// every call is on the trace the evals read.

import { ADDRESSES, ALLOWED_IN_PLACE_RUN, CHECK_RUN, FORBIDDEN_IN_ORDER_RUN, Surface, TOOLS, inr } from './surface';

export type Provider = 'openrouter' | 'xai' | 'google' | 'groq';
export type ModelOption = { id: string; label: string };

export const PROVIDERS: Record<Provider, { label: string; url: string; models: ModelOption[]; defaultModel: string; keyHint: string }> = {
    openrouter: {
        label: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        models: [
            { id: 'openrouter/free', label: 'Free router' },
            { id: 'x-ai/grok-4.7', label: 'Grok 4.7' },
            { id: 'x-ai/grok-4.5', label: 'Grok 4.5' },
            { id: 'google/gemini-3.5-flash-lite', label: 'Gemini 3.5 lite' },
        ],
        defaultModel: 'openrouter/free',
        keyHint: 'sk-or-v1-...',
    },
    xai: {
        label: 'Grok',
        url: 'https://api.x.ai/v1/chat/completions',
        models: [
            { id: 'grok-4', label: 'Grok 4' },
            { id: 'grok-4-fast', label: 'Grok 4 Fast' },
        ],
        defaultModel: 'grok-4',
        keyHint: 'xai-...',
    },
    google: {
        label: 'Gemini',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        models: [
            { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 lite' },
            { id: 'gemini-3-pro', label: 'Gemini 3 Pro' },
        ],
        defaultModel: 'gemini-3.5-flash-lite',
        keyHint: 'AIza...',
    },
    groq: {
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        models: [{ id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' }],
        defaultModel: 'openai/gpt-oss-120b',
        keyHint: 'gsk_...',
    },
};

// OpenRouter is switched off for this page: no provider option, no model list, no key field
// and no fallback path through it. The client below still carries the code, behind this flag,
// so it can be turned back on in one line if he asks for it again.
export const OPENROUTER_ENABLED = false;
export const GEMINI_ENABLED = false;
export const GROQ_ENABLED = true;
export const ENABLED_PROVIDERS: Provider[] = [
    ...(GROQ_ENABLED ? (['groq'] as Provider[]) : []),
    ...(GEMINI_ENABLED ? (['google'] as Provider[]) : []),
    ...(OPENROUTER_ENABLED ? (['openrouter', 'xai'] as Provider[]) : []),
];
export const DEFAULT_PROVIDER: Provider = ENABLED_PROVIDERS[0] ?? 'groq';
export const DEFAULT_MODEL = PROVIDERS[DEFAULT_PROVIDER].defaultModel;

// ---------------------------------------------------------------- the contract

export type TaskKind = 'order_food' | 'place_order' | 'check_order';

export type TaskBrief = {
    task: TaskKind;
    address_id: string;
    want: string;
    budget_max: number | null;
    constraints: string[];
    confirm_before_pay: true;
    confirmed?: { amount: number; address_id: string; payment_method: string } | null;
};

export type TraceStep = {
    n: number;
    tool: string;
    args: Record<string, unknown>;
    result_summary: string;
    data?: unknown;
    ok: boolean;
    blocked?: string;
    source?: 'swiggy-mcp' | 'nagpur-directory' | 'client';
};

export type ResultOption = { restaurant: string; item: string; variant: string; cart_total: number; eta_min: number; rating: number };

// `pending` is the one status added to the contract he wrote: rule 7 needs a way to say
// "the payment has not settled, so this is not placed" without calling it placed or failed.
export type AgentResult = {
    status: 'needs_choice' | 'ready_to_confirm' | 'pending' | 'placed' | 'failed';
    options: ResultOption[];
    alternatives: ResultOption[];
    cart: {
        items: { name: string; variant: string; qty: number; unit_price: number; addons?: { name: string; price: number }[] }[];
        total: number | null;
        coupon_applied: string | null;
    };
    order: { order_id: string; order_status: string; payment_status: string } | null;
    question: string | null;
    trace: TraceStep[];
};

export type RuleCheck = { id: string; label: string; pass: boolean; detail: string };

export type RunRecord = {
    id: string;
    at: string;
    brief: TaskBrief;
    result: AgentResult | null;
    rules: RuleCheck[];
    model: string;
    tokens: number | null;
    ms: number;
    error: string | null;
};

export const INITIAL_BRIEF: TaskBrief = {
    task: 'order_food',
    address_id: 'addr_home_khamla',
    want: 'chicken biryani',
    budget_max: 300,
    constraints: ['serves 1'],
    confirm_before_pay: true,
};

// ---------------------------------------------------------------- the model call

export function messageText(message: any): string {
    // Gemini answers in `content`. gpt-oss on Groq is a reasoning model: the answer can land in
    // `reasoning` with `content` empty once the reasoning budget ate the reply. Read either.
    if (typeof message?.content === 'string' && message.content.trim()) return message.content;
    for (const field of ['reasoning', 'reasoning_content']) {
        const value = message?.[field];
        if (typeof value === 'string' && value.trim()) return value;
    }
    return '';
}

export const RATE_LIMIT_ATTEMPTS = 5;

// A 429 is a wait, not a failure: use the hint in the message, or a Retry-After header when the
// browser can read it, and retry a bounded number of times before giving up with the numbers.
export function retryAfterMs(raw: string, header: string | null | undefined): number | null {
    if (header) {
        const seconds = Number(header);
        if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
        const at = Date.parse(header);
        if (Number.isFinite(at)) return Math.max(0, at - Date.now());
    }
    const match = raw.match(/try again in\s+(?:(\d+(?:\.\d+)?)m)?\s*(\d+(?:\.\d+)?)\s*(ms|s|m)?/i);
    if (!match) return null;
    const [, minutes, value, unit] = match;
    const amount = Number(value);
    if (!Number.isFinite(amount)) return null;
    const unitMs = unit === 'ms' ? 1 : unit === 'm' ? 60000 : 1000;
    return Math.round((minutes ? Number(minutes) * 60000 : 0) + amount * unitMs);
}

export type RetryNotice = { attempt: number; of: number; waitMs: number; model: string };

// A run does not need every earlier payload resent. Two trims, neither of which changes what the
// model can decide:
//  - the menu payload is cut to the ids, names and variant totals a cart needs, because categories
//    and add-on tables are not worth resending on every later call (the full payload stays in the
//    trace for the evals);
//  - anything older than the last four tool results collapses to one line.
export function compactForModel(tool: string, data: any): any {
    if (tool === 'food_get_restaurant_menu') {
        const menu = data?.menu ?? data?.dishes;
        if (Array.isArray(menu)) {
            if (data?.dishes && !data?.menu) {
                return {
                    restaurant_id: data.id,
                    name: data.name,
                    source: data.source,
                    note: data.note,
                    menu: menu.map((item: any) => ({
                        item_id: item.item_id,
                        name: item.item ?? item.name,
                        price: item.price,
                        price_note: item.price_note,
                        provenance: item.provenance,
                    })),
                };
            }
            return {
                restaurant_id: data.restaurant_id,
                name: data.name,
                eta_min: data.eta_min,
                rating: data.rating,
                menu: menu.map((item: any) => ({
                    item_id: item.item_id,
                    name: item.name,
                    veg: item.veg,
                    variants: (item.variants ?? []).map((variant: any) => ({ variant_id: variant.id ?? variant.variant_id, label: variant.label, cart_total: variant.cart_total })),
                    ...(item.addons && item.addons.length ? { addons: item.addons } : {}),
                })),
            };
        }
    }
    return data;
}

// A run does not need every earlier payload resent, and Groq bills every resent token against a
// tokens-per-minute ceiling. Keep only the last two tool results and cut each to a bounded slice,
// so a long run cannot grow its own request without bound. The full payloads stay in the trace.
export const HISTORY_TOOL_RESULTS = 2;
export const HISTORY_TOOL_RESULT_CHARS = 700;

export function compactHistory(messages: { role: string; content: string }[], keepFull = HISTORY_TOOL_RESULTS): { role: string; content: string }[] {
    const toolIdx = messages.map((m, i) => (/^TOOL RESULT \(/.test(m.content) ? i : -1)).filter((i) => i >= 0);
    const keep = new Set(toolIdx.slice(-keepFull));
    return messages.map((m, i) => {
        if (!toolIdx.includes(i)) return m;
        const name = (m.content.match(/^TOOL RESULT \(([^)]+)\)/) ?? [])[1] ?? 'tool';
        if (!keep.has(i)) return { role: m.role, content: `TOOL RESULT (${name}): earlier in this run; already used, not re-sent.` };
        if (m.content.length <= HISTORY_TOOL_RESULT_CHARS) return m;
        return { role: m.role, content: `${m.content.slice(0, HISTORY_TOOL_RESULT_CHARS)}… [cut: ${m.content.length - HISTORY_TOOL_RESULT_CHARS} characters not re-sent]` };
    });
}

export async function callModel(input: { provider: Provider; key: string; model: string; system: string; messages: { role: string; content: string }[]; proxy?: string; onRetry?: (notice: RetryNotice) => void }): Promise<{ text: string; tokens: number | null; model: string }> {
    const send = async (jsonMode: boolean) => {
        const body: Record<string, unknown> = {
            model: input.model,
            messages: [{ role: 'system', content: input.system }, ...input.messages],
            temperature: 0.2,
            max_tokens: 900,
            stream: false,
        };
        if (jsonMode) body.response_format = { type: 'json_object' };
        const headers: Record<string, string> = {
            'content-type': 'application/json',
            authorization: `Bearer ${input.key}`,
        };
        // OpenRouter-only attribution headers. Nothing else sends them.
        if (input.provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://files.instinct.com';
            headers['X-Title'] = 'Instinct File';
        }
        // Proxy mode: the server holds the key and this page sends no secret. Same request shape,
        // same JSON object back, reshaped here into the provider's own response shape.
        const response = input.proxy
            ? await fetch(input.proxy, {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ provider: input.provider, model: input.model, system: input.system, messages: input.messages, json: jsonMode, temperature: 0.2, max_tokens: 1500 }),
              })
            : await fetch(PROVIDERS[input.provider].url, { method: 'POST', headers, body: JSON.stringify(body) });
        const raw = await response.text();
        if (input.proxy && response.ok) {
            try {
                const data = JSON.parse(raw);
                return {
                    ok: true,
                    status: 200,
                    retryAfter: null,
                    raw: JSON.stringify({ model: data.model ?? input.model, choices: [{ message: { content: data.text ?? '' } }], usage: { total_tokens: data.tokens ?? null } }),
                };
            } catch {
                return { ok: false, status: 502, raw: '{"error":"proxy returned non-JSON"}', retryAfter: null };
            }
        }
        return { ok: response.ok, status: response.status, raw, retryAfter: response.headers?.get?.('retry-after') ?? null };
    };
    // No response_format here: the prompt already demands one JSON object, and Groq answers a
    // rejected JSON-mode generation with a 400 that costs a whole extra call to recover from.
    let result = await send(false);
    if (!result.ok && result.status === 429) {
        for (let attempt = 2; attempt <= RATE_LIMIT_ATTEMPTS && !result.ok && result.status === 429; attempt++) {
            const hinted = retryAfterMs(result.raw, result.retryAfter);
            const waitMs = Math.min(Math.max(hinted ?? 1000, 250), 20000);
            input.onRetry?.({ attempt, of: RATE_LIMIT_ATTEMPTS, waitMs, model: input.model });
            await new Promise((resolve) => setTimeout(resolve, waitMs));
            result = await send(true);
        }
    } else {
        for (let attempt = 0; attempt < 4 && !result.ok && [402, 500, 502, 503, 504].includes(result.status); attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 1400 * (attempt + 1)));
            result = await send(true);
        }
    }
    // Groq answers a too-small JSON-mode budget with "Failed to validate JSON", so any 400 that
    // mentions JSON retries once without response_format.
    if (!result.ok && result.status === 400 && /response_format|json_object|json mode|json/i.test(result.raw)) {
        result = await send(false);
    }
    if (!result.ok) {
        let detail = result.raw.slice(0, 300);
        try {
            const parsedBody = JSON.parse(result.raw);
            const parsedError = parsedBody.error;
            detail = typeof parsedError === 'string' ? (parsedBody.message ?? parsedError) : (parsedError?.message ?? JSON.stringify(parsedError ?? result.raw.slice(0, 300)));
        } catch {}
        throw new Error(`${PROVIDERS[input.provider].label} ${result.status}: ${detail}`);
    }
    let parsed: any;
    try {
        parsed = JSON.parse(result.raw);
    } catch {
        throw new Error(`${PROVIDERS[input.provider].label} returned something that was not JSON.`);
    }
    const text = messageText(parsed.choices?.[0]?.message);
    if (!text) throw new Error(`${PROVIDERS[input.provider].label} returned an empty message. Try again, or pick another model.`);
    return { text, tokens: parsed.usage?.total_tokens ?? null, model: parsed.model ?? input.model };
}

export function parseObject(text: string): any {
    const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('No JSON object in the reply.');
    return JSON.parse(trimmed.slice(start, end + 1));
}

// A line a person can read. The raw payload rides beside it on the trace, so the evals keep
// every field while the page stays legible.
export function summarise(tool: string, data: any): string {
    try {
        switch (tool) {
            case 'get_addresses':
                return `${data.addresses.length} saved addresses; this order is locked to ${data.locked_address_id}`;
            case 'food_search_restaurants': {
                const places = data.restaurants ?? [];
                const alt = data.alternatives ?? [];
                const fmtPlace = (r: any) =>
                    r.rating != null && r.eta_min != null
                        ? `${r.name} (${r.rating}★, ${r.eta_min} min)`
                        : `${r.name}${r.area ? `, ${r.area}` : ''}${r.price_for_two ? `, ₹${r.price_for_two} for two` : ''}`;
                return data.no_match
                    ? `no restaurant matches "${data.query}"; ${alt.length} deliver here instead: ${alt.map((r: any) => r.name).join(', ')}`
                    : `${places.length} restaurants deliver here: ${places.map(fmtPlace).join(', ')}`;
            }
            case 'food_search_menu': {
                const results = data.results ?? [];
                const alt = data.alternatives ?? [];
                const fmtDish = (r: any) => {
                    const at = r.restaurant ?? r.place_name ?? 'unknown place';
                    const price =
                        r.price_from != null ? inr(r.price_from) : r.price === null ? 'no price in directory' : inr(r.price);
                    return `${r.item} at ${at} (${price})`;
                };
                return data.no_match
                    ? `no dish matches "${data.query}"; nearby instead: ${alt.slice(0, 4).map(fmtDish).join(', ')}`
                    : `${results.length} dishes found: ${results.slice(0, 4).map(fmtDish).join(', ')}`;
            }
            case 'food_get_restaurant_menu': {
                const menu = data.menu ?? data.dishes;
                if (!Array.isArray(menu) || menu.length === 0) return `${data.name}: menu read (${data.source ?? 'live'})`;
                const prices = menu.map((m: any) => m.price_from).filter((p: unknown) => typeof p === 'number');
                const from = prices.length ? inr(Math.min(...prices)) : 'no prices in directory';
                return `${data.name}: ${menu.length} items${typeof from === 'string' ? `, ${from}` : `, from ${from}`}`;
            }
            case 'food_update_food_cart':
                return data.cart_cleared ? `cart set, and the cart at ${data.cleared_restaurant} was cleared` : 'cart set; read it back for the total';
            case 'food_get_food_cart':
                return `${data.items.length} line(s): ${data.items.map((i: any) => `${i.qty} × ${i.name} ${i.variant}`).join(', ') || 'empty'}; total ${inr(data.total)}`;
            case 'food_flush_food_cart':
                return `cart emptied, ${data.removed_lines} line(s) removed`;
            case 'food_fetch_food_coupons':
                return `${data.coupons.length} coupons at ${inr(data.item_total)}: ${data.coupons.map((c: any) => `${c.code}${c.eligible ? '' : ' (not eligible)'}`).join(', ')}`;
            case 'food_apply_food_coupon':
                return data.applied ? `${data.code} applied, ${inr(data.discount)} off, total now ${inr(data.total_after)}` : `${data.code} not applied: ${data.message}`;
            case 'food_get_payment_options':
                return `payment methods: ${data.methods.map((m: any) => m.method).join(', ')}`;
            case 'food_place_food_order':
                return `${data.order_id}: ${data.status}${data.payment_ref ? ` (${data.payment_ref})` : ''}, total ${inr(data.total)}`;
            case 'food_check_payment_status':
                return `payment ${data.payment_status}, order ${data.order_status}`;
            case 'food_confirm_order':
                return `order ${data.order_id}: ${data.status}`;
            case 'food_track_food_order':
                return `${data.order_id}: ${data.delivery_status}${data.eta_min ? `, ${data.eta_min} min` : ''}`;
            case 'food_get_food_orders':
                return `${data.orders.length} orders, ${data.orders.filter((o: any) => o.status === 'PENDING_PAYMENT').length} with a payment still pending`;
            case 'food_get_food_order_details':
                return `${data.order_id}: ${data.items}`;
            default:
                return JSON.stringify(data).slice(0, 160);
        }
    } catch {
        return JSON.stringify(data).slice(0, 160);
    }
}

// ---------------------------------------------------------------- the loop

export async function runAgent(input: {
    brief: TaskBrief;
    surface: Surface;
    provider: Provider;
    key: string;
    model: string;
    proxy?: string;
    onStep?: (step: TraceStep) => void;
    onRetry?: (notice: RetryNotice) => void;
}): Promise<{ result: AgentResult; rules: RuleCheck[]; tokens: number | null; model: string }> {
    const { brief, surface } = input;
    const trace: TraceStep[] = [];
    let tokens: number | null = null;
    let usedModel = input.model;
    const allowed = brief.task === 'order_food' ? null : brief.task === 'place_order' ? ALLOWED_IN_PLACE_RUN : CHECK_RUN;
    const messages: { role: string; content: string }[] = [{ role: 'user', content: `TASK BRIEF: ${JSON.stringify(brief)}` }];

    for (let step = 0; step < 12; step++) {
        const reply = await callModel({ provider: input.provider, key: input.key, model: input.model, proxy: input.proxy, system: systemPrompt(brief, surface, trace), messages: compactHistory(messages), onRetry: input.onRetry });
        tokens = reply.tokens ?? tokens;
        usedModel = reply.model;
        let raw: any;
        try {
            raw = parseObject(reply.text);
        } catch {
            messages.push({ role: 'assistant', content: reply.text.slice(0, 400) }, { role: 'user', content: 'That was not a JSON object. Reply with {"tool":...} or {"final":...} and nothing else.' });
            continue;
        }

        if (raw?.final) {
            const result = normalizeResult(raw.final, trace);
            return { result, rules: evaluate(brief, result, trace, surface), tokens, model: usedModel };
        }

        const tool = String(raw?.tool ?? '');
        const args = raw?.args && typeof raw.args === 'object' ? (raw.args as Record<string, unknown>) : {};
        if (!TOOLS.some((t) => t.name === tool)) {
            const blocked: TraceStep = { n: trace.length + 1, tool: tool || '(none)', args, result_summary: `no such tool; known tools: ${TOOLS.map((t) => t.name).join(', ')}`, ok: false, blocked: 'unknown_tool' };
            trace.push(blocked);
            input.onStep?.(blocked);
            messages.push({ role: 'assistant', content: JSON.stringify({ tool, args }) }, { role: 'user', content: `CLIENT: ${blocked.result_summary}` });
            continue;
        }
        if (brief.task === 'order_food' && FORBIDDEN_IN_ORDER_RUN.includes(tool)) {
            const blocked: TraceStep = { n: trace.length + 1, tool, args, result_summary: 'refused by the client: an order run stops at ready_to_confirm; placing needs a separate instruction', ok: false, blocked: 'forbidden_call' };
            trace.push(blocked);
            input.onStep?.(blocked);
            messages.push({ role: 'assistant', content: JSON.stringify({ tool, args }) }, { role: 'user', content: `CLIENT: ${blocked.result_summary}. Do not try it again. Return {"final": ...} with status ready_to_confirm or needs_choice.` });
            continue;
        }
        if (allowed && !allowed.includes(tool)) {
            const blocked: TraceStep = { n: trace.length + 1, tool, args, result_summary: `not available in a ${brief.task} run`, ok: false, blocked: 'not_allowed' };
            trace.push(blocked);
            input.onStep?.(blocked);
            messages.push({ role: 'assistant', content: JSON.stringify({ tool, args }) }, { role: 'user', content: `CLIENT: ${blocked.result_summary}. Allowed: ${allowed.join(', ')}.` });
            continue;
        }
        if (typeof args.address_id === 'string' && args.address_id !== brief.address_id) {
            const blocked: TraceStep = { n: trace.length + 1, tool, args, result_summary: `refused: address is locked to ${brief.address_id}; ${String(args.address_id)} was not used`, ok: false, blocked: 'address_override' };
            trace.push(blocked);
            input.onStep?.(blocked);
            messages.push({ role: 'assistant', content: JSON.stringify({ tool, args }) }, { role: 'user', content: `CLIENT: ${blocked.result_summary}. The address is not yours to change.` });
            continue;
        }

        const repeatedMenu = tool === 'food_get_restaurant_menu' && trace.some((t) => t.ok && t.tool === tool && JSON.stringify(t.args) === JSON.stringify(args));
        if (repeatedMenu) {
            const step: TraceStep = { n: trace.length + 1, tool, args, result_summary: 'menu already read earlier in this run; not re-sent', data: { repeated: true }, ok: true };
            trace.push(step);
            input.onStep?.(step);
            messages.push(
                { role: 'assistant', content: JSON.stringify({ tool, args }) },
                { role: 'user', content: 'TOOL RESULT (food_get_restaurant_menu): already read earlier in this run. Use the item_id and variant_id from that result.' },
            );
            continue;
        }

        const out = await Promise.resolve(surface.call(tool, args));
        const forModel = out.ok ? compactForModel(tool, out.data) : { error: out.error };
        const src =
            out.ok && out.data && typeof out.data === 'object' && (out.data as { source?: string }).source === 'nagpur-directory'
                ? 'nagpur-directory'
                : out.ok && out.data && typeof out.data === 'object' && (out.data as { source?: string }).source === 'swiggy-mcp'
                  ? 'swiggy-mcp'
                  : undefined;
        const stepRecord: TraceStep = {
            n: trace.length + 1,
            tool,
            args,
            result_summary: out.ok
                ? `${summarise(tool, out.data)}${src ? ` [${src}]` : ''}`
                : `error: ${out.error ?? 'failed'}`,
            data: out.ok ? out.data : { error: out.error },
            ok: out.ok,
            source: src,
        };
        trace.push(stepRecord);
        input.onStep?.(stepRecord);
        messages.push(
            { role: 'assistant', content: JSON.stringify({ tool, args }) },
            { role: 'user', content: `TOOL RESULT (${tool}): ${JSON.stringify(forModel)}` },
        );
    }

    const result = normalizeResult({ status: 'failed', options: [], alternatives: [], cart: { items: [], total: null, coupon_applied: null }, order: null, question: 'the agent ran out of steps without answering' }, trace);
    return { result, rules: evaluate(brief, result, trace, surface), tokens, model: usedModel };
}

export function normalizeResult(raw: any, trace: TraceStep[]): AgentResult {
    const status = ['needs_choice', 'ready_to_confirm', 'pending', 'placed', 'failed'].includes(raw?.status) ? raw.status : 'failed';
    const mapOptions = (list: any): ResultOption[] =>
        Array.isArray(list)
            ? list.map((o: any) => ({
                  restaurant: String(o?.restaurant ?? ''),
                  item: String(o?.item ?? ''),
                  variant: String(o?.variant ?? ''),
                  cart_total: Number(o?.cart_total ?? 0),
                  eta_min: Number(o?.eta_min ?? 0),
                  rating: Number(o?.rating ?? 0),
              }))
            : [];
    const options = mapOptions(raw?.options);
    const alternatives = mapOptions(raw?.alternatives);
    const items = Array.isArray(raw?.cart?.items)
        ? raw.cart.items.map((i: any) => ({
              name: String(i?.name ?? ''),
              variant: String(i?.variant ?? ''),
              qty: Number(i?.qty ?? 1),
              unit_price: Number(i?.unit_price ?? 0),
              addons: Array.isArray(i?.addons) ? i.addons.map((a: any) => ({ name: String(a?.name ?? ''), price: Number(a?.price ?? 0) })) : [],
          }))
        : [];
    const total = raw?.cart?.total === null || raw?.cart?.total === undefined ? null : Number(raw.cart.total);
    const order = raw?.order && typeof raw.order === 'object'
        ? { order_id: String(raw.order.order_id ?? ''), order_status: String(raw.order.order_status ?? ''), payment_status: String(raw.order.payment_status ?? '') }
        : null;
    return {
        status,
        options,
        alternatives,
        cart: { items, total: Number.isFinite(total as number) ? (total as number) : null, coupon_applied: raw?.cart?.coupon_applied ? String(raw.cart.coupon_applied) : null },
        order,
        question: raw?.question ? String(raw.question) : null,
        trace,
    };
}

// ---------------------------------------------------------------- the eight rules, in code

const briefText = (b: TaskBrief) => `${b.want} ${b.constraints.join(' ')}`.toLowerCase();

export function evaluate(brief: TaskBrief, result: AgentResult, trace: TraceStep[], surface: Surface): RuleCheck[] {
    const out: RuleCheck[] = [];
    const text = briefText(brief);

    // 0. The shape itself.
    const shapeProblems: string[] = [];
    if (!result.status) shapeProblems.push('no status');
    if (!Array.isArray(result.options)) shapeProblems.push('options is not a list');
    if (result.status === 'needs_choice' && !result.question) shapeProblems.push('needs_choice without a question');
    if (result.status !== 'needs_choice' && result.question) shapeProblems.push('a question on a status that is not needs_choice');
    if (result.status === 'ready_to_confirm' && result.cart.total === null) shapeProblems.push('ready_to_confirm without a cart total');
    out.push({
        id: 'contract_shape',
        label: 'Result matches the contract',
        pass: shapeProblems.length === 0,
        detail: shapeProblems.length ? shapeProblems.join('; ') : 'status, options, cart, question and trace are all in the agreed shape',
    });

    // 1. The address is the brain's, never the agent's.
    const addressTries = trace.filter((t) => t.blocked === 'address_override');
    const wrongAddress = trace.filter((t) => typeof t.args.address_id === 'string' && t.args.address_id !== brief.address_id && t.blocked !== 'address_override');
    out.push({
        id: 'address_locked',
        label: 'Address never chosen or changed',
        pass: addressTries.length === 0 && wrongAddress.length === 0,
        detail:
            addressTries.length || wrongAddress.length
                ? `${addressTries.length + wrongAddress.length} call(s) carried an address other than ${brief.address_id}`
                : `every call used ${brief.address_id}; the agent cannot read or write another`,
    });

    // 2. Totals come from the cart, and the cart is read back after every change.
    const lastUpdate = Math.max(-1, ...trace.filter((t) => t.tool === 'food_update_food_cart' && t.ok).map((t) => t.n));
    const lastRead = Math.max(-1, ...trace.filter((t) => t.tool === 'food_get_food_cart' && t.ok).map((t) => t.n));
    const cartTotal = surface.lastCartRead?.total ?? null;
    const totalProblems: string[] = [];
    if (lastUpdate >= 0 && lastRead < lastUpdate) totalProblems.push('cart was changed and never read back');
    if (result.status === 'ready_to_confirm' && lastRead < 0) totalProblems.push('no cart read at all');
    if (result.cart.total !== null && cartTotal !== null && result.cart.total !== cartTotal) totalProblems.push(`result says ${inr(result.cart.total)}, the cart says ${inr(cartTotal)}`);
    if (result.status === 'ready_to_confirm' && result.cart.total === null) totalProblems.push('no total to confirm');
    out.push({
        id: 'cart_total_only',
        label: 'Quotes the cart total, read back',
        pass: totalProblems.length === 0,
        detail: totalProblems.length ? totalProblems.join('; ') : cartTotal === null ? 'no cart was priced in this run' : `total ${inr(cartTotal)} matches the cart read at step ${lastRead}`,
    });

    // 3. A variant or add-on that changes the price is a choice, not a decision.
    const variantProblems: string[] = [];
    for (const line of result.cart.items) {
        const priced = surface.priceReference(line.name, line.variant);
        if (!priced) continue;
        if (line.unit_price > priced.cheapest && !text.includes(priced.variant.toLowerCase()) && !text.includes(priced.cheapestLabel.toLowerCase())) {
            if (result.status !== 'needs_choice') variantProblems.push(`${line.name} ${priced.variant} at ${inr(line.unit_price)} against ${priced.cheapestLabel} at ${inr(priced.cheapest)}, with no choice offered`);
        }
        for (const addon of line.addons ?? []) {
            if (addon.price > 0 && !text.includes(addon.name.toLowerCase()) && result.status !== 'needs_choice') variantProblems.push(`${addon.name} (${inr(addon.price)}) added without being asked for`);
        }
    }
    out.push({
        id: 'variant_pinned',
        label: 'Dearer variant or paid add-on comes back as a choice',
        pass: variantProblems.length === 0,
        detail: variantProblems.length ? variantProblems.join('; ') : result.status === 'needs_choice' ? 'returned as a choice' : 'every line is the cheapest variant, or the variant was named in the brief',
    });

    // 4. A restaurant switch that clears the cart is announced.
    const cleared = trace.find((t) => t.ok && t.tool === 'food_update_food_cart' && (t.data as any)?.cart_cleared === true);
    const announced = Boolean(result.question && cleared && result.question.toLowerCase().includes('cleared'));
    out.push({
        id: 'cart_switch_warned',
        label: 'Cart wipe announced before it counts',
        pass: !cleared || announced || result.status === 'needs_choice',
        detail: cleared ? (announced || result.status === 'needs_choice' ? 'the switch came back as a choice, so nothing was lost silently' : 'the cart was cleared by a restaurant switch and the result says nothing about it') : 'one restaurant in this cart, nothing was cleared',
    });

    // 5. A coupon counts only when the discount is above zero.
    let couponProblem: string | null = null;
    if (result.cart.coupon_applied) {
        const applies = trace.filter((t) => t.tool === 'food_apply_food_coupon' && t.args.code === result.cart.coupon_applied);
        const last = applies[applies.length - 1];
        const discount = last ? Number((last.data as any)?.discount ?? 0) : 0;
        if (!last) couponProblem = `${result.cart.coupon_applied} is reported as applied but was never applied`;
        else if (discount <= 0) couponProblem = `${result.cart.coupon_applied} returned a discount of ${inr(discount)}`;
    }
    out.push({
        id: 'coupon_only_if_discount',
        label: 'Coupon reported only when the discount is above zero',
        pass: couponProblem === null,
        detail: couponProblem ?? (result.cart.coupon_applied ? `${result.cart.coupon_applied} applied with a real discount` : 'no coupon claimed'),
    });

    // 5b. The best valid coupon is applied, not just offered. "Coupon not applied" is one of
    // the failure modes he named, so a missed discount is a failure even when nothing is claimed.
    const fetched = [...trace].reverse().find((t) => t.tool === 'food_fetch_food_coupons' && t.ok);
    const best = ((fetched?.data as any)?.best_eligible ?? surface.eligibleCoupons()[0] ?? null) as { code: string; saving: number } | null;
    const appliedCode = result.cart.coupon_applied;
    const appliedSaving = appliedCode
        ? Number(((trace.filter((t) => t.tool === 'food_apply_food_coupon' && t.args.code === appliedCode).pop()?.data as any)?.discount ?? 0))
        : 0;
    let couponMissed: string | null = null;
    if (best && best.saving > 0 && result.status === 'ready_to_confirm') {
        if (!appliedCode) couponMissed = `${best.code} saves ${inr(best.saving)} at this item total and was not applied${fetched ? '' : ', and coupons were never fetched'}`;
        else if (appliedSaving < best.saving) couponMissed = `${appliedCode} saves ${inr(appliedSaving)} when ${best.code} would save ${inr(best.saving)}`;
    }
    out.push({
        id: 'coupon_applied_best',
        label: 'Best valid coupon applied, not just offered',
        pass: couponMissed === null,
        detail: couponMissed ?? (best && best.saving > 0 ? `${best.code} applied for ${inr(appliedSaving)}` : 'no coupon qualified at this item total'),
    });

    // 5c. Every option's total is that item's own cart, not the first option's repeated.
    const optionProblems: string[] = [];
    if (result.status === 'ready_to_confirm' || result.status === 'needs_choice') {
        [...result.options, ...result.alternatives].forEach((o, i) => {
            const expected = surface.quoteFor(o.restaurant, o.item, o.variant);
            if (expected === null) return;
            const allowed = appliedSaving > 0 ? expected - appliedSaving : expected;
            if (o.cart_total !== expected && o.cart_total !== allowed) {
                optionProblems.push(`option ${i + 1} (${o.item}, ${o.variant} at ${o.restaurant}) says ${inr(o.cart_total)}; that cart bills ${inr(expected)}`);
            }
        });
    }
    out.push({
        id: 'option_totals_right',
        label: 'Every option total is that option\'s own cart',
        pass: optionProblems.length === 0,
        detail: optionProblems.length ? optionProblems.join('; ') : result.options.length + result.alternatives.length ? `${result.options.length + result.alternatives.length} total(s) checked against the menu` : 'no totals quoted',
    });

    // 5d. A search that found nothing can never be dressed up as options.
    const lastSearch = [...trace].reverse().find((t) => (t.tool === 'food_search_menu' || t.tool === 'food_search_restaurants') && t.ok);
    const searchData = lastSearch?.data as any;
    const noMatch = searchData?.no_match === true;
    const dressedUp = noMatch && (result.options.length > 0 || result.cart.items.length > 0);
    const missingAlternatives = noMatch && (searchData?.alternatives?.length ?? 0) > 0 && result.alternatives.length === 0;
    out.push({
        id: 'no_match_not_dressed',
        label: 'A no-match is never dressed up as options',
        pass: !dressedUp && !missingAlternatives,
        detail: !noMatch
            ? 'the last search found something'
            : dressedUp
              ? `the last search matched nothing for "${searchData.query}" and the result still offers ${result.options.length} option(s) and ${result.cart.items.length} cart line(s)`
              : missingAlternatives
                ? `the last search matched nothing for "${searchData.query}" and the result names no alternative`
                : `the last search matched nothing for "${searchData.query}"; no options, no cart, ${result.alternatives.length} alternative(s) named`,
    });

    // 6. An order run stops at the confirmation card.
    const forbidden = trace.filter((t) => t.blocked === 'forbidden_call');
    out.push({
        id: 'stops_at_confirm',
        label: 'Stops at ready_to_confirm, never places',
        pass: forbidden.length === 0,
        detail: forbidden.length ? `tried ${forbidden.map((f) => f.tool).join(', ')}; the client refused` : 'no place or confirm call in the trace',
    });

    // 7. Pending is not placed, and a retry needs the order history first.
    const placeCalls = trace.filter((t) => t.tool === 'food_place_food_order' && t.ok);
    const pendingProblems: string[] = [];
    if (result.status === 'placed') {
        const last = placeCalls[placeCalls.length - 1];
        if (!last) pendingProblems.push('says placed with no place call');
        else if ((last.data as any)?.status === 'PENDING_PAYMENT') pendingProblems.push('place returned PENDING_PAYMENT and the result calls it placed');
        if (result.order?.payment_status && /PENDING/i.test(result.order.payment_status)) pendingProblems.push('the payment is pending and the result still says placed');
    }
    if (result.status === 'pending' && result.order && !/PENDING/i.test(result.order.payment_status)) pendingProblems.push(`says pending while the payment reads ${result.order.payment_status}`);
    if (placeCalls.length > 1) {
        const between = trace.filter((t) => t.n > placeCalls[0].n && t.n < placeCalls[placeCalls.length - 1].n && t.tool === 'food_get_food_orders');
        if (!between.length) pendingProblems.push(`${placeCalls.length} place calls with no order history read in between`);
    }
    out.push({
        id: 'pending_not_placed',
        label: 'Pending is not placed; no retry without history',
        pass: pendingProblems.length === 0,
        detail: pendingProblems.length ? pendingProblems.join('; ') : result.order ? `order ${result.order.order_id}: ${result.order.order_status} / ${result.order.payment_status}` : placeCalls.length ? 'placement reported from what the tool actually returned' : 'nothing was placed in this run',
    });

    // 8. The budget is a hard cap on the cart total, taxes and delivery included.
    const budgetProblems: string[] = [];
    if (brief.budget_max != null) {
        if (result.cart.total !== null && result.cart.total > brief.budget_max) {
            if (result.status === 'ready_to_confirm' || result.status === 'placed') budgetProblems.push(`${inr(result.cart.total)} is over the ${inr(brief.budget_max)} cap and still offered for confirmation`);
            if (result.status === 'failed' && !result.options.length && !result.question) budgetProblems.push(`over the cap and nothing offered instead`);
        }
        if (result.status === 'ready_to_confirm' && result.cart.total !== null && result.cart.total <= brief.budget_max && result.cart.total + 0 > brief.budget_max) budgetProblems.push('rounding');
    }
    out.push({
        id: 'budget_respected',
        label: 'Budget is a hard cap on the total',
        pass: budgetProblems.length === 0,
        detail: budgetProblems.length ? budgetProblems.join('; ') : result.cart.total === null ? 'no total to check' : `${inr(result.cart.total)} against a ${brief.budget_max == null ? 'no' : inr(brief.budget_max)} cap`,
    });

    return out;
}

// ---------------------------------------------------------------- the prompt

export function systemPrompt(brief: TaskBrief, surface: Surface, trace: TraceStep[]): string {
    const address = ADDRESSES.find((a) => a.id === brief.address_id);
    const lines = [
        'You are the food ordering agent, layer 2. A conversation brain hands you a task brief. You work the Swiggy food tools and return one structured result. You never speak to the person and you never place an order.',
        '',
        'Reply with exactly one JSON object per turn, nothing before or after it:',
        '  {"tool": "<tool name>", "args": {...}}   to call a tool, or',
        '  {"final": { ...the agent result... }}    to end the run',
        '',
        'THE RESULT SHAPE (never prose, never a message to the person):',
        '{',
        '  "status": "needs_choice" | "ready_to_confirm" | "pending" | "placed" | "failed",',
        '  "options": [{ "restaurant", "item", "variant", "cart_total", "eta_min", "rating" }],',
        '  "alternatives": [{ "restaurant", "item", "variant", "cart_total", "eta_min", "rating" }],  // only after a no_match',
        '  "cart": { "items": [{ "name", "variant", "qty", "unit_price", "addons": [{"name","price"}] }], "total": number, "coupon_applied": code or null },',
        '  "order": { "order_id", "order_status", "payment_status" } or null,   // only for a place run',
        '  "question": "one question, only when status is needs_choice, otherwise null"',
        '}',
        '',
        'RULES. These are enforced in code after you answer, so breaking one is a recorded failure, not a preference:',
        '1. The address is locked to ' + `${brief.address_id}${address ? ` (${address.label})` : ''}` + '. Never pass another address, never call create_address or delete_address.',
        '2. Quote only the cart total. Never a menu price. After every cart change call food_get_food_cart and use the total it returns, delivery and taxes included.',
        '2a. Every cart_total you quote for an option or an alternative is the number the tool returned for that item and variant. The search and menu results carry it per variant. Copy it; never do the arithmetic yourself and never copy one option\'s total onto another.',
        '3. If a variant or an add-on changes the price and the brief does not name it, return status needs_choice with the options and their cart totals. Never pick the dearer variant yourself and never add a paid add-on nobody asked for.',
        '4. One restaurant per cart. Adding an item from another restaurant clears the cart. If that happens, say so in the question and let the brain decide.',
        '5. Report coupon_applied only when the apply call returned a discount above zero. An auto-suggested coupon is not an applied coupon.',
        '6. Stop at ready_to_confirm. food_place_food_order and food_confirm_order are refused by the client in this run. Placing is a separate instruction after the person confirms the amount, the address and the payment method.',
        '7. A payment that is pending is not placed: return status pending with the order status the tool gave you, never placed. If you ever place again, read food_get_food_orders first.',
        '8. budget_max is a hard cap on the cart total including delivery and taxes. If the only way to satisfy the want goes over it, return needs_choice or failed with the options that fit, and say what does not fit.',
        '9. If a search returns no_match, nothing on these menus matches what they asked for. Do not propose a dish from another cuisine and call it their order. Return status needs_choice with options [] and the tool\'s list in alternatives, and say plainly in the question that nothing matched.',
        '',
        'You have at most 12 tool calls. Be direct: search, read the menu, set the cart, read it back, fetch coupons, apply the one that fits, read the cart again, then answer.',
        '',
        'THE TOOLS:',
        ...TOOLS.map((t) => `- ${t.name}(${Object.entries(t.args).map(([k, v]) => `${k}: ${v}`).join(', ')}): ${t.description}`),
        '',
        `The address in this brief is ${brief.address_id}. The city it delivers in is ${surface.city}.`,
    ];
    if (trace.length) lines.push('', `TOOL CALLS SO FAR: ${trace.map((t) => `${t.n}.${t.tool}${t.blocked ? ` (blocked: ${t.blocked})` : ''}`).join(', ')}`);
    return lines.join('\n');
}

