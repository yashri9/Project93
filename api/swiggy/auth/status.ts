import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json } from '../../_lib/http.js';
import { readSession } from '../../_lib/swiggySession.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'GET') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    const session = readSession(req.headers.cookie);
    json(res, 200, {
        connected: Boolean(session),
        expires_at: session?.expires_at ?? null,
        place_orders_enabled: process.env.SWIGGY_ALLOW_PLACE_ORDER === 'true',
    });
}