/**
 * Local stand-in for `vercel dev` API routes — no Vercel CLI login required.
 * Run via `npm run dev:api` (with Vite proxy on :3000).
 */
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadEnvLocal } from './load-env-local.js';

process.env.LOCAL_API_SERVER = '1';
loadEnvLocal(ROOT);

const PORT = Number(process.env.LOCAL_API_PORT ?? 3001);

type Handler = (req: VercelRequest, res: VercelResponse) => void | Promise<void>;

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const ROUTES: { method: string; path: string; file: string }[] = [
    { method: 'GET', path: '/api/llm/status', file: 'api/llm/status.ts' },
    { method: 'POST', path: '/api/llm/chat', file: 'api/llm/chat.ts' },
    { method: 'GET', path: '/api/swiggy/auth/start', file: 'api/swiggy/auth/start.ts' },
    { method: 'GET', path: '/api/swiggy/auth/callback', file: 'api/swiggy/auth/callback.ts' },
    { method: 'GET', path: '/api/swiggy/auth/status', file: 'api/swiggy/auth/status.ts' },
    { method: 'POST', path: '/api/swiggy/auth/logout', file: 'api/swiggy/auth/logout.ts' },
    { method: 'POST', path: '/api/swiggy/mcp', file: 'api/swiggy/mcp.ts' },
];

const handlerCache = new Map<string, Handler>();

function wrapResponse(res: ServerResponse): VercelResponse {
    const v = res as VercelResponse;
    if (typeof v.status === 'function') return v;
    let code = 200;
    v.status = (n: number) => {
        code = n;
        return v;
    };
    const end = res.end.bind(res);
    v.end = ((chunk?: unknown, ...rest: unknown[]) => {
        if (!res.headersSent) res.writeHead(code);
        return end(chunk as never, ...(rest as []));
    }) as VercelResponse['end'];
    return v;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    if (!raw) return undefined;
    try {
        return JSON.parse(raw);
    } catch {
        return raw;
    }
}

function prepareRequest(req: IncomingMessage, body: unknown): VercelRequest {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const v = req as VercelRequest;
    v.query = Object.fromEntries(url.searchParams.entries());
    v.body = body;
    return v;
}

async function getHandler(file: string): Promise<Handler> {
    if (handlerCache.has(file)) return handlerCache.get(file)!;
    const abs = path.join(ROOT, file);
    const mod = (await import(pathToFileURL(abs).href)) as { default: Handler };
    handlerCache.set(file, mod.default);
    return mod.default;
}

const server = http.createServer(async (nodeReq, nodeRes) => {
    try {
        const method = nodeReq.method ?? 'GET';
        const pathname = new URL(nodeReq.url ?? '/', 'http://localhost').pathname;
        const route = ROUTES.find((r) => r.method === method && r.path === pathname);
        if (!route) {
            nodeRes.writeHead(404, { 'Content-Type': 'application/json' });
            nodeRes.end(JSON.stringify({ error: 'not_found', path: pathname }));
            return;
        }
        const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readBody(nodeReq) : undefined;
        const req = prepareRequest(nodeReq, body);
        const res = wrapResponse(nodeRes);
        const handler = await getHandler(route.file);
        await handler(req, res);
    } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (!nodeRes.headersSent) {
            nodeRes.writeHead(500, { 'Content-Type': 'application/json' });
            nodeRes.end(JSON.stringify({ error: 'local_api_error', message }));
        }
        console.error('[local-api]', message);
    }
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`[local-api] http://127.0.0.1:${PORT} (proxied from Vite /api → here)`);
});