import type { VercelRequest, VercelResponse } from '@vercel/node';
import { baseUrl, json, redirect } from '../../_lib/http.js';
import { exchangeCode } from '../../_lib/oauthClient.js';
import { consumeOAuthPending } from '../../_lib/oauthPendingStore.js';
import { clearPending, readPending, writeSession } from '../../_lib/swiggySession.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'GET') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const pending =
        readPending(req.headers.cookie) ??
        (state ? consumeOAuthPending(state) : null);
    if (!pending || !code || state !== pending.state) {
        json(res, 400, {
            error: 'invalid_oauth_state',
            message:
                'OAuth state cookie missing or expired. Use http://localhost:3000 (not 127.0.0.1), keep one browser tab, and click Connect Swiggy again without restarting the dev server mid-login.',
        });
        return;
    }
    try {
        const tokens = await exchangeCode({
            code,
            code_verifier: pending.code_verifier,
            redirect_uri: pending.redirect_uri,
            client_id: pending.client_id,
        });
        clearPending(res);
        writeSession(res, {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at: Date.now() + tokens.expires_in * 1000,
            client_id: pending.client_id,
        });
        redirect(res, `${baseUrl(req)}/?swiggy=connected`);
    } catch (e) {
        json(res, 500, { error: 'auth_callback_failed', message: e instanceof Error ? e.message : String(e) });
    }
}