import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { SwiggyTokens } from './swiggySession.js';
import { refreshIfNeeded } from './swiggySession.js';
import { mapArguments, mcpToolName, placeToolBlocked } from './swiggyTools.js';

const FOOD_URL = 'https://mcp.swiggy.com/food';

export type McpCallResult = { ok: true; data: unknown } | { ok: false; error: string; code?: string; kind?: 'tool_error' };

function readStructured(result: { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean }): McpCallResult {
    if (result.isError) {
        const msg = result.content?.map((c) => c.text).filter(Boolean).join(' ') || 'MCP tool error';
        return { ok: false, error: msg, kind: 'tool_error' };
    }
    let data = result.structuredContent;
    if (data == null && result.content?.[0]?.text) {
        try {
            const parsed = JSON.parse(result.content[0].text) as { success?: boolean; data?: unknown; error?: { message?: string } };
            if (parsed.success === false) return { ok: false, error: parsed.error?.message ?? 'tool failed', kind: 'tool_error' };
            data = parsed.data ?? parsed;
        } catch {
            return { ok: true, data: { summary: result.content[0].text } };
        }
    }
    return { ok: true, data: data ?? {} };
}

export async function callFoodTool(
    tokens: SwiggyTokens,
    agentTool: string,
    args: Record<string, unknown>,
    lockedAddressId: string,
    onTokens?: (t: SwiggyTokens) => void,
): Promise<{ result: McpCallResult; tokens: SwiggyTokens }> {
    const mcpName = mcpToolName(agentTool);
    if (!mcpName) return { result: { ok: false, error: `Unknown agent tool: ${agentTool}` }, tokens };
    if (placeToolBlocked(mcpName)) {
        return {
            result: {
                ok: false,
                error: 'place_food_order and confirm_order are disabled on the live site until guardrails are reviewed. Set SWIGGY_ALLOW_PLACE_ORDER=true on the server to enable.',
                code: 'PLACE_BLOCKED',
            },
            tokens,
        };
    }

    let active = await refreshIfNeeded(tokens);
    if (onTokens && active !== tokens) onTokens(active);

    const transport = new StreamableHTTPClientTransport(new URL(FOOD_URL), {
        requestInit: { headers: { Authorization: `Bearer ${active.access_token}` } },
    });
    const client = new Client({ name: 'project93-food-brain', version: '1.0.0' });
    await client.connect(transport);
    try {
        const mcpArgs = mapArguments(agentTool, args, lockedAddressId);
        const raw = await client.callTool({ name: mcpName, arguments: mcpArgs });
        return { result: readStructured(raw), tokens: active };
    } finally {
        await transport.close();
    }
}

const SOURCE = 'swiggy-mcp';

// structuredContent follows each tool's output schema, which is documented as `data: {...}` and,
// for get_food_cart, nests a second `data`. Walk down `data` until the expected key appears.
function dig(data: unknown, key: string): any {
    let node: any = data;
    for (let depth = 0; depth < 4 && node && typeof node === 'object'; depth++) {
        if (key in node) return node[key];
        node = node.data;
    }
    return undefined;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Live Swiggy payloads → the shapes the layer-2 agent's summaries, compaction and rule engine read.
 * Only fields from the Builders Club output schemas are read; the raw payload travels beside it.
 */
export function normalizeFoodResult(agentTool: string, data: unknown, args: Record<string, unknown>): unknown {
    switch (agentTool) {
        case 'food_search_restaurants': {
            const list: any[] = dig(data, 'restaurants') ?? [];
            const restaurants = list.slice(0, 8).map((r) => ({
                restaurant_id: r.id ?? null,
                name: r.name,
                area: r.areaName ?? null,
                cuisines: r.cuisines ?? [],
                rating: r.avgRating ?? null,
                eta_min: r.deliveryTimeMinutes ?? null,
                distance_km: r.distanceKm ?? null,
                cost_for_two: r.costForTwo ?? null,
                availability: r.availabilityStatus ?? null,
                offer: r.offer ?? null,
            }));
            return {
                query: String(args.query ?? dig(data, 'query') ?? ''),
                restaurants,
                matched: num(dig(data, 'totalRestaurants')) ?? list.length,
                no_match: list.length === 0,
                alternatives: [],
                note: 'Live Swiggy restaurants for the locked address. Recommend only availability OPEN.',
                source: SOURCE,
            };
        }
        case 'food_search_menu': {
            const items: any[] = dig(data, 'items') ?? [];
            const results = items.slice(0, 8).map((i) => ({
                item_id: i.menu_item_id ?? null,
                item: i.name,
                restaurant_id: i.restaurant_id ?? null,
                restaurant: i.restaurant_name ?? null,
                price_from: num(i.price),
                veg: i.isVeg ?? null,
                in_stock: i.inStock ?? null,
                has_variants: Boolean(i.hasVariants),
                ...(i.variations ? { variations: i.variations } : {}),
                ...(i.variantsV2 ? { variantsV2: i.variantsV2 } : {}),
            }));
            return {
                query: String(args.query ?? dig(data, 'query') ?? ''),
                results,
                result_count: num(dig(data, 'totalItems')) ?? items.length,
                no_match: items.length === 0,
                alternatives: [],
                note: 'Live Swiggy dishes. Prices are item-level; the cart total comes only from get_food_cart.',
                source: SOURCE,
            };
        }
        case 'food_get_restaurant_menu': {
            const restaurant = dig(data, 'restaurant') ?? {};
            const categories: any[] = dig(data, 'categories') ?? [];
            const menu = categories
                .flatMap((c) => (Array.isArray(c.items) ? c.items.map((i: any) => ({ ...i, category: c.title })) : (c.subcategories ?? []).flatMap((s: any) => (s.items ?? []).map((i: any) => ({ ...i, category: `${c.title}/${s.title}` })))))
                .map((i: any) => ({
                    item_id: i.id,
                    name: i.name,
                    category: i.category,
                    veg: i.isVeg ?? null,
                    price_from: num(i.price),
                    in_stock: i.inStock ?? null,
                    has_variants: Boolean(i.hasVariants),
                    variants: [],
                }));
            return {
                restaurant_id: restaurant.id ?? String(args.restaurant_id ?? ''),
                name: restaurant.name ?? null,
                area: restaurant.areaName ?? null,
                rating: restaurant.avgRating ?? null,
                eta_min: restaurant.deliveryTime ?? null,
                is_open: restaurant.isOpen ?? null,
                menu,
                has_more_categories: Boolean(dig(data, 'hasMore')),
                note: 'Live Swiggy menu (one page of categories). Items with has_variants need search_menu with the restaurant for their variants.',
                source: SOURCE,
            };
        }
        case 'food_update_food_cart':
            return { ok: true, cart_cleared: false, cleared_restaurant: null, note: 'Live Swiggy cart updated. Read it back with food_get_food_cart for the bill.', source: SOURCE };
        case 'food_get_food_cart': {
            const items: any[] = dig(data, 'items') ?? [];
            const pricing = dig(data, 'pricing') ?? null;
            const offers = dig(data, 'offers') ?? null;
            const restaurant = dig(data, 'restaurant') ?? null;
            const discount = num(offers?.coupon_discount) ?? 0;
            return {
                restaurant_id: restaurant?.id ?? null,
                restaurant: restaurant?.name ?? null,
                items: items.map((i) => ({
                    item_id: i.menu_item_id,
                    name: i.name,
                    variant: (i.variants ?? []).map((v: any) => v.name).filter(Boolean).join(', '),
                    qty: i.quantity,
                    unit_price: i.quantity ? Math.round((num(i.final_price) ?? num(i.total) ?? 0) / i.quantity) : null,
                    line_total: num(i.final_price) ?? num(i.total),
                    in_stock: i.in_stock ?? null,
                })),
                bill: pricing
                    ? { item_total: pricing.item_total, delivery_fee: pricing.delivery_charge, taxes: pricing.taxes_and_charges, discount, total: pricing.to_pay }
                    : null,
                total: num(pricing?.to_pay),
                // A coupon with coupon_discount 0 is only auto-suggested, not applied (get_food_cart docs).
                coupon_applied: discount > 0 ? (offers?.coupon_applied ?? null) : null,
                payment_methods: dig(data, 'availablePaymentMethods') ?? [],
                source: SOURCE,
            };
        }
        default:
            return data && typeof data === 'object' && !Array.isArray(data) ? { ...(data as object), source: SOURCE } : { value: data, source: SOURCE };
    }
}

/** Normalize get_addresses for the brain + layer-2 agent. */
export function normalizeGetAddresses(data: unknown, lockedAddressId: string): Record<string, unknown> {
    const d = data as {
        addresses?: { id: string; addressLine?: string; addressTag?: string; addressCategory?: string }[];
        pagination?: unknown;
        resolution?: unknown;
    };
    const addresses = (d.addresses ?? []).map((a) => ({
        id: a.id,
        label: a.addressTag || a.addressCategory || 'Address',
        line: a.addressLine ?? '',
        city: '',
    }));
    return {
        addresses,
        locked_address_id: lockedAddressId,
        pagination: d.pagination,
        resolution: d.resolution,
        note: 'Live Swiggy addresses. The address for this order is fixed by the brain.',
    };
}