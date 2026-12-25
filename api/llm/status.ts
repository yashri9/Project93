// Whether the server holds a Groq key. Never the key itself.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { json } from '../_lib/http.js';
import { GROQ_MODEL, groqKey } from '../_lib/groq.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'GET') {
        json(res, 405, { error: 'method_not_allowed' });
        return;
    }
    const configured = Boolean(groqKey());
    json(res, 200, {
        configured,
        provider: 'groq',
        model: GROQ_MODEL,
        message: configured
            ? 'The Groq key is configured on the server.'
            : 'The Groq key is not configured on the server. Set GROQ_API_KEY in Vercel and redeploy.',
    });
}
