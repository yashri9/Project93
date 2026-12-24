import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { SwiggyTokens } from './swiggySession.js';
import { refreshIfNeeded } from './swiggySession.js';
import { mapArguments, mcpToolName, placeToolBlocked } from './swiggyTools.js';

const FOOD_URL = 'https://mcp.swiggy.com/food';

export type McpCallResult = { ok: true; data: unknown } | { ok: false; error: string; code?: string };

function readStructured(result: { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean }): McpCallResult {
    if (result.isError) {
        const msg = result.content?.map((c) => c.text).filter(Boolean).join(' ') || 'MCP tool error';
        return { ok: false, error: msg };
    }
    let data = result.structuredContent;
    if (data == null && result.content?.[0]?.text) {
        try {
            const parsed = JSON.parse(result.content[0].text) as { success?: boolean; data?: unknown; error?: { message?: string } };
            if (parsed.success === false) return { ok: false, error: parsed.error?.message ?? 'tool failed' };
            data = parsed.data ?? parsed;
        } catch {
            return { ok: true, data: { summary: result.content[0].text } };
        }
    }
    return { ok: true, data: data ?? {} };
}

export async function callFoodTool(
    tokens: SwiggyTokens,
    agentTool: string,
    args: Record<string, unknown>,
    lockedAddressId: string,
    onTokens?: (t: SwiggyTokens) => void,
): Promise<{ result: McpCallResult; tokens: SwiggyTokens }> {
    const mcpName = mcpToolName(agentTool);
    if (!mcpName) return { result: { ok: false, error: `Unknown agent tool: ${agentTool}` }, tokens };
    if (placeToolBlocked(mcpName)) {
        return {
            result: {
                ok: false,
                error: 'place_food_order and confirm_order are disabled on the live site until guardrails are reviewed. Set SWIGGY_ALLOW_PLACE_ORDER=true on the server to enable.',
                code: 'PLACE_BLOCKED',
            },
            tokens,
        };
    }

    let active = await refreshIfNeeded(tokens);
    if (onTokens && active !== tokens) onTokens(active);

    const transport = new StreamableHTTPClientTransport(new URL(FOOD_URL), {
        requestInit: { headers: { Authorization: `Bearer ${active.access_token}` } },
    });
    const client = new Client({ name: 'project93-food-brain', version: '1.0.0' });
    await client.connect(transport);
    try {
        const mcpArgs = mapArguments(agentTool, args, lockedAddressId);
        const raw = await client.callTool({ name: mcpName, arguments: mcpArgs });
        return { result: readStructured(raw), tokens: active };
    } finally {
        await transport.close();
    }
}

/** Normalize get_addresses for the brain + layer-2 agent. */
export function normalizeGetAddresses(data: unknown, lockedAddressId: string): Record<string, unknown> {
    const d = data as {
        addresses?: { id: string; addressLine?: string; addressTag?: string; addressCategory?: string }[];
        pagination?: unknown;
        resolution?: unknown;
    };
    const addresses = (d.addresses ?? []).map((a) => ({
        id: a.id,
        label: a.addressTag || a.addressCategory || 'Address',
        line: a.addressLine ?? '',
        city: '',
    }));
    return {
        addresses,
        locked_address_id: lockedAddressId,
        pagination: d.pagination,
        resolution: d.resolution,
        note: 'Live Swiggy addresses. The address for this order is fixed by the brain.',
    };
}