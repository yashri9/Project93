import type { ToolResult } from './surface';

export class RemoteSurface {
    lockedAddress: string;
    city = '';
    lastCartRead: { total: number } | null = null;
    events: { tool: string; note: string }[] = [];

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
        try {
            const res = await fetch('/api/swiggy/mcp', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tool, args, lockedAddressId: this.lockedAddress }),
            });
            const body = (await res.json()) as { ok?: boolean; source?: string; data?: unknown; error?: string; message?: string };
            if (res.status === 401) return { ok: false, error: body.message ?? 'Sign in with Swiggy (Connect Swiggy).' };
            if (!res.ok || !body.ok) return { ok: false, error: body.error ?? body.message ?? `HTTP ${res.status}` };
            if (tool === 'food_get_food_cart' && body.data && typeof body.data === 'object' && 'total' in (body.data as object)) {
                this.lastCartRead = { total: Number((body.data as { total: number }).total) };
            }
            return { ok: true, data: { ...(body.data as object), source: body.source ?? 'swiggy-mcp' } };
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            return { ok: false, error: msg };
        }
    }
}