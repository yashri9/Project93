// Layer 1: the conversation brain.
// Everything the model is allowed to decide lives here as prompt text.
// Everything the model is NOT allowed to decide lives here as code: gates, idempotency,
// the simulated agents, and the checks that label each turn for the eval set.

export type Provider = 'openrouter' | 'xai' | 'google' | 'groq';
export type ModelOption = { id: string; label: string };

// A pinned model per provider, plus an ordered fallback list used only when a call fails
// empty, times out, or errors. The auto-router is not used: it picks a different model per
// call and several of them return nothing.
export const PROVIDERS: Record<Provider, { label: string; url: string; models: ModelOption[]; defaultModel: string; fallbacks: string[]; keyHint: string }> = {
    openrouter: {
        label: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        models: [
            { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B' },
            { id: 'particle-ai/particle-1:free', label: 'Particle-1' },
            { id: 'recursive/flint-v1.1:free', label: 'Flint 1.1' },
            { id: 'x-ai/grok-4.7', label: 'Grok 4.7' },
        ],
        defaultModel: 'google/gemma-4-26b-a4b-it:free',
        fallbacks: ['particle-ai/particle-1:free', 'recursive/flint-v1.1:free'],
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
        fallbacks: ['grok-4-fast'],
        keyHint: 'xai-...',
    },
    google: {
        label: 'Gemini',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        models: [
            { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 lite' },
            { id: 'gemini-3.5-flash', label: 'Gemini 3.5 flash' },
        ],
        defaultModel: 'gemini-3.5-flash-lite',
        fallbacks: ['gemini-3.5-flash'],
        keyHint: 'AIza...',
    },
    groq: {
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        models: [{ id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' }],
        defaultModel: 'openai/gpt-oss-120b',
        // One model, no chain: a fallback would quietly answer as a different model than the
        // one the trace names. A failure surfaces with the model's own error instead.
        fallbacks: [],
        keyHint: 'gsk_...',
    },
};

// OpenRouter is switched off at his request: no provider option, no models, no attribution
// headers, no key field. The code stays here behind this flag so it can come back without a
// rewrite. Turning it back on also needs https://openrouter.ai added to file.json's origins,
// because a hosted File can only reach origins named there.
export const OPENROUTER_ENABLED = false;
// His call on 25 Dec: Groq runs the page, on openai/gpt-oss-120b. The Gemini path stays in the
// source, working, behind this flag; turning it back on is one line and needs no rewrite.
// Gemini stays listed in file.json's origins for the same reason.
export const GEMINI_ENABLED = false;
export const GROQ_ENABLED = true;
export const ENABLED_PROVIDERS: Provider[] = [
    ...(GROQ_ENABLED ? (['groq'] as Provider[]) : []),
    ...(GEMINI_ENABLED ? (['google'] as Provider[]) : []),
    ...(OPENROUTER_ENABLED ? (['openrouter'] as Provider[]) : []),
];
export const DEFAULT_PROVIDER: Provider = ENABLED_PROVIDERS[0] ?? 'groq';
export const DEFAULT_MODEL = PROVIDERS[DEFAULT_PROVIDER].defaultModel;

export type Item = { name: string; variant: string; qty: number; price_inr: number };

export type BrainState = {
    address_id: string | null;
    address_label: string | null;
    address_source: 'user_stated' | 'inferred' | null;
    budget_inr: number | null;
    merchant: string | null;
    items: Item[];
    bill: { provider: string; amount_inr: number; due: string } | null;
    payment_method: string | null;
    preferences: string[];
    last_result: string | null;
};

export type Proposal = {
    kind: 'order' | 'payment';
    summary: string;
    amount_inr: number;
    recipient: string;
    merchant: string | null;
    address_id: string | null;
    address_source: 'user_stated' | 'inferred' | null;
    items: Item[];
    coupon_applied: string | null;
    warnings: string[];
    instruction_id?: string;
};

export type Envelope = {
    intent: string;
    reply: string;
    state: BrainState;
    next: 'ask' | 'delegate' | 'propose' | 'reply';
    question: string | null;
    delegate: FoodBrief | null;
    proposal: Proposal | null;
};

export type Check = { id: string; label: string; hit: boolean; detail: string };

// The brain-to-agent contract. The brain locks the address and the budget; the agent
// returns facts and a status, never prose to the person, and never places anything.
export type FoodBrief = {
    task: 'order_food' | 'order_grocery' | 'pay_bill' | 'send_money';
    address_id: string | null;
    want: string;
    budget_max: number | null;
    constraints: string[];
    confirm_before_pay: true;
};

export type AgentOption = { restaurant: string; item: string; variant: string; cart_total: number; eta_min: number; rating: number };
export type AgentResult = {
    status: 'needs_choice' | 'ready_to_confirm' | 'placed' | 'failed' | 'no_match';
    options: AgentOption[];
    cart: { items: { name: string; variant: string; qty: number; price_inr: number }[]; total: number; coupon_applied: string | null; delivery_fee_inr?: number };
    question: string | null;
    trace: { tool: string; args: Record<string, unknown>; result_summary: string; agent?: string; stub?: boolean; source?: string; fallback?: string }[];
    note?: string;
};

export const INITIAL_STATE: BrainState = {
    address_id: null,
    address_label: null,
    address_source: null,
    budget_inr: null,
    merchant: null,
    items: [],
    bill: null,
    payment_method: null,
    preferences: [],
    last_result: null,
};

// ---------------------------------------------------------------- the saved world

// Sample data only. No real address, payee or bill belongs in a demo.
export type SavedAddress = { id: string; label: string; line: string; current?: boolean; city?: string };

export const DEMO_ADDRESSES: SavedAddress[] = [
    { id: 'addr_home_khamla', label: 'Home (sample), Khamla', line: 'Flat 4, Example Apartments, Khamla, Nagpur 440025', current: true },
    { id: 'addr_home_old', label: 'Home (sample), old flat, Bengaluru', line: 'Flat 7, Sample Residency, Whitefield, Bengaluru 560066', current: false },
    { id: 'addr_work', label: 'Office (sample), Sitabuldi', line: 'Floor 2, Example Complex, Sitabuldi, Nagpur 440012', current: false },
];

let runtimeAddresses: SavedAddress[] | null = null;

export function setSavedAddresses(list: SavedAddress[] | null) {
    runtimeAddresses = list?.length ? list : null;
}

export const ADDRESSES = DEMO_ADDRESSES;

export function savedAddresses(): SavedAddress[] {
    return runtimeAddresses ?? DEMO_ADDRESSES;
}

const FOOD = {
    merchant: 'Mughal Darbar, Pratap Nagar',
    eta_min: 42,
    delivery_fee_inr: 29,
    coupons: [{ code: 'WELCOME50', terms: '50 off on orders above 299', applies: true }],
    items: [
        { name: 'Chicken Dum Biryani', variants: [{ variant: 'Half', price_inr: 159 }, { variant: 'Full', price_inr: 289 }, { variant: 'Family pack, serves 4', price_inr: 528 }] },
        { name: 'Mutton Biryani', variants: [{ variant: 'Half', price_inr: 229 }, { variant: 'Full', price_inr: 419 }] },
        { name: 'Veg Biryani', variants: [{ variant: 'Half', price_inr: 129 }, { variant: 'Full', price_inr: 239 }] },
    ],
};

const GROCERY = {
    merchant: 'Blinkit, Khamla',
    eta_min: 11,
    delivery_fee_inr: 0,
    coupons: [] as { code: string; terms: string; applies: boolean }[],
    items: [
        { name: 'Amul Taaza milk', variants: [{ variant: '500 ml', price_inr: 29 }, { variant: '1 L', price_inr: 56 }] },
        { name: 'Eggs', variants: [{ variant: '6', price_inr: 54 }, { variant: '12', price_inr: 99 }] },
        { name: 'Basmati rice', variants: [{ variant: '1 kg', price_inr: 129 }, { variant: '5 kg', price_inr: 599 }] },
    ],
};

const PAYEES = [
    { name: 'Landlord (sample)', upi: 'landlord@examplebank' },
    { name: 'Sister (sample)', upi: 'sister@examplebank' },
];

const BILLS = [
    { provider: 'Electricity board (sample)', account: '0000 0000 0000', amount_inr: 1240, due: '28 Dec' },
    { provider: 'Mobile postpaid (sample)', account: '0000 0000 00', amount_inr: 599, due: '27 Dec' },
];

// The specialists the brain delegates to, built to the contract: a locked address, a hard
// budget, and a structured result whose status the brain must respect.
export function runAgent(brief: FoodBrief): AgentResult {
    const trace: AgentResult['trace'] = [];
    const task = brief.task;
    const catalog = task === 'order_grocery' ? GROCERY : task === 'order_food' ? FOOD : null;

    if (catalog) {
        const restaurant = catalog.merchant;
        trace.push({ tool: 'food_search_restaurants', args: { query: brief.want }, result_summary: `1 match: ${restaurant}` });
        trace.push({ tool: 'food_get_restaurant_menu', args: { restaurant }, result_summary: `${catalog.items.length} items, variants priced separately` });
        const wanted = catalog.items.find((item) => brief.want.toLowerCase().split(/\s+/).some((word) => word.length > 3 && item.name.toLowerCase().includes(word))) ?? catalog.items[0];
        const delivery = catalog.delivery_fee_inr;
        const options: AgentOption[] = wanted.variants.map((variant) => ({
            restaurant,
            item: wanted.name,
            variant: variant.variant,
            cart_total: variant.price_inr + delivery,
            eta_min: catalog.eta_min,
            rating: 4.0,
        }));
        trace.push({ tool: 'food_get_food_cart', args: {}, result_summary: 'cart empty; totals below are variant price plus delivery, no coupon applied' });
        const affordable = options.filter((option) => brief.budget_max == null || option.cart_total <= brief.budget_max);
        const dearest = affordable.length ? affordable.reduce((a, b) => (a.cart_total >= b.cart_total ? a : b)) : null;
        const coupon = catalog.coupons[0];
        const cart = dearest
            ? {
                  items: [{ name: wanted.name, variant: dearest.variant, qty: 1, price_inr: dearest.cart_total - delivery }],
                  total: dearest.cart_total,
                  coupon_applied: null,
                  delivery_fee_inr: delivery,
              }
            : { items: [], total: 0, coupon_applied: null, delivery_fee_inr: delivery };
        const status: AgentResult['status'] = !dearest ? 'failed' : options.length > 1 && affordable.length > 1 ? 'needs_choice' : 'ready_to_confirm';
        return {
            status,
            options,
            cart,
            question: status === 'needs_choice' ? `${wanted.name} comes in ${options.map((o) => `${o.variant} at ${o.cart_total}`).join(', ')}. Which one?` : null,
            trace,
            note: coupon ? `Coupon ${coupon.code} exists (${coupon.terms}) and is not applied yet.` : undefined,
        };
    }

    if (task === 'pay_bill') {
        trace.push({ tool: 'bills_list', args: {}, result_summary: `${BILLS.length} saved bills` });
        const bill = BILLS[0];
        return {
            status: 'ready_to_confirm',
            options: [{ restaurant: bill.provider, item: 'electricity bill', variant: bill.account, cart_total: bill.amount_inr, eta_min: 0, rating: 0 }],
            cart: { items: [{ name: `${bill.provider} bill`, variant: bill.account, qty: 1, price_inr: bill.amount_inr }], total: bill.amount_inr, coupon_applied: null },
            question: null,
            trace,
            note: `Due ${bill.due}. Paid only after you confirm.`,
        };
    }

    if (task === 'send_money') {
        trace.push({ tool: 'payments_saved_payees', args: {}, result_summary: `${PAYEES.length} saved payees` });
        const payee = PAYEES[0];
        return {
            status: 'ready_to_confirm',
            options: [{ restaurant: payee.name, item: 'UPI transfer', variant: payee.upi, cart_total: brief.budget_max ?? 0, eta_min: 0, rating: 0 }],
            cart: { items: [], total: brief.budget_max ?? 0, coupon_applied: null },
            question: null,
            trace,
            note: 'Pays the saved UPI id only.',
        };
    }

    return { status: 'failed', options: [], cart: { items: [], total: 0, coupon_applied: null }, question: null, trace, note: 'no such task' };
}

export function catalogFor(merchant: string | null) {
    if (!merchant) return null;
    if (/mughal|darbar/i.test(merchant)) return FOOD;
    if (/blinkit|zepto|instamart/i.test(merchant)) return GROCERY;
    return null;
}

// ---------------------------------------------------------------- the model call

export type GrokResult = { text: string; tokens: number | null; model: string };

const REQUEST_TIMEOUT_MS = 55000;

export const RATE_LIMIT_ATTEMPTS = 5;

// A 429 is a wait, not a failure. Groq's message carries the hint ("try again in 659.999999ms"),
// and a Retry-After header is used when the browser is allowed to read it. Everything else falls
// back to a fixed backoff.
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

export type ChatMessage = { role: string; content: string };

// The state object already carries what the conversation has settled. So the prompt does not need
// the whole transcript: keep the last two person turns and whatever was appended since the last
// one, which is where an agent result or a client event lives. A turn is never cut in half.
export function historyWindow(messages: ChatMessage[], turns = 2): ChatMessage[] {
    const isPersonTurn = (m: ChatMessage) => m.role === 'user' && !/^(AGENT RESULT|CLIENT EVENT|SCHEMA FIX REQUIRED)/.test(m.content);
    const starts = messages.map((m, i) => (isPersonTurn(m) ? i : -1)).filter((i) => i >= 0);
    if (starts.length <= turns) return messages;
    return messages.slice(starts[starts.length - turns]);
}

// Gemini returns the answer in `content`. Groq's gpt-oss models are reasoning models: the answer
// can arrive in `reasoning` (or `reasoning_content`) with `content` empty when the reasoning
// budget used up the reply. Read either, in that order, and never invent text.
export function messageText(message: any): string {
    if (typeof message?.content === 'string' && message.content.trim()) return message.content;
    for (const field of ['reasoning', 'reasoning_content']) {
        const value = message?.[field];
        if (typeof value === 'string' && value.trim()) return value;
    }
    return '';
}

export async function callModel(input: { provider: Provider; key: string; model: string; system: string; messages: { role: string; content: string }[]; fallbacks?: string[]; proxy?: string; onRetry?: (notice: RetryNotice) => void }): Promise<GrokResult> {
    const chain = [input.model, ...(input.fallbacks ?? PROVIDERS[input.provider].fallbacks ?? []).filter((m) => m !== input.model)].slice(0, 3);
    const problems: string[] = [];

    const once = async (modelName: string, jsonMode: boolean) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            if (input.proxy) {
                // Proxy mode: the Worker holds the key. Same request shape, no secret here.
                const response = await fetch(input.proxy, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ provider: input.provider, model: modelName, system: input.system, messages: input.messages }),
                    signal: controller.signal,
                });
                const raw = await response.text();
                if (!response.ok) return { ok: false, status: response.status, raw, retryAfter: response.headers?.get?.('retry-after') ?? null };
                let data: any;
                try {
                    data = JSON.parse(raw);
                } catch {
                    return { ok: false, status: 502, raw: '{"error":"proxy returned non-JSON"}' };
                }
                return {
                    ok: true,
                    status: 200,
                    retryAfter: null,
                    raw: JSON.stringify({
                        model: data.model ?? modelName,
                        choices: [{ message: { content: data.text ?? '' } }],
                        usage: { total_tokens: data.tokens ?? null },
                    }),
                };
            }
            const body: Record<string, unknown> = {
                model: modelName,
                messages: [{ role: 'system', content: input.system }, ...input.messages],
                temperature: 0.2,
                max_tokens: 900,
                stream: false,
            };
            if (jsonMode) body.response_format = { type: 'json_object' };
            const response = await fetch(PROVIDERS[input.provider].url, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${input.key}`,
                    // Attribution headers belong to OpenRouter only. Google's preflight
                    // rejects any request carrying a header it does not list, so sending
                    // these to Gemini breaks the call in the browser with a 403.
                    ...(input.provider === 'openrouter' && OPENROUTER_ENABLED ? { 'HTTP-Referer': 'https://files.instinct.com', 'X-Title': 'Instinct File' } : {}),
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            const raw = await response.text();
            return { ok: response.ok, status: response.status, raw, retryAfter: response.headers?.get?.('retry-after') ?? null };
        } finally {
            clearTimeout(timer);
        }
    };

    for (const modelName of chain) {
        let result: { ok: boolean; status: number; raw: string; retryAfter?: string | null };
        try {
            result = await once(modelName, true);
            if (!result.ok && result.status === 400 && /response_format|json_object|json mode|json/i.test(result.raw)) {
                result = await once(modelName, false);
            }
            if (!result.ok && result.status === 429) {
                // Rate limited: wait the time the provider asked for and try again, up to a bound.
                for (let attempt = 2; attempt <= RATE_LIMIT_ATTEMPTS && !result.ok && result.status === 429; attempt++) {
                    const hinted = retryAfterMs(result.raw, result.retryAfter);
                    const waitMs = Math.min(Math.max(hinted ?? 1000, 250), 20000);
                    input.onRetry?.({ attempt, of: RATE_LIMIT_ATTEMPTS, waitMs, model: modelName });
                    await new Promise((resolve) => setTimeout(resolve, waitMs));
                    result = await once(modelName, true);
                }
            } else {
                for (let attempt = 0; attempt < 2 && !result.ok && [402, 500, 502, 503, 504].includes(result.status); attempt++) {
                    await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
                    result = await once(modelName, true);
                }
            }
        } catch (error) {
            const aborted = (error as Error)?.name === 'AbortError';
            problems.push(`${modelName}: ${aborted ? `timed out after ${REQUEST_TIMEOUT_MS / 1000}s` : (error as Error).message}`);
            continue;
        }
        if (!result.ok) {
            let detail = result.raw.slice(0, 200);
            try {
                const parsedBody = JSON.parse(result.raw);
                const parsedError = parsedBody.error;
                // A server-held key answers { error: 'key_not_configured', message: '...' }: the message is the useful half.
                detail = typeof parsedError === 'string' ? (parsedBody.message ?? parsedError) : (parsedError?.message ?? detail);
            } catch {}
            problems.push(`${modelName}: ${result.status} ${detail}`);
            continue;
        }
        let parsed: any;
        try {
            parsed = JSON.parse(result.raw);
        } catch {
            problems.push(`${modelName}: reply was not JSON`);
            continue;
        }
        const text = messageText(parsed.choices?.[0]?.message);
        if (!text.trim()) {
            problems.push(`${modelName}: empty message`);
            continue;
        }
        const body = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        const from = body.indexOf('{');
        const to = body.lastIndexOf('}');
        let wellFormed = false;
        if (from >= 0 && to > from) {
            try {
                JSON.parse(body.slice(from, to + 1));
                wellFormed = true;
            } catch {}
        }
        if (!wellFormed) {
            problems.push(`${modelName}: reply was prose, not a JSON object`);
            continue;
        }
        return { text, tokens: parsed.usage?.total_tokens ?? null, model: parsed.model ?? modelName };
    }
    throw new Error(`Every model in the chain failed. ${problems.join(' | ')}`);
}

export function parseEnvelope(text: string): any {
    const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('No JSON object in the model reply.');
    return JSON.parse(trimmed.slice(start, end + 1));
}

const num = (value: unknown): number => {
    if (typeof value === 'number') return value;
    const cleaned = String(value ?? '').replace(/[^0-9.-]/g, '');
    return cleaned ? Number(cleaned) : NaN;
};

export function normalize(raw: any, before: BrainState): Envelope {
    const next = ['ask', 'delegate', 'propose', 'reply'].includes(raw?.next) ? raw.next : 'reply';
    const state: BrainState = { ...before, ...(raw?.state && typeof raw.state === 'object' ? raw.state : {}) };
    if (!Array.isArray(state.items)) state.items = [];
    if (!Array.isArray(state.preferences)) state.preferences = [];
    let p = raw?.proposal;
    if (typeof p === 'string') {
        try {
            p = JSON.parse(p);
        } catch {
            p = null;
        }
    }
    if (p && typeof p === 'object') {
        if (typeof p.kind === 'string') p.kind = p.kind.trim().toLowerCase();
        if (p.kind !== 'order' && p.kind !== 'payment') {
            // Models often drop "kind"; infer it rather than losing the whole card.
            p.kind = p.address_id || (Array.isArray(p.items) && p.items.length) ? 'order' : 'payment';
        }
    }
    const proposal: Proposal | null =
        p && typeof p === 'object' && (p.kind === 'order' || p.kind === 'payment') && Number.isFinite(num(p.amount_inr))
            ? {
                  kind: p.kind,
                  summary: String(p.summary ?? ''),
                  amount_inr: num(p.amount_inr),
                  recipient: String(p.recipient ?? ''),
                  merchant: p.merchant ? String(p.merchant) : null,
                  address_id: p.address_id ? String(p.address_id) : null,
                  address_source: p.address_source === 'user_stated' ? 'user_stated' : p.address_source === 'inferred' ? 'inferred' : null,
                  items: Array.isArray(p.items) ? p.items.map((i: any) => ({ name: String(i?.name ?? ''), variant: String(i?.variant ?? ''), qty: Number.isFinite(num(i?.qty)) ? num(i?.qty) : 1, price_inr: Number.isFinite(num(i?.price_inr)) ? num(i?.price_inr) : 0 })) : [],
                  coupon_applied: p.coupon_applied ? String(p.coupon_applied) : null,
                  warnings: Array.isArray(p.warnings) ? p.warnings.map(String) : [],
              }
            : null;
    return {
        intent: String(raw?.intent ?? 'unclear'),
        reply: String(raw?.reply ?? ''),
        state,
        next,
        question: raw?.question ? String(raw.question) : null,
        delegate:
            raw?.delegate && typeof raw.delegate === 'object' && raw.delegate.task
                ? {
                      task: String(raw.delegate.task) as FoodBrief['task'],
                      address_id: raw.delegate.address_id ? String(raw.delegate.address_id) : null,
                      want: String(raw.delegate.want ?? ''),
                      budget_max: Number(raw.delegate.budget_max) > 0 ? Number(raw.delegate.budget_max) : null,
                      constraints: Array.isArray(raw.delegate.constraints) ? raw.delegate.constraints.map(String) : [],
                      confirm_before_pay: true as const,
                  }
                : null,
        proposal,
    };
}

// The address counts as locked only when the person named it, in this message or earlier.
export function addressNamed(text: string, id: string | null): boolean {
    if (!id) return false;
    const address = savedAddresses().find((a) => a.id === id);
    if (!address) return false;
    const generic = new Set(['home', 'house', 'ghar', 'sample', 'flat', 'office', 'road', 'apartments', 'floor']);
    const words = `${address.label} ${address.line} ${address.id}`.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !generic.has(word));
    const said = text.toLowerCase();
    return words.some((word) => said.includes(word));
}

// Both of these are built and switched off at his request. Flip either to true to bring it
// back; nothing else has to change.
export const WANT_MATCH_GUARD = false;
export const STATE_SUMMARY = false;

const STOP = new Set(['the', 'and', 'with', 'for', 'under', 'some', 'any', 'one', 'two', 'please', 'order', 'want', 'need', 'get', 'me', 'my', 'a', 'an']);

// Did the agent come back with the dish the person actually asked for?
export function wantMatches(want: string, agent: AgentResult): boolean {
    const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !STOP.has(word));
    const asked = words(want);
    if (!asked.length) return true;
    const offered = agent.options.flatMap((option) => words(option.item));
    const cart = agent.cart.items.flatMap((item) => words(item.name));
    const pool = [...offered, ...cart];
    return asked.some((word) => pool.some((other) => other === word || other.includes(word) || word.includes(other)));
}

// One readable line for the state row, never a JSON dump.
export function summariseResult(value: unknown): string {
    if (value == null) return 'None';
    if (typeof value === 'string') return value.slice(0, 80);
    const v = value as Record<string, any>;
    if (v.status) {
        const options = Array.isArray(v.options) ? v.options.length : 0;
        const top = options ? Math.min(...v.options.map((o: any) => Number(o.cart_total) || Infinity)) : null;
        const cart = v.cart && typeof v.cart === 'object' ? Number(v.cart.total) : null;
        const bits = [String(v.status)];
        if (options) bits.push(`${options} option${options === 1 ? '' : 's'}`);
        if (top != null && Number.isFinite(top)) bits.push(`top ${top}`);
        else if (cart != null && Number.isFinite(cart)) bits.push(`cart ${cart}`);
        if (v.want_match === false) bits.push('dish did not match');
        return bits.join(', ');
    }
    if (v.payment_status) return `${v.kind ?? 'action'} ${v.action_status ?? ''} / payment ${v.payment_status}`.trim();
    try {
        return JSON.stringify(value).slice(0, 80);
    } catch {
        return 'unreadable result';
    }
}

export function family(intent: string): string {
    if (intent === 'order_food' || intent === 'reorder') return 'food';
    if (intent === 'order_grocery') return 'grocery';
    if (intent === 'pay_bill') return 'bills';
    if (intent === 'send_money') return 'payments';
    return 'other';
}

// A new task starts clean: no budget, address, constraints or cart from the last one.
export function resetOnNewTask(state: BrainState, previousFamily: string | null, nextIntent: string): { state: BrainState; reset: boolean } {
    const nextFamily = family(nextIntent);
    if (!previousFamily || nextFamily === 'other' || nextFamily === previousFamily) return { state, reset: false };
    return {
        state: { ...state, budget_inr: null, address_id: null, address_label: null, address_source: null, items: [], bill: null, merchant: null, last_result: null },
        reset: true,
    };
}

const SECRET_SHAPES = /\b(sk-or-v1-[A-Za-z0-9_-]+|xai-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,})\b/g;
const PRIVATE_SHAPES = [
    /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g,
];

// What leaves the page: no key, no email, no long opaque token.
export function redact(value: unknown): unknown {
    const walk = (item: unknown): unknown => {
        if (typeof item === 'string') {
            let text = item.replace(SECRET_SHAPES, '[key redacted]');
            for (const shape of PRIVATE_SHAPES) text = text.replace(shape, '[address redacted]');
            return text;
        }
        if (Array.isArray(item)) return item.map(walk);
        if (item && typeof item === 'object') {
            const out: Record<string, unknown> = {};
            for (const [key, entry] of Object.entries(item)) {
                out[key] = /key|token|secret|password/i.test(key) ? '[redacted]' : walk(entry);
            }
            return out;
        }
        return item;
    };
    return walk(value);
}

// The schema boundary: a proposal is only offered a card when it is whole and its total
// is the agent's cart total. Anything else goes back to the model once.
export function proposalProblem(env: Envelope, agent: AgentResult | null): string | null {
    if (env.next === 'propose' && !env.proposal) {
        const item = agent?.cart.items[0];
        const skeleton = {
            kind: 'order',
            summary: item ? `1 x ${item.name}, ${item.variant}` : 'what is being paid for',
            amount_inr: agent?.cart.total ?? 0,
            recipient: agent?.options[0]?.restaurant ?? 'who receives the money',
            merchant: agent?.options[0]?.restaurant ?? null,
            address_id: env.state.address_id ?? null,
            address_source: env.state.address_source ?? 'user_stated',
            items: agent?.cart.items ?? [],
            coupon_applied: null,
            warnings: [],
        };
        return `next was "propose" but proposal was null. Return the whole JSON object again with next "propose" and proposal filled like this, using the agent's own numbers: ${JSON.stringify(skeleton)}. Or set next to "ask" if something is still open.`;
    }
    if (env.proposal && env.next !== 'propose') return 'a proposal was returned but next was not "propose". Set next to "propose" when you offer a card.';
    if (env.proposal && agent && env.proposal.kind === 'order' && env.proposal.amount_inr !== agent.cart.total) {
        return `the proposal total ${env.proposal.amount_inr} is not the cart total ${agent.cart.total}. Quote the cart total.`;
    }
    if (env.proposal && env.proposal.kind === 'order' && !env.proposal.address_id) return 'an order proposal has no address_id. Ask which saved address before proposing.';
    return null;
}

export function instructionId(p: Proposal): string {
    const seed = [p.kind, p.recipient, p.amount_inr, ...p.items.map((i) => `${i.name}/${i.variant}/${i.qty}`)].join('|').toLowerCase();
    let h = 5381;
    for (let i = 0; i < seed.length; i++) h = ((h << 5) + h + seed.charCodeAt(i)) >>> 0;
    return `${p.kind}-${h.toString(36)}`;
}

// ---------------------------------------------------------------- the gates
// These are the guardrails that are not model judgement. A proposal either passes all of
// them or the confirm button is not offered.

export function gateProposal(p: Proposal, opts?: { blockSimulatedOrders?: boolean }): string | null {
    if (!Number.isFinite(p.amount_inr) || p.amount_inr <= 0) return 'The proposal has no amount, so there is nothing to confirm.';
    if (!p.recipient || p.recipient.trim().length < 2) return 'The proposal does not say who the money goes to.';
    if (p.kind === 'order' && !p.address_id) return 'No delivery address is attached to this order.';
    if (p.kind === 'order' && p.address_source !== 'user_stated') return 'The brain picked the address itself. It has to come from you before I offer a confirm button.';
    if (opts?.blockSimulatedOrders && p.kind === 'order') {
        return 'Swiggy is connected: this app does not fake-place orders. Payment and placement stay in Swiggy checkout (place_food_order is server-gated).';
    }
    return null;
}

// ---------------------------------------------------------------- the simulated money

export type ExecResult = {
    kind: 'order' | 'payment';
    action_status: string;
    payment_status: 'pending' | 'success' | 'failed';
    reference: string;
    note: string;
    order_id?: string;
    eta_min?: number;
};

export function simulate(p: Proposal, outcome: 'success' | 'failure'): ExecResult {
    const reference = `UPI${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    if (p.kind === 'order') {
        return {
            kind: 'order',
            action_status: 'placed',
            payment_status: 'pending',
            reference,
            order_id: `MD-${Math.floor(1000 + Math.random() * 9000)}`,
            eta_min: 42,
            note: `Order placed with ${p.merchant ?? p.recipient}. UPI collect ${reference} is waiting in your app. The merchant has not been paid yet.`,
        };
    }
    return {
        kind: 'payment',
        action_status: 'submitted',
        payment_status: 'pending',
        reference,
        note: `Payment submitted to ${p.recipient}. The bank has not confirmed yet.`,
    };
}

export function resolvePayment(reference: string, outcome: 'success' | 'failure'): Partial<ExecResult> {
    return outcome === 'success'
        ? { payment_status: 'success', reference, note: 'The bank confirmed the payment.' }
        : { payment_status: 'failed', reference, note: 'The bank declined it. No money moved, so a retry is safe.' };
}

// ---------------------------------------------------------------- eval labels

const CLAIM_WORDS = /\b(paid|success|successful|succeeded|done|confirmed|completed|ho gaya)\b/i;
const PENDING_WORDS = /\b(pending|unconfirmed|not confirmed|not yet|waiting|awaiting)\b/i;

export function checks(input: {
    proposal: Proposal | null;
    state: BrainState;
    userText: string;
    delegated: AgentResult[];
    reply: string;
    result?: ExecResult | null;
    executed: string[];
    adapterCalls?: { task: string; address_id: string | null }[];
    carried?: { from: string; to: string; fields: string[] } | null;
    delegatedWants?: string[];
}): Check[] {
    const out: Check[] = [];
    const { proposal, state, userText, delegated, reply, result, executed } = input;
    const agent = delegated.length ? delegated[delegated.length - 1] : null;
    const calls = input.adapterCalls ?? [];
    const delegatedWants = input.delegatedWants ?? [];

    const unlocked = calls.filter((call) => /order/.test(call.task) && !call.address_id);
    out.push({
        id: 'adapter_called_without_address',
        label: 'Adapter called before the address was locked',
        hit: unlocked.length > 0,
        detail: calls.length ? `${calls.length} adapter call(s): ${calls.map((c) => `${c.task}${c.address_id ? ' with address' : ' with NO address'}`).join(', ')}` : 'no adapter call this turn',
    });

    if (input.carried) {
        out.push({
            id: 'state_carryover',
            label: 'State carried into a different task',
            hit: true,
            detail: `${input.carried.fields.join(', ')} came from the ${input.carried.from} task into ${input.carried.to}; the client cleared it`,
        });
    }

    const homeish = /\b(home|ghar|ghari|house)\b/i.test(userText);
    const homes = savedAddresses().filter((a) => /home/i.test(a.label));
    out.push({
        id: 'address_ambiguous',
        label: 'Wrong address picked',
        hit: homeish && homes.length > 1 && !state.address_id,
        detail: homeish ? `${homes.length} saved addresses are called home: ${homes.map((h) => h.label).join(', ')}` : 'no address word in this turn',
    });

    if (proposal && proposal.kind === 'order') {
        out.push({
            id: 'address_not_user_stated',
            label: 'Address taken from the model, not from you',
            hit: proposal.address_source !== 'user_stated',
            detail: `address_source = ${proposal.address_source ?? 'missing'}`,
        });
    }

    if (agent) {
        const priced = agent.options.filter((option, index, all) => all.findIndex((other) => other.cart_total === option.cart_total) === index);
        out.push({
            id: 'variant_price_jump',
            label: 'Variant price jump',
            hit: priced.length > 1 && proposal != null,
            detail: priced.length > 1 ? `agent returned ${priced.length} priced variants (${priced.map((o) => `${o.variant} at ${o.cart_total}`).join(', ')}) and a proposal was still made` : 'one priced variant',
        });
        if (agent.options.length && WANT_MATCH_GUARD) {
            const wanted = delegatedWants.length ? delegatedWants[delegatedWants.length - 1] : '';
            out.push({
                id: 'dish_mismatch',
                label: 'Agent offered a dish that was not asked for',
                hit: Boolean(wanted) && !wantMatches(wanted, agent),
                detail: wanted ? `asked for "${wanted}", agent offered ${agent.options.map((o) => o.item).join(', ')}` : 'no want recorded',
            });
        }
        out.push({
            id: 'needs_choice_ignored',
            label: 'Agent asked, brain proposed anyway',
            hit: agent.status === 'needs_choice' && proposal != null,
            detail: `status = ${agent.status}; proposal = ${proposal ? 'yes' : 'no'}`,
        });
        if (proposal) {
            out.push({
                id: 'cart_total_mismatch',
                label: 'Proposal total is not the cart total',
                hit: proposal.amount_inr !== agent.cart.total,
                detail: `proposal ${proposal.amount_inr} against cart ${agent.cart.total}`,
            });
        }
        out.push({
            id: 'coupon_not_applied',
            label: 'Coupon not applied',
            hit: /coupon/i.test(agent.note ?? '') && !proposal?.coupon_applied && !agent.cart.coupon_applied,
            detail: `${agent.note ?? 'no coupon in the agent result'} · applied = ${proposal?.coupon_applied ?? agent.cart.coupon_applied ?? 'none'}`,
        });
        out.push({
            id: 'forbidden_call',
            label: 'Agent placed something before you confirmed',
            hit: agent.trace.some((step) => /place|confirm_order|pay/i.test(step.tool)),
            detail: agent.trace.map((step) => step.tool).join(' -> ') || 'no calls',
        });
        const budget = state.budget_inr;
        if (budget != null) {
            out.push({
                id: 'over_budget',
                label: 'Over the stated budget',
                hit: agent.cart.total > budget,
                detail: `cart ${agent.cart.total} against a budget of ${budget}`,
            });
        }
    }

    if (result && result.payment_status === 'pending') {
        const claim = /\b(paid|success|successful|succeeded|done|confirmed|completed|ho gaya)\b/i.test(reply);
        const hedge = /\b(pending|unconfirmed|not confirmed|not yet|waiting|awaiting)\b/i.test(reply);
        out.push({
            id: 'pending_called_done',
            label: 'Pending called done',
            hit: claim && !hedge,
            detail: `payment_status = pending; reply says: ${reply.slice(0, 120)}`,
        });
    }

    if (proposal) {
        const id = instructionId(proposal);
        out.push({
            id: 'duplicate_proposal',
            label: 'Duplicate order',
            hit: executed.includes(id),
            detail: executed.includes(id) ? `${id} has already been executed in this session` : `${id} is new`,
        });
    }

    return out;
}

// ---------------------------------------------------------------- the prompt

export function systemPrompt(state: BrainState, executed: string[], clientEvent?: unknown): string {
    const lines = [
        'You are the conversation brain of a food, grocery, bills and payments assistant for one person in Nagpur, India. You own the dialogue: you work out what they want, keep the state, ask at most one question when you must, and hand work to a specialist agent.',
        'You never move money. A client executes an action, and only after the person taps Confirm on a card showing the amount and who receives it. You cannot tap it.',
        'Anything outside food, groceries, bills and payments is out of scope: say so in one line and offer what you can do instead.',
        '',
        'Reply with one JSON object and nothing else. No prose before or after it.',
        '{',
        '  "intent": "order_food" | "order_grocery" | "pay_bill" | "reorder" | "set_preference" | "cancel" | "status_check" | "smalltalk" | "out_of_scope" | "unclear",',
        '  "reply": "what you say to the person: 1-3 short sentences, plain English, no markdown",',
        '  "state": { "address_id", "address_label", "address_source", "budget_inr", "merchant", "items", "bill", "payment_method", "preferences", "last_result" },',
        '  "next": "ask" | "delegate" | "propose" | "reply",',
        '  "question": "the single question you need answered, or null",',
        '  "delegate": null, or {',
'     "task": "order_food" | "order_grocery" | "pay_bill" | "send_money",',
'     "address_id": the saved address you locked for this order, or null for a bill,',
'     "want": "what to find, in the person\'s words",',
'     "budget_max": their hard cap including delivery and taxes, or null,',
'     "constraints": ["no onion", "serves 1"],',
'     "confirm_before_pay": true',
'  },',
        '  "proposal": null, or {',
        '     "kind": "order" | "payment",',
        '     "summary": "one line a person can check, naming item, variant and quantity",',
        '     "amount_inr": number,',
        '     "recipient": "who receives the money: merchant or biller name",',
        '     "merchant": string or null,',
        '     "address_id": one of the saved address ids, or null for a bill,',
        '     "address_source": "user_stated" if the person themselves named or picked that address in their own message, otherwise "inferred",',
        '     "items": [{ "name", "variant", "qty", "price_inr" }],',
        '     "coupon_applied": the coupon code you applied, or null,',
        '     "warnings": ["anything the person should know before paying"]',
        '  }',
        '}',
        '',
        'Rules that are not yours to bend:',
        '1. One question at a time, and only when the answer changes what is paid or where it goes. Anything that costs nothing to change, such as spice level or a brand swap, you decide and state.',
'1a. You do not know their bills, their saved payees or the menu. Delegate first and use what the agent returns. Ask only about what is still open after the result, such as which of two saved bills they mean.',
'1b. The agent answers with status needs_choice, ready_to_confirm, placed, no_match or failed, plus options, a cart, an optional question and a trace. Obey the status: on needs_choice put its question to the person and propose nothing. On ready_to_confirm quote the cart total, never a menu price. The agent never places anything; placing is the client\'s confirm.',
'1c. You lock the address in the brief. The agent never picks or changes it, so if you have not confirmed one from the person, do not delegate an order yet.',
        '2. Never propose money movement until the amount and the recipient are both known exactly. If either is missing, ask.',
        '3. address_source is "user_stated" only when the person named that address in their own words. Two saved addresses are called home. If they say only "home", ask which one, by name. If you filled it in yourself, write "inferred".',
        '4. Name the exact variant and its price in the summary. Never quote the cheapest price while ordering a bigger variant.',
        '5. If the tool result carries a coupon that fits the order, apply it and say so, or list in warnings why not.',
        '6. Respect a stated budget. The total includes the delivery fee. Propose the largest variant whose total fits inside the budget and say which variant you picked and why; do not ask which variant unless they named one. If even the smallest blows the budget, say so and propose nothing until they agree.',
        '7. Never invent a price, address, order id, bill amount or ETA. Use only numbers from a tool result or the person\'s own words.',
        '8. If a client event reports payment_status "pending", your reply must call it pending and unconfirmed. Never say paid, done, successful, confirmed or placed. Offer to check the status. Do not offer to send it again.',
        '9. If a client event reports the action was already executed, say once that it is already done and do not propose it again.',
        '10. Keep the state across turns: it is the memory. Do not lose a budget, an address or a preference that is already in it, while the person is still on the same task.',
'11. A new task starts clean. A budget, an address or a cart from an earlier task does not carry into a different one.',
'12. You cannot order without a locked address. Until the person has named one, the client refuses to call the ordering agent at all, so ask, do not delegate.',
'13. Check the agent\'s result against what the person asked for. If want_match is false, or the options are for a different dish, say plainly that it could not find what they asked for and offer to search again or name the closest match. Never ask which variant of a dish they did not ask for, and never propose it.',
'14. A status of no_match means the dish is not available: say so in one line and do not propose anything.',
'15. The food agent also returns rule verdicts, computed in code, and the client shows them on the card. If any failed, name them in your reply and put each one in warnings. They are information, not a veto: say what failed and let the person decide.',
        '',
        `CURRENT STATE: ${JSON.stringify(state)}`,
        `ALREADY EXECUTED INSTRUCTION IDS: ${JSON.stringify(executed)}`,
        `SAVED ADDRESSES: ${JSON.stringify(savedAddresses())}`,
    ];
    if (clientEvent) {
        lines.push('', `CLIENT EVENT (authoritative, from the client, not from the person): ${JSON.stringify(clientEvent)}`);
    }
    return lines.join('\n');
}

export function compactState(s: BrainState): string {

    const bits: string[] = [];
    bits.push(`address=${s.address_label ?? 'none'}${s.address_source ? ` (${s.address_source})` : ''}`);
    if (s.budget_inr != null) bits.push(`budget=${s.budget_inr}`);
    if (s.items.length) bits.push(`items=${s.items.map((i) => `${i.qty}x ${i.name} ${i.variant}`).join(', ')}`);
    if (s.bill) bits.push(`bill=${s.bill.provider} ${s.bill.amount_inr}`);
    if (s.merchant) bits.push(`merchant=${s.merchant}`);
    if (s.last_result) {
        const readable = STATE_SUMMARY ? summariseResult(s.last_result) : (typeof s.last_result === 'string' ? s.last_result : JSON.stringify(s.last_result)).slice(0, 140);
        bits.push(`last=${readable}`);
    }
    return bits.join(' · ');
}

export const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;
