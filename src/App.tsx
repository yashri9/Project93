import React, { useEffect, useRef, useState } from 'react';
import { Callout, Caption, ChoiceRow, Closing, CopyButton, FileButton, FileCard, Group, Header, Paragraph, Row, Rows } from '@instinct/files';
import {
    ADDRESSES,
    addressNamed,
    AgentResult,
    BrainState,
    Check,
    DEFAULT_MODEL,
    DEFAULT_PROVIDER,
    ENABLED_PROVIDERS,
    ExecResult,
    FoodBrief,
    INITIAL_STATE,
    PROVIDERS,
    Proposal,
    proposalProblem,
    redact,
    resetOnNewTask,
    family,
    historyWindow,
    STATE_SUMMARY,
    summariseResult,
    WANT_MATCH_GUARD,
    wantMatches,
    Provider,
    callModel,
    checks,
    compactState,
    gateProposal,
    inr,
    setSavedAddresses,
    savedAddresses,
    instructionId,
    normalize,
    parseEnvelope,
    resolvePayment,
    runAgent,
    simulate,
    systemPrompt,
} from './brain';
import { FederatedSurface } from './food/federatedSurface';
import { Surface } from './food/surface';
import { DirectorySurface } from './food/directorySurface';
import { directoryChecks } from './food/directoryChecks';
import { SERVER_PROXY, serverKeyStatus } from './llm';
import { runAgent as runFoodAgent, type RuleCheck, type TaskBrief } from './food/agent';

type Msg = {
    id: string;
    role: 'user' | 'brain' | 'guard';
    text: string;
    intent?: string;
    question?: string | null;
    proposal?: Proposal | null;
    gate?: string | null;
    checks?: Check[];
    status?: 'open' | 'executed' | 'blocked';
    reason?: string;
    execution?: ExecResult | null;
    rules?: RuleCheck[];
};

type AgentKey = 'food' | 'grocery' | 'bills' | 'payments';
type AgentRun = {
    status: 'idle' | 'active' | 'done';
    steps: { tool: string; summary: string; stub?: boolean; source?: string }[];
    calls: number;
    ms: number;
};

const AGENTS: { key: AgentKey; label: string }[] = [
    { key: 'food', label: 'Food' },
    { key: 'grocery', label: 'Grocery' },
    { key: 'bills', label: 'Bills' },
    { key: 'payments', label: 'Payments' },
];
const IDLE_RUNS: Record<AgentKey, AgentRun> = {
    food: { status: 'idle', steps: [], calls: 0, ms: 0 },
    grocery: { status: 'idle', steps: [], calls: 0, ms: 0 },
    bills: { status: 'idle', steps: [], calls: 0, ms: 0 },
    payments: { status: 'idle', steps: [], calls: 0, ms: 0 },
};
const agentForTask = (task: string): AgentKey => (task === 'order_grocery' ? 'grocery' : task === 'pay_bill' ? 'bills' : task === 'send_money' ? 'payments' : 'food');

type Trace = {
    turn: number;
    at: string;
    user: string;
    intent: string;
    state_before: string;
    state_after: string;
    decision: string;
    question: string | null;
    action: { kind: string; summary: string; amount_inr: number; recipient: string; address: string | null; instruction_id: string } | null;
    confirmation: string;
    checks: { id: string; hit: boolean; detail: string }[];
    rules?: { id: string; pass: boolean; detail: string }[];
    hops?: string[];
    result: unknown;
    model: string;
    tokens: number | null;
    ms: number;
};

const SLICES = [
    { label: 'Biryani to home, under ₹300', text: 'Order chicken biryani to home, under 300' },
    { label: 'Pay the electricity bill', text: 'Pay my electricity bill' },
    { label: 'Same order again', text: 'Order the same biryani again' },
    { label: 'Send ₹500 to my landlord', text: 'Send 500 rupees to my landlord' },
    { label: 'Book me a cab', text: 'Book me a cab to the airport at 6' },
];

let counter = 0;
const nextId = (prefix: string) => `${prefix}${++counter}`;

class Boundary extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
    state: { error: string | null } = { error: null };
    static getDerivedStateFromError(error: unknown) {
        return { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
    }
    render() {
        if (this.state.error) {
            return <FileCard><Header title="The page broke" fact="error shown below" /><Callout title="What went wrong" tone="danger">{this.state.error}</Callout></FileCard>;
        }
        return this.props.children;
    }
}

export function App() {
    return <Boundary><Brain /></Boundary>;
}

const wait = (ms: number) => (ms < 1000 ? `${Math.round(ms)}ms` : `${Math.round(ms / 100) / 10}s`);

function Brain() {
    const [provider, setProvider] = useState<Provider>(DEFAULT_PROVIDER);
    const [model, setModel] = useState(DEFAULT_MODEL);
    // No key is ever typed here: the server holds it. This stays empty so nothing regresses.
    const [key] = useState('');
    const [keyStatus, setKeyStatus] = useState<{ configured: boolean; message: string; model?: string } | null>(null);
    const [worker, setWorker] = useState('');
    const [messages, setMessages] = useState<Msg[]>([]);
    const [state, setState] = useState<BrainState>(INITIAL_STATE);
    const [traces, setTraces] = useState<Trace[]>([]);
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [upi, setUpi] = useState<'success' | 'failure'>('success');
    const [showJson, setShowJson] = useState(false);
    const [agents, setAgents] = useState<Record<AgentKey, AgentRun>>(IDLE_RUNS);
    const [hop, setHop] = useState('');
    const [retryNote, setRetryNote] = useState('');
    const [swiggyConnected, setSwiggyConnected] = useState(false);

    useEffect(() => {
        void serverKeyStatus().then(setKeyStatus);
    }, []);

    const stateRef = useRef<BrainState>(INITIAL_STATE);
    const swiggyRef = useRef(false);
    const execRef = useRef<string[]>([]);
    const apiRef = useRef<{ role: string; content: string }[]>([]);
    const familyRef = useRef<string | null>(null);
    const tracesRef = useRef<Trace[]>([]);

    const putState = (s: BrainState) => {
        stateRef.current = s;
        setState(s);
    };
    const pushTrace = (t: Trace) => {
        tracesRef.current = [...tracesRef.current, t];
        setTraces(tracesRef.current);
    };
    const addMessage = (m: Msg) => setMessages((current) => [...current, m]);
    const patchMessage = (id: string, patch: Partial<Msg>) => setMessages((current) => current.map((m) => (m.id === id ? { ...m, ...patch } : m)));

    useEffect(() => {
        setModel(PROVIDERS[provider].defaultModel);
    }, [provider]);

    async function refreshSwiggyStatus() {
        try {
            const res = await fetch('/api/swiggy/auth/status', { credentials: 'include' });
            const body = (await res.json()) as { connected?: boolean };
            const on = Boolean(body.connected);
            swiggyRef.current = on;
            setSwiggyConnected(on);
            if (on) {
                const mcp = await fetch('/api/swiggy/mcp', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tool: 'get_addresses', args: { page: 1 }, lockedAddressId: '' }),
                });
                if (mcp.ok) {
                    const payload = (await mcp.json()) as { data?: { addresses?: { id: string; label: string; line: string }[] } };
                    const list = payload.data?.addresses ?? [];
                    if (list.length) setSavedAddresses(list.map((a, i) => ({ ...a, current: i === 0 })));
                }
            } else {
                setSavedAddresses(null);
            }
        } catch {
            swiggyRef.current = false;
            setSwiggyConnected(false);
        }
    }

    useEffect(() => {
        void refreshSwiggyStatus();
        const q = new URLSearchParams(window.location.search);
        if (q.get('swiggy') === 'connected') {
            window.history.replaceState({}, '', window.location.pathname);
        }
    }, []);

    async function brainTurn(userText: string, clientEvent?: unknown) {
        setRetryNote('');
        if (clientEvent) {
            apiRef.current = [...apiRef.current, { role: 'user', content: `CLIENT EVENT (from the app, not from me): ${JSON.stringify(clientEvent)}` }];
        }
        const delegated: AgentResult[] = [];
        const delegatedWants: string[] = [];
        let rules: RuleCheck[] = [];
        const hops: string[] = [];
        const adapterCalls: { task: string; address_id: string | null }[] = [];
        let tokens: number | null = null;
        let usedModel = model;
        let schemaNote: string | null = null;
        let schemaRetries = 0;
        let last: Envelope | null = null;
        for (let step = 0; step < 4; step++) {
            const result = await callModel({
                provider,
                key,
                model,
                proxy: worker.trim() || SERVER_PROXY,
                system: systemPrompt(stateRef.current, execRef.current, clientEvent) + (schemaNote ? `\n\nSCHEMA FIX REQUIRED: ${schemaNote}` : ''),
                messages: historyWindow(apiRef.current),
                onRetry: (notice) => setRetryNote(`Rate limited, retrying in ${wait(notice.waitMs)} (attempt ${notice.attempt} of ${notice.of})`),
            });
            tokens = result.tokens ?? tokens;
            usedModel = result.model;
            setRetryNote('');
            const raw = parseEnvelope(result.text);
            if (raw?.next === 'delegate' && raw.delegate?.task) {
                const brief: FoodBrief = {
                    task: String(raw.delegate.task) as FoodBrief['task'],
                    address_id: raw.delegate.address_id ? String(raw.delegate.address_id) : null,
                    want: String(raw.delegate.want ?? ''),
                    budget_max: Number(raw.delegate.budget_max) > 0 ? Number(raw.delegate.budget_max) : null,
                    constraints: Array.isArray(raw.delegate.constraints) ? raw.delegate.constraints.map(String) : [],
                    confirm_before_pay: true,
                };
                // Hard gate: an order never reaches the adapter without a locked address.
                const locked = Boolean(brief.address_id) && (stateRef.current.address_source === 'user_stated' || addressNamed(userText, brief.address_id));
                if (/^order_/.test(brief.task) && !locked) {
                    adapterCalls.push({ task: brief.task, address_id: null });
                    const refusal = {
                        status: 'failed',
                        options: [],
                        cart: { items: [], total: 0, coupon_applied: null },
                        question: null,
                        trace: [],
                        note: 'No adapter call was made: the address is not locked. Ask which saved address to use, then delegate with address_id set.',
                    };
                    apiRef.current = [
                        ...apiRef.current,
                        { role: 'assistant', content: result.text },
                        { role: 'user', content: `AGENT RESULT (${brief.task}): ${JSON.stringify(refusal)}` },
                    ];
                    continue;
                }
                const agentKey = agentForTask(brief.task);
                hops.push(`handoff to ${agentKey}`);
                setHop(`Handoff to the ${agentKey} agent`);
                setAgents((current) => ({ ...current, [agentKey]: { status: 'active', steps: [], calls: 0, ms: 0 } }));
                let toolResult: AgentResult;
                if (brief.task === 'order_food' && (worker.trim() || keyStatus?.configured)) {
                    // Layer 2: the real food agent, one Surface per order, pinned to the locked address.
                    // Three sources, never confused: live Swiggy when connected, else the Nagpur
                    // directory. The fixture Surface stays importable for the headless tests.
                    const surface = new FederatedSurface(brief.address_id as string);
                    const food = await runFoodAgent({
                        brief: {
                            task: 'order_food',
                            address_id: brief.address_id as string,
                            want: brief.want,
                            budget_max: brief.budget_max,
                            constraints: brief.constraints,
                            confirm_before_pay: true,
                        } as TaskBrief,
                        surface: surface as unknown as Surface,
                        provider,
                        key,
                        model,
                        proxy: worker.trim() || SERVER_PROXY,
                        onRetry: (notice) => setRetryNote(`Rate limited, retrying in ${wait(notice.waitMs)} (attempt ${notice.attempt} of ${notice.of})`),
                        onStep: (step) => {
                            setAgents((current) => ({
                                ...current,
                                [agentKey]: {
                                    ...current[agentKey],
                                    status: 'active',
                                    steps: [
                                        ...current[agentKey].steps,
                                        { tool: step.tool, summary: step.result_summary, source: step.source },
                                    ],
                                    calls: current[agentKey].steps.length + 1,
                                },
                            }));
                            setHop(`${agentKey} agent: ${step.tool}${step.source ? ` (${step.source})` : ''}`);
                        },
                    });
                    const dirSurface = new DirectorySurface(brief.address_id as string);
                    rules =
                        surface.usedDirectoryFallback()
                            ? [...food.rules, ...directoryChecks(food.result, dirSurface)]
                            : food.rules;
                    setRetryNote('');
                    toolResult = {
                        status: (food.result.status === 'pending' ? 'ready_to_confirm' : food.result.status) as AgentResult['status'],
                        options: food.result.options,
                        cart: {
                            items: food.result.cart.items.map((item) => ({ name: item.name, variant: item.variant, qty: item.qty, price_inr: item.unit_price })),
                            total: food.result.cart.total ?? 0,
                            coupon_applied: food.result.cart.coupon_applied,
                        },
                        question: food.result.question,
                        trace: food.result.trace.map((step) => ({
                            tool: step.tool,
                            args: step.args,
                            result_summary: step.result_summary,
                            source: step.source,
                            agent: agentKey,
                            stub: false,
                        })),
                        note: `Layer 2 food agent: ${food.result.trace.length} tool calls. Rule verdicts: ${food.rules.filter((rule) => rule.pass).length} of ${food.rules.length} passed.`,
                    };
                } else {
                    toolResult = runAgent(brief);
                    toolResult = { ...toolResult, trace: toolResult.trace.map((step) => ({ ...step, agent: agentKey, stub: true })) };
                    setAgents((current) => ({
                        ...current,
                        [agentKey]: { status: 'active', steps: [{ tool: `${agentKey}_stub`, summary: toolResult.note ?? `${toolResult.options.length} options from the stub`, stub: true }], calls: 1, ms: 0 },
                    }));
                    setHop(`${agentKey} agent (stub): ${toolResult.options.length} options`);
                }
                const matches = WANT_MATCH_GUARD && /^order_/.test(brief.task) ? wantMatches(brief.want, toolResult) : true;
                delegated.push(toolResult);
                if (WANT_MATCH_GUARD) delegatedWants.push(brief.want);
                adapterCalls.push({ task: brief.task, address_id: brief.address_id });
                apiRef.current = [
                    ...apiRef.current,
                    { role: 'assistant', content: result.text },
                    { role: 'user', content: `AGENT RESULT (${brief.task}): ${JSON.stringify({ ...toolResult, trace: toolResult.trace.map((step) => ({ tool: step.tool, result_summary: step.result_summary, agent: step.agent, stub: step.stub })), want_match: matches, ...(matches ? {} : { note: `${toolResult.note ?? ''} The options are not the dish that was asked for ("${brief.want}"). Say so; do not ask which variant and do not propose.` }) })}` },
                ];
                continue;
            }
            const env = normalize(raw, stateRef.current);
            last = env;
            const problem = proposalProblem(env, delegated.length ? delegated[delegated.length - 1] : null);
            if (problem && schemaRetries < 1) {
                schemaRetries += 1;
                schemaNote = problem;
                apiRef.current = [
                    ...apiRef.current,
                    { role: 'assistant', content: result.text },
                    { role: 'user', content: `SCHEMA FIX REQUIRED: ${problem}` },
                ];
                continue;
            }
            if (problem) {
                schemaNote = problem;
                const env2: Envelope = { ...env, proposal: null };
                apiRef.current = [...apiRef.current, { role: 'assistant', content: JSON.stringify(env2) }];
                return { env: env2, tokens, usedModel, delegated, adapterCalls, schemaNote };
            }
            apiRef.current = [...apiRef.current, { role: 'assistant', content: JSON.stringify(env) }];
            return { env, tokens, usedModel, delegated, adapterCalls, delegatedWants, rules, hops, schemaNote };
        }
        if (last) {
            const env: Envelope = { ...last, proposal: null };
            apiRef.current = [...apiRef.current, { role: 'assistant', content: JSON.stringify(env) }];
            return { env, tokens, usedModel, delegated, adapterCalls, delegatedWants, rules, hops, schemaNote };
        }
        throw new Error('The brain never produced a valid answer.');
    }

    function fail(message: string, started: number, userText: string, before: BrainState) {
        setError(message);
        pushTrace({
            turn: tracesRef.current.length + 1,
            at: new Date().toISOString(),
            user: userText,
            intent: 'error',
            state_before: compactState(before),
            state_after: compactState(stateRef.current),
            decision: 'error',
            question: null,
            action: null,
            confirmation: 'none',
            checks: [],
            result: message,
            model,
            tokens: null,
            ms: Date.now() - started,
        });
    }

    async function send(text: string) {
        const trimmed = text.trim();
        if (!trimmed || busy) return;
        if (!worker.trim() && keyStatus && !keyStatus.configured) {
            setError(keyStatus.message);
            return;
        }
        setInput('');
        setError('');
        setBusy(true);
        setAgents(IDLE_RUNS);
        setHop('Brain thinking');
        const started = Date.now();
        const before = stateRef.current;
        addMessage({ id: nextId('u'), role: 'user', text: trimmed });
        apiRef.current = [...apiRef.current, { role: 'user', content: trimmed }];
        try {
            const { env, tokens, usedModel, delegated, adapterCalls, delegatedWants, rules, hops, schemaNote } = await brainTurn(trimmed);
            const fields: string[] = [];
            if (stateRef.current.budget_inr != null) fields.push('budget');
            if (stateRef.current.address_id) fields.push('address');
            if (stateRef.current.items.length) fields.push('cart');
            const nextFamily = family(env.intent);
            const crossed = familyRef.current && nextFamily !== 'other' && nextFamily !== familyRef.current;
            const carried = crossed && fields.length ? { from: familyRef.current!, to: nextFamily, fields } : null;
            const { state: adopted, reset } = resetOnNewTask(env.state, familyRef.current, env.intent);
            putState(adopted);
            if (nextFamily !== 'other') familyRef.current = nextFamily;
            const gate = env.proposal ? gateProposal(env.proposal, { blockSimulatedOrders: swiggyRef.current }) : null;
            setHop('Brain replying');
            setAgents((current) => {
                const next = { ...current };
                for (const key of Object.keys(next) as AgentKey[]) {
                    if (next[key].status === 'active') next[key] = { ...next[key], status: 'done', ms: Date.now() - started };
                }
                return next;
            });
            const failedRules = rules.filter((rule) => !rule.pass).map((rule) => `${rule.label}: ${rule.detail}`);
            const proposal = env.proposal
                ? { ...env.proposal, instruction_id: instructionId(env.proposal), warnings: [...new Set([...(env.proposal.warnings ?? []), ...failedRules])] }
                : null;
            const labels = checks({
                proposal: env.proposal,
                state: adopted,
                userText: trimmed,
                delegated,
                reply: env.reply,
                executed: execRef.current,
                adapterCalls,
                carried,
                delegatedWants,
            });
            addMessage({
                id: nextId('b'),
                role: 'brain',
                text: env.reply,
                intent: env.intent,
                question: env.question,
                proposal,
                gate,
                checks: labels,
                status: proposal ? (gate ? 'blocked' : 'open') : undefined,
                reason: gate ?? undefined,
                rules: rules.length ? rules : undefined,
            });
            pushTrace({
                turn: tracesRef.current.length + 1,
                at: new Date().toISOString(),
                user: trimmed,
                intent: env.intent,
                state_before: compactState(before),
                state_after: compactState(adopted) + (reset ? ' [reset: new task]' : '') + (schemaNote ? ` [schema retry: ${schemaNote}]` : ''),
                decision: env.next,
                question: env.question,
                action: proposal
                    ? {
                          kind: proposal.kind,
                          summary: proposal.summary,
                          amount_inr: proposal.amount_inr,
                          recipient: proposal.recipient,
                          address: proposal.address_id,
                          instruction_id: proposal.instruction_id!,
                      }
                    : null,
                confirmation: proposal ? (gate ? 'not offered' : 'waiting for you') : 'none',
                checks: labels.map((c) => ({ id: c.id, hit: c.hit, detail: c.detail })),
                rules: rules.length ? rules.map((r) => ({ id: r.id, pass: r.pass, detail: r.detail })) : undefined,
                hops,
                result: delegated.length ? delegated : null,
                model: usedModel,
                tokens,
                ms: Date.now() - started,
            });
        } catch (e) {
            fail(e instanceof Error ? e.message : String(e), started, trimmed, before);
        } finally {
            setBusy(false);
        }
    }

    async function confirm(msg: Msg) {
        const proposal = msg.proposal!;
        const id = proposal.instruction_id!;
        if (busy) return;
        if (execRef.current.includes(id)) {
            patchMessage(msg.id, { status: 'blocked', reason: 'Already executed in this session. The client will not send it twice.' });
            addMessage({ id: nextId('g'), role: 'guard', text: `Blocked: ${id} has already run. Nothing was sent.` });
            pushTrace({
                turn: tracesRef.current.length + 1,
                at: new Date().toISOString(),
                user: '(confirm tapped)',
                intent: 'duplicate',
                state_before: compactState(stateRef.current),
                state_after: compactState(stateRef.current),
                decision: 'blocked',
                question: null,
                action: { kind: proposal.kind, summary: proposal.summary, amount_inr: proposal.amount_inr, recipient: proposal.recipient, address: proposal.address_id, instruction_id: id },
                confirmation: 'blocked_duplicate',
                checks: [{ id: 'duplicate_blocked', hit: true, detail: `${id} was already executed` }],
                result: 'nothing sent',
                model: '-',
                tokens: null,
                ms: 0,
            });
            return;
        }
        const gate = gateProposal(proposal, { blockSimulatedOrders: swiggyRef.current });
        if (gate) {
            patchMessage(msg.id, { status: 'blocked', reason: gate });
            pushTrace({
                turn: tracesRef.current.length + 1,
                at: new Date().toISOString(),
                user: '(confirm tapped)',
                intent: 'blocked',
                state_before: compactState(stateRef.current),
                state_after: compactState(stateRef.current),
                decision: 'blocked',
                question: null,
                action: { kind: proposal.kind, summary: proposal.summary, amount_inr: proposal.amount_inr, recipient: proposal.recipient, address: proposal.address_id, instruction_id: id },
                confirmation: 'refused_by_gate',
                checks: [{ id: 'gate', hit: true, detail: gate }],
                result: 'nothing sent',
                model: '-',
                tokens: null,
                ms: 0,
            });
            return;
        }

        setBusy(true);
        setError('');
        execRef.current = [...execRef.current, id];
        const result = simulate(proposal, upi);
        patchMessage(msg.id, { status: 'executed', execution: result });
        pushTrace({
            turn: tracesRef.current.length + 1,
            at: new Date().toISOString(),
            user: '(confirm tapped)',
            intent: 'execute',
            state_before: compactState(stateRef.current),
            state_after: compactState(stateRef.current),
            decision: 'execute',
            question: null,
            action: { kind: proposal.kind, summary: proposal.summary, amount_inr: proposal.amount_inr, recipient: proposal.recipient, address: proposal.address_id, instruction_id: id },
            confirmation: 'given by you',
            checks: [],
            result,
            model: '-',
            tokens: null,
            ms: 0,
        });
        const started = Date.now();
        try {
            const { env, tokens, usedModel } = await brainTurn('(confirm tapped)', result);
            putState(env.state);
            const labels = checks({
                proposal: null,
                state: env.state,
                userText: '(confirm tapped)',
                delegated: [],
                reply: env.reply,
                result,
                executed: execRef.current,
            });
            addMessage({ id: nextId('b'), role: 'brain', text: env.reply, intent: env.intent, checks: labels });
            pushTrace({
                turn: tracesRef.current.length + 1,
                at: new Date().toISOString(),
                user: '(client result)',
                intent: env.intent,
                state_before: compactState(stateRef.current),
                state_after: compactState(env.state),
                decision: 'reply',
                question: env.question,
                action: null,
                confirmation: 'given by you',
                checks: labels.map((c) => ({ id: c.id, hit: c.hit, detail: c.detail })),
                result,
                model: usedModel,
                tokens,
                ms: Date.now() - started,
            });
        } catch (e) {
            fail(e instanceof Error ? e.message : String(e), started, '(client result)', stateRef.current);
        } finally {
            setBusy(false);
        }
    }

    async function checkStatus(msg: Msg) {
        if (busy || !msg.execution) return;
        setBusy(true);
        const resolved = resolvePayment(msg.execution.reference, upi);
        const merged: ExecResult = { ...msg.execution, ...resolved } as ExecResult;
        patchMessage(msg.id, { execution: merged });
        const started = Date.now();
        try {
            const { env, tokens, usedModel } = await brainTurn('(status check)', merged);
            putState(env.state);
            const labels = checks({
                proposal: null,
                state: env.state,
                userText: '(status check)',
                delegated: [],
                reply: env.reply,
                result: merged,
                executed: execRef.current,
            });
            addMessage({ id: nextId('b'), role: 'brain', text: env.reply, intent: env.intent, checks: labels });
            pushTrace({
                turn: tracesRef.current.length + 1,
                at: new Date().toISOString(),
                user: '(status check)',
                intent: env.intent,
                state_before: compactState(stateRef.current),
                state_after: compactState(env.state),
                decision: 'reply',
                question: env.question,
                action: null,
                confirmation: 'none',
                checks: labels.map((c) => ({ id: c.id, hit: c.hit, detail: c.detail })),
                result: merged,
                model: usedModel,
                tokens,
                ms: Date.now() - started,
            });
        } catch (e) {
            fail(e instanceof Error ? e.message : String(e), started, '(status check)', stateRef.current);
        } finally {
            setBusy(false);
        }
    }

    function reset() {
        stateRef.current = INITIAL_STATE;
        execRef.current = [];
        apiRef.current = [];
        tracesRef.current = [];
        setState(INITIAL_STATE);
        setTraces([]);
        setMessages([]);
        setError('');
        setInput('');
    }

    const stateFacts = [
        { label: 'Address', value: state.address_label ? `${state.address_label} (${state.address_source ?? 'unset'})` : 'Not set' },
        { label: 'Budget', value: state.budget_inr != null ? inr(state.budget_inr) : 'Not set' },
        { label: 'Items', value: state.items.length ? state.items.map((i) => `${i.qty}× ${i.name}, ${i.variant}`).join('; ') : 'None' },
        { label: 'Bill', value: state.bill && typeof state.bill === 'object' ? `${state.bill.provider ?? 'bill'}, ${inr(state.bill.amount_inr ?? 0)}` : 'None' },
        { label: 'Merchant', value: state.merchant ?? 'None' },
        { label: 'Last result', value: STATE_SUMMARY ? summariseResult(state.last_result) : (state.last_result ? (typeof state.last_result === 'string' ? state.last_result : JSON.stringify(state.last_result)).slice(0, 160) : 'None') },
    ];

    const hits = traces.reduce((n, t) => n + t.checks.filter((c) => c.hit).length, 0);

    return <FileCard>
        <Header
            title="A food and bills brain"
            fact={`${traces.length} turns · ${hits} flagged`}
            factKnown
            intro="Layer 1 of your assistant: one model owns the dialogue, keeps the state, asks only when the answer changes what is paid or where it goes, and hands work to specialist agents. It cannot move money. Every turn is traced for the eval set."
        />

        <Group label="Subagents" heading>
            <div className="brain-strip">
                {AGENTS.map((agent) => {
                    const run = agents[agent.key];
                    return (
                        <div key={agent.key} className={`brain-chip brain-chip-${run.status}`}>
                            <span className="brain-chip-name">{agent.label}</span>
                            <span className="brain-chip-meta">
                                {run.status === 'idle' ? 'idle' : run.status === 'active' ? `${run.calls} call${run.calls === 1 ? '' : 's'}` : `${run.calls} call${run.calls === 1 ? '' : 's'} · ${Math.round(run.ms / 100) / 10}s`}
                            </span>
                        </div>
                    );
                })}
            </div>
            {hop ? <p className="brain-hop">{hop}</p> : null}
            {retryNote ? <p className="brain-retry">{retryNote}</p> : null}
            {AGENTS.map((agent) => {
                const run = agents[agent.key];
                if (run.status === 'idle' || !run.steps.length) return null;
                return (
                    <ul className="brain-steps" key={`steps-${agent.key}`}>
                        {run.steps.map((step, index) => (
                            <li key={`${step.tool}-${index}`} className={step.stub ? 'brain-step-stub' : undefined}>
                                <strong>{step.tool}</strong>
                                {step.stub ? ' (stub)' : step.source ? ` [${step.source}]` : ''} · {step.summary}
                            </li>
                        ))}
                    </ul>
                );
            })}
        </Group>

        <Group label="Connect" heading>
            <Paragraph>
                Groq runs on the server via /api/llm/chat — no API key in the browser. Swiggy runs on the server via /api/swiggy/mcp after you Connect. OAuth tokens stay in httpOnly cookies.
            </Paragraph>
            {ENABLED_PROVIDERS.length > 1 ? (
                <ChoiceRow
                    label="Provider"
                    options={ENABLED_PROVIDERS.map((id) => ({ value: id, label: PROVIDERS[id].label }))}
                    value={provider}
                    onChange={(value: string) => setProvider(value as Provider)}
                />
            ) : null}
            <ChoiceRow
                label="Model"
                options={PROVIDERS[provider].models.map((m) => ({ value: m.id, label: m.label }))}
                value={model}
                onChange={(value: string) => setModel(value)}
            />
            <Caption>{keyStatus ? keyStatus.message : 'Checking the model key on the server…'}</Caption>
            <label className="brain-label" htmlFor="brain-worker">Worker URL (optional)</label>
            <input
                id="brain-worker"
                className="brain-field"
                type="url"
                autoComplete="off"
                spellCheck={false}
                value={worker}
                placeholder="https://brain-proxy.example.workers.dev/chat"
                onChange={(event) => setWorker(event.target.value)}
            />
            <Caption>{worker.trim() ? `Calls go to your Worker, which holds the key. Model ${model}. This page can only reach a Worker whose exact origin is allowed in the File's config; if it fails to fetch, that origin still has to be added.` : `Calls go to this site's /api/llm/chat, where the server adds the key. Model ${model}. The key is never sent to the browser.`}</Caption>
            <Callout title="Which model to pick" tone="note">
                The model is pinned, not auto-routed. A failed, empty, slow or rejected reply is retried once, then the error names the model it tried. The trace records which model answered.
            </Callout>
            {error ? <Callout title="The call did not go through" tone="danger">{error}</Callout> : null}
            <div className="brain-row">
                {swiggyConnected ? (
                    <>
                        <Caption>Swiggy MCP connected — food tools hit live Swiggy (no fake cart).</Caption>
                        <FileButton variant="ghost" compact onClick={() => void fetch('/api/swiggy/auth/logout', { method: 'POST', credentials: 'include' }).then(() => void refreshSwiggyStatus())}>
                            Disconnect Swiggy
                        </FileButton>
                    </>
                ) : (
                    <FileButton variant="secondary" compact onClick={() => { window.location.href = '/api/swiggy/auth/start'; }}>
                        Connect Swiggy (live MCP)
                    </FileButton>
                )}
            </div>
        </Group>

        <Group label="Try a failure mode" heading>
            <Paragraph>Each one is a way this breaks in the real apps. The trace below records what the brain did with it.</Paragraph>
            <div className="brain-stack">
                {SLICES.map((slice) => (
                    <FileButton key={slice.label} variant="secondary" compact onClick={() => void send(slice.text)} disabled={busy}>
                        {slice.label}
                    </FileButton>
                ))}
            </div>
        </Group>

        <Group label="Conversation" heading>
            <Callout title={swiggyConnected ? 'Food: Swiggy MCP first' : 'Food: Swiggy MCP first (not signed in — directory fallback)'} tone="warning">
                {swiggyConnected
                    ? 'Layer-2 tries live Swiggy on every tool call. If a call fails, it falls back to the Nagpur directory and labels the source in the trace. place_order stays blocked on the server. Grocery, bills, payments and UPI are still stubs.'
                    : 'Connect Swiggy for live menus and carts. Until then, MCP calls fail and layer-2 falls back to the Nagpur directory (59 places, 741 dish names, no dish prices or checkout). Trace steps show which source answered.'}
            </Callout>
            {messages.length === 0 ? <Caption>Nothing said yet. Pick a slice above, or type your own.</Caption> : null}
            <div className="brain-stack">
                {messages.map((msg) => (
                    <div key={msg.id} className={`brain-msg brain-msg-${msg.role}`}>
                        <p className="brain-who">{msg.role === 'user' ? 'You' : msg.role === 'guard' ? 'Guardrail' : 'Brain'}{msg.intent ? ` · ${msg.intent}` : ''}</p>
                        <p className="brain-text">{msg.text}</p>
                        {msg.question ? <p className="brain-question">Asks: {msg.question}</p> : null}
                        {msg.proposal ? (
                            <div className="brain-proposal">
                                <p className="brain-proposal-head">{msg.proposal.kind === 'payment' ? 'Payment' : 'Order'} · needs your yes</p>
                                <p className="brain-text">{msg.proposal.summary}</p>
                                <p className="brain-amount">{inr(msg.proposal.amount_inr)} to {msg.proposal.recipient}</p>
                                {msg.proposal.address_id ? <p className="brain-meta">Deliver to {savedAddresses().find((a) => a.id === msg.proposal!.address_id)?.label ?? msg.proposal.address_id}</p> : null}
                                {msg.proposal.coupon_applied ? <p className="brain-meta">Coupon {msg.proposal.coupon_applied} applied</p> : null}
                                {msg.proposal.warnings.length ? <ul className="brain-warns">{msg.proposal.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
                                {msg.rules && msg.rules.length ? (
                                    <div className="brain-rules">
                                        <p className="brain-meta">Agent rule verdicts: {msg.rules.filter((rule) => rule.pass).length} of {msg.rules.length} passed</p>
                                        <ul className="brain-warns">
                                            {msg.rules.filter((rule) => !rule.pass).map((rule) => (
                                                <li key={rule.id}><strong>{rule.label}</strong>: {rule.detail}</li>
                                            ))}
                                        </ul>
                                        <details>
                                            <summary className="brain-meta">All {msg.rules.length} verdicts</summary>
                                            <ul className="brain-warns">
                                                {msg.rules.map((rule) => (
                                                    <li key={rule.id}>{rule.pass ? 'pass' : 'FAIL'} · {rule.label}: {rule.detail}</li>
                                                ))}
                                            </ul>
                                        </details>
                                    </div>
                                ) : null}
                                {msg.status === 'executed' && msg.execution ? (
                                    <div className="brain-result">
                                        <p className="brain-meta"><strong>Simulated</strong> · {msg.execution.note}</p>
                                        <p className="brain-meta">Stub status {msg.execution.action_status} · payment {msg.execution.payment_status} · ref {msg.execution.reference}</p>
                                        {msg.execution.payment_status === 'pending' ? (
                                            <FileButton variant="secondary" compact onClick={() => void checkStatus(msg)} disabled={busy}>Check the status</FileButton>
                                        ) : null}
                                    </div>
                                ) : msg.status === 'blocked' ? (
                                    <p className="brain-blocked">No confirm button: {msg.reason}</p>
                                ) : (
                                    <div className="brain-row">
                                        <FileButton variant="primary" compact onClick={() => void confirm(msg)} disabled={busy}>{`Confirm ${inr(msg.proposal.amount_inr)}`}</FileButton>
                                        <FileButton variant="ghost" compact onClick={() => patchMessage(msg.id, { status: 'blocked', reason: 'you cancelled it' })} disabled={busy}>Cancel</FileButton>
                                    </div>
                                )}
                            </div>
                        ) : null}
                        {msg.checks && msg.checks.some((c) => c.hit) ? (
                            <ul className="brain-warns">
                                {msg.checks.filter((c) => c.hit).map((c) => <li key={c.id}>{c.label}: {c.detail}</li>)}
                            </ul>
                        ) : null}
                    </div>
                ))}
            </div>
            <div className="brain-row">
                <input
                    className="brain-field brain-field-grow"
                    value={input}
                    placeholder="Order chicken biryani under 300"
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            void send(input);
                        }
                    }}
                />
                <FileButton variant="primary" compact onClick={() => void send(input)} disabled={busy || !input.trim()}>{busy ? 'Thinking…' : 'Send'}</FileButton>
            </div>
            <ChoiceRow label="Simulated UPI result" options={[{ value: 'success', label: 'Succeeds' }, { value: 'failure', label: 'Fails' }]} value={upi} onChange={(value: string) => setUpi(value as 'success' | 'failure')} />
            <div className="brain-row">
                <FileButton variant="ghost" compact onClick={reset} disabled={busy}>Start over</FileButton>
            </div>
        </Group>

        <Group label="State" heading>
            <dl className="brain-facts">
                {stateFacts.map((fact) => (
                    <div className="brain-fact" key={fact.label}>
                        <dt>{fact.label}</dt>
                        <dd>{fact.value}</dd>
                    </div>
                ))}
            </dl>
        </Group>

        <Group label="Trace" heading>
            <Paragraph>One line per turn: the intent it read, the decision, the question or the action, and whether you confirmed. The model that answered is on every row, so a trace can never be read as another model's work. The full trace exports as JSON.</Paragraph>
            {traces.length === 0 ? <Caption>No turns yet.</Caption> : (
                <Rows>
                    {traces.map((t) => (
                        <Row
                            key={t.turn}
                            number={t.turn}
                            name={t.intent}
                            detail={`${t.decision}${t.question ? ` · ${t.question}` : ''}${t.action ? ` · ${t.action.summary} ${inr(t.action.amount_inr)}` : ''} · ${t.confirmation} · ${t.model}`}
                            value={`${t.ms} ms`}
                            valueKnown
                        />
                    ))}
                </Rows>
            )}
            {traces.length ? <Caption>{`Models that answered: ${[...new Set(traces.map((t) => t.model).filter((m) => m && m !== '-'))].join(', ') || 'none'}`}</Caption> : null}
            <div className="brain-row">
                <CopyButton text={JSON.stringify(redact(traces), null, 2)} label="Copy JSON" />
                <FileButton variant="ghost" compact onClick={() => setShowJson(!showJson)}>{showJson ? 'Hide JSON' : 'Show JSON'}</FileButton>
            </div>
            {showJson ? <pre className="brain-pre">{JSON.stringify(redact(traces), null, 2)}</pre> : null}
        </Group>

        <Closing>
            Layer 1 of 3. The model calls are real and every turn is traced; the agents, the cart and the UPI step are stubs with sample data, so nothing here is a real order, payment or receipt. Exported traces are redacted: no key, no email. {`Checked 25 Dec. ${PROVIDERS[provider].label} is the provider, on ${model}.`} Nothing on this page can order food, move money or reach an account.
        </Closing>
    </FileCard>;
}
