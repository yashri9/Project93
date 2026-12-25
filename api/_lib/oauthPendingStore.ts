import type { OAuthPending } from './swiggySession.js';

/** In-memory OAuth pending (local `npm run dev:api` only — cookies can drop through the Vite proxy). */
const byState = new Map<string, { pending: OAuthPending; exp: number }>();

function localDev(): boolean {
    return Boolean(process.env.LOCAL_API_SERVER);
}

export function rememberOAuthPending(pending: OAuthPending) {
    if (!localDev()) return;
    byState.set(pending.state, { pending, exp: Date.now() + 600_000 });
}

export function consumeOAuthPending(state: string): OAuthPending | null {
    if (!localDev() || !state) return null;
    const row = byState.get(state);
    byState.delete(state);
    if (!row || Date.now() > row.exp) return null;
    return row.pending;
}