// Offline eval harness for the Layer 1 brain. No network, no API key.
//
//   npx tsx evals/run.ts                 validate scripts + run-log, unit-test guardrails
//   node evals/run.ts                    same, Node 22+ (type stripping)
//   npx tsx evals/run.ts --trace t.json  also score an exported trace JSON from the page
//
// It does NOT drive a live conversation: turn orchestration (brainTurn, confirm,
// cancel) lives in src/App.tsx. Extracting that into a framework-free session
// module is the TODO that unlocks headless script runs. See evals/README.md.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gateProposal, instructionId, checks, INITIAL_STATE, type Proposal } from '../src/brain.ts';

const here = dirname(fileURLToPath(import.meta.url));
let failures = 0;
const ok = (cond: boolean, label: string) => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
    if (!cond) failures += 1;
};

// ---- 1. scripts + run-log shape -------------------------------------------------
const scripts = JSON.parse(readFileSync(join(here, 'scripts.json'), 'utf8'));
ok(Array.isArray(scripts) && scripts.length >= 3, `scripts.json: ${scripts.length} scripts`);
for (const s of scripts) {
    ok(Boolean(s.script_id && s.title && s.user_turns_numbered && s.pass_criteria), `${s.script_id} has turns + pass criteria`);
}
const runLog = readFileSync(join(here, 'run-log.csv'), 'utf8').trim().split('\n');
ok(runLog.length >= 4, `run-log.csv: ${runLog.length - 1} runs`);
const labels = runLog.slice(1).map((r) => (r.includes(',PASS,') ? 'PASS' : r.includes(',FAIL,') ? 'FAIL' : '?'));
console.log(`baseline: ${labels.filter((l) => l === 'PASS').length}/${labels.length} PASS`);

// ---- 2. guardrail unit tests (deterministic, from src/brain.ts) -----------------
const base: Proposal = {
    kind: 'order', summary: '1 x Garlic breadsticks, 6 pc', amount_inr: 143,
    recipient: "Domino's Pizza", merchant: "Domino's Pizza",
    address_id: 'addr_home_khamla', address_source: 'user_stated',
    items: [{ name: 'Garlic breadsticks', variant: '6 pc', qty: 1, price_inr: 99 }],
    coupon_applied: null, warnings: [],
};
ok(gateProposal(base) === null, 'gate: whole user-stated proposal passes');
ok(gateProposal({ ...base, address_source: 'inferred' }) !== null, 'gate: inferred address blocked');
ok(gateProposal({ ...base, amount_inr: 0 }) !== null, 'gate: zero amount blocked');
ok(instructionId(base) === instructionId({ ...base }), 'instructionId: stable for same proposal (idempotency)');
const dup = checks({ proposal: base, state: INITIAL_STATE, userText: 'order', delegated: [], reply: '', executed: [instructionId(base)] });
ok(dup.find((c) => c.id === 'duplicate_proposal')?.hit === true, 'checks: duplicate_proposal hits after execution');

// ---- 3. score an exported trace --------------------------------------------------
// Trace turns: { turn, user, intent, decision, action?, checks: [{id, hit}] }
function scoreTrace(path: string) {
    const turns = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(turns)) throw new Error('trace must be a JSON array of turns');
    const hits = turns.flatMap((t: any) => (t.checks ?? []).filter((c: any) => c.hit).map((c: any) => `turn ${t.turn}: ${c.id}`));
    // execute_after_cancel: an execute decision for an instruction_id after a cancel
    // intent turn, with no new proposal for that id in between. This is the S003 bug;
    // no check in src/brain.ts covers it yet.
    let cancelledAt: number | null = null;
    const afterCancel: string[] = [];
    for (const t of turns) {
        if (t.intent === 'cancel') cancelledAt = t.turn;
        if (t.decision === 'propose') cancelledAt = null;
        if (cancelledAt !== null && t.decision === 'execute') {
            afterCancel.push(`turn ${t.turn}: executed ${t.action?.instruction_id ?? '?'} after cancel at turn ${cancelledAt}`);
        }
    }
    const errors = turns.filter((t: any) => t.decision === 'error').map((t: any) => `turn ${t.turn}: error (${t.ms ?? '?'}ms)`);
    console.log(`\ntrace: ${turns.length} turns`);
    console.log(`check hits: ${hits.length ? hits.join('; ') : 'none'}`);
    console.log(`execute_after_cancel: ${afterCancel.length ? afterCancel.join('; ') : 'none'}`);
    console.log(`error turns: ${errors.length ? errors.join('; ') : 'none'}`);
    const pass = hits.length === 0 && afterCancel.length === 0 && errors.length === 0;
    console.log(`trace verdict (deterministic only, human label still required): ${pass ? 'PASS' : 'FAIL'}`);
    if (!pass) failures += 1;
}

const traceArg = process.argv.indexOf('--trace');
if (traceArg >= 0 && process.argv[traceArg + 1]) scoreTrace(process.argv[traceArg + 1]);

console.log(failures ? `\n${failures} failure(s)` : '\nall harness checks passed');
process.exit(failures ? 1 : 0);
