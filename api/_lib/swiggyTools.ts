/** Maps layer-2 agent tool names to Swiggy Food MCP tool names (Builders Club reference). */
export const AGENT_TO_MCP: Record<string, string> = {
    get_addresses: 'get_addresses',
    create_address: 'create_address',
    delete_address: 'delete_address',
    food_search_restaurants: 'search_restaurants',
    food_search_menu: 'search_menu',
    food_get_restaurant_menu: 'get_restaurant_menu',
    food_update_food_cart: 'update_food_cart',
    food_get_food_cart: 'get_food_cart',
    food_flush_food_cart: 'flush_food_cart',
    food_fetch_food_coupons: 'fetch_food_coupons',
    food_apply_food_coupon: 'apply_food_coupon',
    food_get_payment_options: 'get_payment_options',
    food_place_food_order: 'place_food_order',
    food_check_payment_status: 'check_payment_status',
    food_confirm_order: 'confirm_order',
    food_track_food_order: 'track_food_order',
    food_get_food_orders: 'get_food_orders',
    food_get_food_order_details: 'get_food_order_details',
};

const PLACE_TOOLS = new Set(['place_food_order', 'confirm_order']);

export function mcpToolName(agentTool: string): string | null {
    return AGENT_TO_MCP[agentTool] ?? null;
}

export function placeToolBlocked(mcpName: string): boolean {
    if (process.env.SWIGGY_ALLOW_PLACE_ORDER === 'true') return false;
    return PLACE_TOOLS.has(mcpName);
}

/** Agent args → Swiggy MCP arguments (snake_case → camelCase where required). */
export function mapArguments(agentTool: string, args: Record<string, unknown>, lockedAddressId: string): Record<string, unknown> {
    const out: Record<string, unknown> = { ...args };
    const addressTools = new Set([
        'search_menu',
        'search_restaurants',
        'get_restaurant_menu',
        'get_food_cart',
        'update_food_cart',
        'fetch_food_coupons',
        'apply_food_coupon',
    ]);
    const mcp = AGENT_TO_MCP[agentTool];
    // update_food_cart takes cartItems: [{ menu_item_id, quantity }] (Builders Club order-food recipe).
    // Customisation keys (variants, variantsV2, addons) pass through only when the caller sends them
    // in Swiggy's own shape; the agent's variant_id / addon_ids have no documented mapping.
    if (mcp === 'update_food_cart' && Array.isArray(out.items) && out.cartItems === undefined) {
        out.cartItems = (out.items as Record<string, unknown>[]).map((item) => {
            const line: Record<string, unknown> = {
                menu_item_id: String(item.menu_item_id ?? item.item_id ?? ''),
                quantity: Math.max(1, Number(item.quantity ?? item.qty ?? 1)),
            };
            for (const key of ['variants', 'variantsV2', 'addons']) if (item[key] !== undefined) line[key] = item[key];
            return line;
        });
        delete out.items;
    }
    if (mcp === 'apply_food_coupon' && out.code !== undefined && out.couponCode === undefined) {
        out.couponCode = out.code;
        delete out.code;
    }
    if (mcp && addressTools.has(mcp) && out.addressId === undefined && out.address_id === undefined) {
        out.addressId = lockedAddressId;
    }
    if (out.address_id !== undefined && out.addressId === undefined) {
        out.addressId = out.address_id;
        delete out.address_id;
    }
    if (out.restaurant_id !== undefined && out.restaurantId === undefined) {
        out.restaurantId = out.restaurant_id;
        delete out.restaurant_id;
    }
    if (agentTool === 'get_addresses' && out.selectedAddressId === undefined && lockedAddressId) {
        out.selectedAddressId = lockedAddressId;
    }
    return out;
}