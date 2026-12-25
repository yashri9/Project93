// The page's model call. The browser never sees a key: it posts here, and this handler adds the
// server's GROQ_API_KEY. A missing key is a 503 with a message for the page, never a prompt for one.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json } from '../_lib/http.js';
import { ChatRequest, KeyNotConfigured, chat, groqKey } from '../_lib/groq.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    if (!groqKey()) {
        json(res, 503, { error: 'key_not_configured', message: 'The Groq key is not configured on the server. Set GROQ_API_KEY in Vercel and redeploy.' });
        return;
    }
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as ChatRequest;
    try {
        const reply = await chat(body ?? {});
        json(res, 200, reply);
    } catch (e) {
        if (e instanceof KeyNotConfigured) {
            json(res, 503, { error: 'key_not_configured', message: e.message });
            return;
        }
        const message = e instanceof Error ? e.message : String(e);
        json(res, 502, { error: 'model_call_failed', message });
    }
}
