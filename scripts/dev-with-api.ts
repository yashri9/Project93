/** Spawn local API server + Vite on :3000 (replaces login-gated `vercel dev` for day-to-day work). */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function run(cmd: string, args: string[], label: string) {
    const child = spawn(cmd, args, {
        cwd: root,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: process.env,
    });
    child.on('exit', (code, signal) => {
        if (signal) console.log(`[${label}] exited (${signal})`);
        else if (code !== 0) process.exit(code ?? 1);
    });
    return child;
}

const api = run('npx', ['tsx', 'scripts/local-api-server.ts'], 'local-api');
const vite = run('npx', ['vite', '--port', '3000', '--strictPort', '--host', '127.0.0.1'], 'vite');

function shutdown() {
    api.kill('SIGTERM');
    vite.kill('SIGTERM');
    process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);