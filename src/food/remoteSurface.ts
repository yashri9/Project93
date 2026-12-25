import type { ToolResult } from './surface';

// Live Swiggy Food through the server adapter. The browser only ever talks to /api/swiggy/mcp;
// the token stays in the sealed session cookie and the MCP call happens on the server.
export class RemoteSurface {
    lockedAddress: string;
    city = '';
    lastCartRead: { total: number } | null = null;
    events: { tool: string; note: string }[] = [];
    cartRestaurantId: string | null = null;

    constructor(addressId: string) {
        this.lockedAddress = addressId;
    }

    priceReference(): null {
        return null;
    }

    eligibleCoupons(): { code: string; saving: number }[] {
        return [];
    }

    quoteFor(): null {
        return null;
    }

    async call(tool: string, args: Record<string, unknown>): Promise<ToolResult> {
        // fetch_food_coupons needs the cart's restaurantId; the agent sends no arguments for it.
        const sent = tool === 'food_fetch_food_coupons' && args.restaurant_id === undefined && this.cartRestaurantId ? { ...args, restaurant_id: this.cartRestaurantId } : args;
        let res: Response;
        let body: { ok?: boolean; data?: unknown; raw?: unknown; error?: string; message?: string; code?: string };
        try {
            res = await fetch('/api/swiggy/mcp', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tool, args: sent, lockedAddressId: this.lockedAddress }),
            });
            body = await res.json();
        } catch (e) {
            return { ok: false, source: 'swiggy-mcp', unavailable: true, error: `Swiggy adapter unreachable: ${e instanceof Error ? e.message : String(e)}` };
        }
        if (res.status === 401) return { ok: false, source: 'swiggy-mcp', unavailable: true, error: body.message ?? body.error ?? 'Sign in with Swiggy (Connect Swiggy).' };
        if (res.status === 403 && body.code === 'PLACE_BLOCKED') return { ok: false, source: 'swiggy-mcp', error: body.error ?? 'place_food_order is blocked on this server.' };
        if (res.status === 422) return { ok: false, source: 'swiggy-mcp', error: body.error ?? 'Swiggy returned a tool error.' };
        if (!res.ok || !body.ok) return { ok: false, source: 'swiggy-mcp', unavailable: true, error: body.message ?? body.error ?? `HTTP ${res.status}` };

        if (tool === 'food_update_food_cart' && typeof args.restaurant_id === 'string') this.cartRestaurantId = args.restaurant_id;
        if (tool === 'food_flush_food_cart') this.cartRestaurantId = null;
        if (tool === 'food_get_food_cart') {
            const total = (body.data as { total?: unknown } | undefined)?.total;
            this.lastCartRead = typeof total === 'number' ? { total } : null;
        }
        return { ok: true, source: 'swiggy-mcp', data: body.data, raw: body.raw };
    }
}
