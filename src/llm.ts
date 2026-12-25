// The page's side of the server-held key.
//
// Every model call goes to /api/llm/chat, where the server adds GROQ_API_KEY. The page never
// asks for a key and never holds one. If the server has none, it says so instead.

export const SERVER_PROXY = '/api/llm/chat';

export type KeyStatus = { configured: boolean; provider?: string; model?: string; message: string };

export async function serverKeyStatus(): Promise<KeyStatus> {
    try {
        const response = await fetch('/api/llm/status', { credentials: 'include' });
        if (!response.ok) {
            return { configured: false, message: 'The model key could not be checked on the server.' };
        }
        const body = (await response.json()) as KeyStatus;
        return { ...body, configured: Boolean(body?.configured) };
    } catch {
        return { configured: false, message: 'The model key could not be checked on the server.' };
    }
}
