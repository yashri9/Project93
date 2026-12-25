// Read-only live capture: the restaurants and menus Swiggy returns for a saved Khamla address,
// through the same server adapter the page uses (/api/swiggy/mcp under `vercel dev`).
// Nothing here touches the cart or places anything.
//
// Usage (with `vercel dev` running and Swiggy connected in the browser):
//   SWIGGY_SESSION='<value of the swiggy_session cookie>' npx tsx test/swiggy-khamla-live.ts [out.json]
// Optional: BASE_URL (default http://localhost:3000), QUERY (default "chicken biryani"), MENUS (default 3).

import { writeFileSync } from 'node:fs';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const QUERY = process.env.QUERY ?? 'chicken biryani';
const MENUS = Number(process.env.MENUS ?? 3);
const session = process.env.SWIGGY_SESSION;
if (!session) {
    console.error('Set SWIGGY_SESSION to the swiggy_session cookie from the browser after Connect Swiggy.');
    process.exit(2);
}

async function call(tool: string, args: Record<string, unknown>, lockedAddressId = '') {
    const res = await fetch(`${BASE}/api/swiggy/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `swiggy_session=${encodeURIComponent(session as string)}` },
        body: JSON.stringify({ tool, args, lockedAddressId }),
    });
    const body = await res.json();
    return { tool, args, http_status: res.status, source: body.source ?? null, ...body };
}

async function main() {
    const out: Record<string, unknown> = { captured_at: new Date().toISOString(), base_url: BASE, query: QUERY };
    const addresses = await call('get_addresses', { page: 1 });
    out.get_addresses = addresses;
    const list: { id: string; label: string; line: string }[] = addresses.data?.addresses ?? [];
    const khamla = list.find((a) => /khamla/i.test(`${a.label} ${a.line}`));
    if (!khamla) {
        out.error = 'No saved Swiggy address mentions Khamla. Add one in the Swiggy app, then run again.';
        writeFileSync(process.argv[2] ?? 'khamla-live.json', JSON.stringify(out, null, 2));
        console.error(out.error);
        process.exit(1);
    }
    out.address = khamla;
    const search = await call('food_search_restaurants', { query: QUERY }, khamla.id);
    out.search_restaurants = search;
    const open = (search.data?.restaurants ?? []).filter((r: any) => r.availability === 'OPEN' && r.restaurant_id).slice(0, MENUS);
    out.menus = [];
    for (const r of open) (out.menus as unknown[]).push(await call('food_get_restaurant_menu', { restaurant_id: r.restaurant_id }, khamla.id));
    out.search_menu = await call('food_search_menu', { query: QUERY }, khamla.id);
    const file = process.argv[2] ?? 'khamla-live.json';
    writeFileSync(file, JSON.stringify(out, null, 2));
    console.log(`wrote ${file}: ${(search.data?.restaurants ?? []).length} restaurants, ${(out.menus as unknown[]).length} menus, source ${search.source}`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
