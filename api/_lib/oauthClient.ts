const SWIGGY = 'https://mcp.swiggy.com';

export async function resolveClientId(redirectUri: string): Promise<string> {
    const fixed = process.env.SWIGGY_MCP_CLIENT_ID?.trim();
    if (fixed) return fixed;

    const res = await fetch(`${SWIGGY}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            client_name: 'Project93 Food Brain',
            redirect_uris: [redirectUri],
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'none',
        }),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`dcr_failed:${res.status}:${text.slice(0, 300)}`);
    }
    const body = (await res.json()) as { client_id: string };
    return body.client_id;
}

export function authorizeUrl(input: {
    client_id: string;
    redirect_uri: string;
    state: string;
    code_challenge: string;
}): string {
    const q = new URLSearchParams({
        response_type: 'code',
        client_id: input.client_id,
        redirect_uri: input.redirect_uri,
        code_challenge: input.code_challenge,
        code_challenge_method: 'S256',
        state: input.state,
        scope: 'mcp:tools mcp:resources mcp:prompts',
    });
    return `${SWIGGY}/auth/authorize?${q}`;
}

export async function exchangeCode(input: {
    code: string;
    code_verifier: string;
    redirect_uri: string;
    client_id: string;
}): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
    const res = await fetch(`${SWIGGY}/auth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            grant_type: 'authorization_code',
            code: input.code,
            code_verifier: input.code_verifier,
            redirect_uri: input.redirect_uri,
            client_id: input.client_id,
        }),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`token_exchange_failed:${res.status}:${text.slice(0, 300)}`);
    }
    return res.json();
}