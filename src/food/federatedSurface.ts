// Food surface: try Swiggy MCP first on every tool call; fall back to the Nagpur directory
// when the session is missing or the MCP call fails. Each answer tags `source`.

import { DirectorySurface } from './directorySurface';
import { RemoteSurface } from './remoteSurface';
import type { ToolResult } from './surface';

export type FoodDataSource = 'swiggy-mcp' | 'nagpur-directory';

export class FederatedSurface {
    lockedAddress: string;
    city: string;
    lastCartRead: { total: number } | null = null;
    events: { tool: string; note: string }[] = [];
    lastSource: FoodDataSource = 'swiggy-mcp';
    sourcesUsed: FoodDataSource[] = [];

    private remote: RemoteSurface;
    private directory: DirectorySurface;

    constructor(addressId: string) {
        this.lockedAddress = addressId;
        this.remote = new RemoteSurface(addressId);
        this.directory = new DirectorySurface(addressId);
        this.city = this.directory.city;
    }

    priceReference(_name: string, _variant: string) {
        if (this.lastSource === 'nagpur-directory') return this.directory.priceReference();
        return this.remote.priceReference();
    }

    eligibleCoupons() {
        if (this.lastSource === 'nagpur-directory') return this.directory.eligibleCoupons();
        return this.remote.eligibleCoupons();
    }

    quoteFor(_restaurant: string, _item: string, _variant: string) {
        if (this.lastSource === 'nagpur-directory') return this.directory.quoteFor();
        return this.remote.quoteFor();
    }

    private tag(source: FoodDataSource, data: unknown, mcpError?: string): Record<string, unknown> {
        const base = data && typeof data === 'object' ? (data as Record<string, unknown>) : { value: data };
        if (mcpError) return { ...base, source, mcp_fallback_reason: mcpError };
        return { ...base, source };
    }

    async call(tool: string, args: Record<string, unknown>): Promise<ToolResult> {
        const live = await this.remote.call(tool, args);
        if (live.ok) {
            this.lastSource = 'swiggy-mcp';
            this.sourcesUsed.push('swiggy-mcp');
            if (tool === 'food_get_food_cart' && this.remote.lastCartRead) this.lastCartRead = this.remote.lastCartRead;
            return { ok: true, data: this.tag('swiggy-mcp', live.data) };
        }

        const fallback = this.directory.call(tool, args);
        this.lastSource = 'nagpur-directory';
        this.sourcesUsed.push('nagpur-directory');
        if (fallback.ok) {
            if (tool === 'food_get_food_cart') this.lastCartRead = null;
            return { ok: true, data: this.tag('nagpur-directory', fallback.data, live.error) };
        }
        return { ok: false, error: `swiggy-mcp: ${live.error ?? 'failed'}; directory: ${fallback.error ?? 'failed'}` };
    }

    usedDirectoryFallback(): boolean {
        return this.sourcesUsed.includes('nagpur-directory');
    }
}