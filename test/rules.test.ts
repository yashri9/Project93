// Stub-provider run: does the food agent's loop and its twelve rules still hold when the reply
// arrives in a gpt-oss shape rather than a Gemini shape?
//
// This is NOT a Groq run. No network call leaves the machine: global fetch is replaced by a
// scripted policy that plays a competent model and returns the same decisions in four different
// response shapes. What it tests is the parser and the rule layer, which is where a provider swap
// breaks quietly.

import { Surface } from '../src/food/surface';
import { runAgent as runFoodAgent, parseObject, type TaskBrief } from '../src/food/agent';

type Shape = 'content-json' | 'fenced-prose' | 'reasoning-only' | 'tool-calls';

const brief: TaskBrief = {
    task: 'order_food',
    address_id: 'addr_home_khamla',
    want: 'chicken biryani',
    budget_max: 300,
    constraints: [],
    confirm_before_pay: true,
};

// The decisions a competent model would take for this brief, in order.
function decide(messages: { role: string; content: string }[]): any {
    const toolResults = messages.filter((m) => m.content.startsWith('TOOL RESULT ('));
    const last = toolResults[toolResults.length - 1]?.content ?? '';
    const cartResult = toolResults.find((m) => m.content.startsWith('TOOL RESULT (food_get_food_cart)'));
    const searchResult = toolResults.find((m) => m.content.startsWith('TOOL RESULT (food_search_menu)'));

    if (cartResult && last === cartResult.content) {
        const cart = JSON.parse(cartResult.content.replace('TOOL RESULT (food_get_food_cart): ', ''));
        const search = searchResult
            ? JSON.parse(searchResult.content.replace('TOOL RESULT (food_search_menu): ', ''))
            : { results: [{ restaurant: 'Mughal Darbar', eta_min: 42, rating: 4.1 }] };
        const first = search.results[0];
        return {
            final: {
                status: 'ready_to_confirm',
                options: cart.items.map((item: any) => ({
                    restaurant: first.restaurant,
                    item: item.name,
                    variant: item.variant,
                    cart_total: cart.total,
                    eta_min: first.eta_min,
                    rating: first.rating,
                })),
                alternatives: [],
                cart: {
                    items: cart.items.map((item: any) => ({ name: item.name, variant: item.variant, qty: item.qty, unit_price: item.unit_price })),
                    total: cart.total,
                    coupon_applied: null,
                },
                order: null,
                question: null,
            },
        };
    }
    if (last.startsWith('TOOL RESULT (food_update_food_cart)')) return { tool: 'food_get_food_cart', args: {} };
    if (last.startsWith('TOOL RESULT (food_search_menu)'))
        return { tool: 'food_update_food_cart', args: { restaurant_id: 'rest_mughal', items: [{ item_id: 'itm_chk_biryani', variant_id: 'var_half', qty: 1, addon_ids: [] }] } };
    return { tool: 'food_search_menu', args: { query: 'chicken biryani' } };
}

function replyFor(shape: Shape, messages: { role: string; content: string }[]): any {
    const decision = decide(messages);
    const asText = JSON.stringify(decision);
    const base = { model: 'openai/gpt-oss-120b', usage: { total_tokens: 1180 } };
    if (shape === 'content-json') return { ...base, choices: [{ message: { role: 'assistant', content: asText } }] };
    if (shape === 'fenced-prose')
        return { ...base, choices: [{ message: { role: 'assistant', content: `Next step.\n\`\`\`json\n${asText}\n\`\`\`` } }] };
    if (shape === 'reasoning-only')
        return { ...base, choices: [{ message: { role: 'assistant', content: '', reasoning: asText } }] };
    // native function calling, the shape a provider returns when it does not do JSON text
    return {
        ...base,
        choices: [
            {
                message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                        {
                            id: 'call_1',
                            type: 'function',
                            function: { name: decision.tool ?? 'final', arguments: JSON.stringify(decision.args ?? decision.final ?? {}) },
                        },
                    ],
                },
            },
        ],
    };
}

async function runShape(shape: Shape) {
    const original = globalThis.fetch;
    (globalThis as any).fetch = async (_url: string, init: any) => {
        const body = JSON.parse(init.body);
        const payload = replyFor(shape, body.messages);
        return { ok: true, status: 200, text: async () => JSON.stringify(payload) };
    };
    try {
        const surface = new Surface(brief.address_id);
        const { result, rules, tokens, model } = await runFoodAgent({ brief, surface, provider: 'groq', key: 'stub-key', model: 'openai/gpt-oss-120b' });
        const passed = rules.filter((rule) => rule.pass).length;
        console.log(`\n${shape}: status=${result.status} cart=${result.cart.total} options=${result.options.length} calls=${result.trace.length} tokens=${tokens} model=${model}`);
        console.log(`  tools: ${result.trace.map((step) => `${step.tool}${step.ok ? '' : ` (${step.blocked ?? 'failed'})`}`).join(' -> ')}`);
        console.log(`  rules: ${passed} of ${rules.length} passed`);
        for (const rule of rules) if (!rule.pass) console.log(`    FAIL ${rule.id} ${rule.label}: ${rule.detail}`);
        return { shape, ok: true, passed, total: rules.length, status: result.status, total_inr: result.cart.total };
    } catch (error) {
        console.log(`\n${shape}: FAILED with the parser as it stands: ${(error as Error).message}`);
        return { shape, ok: false, error: (error as Error).message };
    } finally {
        globalThis.fetch = original;
    }
}

async function main() {
    console.log('Stub-provider run. No network. The model is scripted; only the response shape changes.');
    console.log(`brief: ${JSON.stringify(brief)}`);
    const results = [];
    for (const shape of ['content-json', 'fenced-prose', 'reasoning-only', 'tool-calls'] as Shape[]) results.push(await runShape(shape));
    console.log('\nSUMMARY');
    for (const r of results) console.log(`  ${r.shape}: ${r.ok ? `${r.status} cart=${r.total_inr} rules ${r.passed}/${r.total}` : `BROKEN - ${r.error}`}`);
    // parseObject is the same parser the agent uses; show it on a reasoning-only payload.
    try {
        parseObject('```json\n{"tool":"x","args":{}}\n```');
        console.log('\nparseObject tolerates fences and prose around the object.');
    } catch (error) {
        console.log(`\nparseObject failed on a fenced object: ${(error as Error).message}`);
    }
}

main().catch((error) => {
    console.error('HARNESS FAILED:', error);
    process.exit(1);
});
