// Groq, server side only.
//
// The key is read from process.env.GROQ_API_KEY inside api/ and never leaves the server: it is
// not returned to the browser, not written to a log, and not put in any error message. The name
// has no VITE_ prefix on purpose, because Vite inlines VITE_ variables into the client bundle.

export const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b';

export function groqKey(): string | null {
    const key = process.env.GROQ_API_KEY;
    return key && key.trim() ? key.trim() : null;
}

export type ChatRequest = {
    model?: string;
    system?: string;
    messages?: { role: string; content: string }[];
    temperature?: number;
    max_tokens?: number;
    json?: boolean;
};

export type ChatReply = { model: string; text: string; tokens: number | null };

export class KeyNotConfigured extends Error {
    constructor() {
        super('The Groq key is not configured on the server. Set GROQ_API_KEY in Vercel and redeploy.');
        this.name = 'KeyNotConfigured';
    }
}

export async function chat(body: ChatRequest): Promise<ChatReply> {
    const key = groqKey();
    if (!key) throw new KeyNotConfigured();

    const messages = [
        ...(body.system ? [{ role: 'system', content: body.system }] : []),
        ...(Array.isArray(body.messages) ? body.messages : []),
    ];
    if (!messages.length) throw new Error('No messages.');

    const payload: Record<string, unknown> = {
        model: body.model?.trim() || GROQ_MODEL,
        messages,
        temperature: typeof body.temperature === 'number' ? body.temperature : 0.2,
        // gpt-oss spends tokens on reasoning before it writes the answer, so the budget has to
        // cover both. Too small a budget comes back as an empty content field.
        max_tokens: typeof body.max_tokens === 'number' ? body.max_tokens : 1500,
        stream: false,
    };
    if (body.json) payload.response_format = { type: 'json_object' };

    const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
    });
    const raw = await response.text();
    if (!response.ok) {
        // Groq's own message, never the key and never the request headers.
        let detail = raw.slice(0, 300);
        try {
            const parsed = JSON.parse(raw).error;
            detail = typeof parsed === 'string' ? parsed : (parsed?.message ?? detail);
        } catch {}
        throw new Error(`Groq ${response.status}: ${detail}`);
    }
    let parsed: any;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error('Groq returned something that was not JSON.');
    }
    const message = parsed.choices?.[0]?.message;
    const text = typeof message?.content === 'string' ? message.content : Array.isArray(message?.content) ? message.content.map((part: any) => part?.text ?? '').join('') : '';
    if (!text) {
        // The reasoning fields are thinking, not the answer: never fall back to them.
        const thought = message?.reasoning ?? message?.reasoning_content;
        throw new Error(
            thought
                ? `Groq spent the whole token budget on reasoning (max_tokens ${payload.max_tokens}) and returned no answer. Raise max_tokens.`
                : 'Groq returned an empty message.',
        );
    }
    return { model: parsed.model ?? payload.model, text, tokens: parsed.usage?.total_tokens ?? null };
}
