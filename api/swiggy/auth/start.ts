import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json, redirect, redirectUri } from '../../_lib/http.js';
import { pkceChallenge, randomToken } from '../../_lib/crypto.js';
import { authorizeUrl, resolveClientId } from '../../_lib/oauthClient.js';
import { writePending } from '../../_lib/swiggySession.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'GET') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    try {
        const uri = redirectUri(req);
        const client_id = await resolveClientId(uri);
        const code_verifier = randomToken(32);
        const state = randomToken(16);
        writePending(res, { state, code_verifier, client_id, redirect_uri: uri });
        const url = authorizeUrl({
            client_id,
            redirect_uri: uri,
            state,
            code_challenge: pkceChallenge(code_verifier),
        });
        redirect(res, url);
    } catch (e) {
        json(res, 500, { error: 'auth_start_failed', message: e instanceof Error ? e.message : String(e) });
    }
}