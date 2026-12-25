import type { VercelRequest, VercelResponse } from '@vercel/node';

export function json(res: VercelResponse, status: number, body: unknown) {
    res.status(status).setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
}

export function redirect(res: VercelResponse, location: string) {
    res.status(302).setHeader('Location', location);
    res.end();
}

function normalizePublicHost(raw: string): string {
    const first = raw.split(',')[0]?.trim() ?? raw;
    const bare = first.replace(/^https?:\/\//i, '');
    const hostname = bare.split(':')[0] ?? bare;
  const port = bare.includes(':') ? bare.split(':')[1] : '';
    if (hostname === '127.0.0.1' || hostname === 'localhost') {
        const publicPort = port === '3001' || !port ? '3000' : port;
        return `localhost:${publicPort}`;
    }
    return bare;
}

export function baseUrl(req: VercelRequest): string {
    const fromEnv = process.env.SWIGGY_APP_ORIGIN?.replace(/\/$/, '');
    if (fromEnv) return fromEnv;
    const rawHost = req.headers['x-forwarded-host'] ?? req.headers.host;
    if (!rawHost || typeof rawHost !== 'string') return 'http://localhost:3000';
    const host = normalizePublicHost(rawHost);
    let proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
    if (!proto) proto = host.startsWith('localhost') ? 'http' : 'https';
    if (host.startsWith('localhost') && proto === 'https') proto = 'http';
    return `${proto}://${host}`;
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
    const piece = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
    const r = res as VercelResponse & { appendHeader?: (key: string, value: string) => void };
    if (typeof r.appendHeader === 'function') r.appendHeader('Set-Cookie', piece);
    else res.setHeader('Set-Cookie', piece);
}

export function clearCookie(res: VercelResponse, name: string) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}