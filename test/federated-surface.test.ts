/**
 * FederatedSurface: MCP first, directory on failure (no live session in CI).
 */
import { FederatedSurface } from '../src/food/federatedSurface';

async function main() {
    const surface = new FederatedSurface('addr_home_khamla');
    const out = await surface.call('food_search_restaurants', { query: 'biryani', address_id: 'addr_home_khamla' });
    if (!out.ok) throw new Error(`expected ok fallback, got ${out.error}`);
    const data = out.data as { source?: string; mcp_fallback_reason?: string };
    if (data.source !== 'nagpur-directory') throw new Error(`expected nagpur-directory, got ${data.source}`);
    if (!data.mcp_fallback_reason) throw new Error('expected mcp_fallback_reason when MCP unavailable');
    if (!surface.usedDirectoryFallback()) throw new Error('usedDirectoryFallback should be true');
    console.log('federated-surface.test.ts: ok (directory fallback after MCP miss)');
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});