import type { VercelRequest, VercelResponse } from '@vercel/node';

export function json(res: VercelResponse, status: number, body: unknown) {
    res.status(status).setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
}

export function redirect(res: VercelResponse, location: string) {
    res.status(302).setHeader('Location', location);
    res.end();
}

export function baseUrl(req: VercelRequest): string {
    const fromEnv = process.env.SWIGGY_APP_ORIGIN?.replace(/\/$/, '');
    if (fromEnv) return fromEnv;
    const host = req.headers['x-forwarded-host'] ?? req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) ?? 'https';
    if (host) return `${proto}://${host}`;
    return 'http://localhost:3000';
}

export function redirectUri(req: VercelRequest): string {
    const fixed = process.env.SWIGGY_OAUTH_REDIRECT_URI;
    if (fixed) return fixed;
    return `${baseUrl(req)}/api/swiggy/auth/callback`;
}

export function parseCookies(header: string | undefined): Record<string, string> {
    if (!header) return {};
    const out: Record<string, string> = {};
    for (const part of header.split(';')) {
        const i = part.indexOf('=');
        if (i < 0) continue;
        const k = part.slice(0, i).trim();
        const v = part.slice(i + 1).trim();
        out[k] = decodeURIComponent(v);
    }
    return out;
}

export function setCookie(res: VercelResponse, name: string, value: string, maxAgeSec: number) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`);
}

export function clearCookie(res: VercelResponse, name: string) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}