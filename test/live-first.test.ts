// Headless checks for the live-first food surface: Swiggy through /api/swiggy/mcp by default, the
// Nagpur directory only when Swiggy is not connected or a live call fails, the source on every
// trace step, and the money gate untouched. fetch is stubbed: the Swiggy payloads below are shaped
// like the Builders Club output schemas, and the model is scripted through the /api/llm/chat proxy.
// Usage: tsx test/live-first.test.ts

import { runAgent, TaskBrief } from '../src/food/agent';
import { LiveFirstSurface } from '../src/food/liveFirstSurface';
import { SERVER_PROXY } from '../src/llm';
import { mapArguments, placeToolBlocked } from '../api/_lib/swiggyTools';
import { normalizeFoodResult } from '../api/_lib/swiggyMcp';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
    if (ok) pass += 1;
    else fail += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

const RAW: Record<string, unknown> = {
    food_search_restaurants: { restaurants: [{ id: 'r1', name: 'Test Biryani House', cuisines: ['Biryani'], avgRating: 4.3, deliveryTimeMinutes: 28, distanceKm: 1.9, costForTwo: '₹400 for two', areaName: 'Khamla', availabilityStatus: 'OPEN' }], dishes: [], query: 'chicken biryani' },
    food_get_restaurant_menu: { restaurant: { id: 'r1', name: 'Test Biryani House', avgRating: 4.3, deliveryTime: 28, isOpen: true }, categories: [{ title: 'Biryani', items: [{ id: 'm1', name: 'Chicken Dum Biryani', price: 249, isVeg: false, inStock: 1 }] }], totalCategories: 1, page: 1, pageSize: 5, hasMore: false },
    food_update_food_cart: { cart_id: 'c1' },
    food_get_food_cart: { data: { restaurant: { id: 'r1', name: 'Test Biryani House' }, items: [{ menu_item_id: 'm1', name: 'Chicken Dum Biryani', quantity: 1, subtotal: 249, total: 249, final_price: 249 }], pricing: { item_total: 249, delivery_charge: 25, taxes_and_charges: 14, to_pay: 288 }, offers: { coupon_applied: 'TRYNEW', coupon_discount: 0 } }, addressId: 'addr_swiggy_1' },
};

type Mode = { connected: boolean; failOn?: string };
let mode: Mode = { connected: true };
let replies: any[] = [];
const mcpCalls: { tool: string; args: any }[] = [];
const llmCalls: string[] = [];

(globalThis as any).fetch = async (url: string, init: any) => {
    const body = JSON.parse(init?.body ?? '{}');
    const reply = (status: number, payload: unknown) => ({ ok: status < 300, status, json: async () => payload, text: async () => JSON.stringify(payload), headers: { get: () => null } });
    if (url === '/api/swiggy/mcp') {
        mcpCalls.push({ tool: body.tool, args: mapArguments(body.tool, body.args, body.lockedAddressId) });
        if (!mode.connected) return reply(401, { error: 'not_connected', message: 'Sign in with Swiggy first.' });
        if (placeToolBlocked(body.tool.replace(/^food_/, ''))) return reply(403, { ok: false, code: 'PLACE_BLOCKED', error: 'blocked' });
        if (mode.failOn === body.tool) return reply(502, { ok: false, error: 'mcp_call_failed', message: 'fetch failed' });
        if (body.tool === 'food_search_menu') return reply(422, { ok: false, kind: 'tool_error', error: 'Item not serviceable' });
        const raw = RAW[body.tool] ?? {};
        return reply(200, { ok: true, source: 'swiggy-mcp', data: normalizeFoodResult(body.tool, raw, body.args), raw });
    }
    if (url === SERVER_PROXY) {
        llmCalls.push(url);
        return reply(200, { text: JSON.stringify(replies.shift() ?? { final: { status: 'failed' } }), tokens: 10, model: 'stub' });
    }
    throw new Error(`unexpected fetch to ${url}`);
};

const brief: TaskBrief = { task: 'order_food', address_id: 'addr_swiggy_1', want: 'chicken biryani', budget_max: 300, constraints: [], confirm_before_pay: true };
const script = () => [
    { tool: 'food_search_restaurants', args: { query: 'chicken biryani' } },
    { tool: 'food_get_restaurant_menu', args: { restaurant_id: 'r1' } },
    { tool: 'food_update_food_cart', args: { restaurant_id: 'r1', items: [{ item_id: 'm1', qty: 1 }] } },
    { tool: 'food_get_food_cart', args: {} },
    { tool: 'food_place_food_order', args: { payment_method: 'upi' } },
    { final: { status: 'ready_to_confirm', options: [{ restaurant: 'Test Biryani House', item: 'Chicken Dum Biryani', variant: '', cart_total: 288, eta_min: 28, rating: 4.3 }], alternatives: [], cart: { items: [{ name: 'Chicken Dum Biryani', variant: '', qty: 1, unit_price: 249 }], total: 288, coupon_applied: null }, order: null, question: null } },
];

async function main() {
    // ---------------------------------------------------------------- argument mapping (docs)
    const cartArgs = mapArguments('food_update_food_cart', { restaurant_id: 'r1', items: [{ item_id: 'm1', qty: 2 }] }, 'addr_1');
    const sorted = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
    check('update_food_cart maps to restaurantId + cartItems[{menu_item_id, quantity}] + addressId', sorted(cartArgs) === sorted({ restaurantId: 'r1', addressId: 'addr_1', cartItems: [{ menu_item_id: 'm1', quantity: 2 }] }), JSON.stringify(cartArgs));
    const couponArgs = mapArguments('food_apply_food_coupon', { code: 'SAVE50' }, 'addr_1');
    check('apply_food_coupon maps code to couponCode with addressId', couponArgs.couponCode === 'SAVE50' && couponArgs.addressId === 'addr_1' && !('code' in couponArgs));
    check('money gate: place_food_order blocked by default', placeToolBlocked('place_food_order'));
    check('money gate: confirm_order blocked by default', placeToolBlocked('confirm_order'));

    // ---------------------------------------------------------------- normalisers
    const cart: any = normalizeFoodResult('food_get_food_cart', RAW.food_get_food_cart, {});
    check('cart total is pricing.to_pay', cart.total === 288, String(cart.total));
    check('auto-suggested coupon (discount 0) is not reported as applied', cart.coupon_applied === null);
    const menu: any = normalizeFoodResult('food_get_restaurant_menu', RAW.food_get_restaurant_menu, { restaurant_id: 'r1' });
    check('menu flattens categories to item_id + price_from', menu.menu[0]?.item_id === 'm1' && menu.menu[0]?.price_from === 249);

    // ---------------------------------------------------------------- connected: Swiggy answers
    mode = { connected: true };
    replies = script();
    mcpCalls.length = 0;
    let surface = new LiveFirstSurface('addr_swiggy_1', true);
    let run = await runAgent({ brief, surface: surface as any, provider: 'groq', key: '', model: 'stub', proxy: SERVER_PROXY });
    const live = run.result.trace.filter((t) => t.tool !== 'food_place_food_order');
    check('connected: every live step answered by swiggy-mcp', live.length === 4 && live.every((t) => t.source === 'swiggy-mcp'), live.map((t) => `${t.tool}:${t.source}`).join(', '));
    check('connected: raw Swiggy payload kept on the trace step', live.every((t) => t.raw !== undefined));
    check('connected: cart read back with the live total', surface.lastCartRead?.total === 288);
    const place = run.result.trace.find((t) => t.tool === 'food_place_food_order');
    check('place_food_order refused by the client before reaching the adapter', place?.blocked === 'forbidden_call' && !mcpCalls.some((c) => c.tool === 'food_place_food_order'));
    check('run stops at ready_to_confirm', run.result.status === 'ready_to_confirm', run.result.status);
    check('model calls only go through /api/llm/chat', llmCalls.every((u) => u === '/api/llm/chat'));

    // ---------------------------------------------------------------- not connected: directory answers
    mode = { connected: false };
    replies = [{ tool: 'food_search_restaurants', args: { query: 'biryani' } }, { final: { status: 'failed', options: [], alternatives: [], cart: { items: [], total: null, coupon_applied: null }, order: null, question: 'no prices' } }];
    mcpCalls.length = 0;
    surface = new LiveFirstSurface('addr_home_khamla', false);
    run = await runAgent({ brief: { ...brief, address_id: 'addr_home_khamla' }, surface: surface as any, provider: 'groq', key: '', model: 'stub', proxy: SERVER_PROXY });
    const dirStep = run.result.trace[0];
    check('not connected: directory answers, reason on the step', dirStep?.source === 'nagpur-directory' && dirStep?.fallback === 'swiggy_not_connected', `${dirStep?.source} ${dirStep?.fallback}`);
    check('not connected: no call made to the Swiggy adapter', mcpCalls.length === 0);

    // ---------------------------------------------------------------- live call fails mid-run
    mode = { connected: true, failOn: 'food_get_restaurant_menu' };
    replies = [{ tool: 'food_search_restaurants', args: { query: 'biryani' } }, { tool: 'food_get_restaurant_menu', args: { restaurant_id: 'r1' } }, { tool: 'food_search_restaurants', args: { query: 'biryani' } }, { final: { status: 'failed', options: [], alternatives: [], cart: { items: [], total: null, coupon_applied: null }, order: null, question: 'x' } }];
    mcpCalls.length = 0;
    surface = new LiveFirstSurface('addr_swiggy_1', true);
    run = await runAgent({ brief, surface: surface as any, provider: 'groq', key: '', model: 'stub', proxy: SERVER_PROXY });
    const [s1, s2, s3] = run.result.trace;
    check('failure: first step answered live', s1?.source === 'swiggy-mcp');
    check('failure: failing step falls back to the directory with the reason', s2?.source === 'nagpur-directory' && /swiggy_call_failed/.test(s2?.fallback ?? ''), `${s2?.source} ${s2?.fallback}`);
    check('failure: run stays on the directory afterwards', s3?.source === 'nagpur-directory' && mcpCalls.length === 2);

    // ---------------------------------------------------------------- Swiggy tool error is not a fallback
    mode = { connected: true };
    surface = new LiveFirstSurface('addr_swiggy_1', true);
    const toolErr = await surface.call('food_search_menu', { query: 'x' });
    check('tool error stays Swiggy\'s answer (no fallback)', !toolErr.ok && toolErr.source === 'swiggy-mcp' && !surface.onDirectory);
    const blocked = await surface.call('food_place_food_order', { payment_method: 'upi' });
    check('PLACE_BLOCKED is returned, never routed to the directory', !blocked.ok && blocked.source === 'swiggy-mcp' && !surface.onDirectory);

    console.log(`\n${pass} passed, ${fail} failed`);
    if (fail) process.exit(1);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
