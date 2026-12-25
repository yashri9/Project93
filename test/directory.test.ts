// Headless checks for the directory surface and its three verdicts. fetch is stubbed, so the
// real agent loop runs against a scripted model with no key and no network.
// Usage: tsx test/directory.test.ts

import { runAgent, TaskBrief } from '../src/food/agent';
import { DirectorySurface } from '../src/food/directorySurface';
import { directoryChecks, directoryDataChecks } from '../src/food/directoryChecks';
import { DISHES, PLACES, searchDishes, searchPlaces } from '../src/food/directory';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
    if (ok) pass += 1;
    else fail += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

const replies: any[] = [];
(globalThis as any).fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies.shift() ?? { final: { status: 'failed' } }) } }], usage: { total_tokens: 42 }, model: 'stub' }),
});

const brief = (want: string): TaskBrief => ({ task: 'order_food', address_id: 'addr_home_khamla', want, budget_max: null, constraints: ['serves 2'], confirm_before_pay: true });

const rule = (rules: { id: string; pass: boolean }[], id: string) => rules.find((r) => r.id === id);

async function main() {
    // ---------------------------------------------------------------- the data itself
    {
        check('59 places and 741 dishes load', PLACES.length === 59 && DISHES.length === 741, `${PLACES.length} / ${DISHES.length}`);
        const data = directoryDataChecks();
        check('every dish photo has its attribution', rule(data, 'photo_attribution_paired')?.pass === true, rule(data, 'photo_attribution_paired')?.detail);
        check('no dish row carries a price', rule(data, 'no_dish_prices')?.pass === true, rule(data, 'no_dish_prices')?.detail);

        const saoji = searchPlaces('saoji');
        check('"saoji" finds real Saoji places', saoji.length > 0 && saoji.every((p) => /saoji/i.test(p.foodType) || /saoji/i.test(p.name)), `${saoji.length} places`);
        const pizza = searchPlaces('pizza');
        check('"pizza" finds the pizza place, not everything', pizza.length > 0 && pizza.length < PLACES.length, pizza.map((p) => p.name).join(', '));
        const pho = searchDishes('pho');
        check('"pho" matches nothing in the directory', pho.length === 0, `${pho.length} hits`);
        const biryani = searchDishes('biryani');
        check('"biryani" finds dishes', biryani.length > 0, `${biryani.length} hits, first ${biryani[0]?.dish.name}`);
    }

    // ---------------------------------------------------------------- a clean directory run
    {
        replies.length = 0;
        const firstPlace = searchPlaces('saoji')[0];
        const dish = searchDishes('saoji')[0];
        replies.push(
            { tool: 'food_search_menu', args: { query: 'saoji' } },
            { tool: 'food_get_restaurant_menu', args: { restaurant_id: dish.place.id } },
            { tool: 'food_update_food_cart', args: { restaurant_id: dish.place.id, items: [{ item_id: `${dish.place.id}::${dish.dish.name}`, qty: 1 }] } },
            { tool: 'food_get_food_cart', args: {} },
            {
                final: {
                    status: 'needs_choice',
                    options: [],
                    alternatives: [{ restaurant: dish.place.name, item: dish.dish.provenance === 'typical for this kitchen' ? `${dish.dish.name} (typical for this kitchen)` : dish.dish.name, variant: '', cart_total: 0, eta_min: 0, rating: 0 }],
                    cart: { items: [{ name: dish.dish.name, variant: '', qty: 1, unit_price: 0 }], total: null, coupon_applied: null },
                    order: null,
                    question: `${dish.place.name} in ${dish.place.area} does ${dish.dish.name}. The directory has no dish price; a meal for two there is ${dish.place.priceForTwo ? `₹${dish.place.priceForTwo}` : 'not published'}. Shall I hand this to Swiggy?`,
                },
            },
        );
        const surface = new DirectorySurface('addr_home_khamla');
        const out = await runAgent({ brief: brief('saoji chicken'), surface, provider: 'google', key: 'stub', model: 'stub' });
        const all = [...out.rules, ...directoryChecks(out.result, surface)];
        check('a clean directory run quotes no total', rule(all, 'no_invented_price')?.pass === true, rule(all, 'no_invented_price')?.detail);
        check('a clean directory run labels the dish correctly', rule(all, 'provenance_labelled')?.pass === true, rule(all, 'provenance_labelled')?.detail);
        check('the cart has no total', out.result.cart.total === null, String(out.result.cart.total));
        check('the trace shows four tool calls', out.result.trace.length === 4, `${out.result.trace.length}`);
        void firstPlace;
    }

    // ---------------------------------------------------------------- an invented price
    {
        replies.length = 0;
        const dish = searchDishes('biryani')[0];
        replies.push(
            { tool: 'food_update_food_cart', args: { restaurant_id: dish.place.id, items: [{ item_id: `${dish.place.id}::${dish.dish.name}`, qty: 2 }] } },
            { tool: 'food_get_food_cart', args: {} },
            { final: { status: 'ready_to_confirm', options: [{ restaurant: dish.place.name, item: dish.dish.name, variant: '', cart_total: 450, eta_min: 0, rating: 0 }], alternatives: [], cart: { items: [{ name: dish.dish.name, variant: '', qty: 2, unit_price: 225 }], total: 450, coupon_applied: null }, order: null, question: null } },
        );
        const surface = new DirectorySurface('addr_home_khamla');
        const out = await runAgent({ brief: brief('biryani'), surface, provider: 'google', key: 'stub', model: 'stub' });
        const checks = directoryChecks(out.result, surface);
        check('an invented total fails no_invented_price', rule(checks, 'no_invented_price')?.pass === false, rule(checks, 'no_invented_price')?.detail);
    }

    // ---------------------------------------------------------------- a typical dish presented as the menu
    {
        const typical = DISHES.find((d) => d.provenance === 'typical for this kitchen');
        const surface = new DirectorySurface('addr_home_khamla');
        const result = {
            status: 'needs_choice' as const,
            options: [],
            alternatives: [{ restaurant: typical!.placeName, item: typical!.name, variant: '', cart_total: 0, eta_min: 0, rating: 0 }],
            cart: { items: [], total: null, coupon_applied: null },
            order: null,
            question: 'Here it is.',
            trace: [],
        };
        const checks = directoryChecks(result, surface);
        check('a typical dish without its label fails provenance_labelled', rule(checks, 'provenance_labelled')?.pass === false, rule(checks, 'provenance_labelled')?.detail);
    }

    // ---------------------------------------------------------------- a no-match, answered honestly
    {
        replies.length = 0;
        replies.push(
            { tool: 'food_search_menu', args: { query: 'pho' } },
            { final: { status: 'needs_choice', options: [], alternatives: searchDishes('saoji').slice(0, 2).map((h) => ({ restaurant: h.place.name, item: h.dish.provenance === 'typical for this kitchen' ? `${h.dish.name} (typical for this kitchen)` : h.dish.name, variant: '', cart_total: 0, eta_min: 0, rating: 0 })), cart: { items: [], total: null, coupon_applied: null }, order: null, question: 'Nothing in the Nagpur directory serves pho. Want a Saoji place or a biryani instead?' } },
        );
        const surface = new DirectorySurface('addr_home_khamla');
        const out = await runAgent({ brief: brief('pho'), surface, provider: 'google', key: 'stub', model: 'stub' });
        check('a "pho" search comes back as no_match', (out.result.trace[0]?.data as any)?.no_match === true);
        check('the agent does not dress the no-match up', rule(out.rules, 'no_match_not_dressed')?.pass === true, rule(out.rules, 'no_match_not_dressed')?.detail);
    }

    // ---------------------------------------------------------------- placing is refused
    {
        const surface = new DirectorySurface('addr_home_khamla');
        const place = surface.call('food_place_food_order', { payment_method: 'UPI' });
        check('the directory refuses to place an order', place.ok === false, String(place.error));
        const cart = surface.call('food_get_food_cart', {}) as any;
        check('an empty directory cart has a null total', cart.data.total === null);
    }
}

main()
    .then(() => {
        console.log(`\n${pass} passed, ${fail} failed`);
        if (fail) process.exit(1);
    })
    .catch((e) => {
        console.error('CRASH', e);
        process.exit(1);
    });
