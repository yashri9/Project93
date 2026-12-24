// Token footprint after the history trims: the exact request bodies the page builds, dumped for
// counting with the o200k_base tokenizer (the vocabulary gpt-oss uses). No network, no key.

import { writeFileSync } from 'node:fs';
import { Surface } from '../src/food/surface';
import { runAgent as runFoodAgent, compactForModel, type TaskBrief } from '../src/food/agent';
import { systemPrompt as brainSystemPrompt, historyWindow, INITIAL_STATE, type BrainState } from '../src/brain';

const brief: TaskBrief = {
    task: 'order_food',
    address_id: 'addr_home_khamla',
    want: 'chicken biryani',
    budget_max: 300,
    constraints: [],
    confirm_before_pay: true,
};

type Msg = { role: string; content: string };
const requests: { label: string; system: string; messages: Msg[] }[] = [];

// A competent model, scripted. 'menu-twice' reads the same menu a second time, which is what a
// real model sometimes does; the point is to show the payload is not re-sent.
function decide(mode: 'normal' | 'menu-twice', messages: Msg[]): any {
    const toolResults = messages.filter((m) => m.content.startsWith('TOOL RESULT (') && m.content.includes('{'));
    const last = toolResults[toolResults.length - 1]?.content ?? '';
    const cartResult = toolResults.find((m) => m.content.startsWith('TOOL RESULT (food_get_food_cart)'));
    const searchResult = toolResults.find((m) => m.content.startsWith('TOOL RESULT (food_search_menu)'));
    const menuReads = messages.filter((m) => m.content.startsWith('TOOL RESULT (food_get_restaurant_menu)')).length;
    if (cartResult && last === cartResult.content) {
        const cart = JSON.parse(cartResult.content.replace('TOOL RESULT (food_get_food_cart): ', ''));
        const search = JSON.parse(searchResult!.content.replace('TOOL RESULT (food_search_menu): ', ''));
        const first = search.results[0];
        return {
            final: {
                status: 'ready_to_confirm',
                options: cart.items.map((item: any) => ({ restaurant: first.restaurant, item: item.name, variant: item.variant, cart_total: cart.total, eta_min: first.eta_min, rating: first.rating })),
                alternatives: [],
                cart: { items: cart.items.map((i: any) => ({ name: i.name, variant: i.variant, qty: i.qty, unit_price: i.unit_price })), total: cart.total, coupon_applied: null },
                order: null,
                question: null,
            },
        };
    }
    if (last.startsWith('TOOL RESULT (food_update_food_cart)')) return { tool: 'food_get_food_cart', args: {} };
    if (last.startsWith('TOOL RESULT (food_get_restaurant_menu)')) {
        if (mode === 'menu-twice' && menuReads === 1) return { tool: 'food_get_restaurant_menu', args: { restaurant_id: 'rest_mughal' } };
        return { tool: 'food_update_food_cart', args: { restaurant_id: 'rest_mughal', items: [{ item_id: 'itm_chk_biryani', variant_id: 'var_half', qty: 1, addon_ids: [] }] } };
    }
    if (last.startsWith('TOOL RESULT (food_search_menu)')) return { tool: 'food_get_restaurant_menu', args: { restaurant_id: 'rest_mughal' } };
    return { tool: 'food_search_menu', args: { query: 'chicken biryani' } };
}

async function runScenario(mode: 'normal' | 'menu-twice') {
    const original = globalThis.fetch;
    let step = 0;
    (globalThis as any).fetch = async (_url: string, init: any) => {
        const body = JSON.parse(init.body);
        step += 1;
        requests.push({ label: `agent ${mode} call ${step}`, system: body.messages[0].content, messages: body.messages.slice(1) });
        const decision = decide(mode, body.messages.slice(1));
        return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'openai/gpt-oss-120b', usage: { total_tokens: 1000 }, choices: [{ message: { content: JSON.stringify(decision) } }] }) };
    };
    try {
        const surface = new Surface(brief.address_id);
        const run = await runFoodAgent({ brief, surface, provider: 'groq', key: 'stub', model: 'openai/gpt-oss-120b' });
        console.log(`${mode}: ${run.result.trace.length} tool calls, ${step} model calls, cart ${run.result.cart.total}, rules ${run.rules.filter((r) => r.pass).length}/${run.rules.length}`);
        return run.result;
    } finally {
        globalThis.fetch = original;
    }
}

async function main() {
    const result = await runScenario('normal');
    await runScenario('menu-twice');

    // Layer 1: the first call on a fresh page, then a call after two settled turns, with the
    // window the page now applies and the trace args dropped from the agent result.
    const firstUser = 'Order chicken biryani to home under 300';
    requests.push({ label: 'brain call 1 (fresh page)', system: brainSystemPrompt(INITIAL_STATE, []), messages: [{ role: 'user', content: firstUser }] });

    const stateAfter: BrainState = { ...INITIAL_STATE, budget_inr: 300, merchant: 'Mughal Darbar', address_id: 'addr_home_khamla', address_label: 'Home (sample), Khamla', address_source: 'user_stated' };
    const agentResultForBrain = {
        status: 'ready_to_confirm',
        options: result.options,
        cart: result.cart,
        question: result.question,
        trace: result.trace.map((t: any) => ({ tool: t.tool, result_summary: t.result_summary, agent: 'food', stub: false })),
        note: `Layer 2 food agent: ${result.trace.length} tool calls. Rule verdicts: 12 of 12 passed.`,
    };
    const fullHistory: Msg[] = [
        { role: 'user', content: 'Order chicken biryani to home under 300' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Which Home address should I use: Khamla or Bengaluru?","next":"ask","question":"Which Home address should I use: Khamla or Bengaluru?","delegate":null,"proposal":null,"state":{}}' },
        { role: 'user', content: 'The Khamla one' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Looking for chicken biryani.","next":"delegate","question":null,"delegate":{"task":"order_food","address_id":"addr_home_khamla","want":"chicken biryani","budget_max":300,"constraints":[],"confirm_before_pay":true},"proposal":null,"state":{}}' },
        { role: 'user', content: `AGENT RESULT (${brief.task}): ${JSON.stringify({ ...agentResultForBrain, want_match: true })}` },
    ];
    requests.push({ label: 'brain call 2 (windowed, after agent)', system: brainSystemPrompt(stateAfter, []), messages: historyWindow(fullHistory) });

    // The same moment without the window, to show what the window saves.
    requests.push({ label: 'brain call 2 (unwindowed, before)', system: brainSystemPrompt(stateAfter, []), messages: fullHistory });

    // A longer conversation: four settled person turns before the agent result. This is where the
    // window earns its keep.
    const longHistory: Msg[] = [
        { role: 'user', content: 'Order chicken biryani to home under 300' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Which Home address should I use: Khamla or Bengaluru?","next":"ask","question":"Which Home address?","delegate":null,"proposal":null,"state":{}}' },
        { role: 'user', content: 'The Khamla one' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Do you want a drink with that?","next":"ask","question":"Any drink?","delegate":null,"proposal":null,"state":{}}' },
        { role: 'user', content: 'No drink, just the biryani' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Half or full?","next":"ask","question":"Half or full?","delegate":null,"proposal":null,"state":{}}' },
        { role: 'user', content: 'Half' },
        { role: 'assistant', content: '{"intent":"order_food","reply":"Looking for chicken biryani.","next":"delegate","question":null,"delegate":{"task":"order_food","address_id":"addr_home_khamla","want":"chicken biryani","budget_max":300,"constraints":[],"confirm_before_pay":true},"proposal":null,"state":{}}' },
        { role: 'user', content: `AGENT RESULT (${brief.task}): ${JSON.stringify({ ...agentResultForBrain, want_match: true })}` },
    ];
    requests.push({ label: 'brain call at turn 4 (windowed)', system: brainSystemPrompt(stateAfter, []), messages: historyWindow(longHistory) });
    requests.push({ label: 'brain call at turn 4 (unwindowed)', system: brainSystemPrompt(stateAfter, []), messages: longHistory });

    // The menu payload, as the surface returns it and as the model now receives it.
    const surface = new Surface(brief.address_id);
    const menuCall: any = surface.call('food_get_restaurant_menu', { restaurant_id: 'rest_mughal' });
    requests.push({ label: 'menu payload: full (surface)', system: JSON.stringify(menuCall.data), messages: [] });
    requests.push({ label: 'menu payload: compacted (model)', system: JSON.stringify(compactForModel('food_get_restaurant_menu', menuCall.data)), messages: [] });

    writeFileSync('/downloads/token-requests.json', JSON.stringify(requests, null, 1));
    console.log(`wrote ${requests.length} request bodies`);
}

main().catch((error) => {
    console.error('HARNESS FAILED:', error);
    process.exit(1);
});
