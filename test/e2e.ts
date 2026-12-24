// End to end: the brain's delegate step wired to the real layer 2 food agent.
import { readFileSync } from 'node:fs';
import { Surface } from '../src/food/surface';
import { runAgent as runFoodAgent, type TaskBrief } from '../src/food/agent';

async function main() {
    const key = readFileSync(process.argv[2], 'utf8').trim();
    const brief: TaskBrief = {
        task: 'order_food',
        address_id: 'addr_home_khamla',
        want: 'chicken biryani',
        budget_max: 300,
        constraints: [],
        confirm_before_pay: true,
    };
    const surface = new Surface(brief.address_id);
    const t0 = Date.now();
    const { result, rules, tokens, model } = await runFoodAgent({ brief, surface, provider: 'google', key, model: 'gemini-3.5-flash-lite' });
    console.log(`model=${model} tokens=${tokens} ms=${Date.now() - t0}`);
    console.log(`status=${result.status} question=${result.question ?? 'none'}`);
    console.log(`cart total=${result.cart.total} coupon=${result.cart.coupon_applied} items=${result.cart.items.map((i) => `${i.qty}x ${i.name} ${i.variant}`).join(', ')}`);
    console.log(`options=${result.options.length}: ${result.options.map((o) => `${o.item} ${o.variant} ${o.cart_total}`).join(' | ')}`);
    console.log(`tool calls=${result.trace.length}`);
    for (const step of result.trace) console.log(`  ${step.tool} -> ${step.result_summary}`);
    console.log(`rules: ${rules.filter((r) => r.pass).length} of ${rules.length} passed`);
    for (const rule of rules) console.log(`  ${rule.pass ? 'PASS' : 'FAIL'} ${rule.id} ${rule.label}: ${rule.detail}`);
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
