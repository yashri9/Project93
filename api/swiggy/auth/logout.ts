import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json } from '../../_lib/http.js';
import { clearSession, readSession } from '../../_lib/swiggySession.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST' && req.method !== 'GET') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    const session = readSession(req.headers.cookie);
    if (session?.access_token) {
        await fetch('https://mcp.swiggy.com/auth/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token}` },
        }).catch(() => undefined);
    }
    clearSession(res);
    json(res, 200, { ok: true });
}