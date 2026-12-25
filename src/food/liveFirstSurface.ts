// The food surface for every run: live Swiggy first, the Nagpur directory as a cached fallback.
//
// Swiggy answers whenever the session is connected. The directory answers only when Swiggy is not
// connected, or when a live call fails in transport (network, expired session, 5xx). A Swiggy tool
// error is still Swiggy's answer and is returned as is, and the money gate (PLACE_BLOCKED) is never
// routed around. Once a run falls back it stays on the directory, so one cart never mixes sources.
// Every result names the source that answered, and the agent writes it into the trace step.

import { DirectorySurface } from './directorySurface';
import { RemoteSurface } from './remoteSurface';
import type { ToolResult, ToolSource } from './surface';

export class LiveFirstSurface {
    readonly remote: RemoteSurface;
    readonly directory: DirectorySurface;
    lockedAddress: string;
    fallbackReason: string | null;
    answeredBy = new Set<ToolSource>();

    constructor(addressId: string, swiggyConnected: boolean) {
        this.lockedAddress = addressId;
        this.remote = new RemoteSurface(addressId);
        this.directory = new DirectorySurface(addressId);
        this.fallbackReason = swiggyConnected ? null : 'swiggy_not_connected';
    }

    get onDirectory(): boolean {
        return this.fallbackReason !== null;
    }

    get city(): string {
        return this.onDirectory ? this.directory.city : 'the city of the locked Swiggy address';
    }

    get lastCartRead(): { total: number } | null {
        return this.onDirectory ? this.directory.lastCartRead : this.remote.lastCartRead;
    }

    get events(): { tool: string; note: string }[] {
        return [...this.remote.events, ...this.directory.events];
    }

    get dirLines() {
        return this.directory.dirLines;
    }

    priceReference(...a: Parameters<DirectorySurface['priceReference']>) {
        return this.onDirectory ? this.directory.priceReference(...a) : this.remote.priceReference();
    }

    eligibleCoupons() {
        return this.onDirectory ? this.directory.eligibleCoupons() : this.remote.eligibleCoupons();
    }

    quoteFor(...a: Parameters<DirectorySurface['quoteFor']>) {
        return this.onDirectory ? this.directory.quoteFor(...a) : this.remote.quoteFor();
    }

    async call(tool: string, args: Record<string, unknown>): Promise<ToolResult> {
        if (!this.onDirectory) {
            const live = await this.remote.call(tool, args);
            if (!live.unavailable) {
                this.answeredBy.add('swiggy-mcp');
                return live;
            }
            this.fallbackReason = `swiggy_call_failed: ${live.error ?? 'unknown'}`;
            const switched = this.fromDirectory(tool, args);
            const data = switched.ok && switched.data && typeof switched.data === 'object' ? { ...(switched.data as object), fallback_note: 'Swiggy stopped answering in this run. From here every result is the Nagpur directory: search it again rather than reuse Swiggy ids.' } : switched.data;
            return { ...switched, data };
        }
        return this.fromDirectory(tool, args);
    }

    private fromDirectory(tool: string, args: Record<string, unknown>): ToolResult {
        const out = this.directory.call(tool, args);
        this.answeredBy.add('nagpur-directory');
        return { ...out, source: 'nagpur-directory', fallback: this.fallbackReason ?? undefined };
    }
}
