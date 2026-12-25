import type { VercelResponse } from '@vercel/node';
import { clearCookie, setCookie } from './http.js';
import { open, seal } from './crypto.js';
import { rememberOAuthPending } from './oauthPendingStore.js';

export type SwiggyTokens = {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    client_id?: string;
};

const COOKIE = 'swiggy_session';
const PENDING_COOKIE = 'swiggy_oauth_pending';
const MAX_AGE = 60 * 60 * 24 * 25;

export type OAuthPending = {
    state: string;
    code_verifier: string;
    client_id: string;
    redirect_uri: string;
};

function readCookie(cookieHeader: string | undefined, name: string): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
        const i = part.indexOf('=');
        if (i < 0) continue;
        if (part.slice(0, i).trim() !== name) continue;
        return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
}

export function readSession(cookieHeader: string | undefined): SwiggyTokens | null {
    const raw = readCookie(cookieHeader, COOKIE);
    if (!raw) return null;
    try {
        return open<SwiggyTokens>(raw);
    } catch {
        return null;
    }
}

export function writeSession(res: VercelResponse, tokens: SwiggyTokens) {
    setCookie(res, COOKIE, seal(tokens), MAX_AGE);
}

export function clearSession(res: VercelResponse) {
    clearCookie(res, COOKIE);
}

export function readPending(cookieHeader: string | undefined): OAuthPending | null {
    const raw = readCookie(cookieHeader, PENDING_COOKIE);
    if (!raw) return null;
    try {
        return open<OAuthPending>(raw);
    } catch {
        return null;
    }
}

export function writePending(res: VercelResponse, pending: OAuthPending) {
    setCookie(res, PENDING_COOKIE, seal(pending), 600);
    import('./oauthPendingStore.js').then(({ rememberOAuthPending }) => rememberOAuthPending(pending)).catch(() => undefined);
}

export function clearPending(res: VercelResponse) {
    clearCookie(res, PENDING_COOKIE);
}

export async function refreshIfNeeded(tokens: SwiggyTokens): Promise<SwiggyTokens> {
    const slackMs = 60_000;
    if (Date.now() + slackMs < tokens.expires_at) return tokens;
    const res = await fetch('https://mcp.swiggy.com/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`refresh_failed:${res.status}:${text.slice(0, 200)}`);
    }
    const body = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    return {
        access_token: body.access_token,
        refresh_token: body.refresh_token ?? tokens.refresh_token,
        expires_at: Date.now() + body.expires_in * 1000,
        client_id: tokens.client_id,
    };
}