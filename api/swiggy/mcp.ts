import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json } from '../_lib/http.js';
import { callFoodTool, normalizeFoodResult, normalizeGetAddresses } from '../_lib/swiggyMcp.js';
import { readSession, writeSession } from '../_lib/swiggySession.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    let session = readSession(req.headers.cookie);
    if (!session) {
        json(res, 401, { error: 'not_connected', message: 'Sign in with Swiggy first.' });
        return;
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const tool = String(body?.tool ?? '');
    const args = body?.args && typeof body.args === 'object' ? (body.args as Record<string, unknown>) : {};
    const lockedAddressId = String(body?.lockedAddressId ?? '');

    try {
        let tokens = session;
        const onTokens = (t: typeof session) => {
            tokens = t;
            writeSession(res, t);
        };
        const { result, tokens: updated } = await callFoodTool(tokens, tool, args, lockedAddressId, onTokens);
        if (updated !== session) writeSession(res, updated);
        if (result.ok === false) {
            // 422: Swiggy answered with a tool error, so the client must not fall back to another source.
            json(res, result.code === 'PLACE_BLOCKED' ? 403 : result.kind === 'tool_error' ? 422 : 502, { ...result, source: 'swiggy-mcp' });
            return;
        }
        const raw = result.data;
        const data = tool === 'get_addresses' ? normalizeGetAddresses(raw, lockedAddressId) : normalizeFoodResult(tool, raw, args);
        json(res, 200, { ok: true, source: 'swiggy-mcp', data, raw });
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.startsWith('refresh_failed')) {
            json(res, 401, { ok: false, error: 'session_expired', message: msg });
            return;
        }
        json(res, 502, { ok: false, error: 'mcp_call_failed', message: msg });
    }
}