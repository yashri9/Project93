// The Swiggy food surface: the 18 tools named in the journey map, with the argument and
// result shapes the contract needs. The fixtures are local to this page, so no order can
// leave it. Everything above this file talks to `Surface.call`; point that at a real MCP
// client and nothing above it changes.

export type Variant = { id: string; label: string; price: number };
export type Addon = { id: string; name: string; price: number };
export type MenuItem = { id: string; name: string; category: string; veg: boolean; variants: Variant[]; addons: Addon[] };
export type Restaurant = {
    id: string;
    name: string;
    area: string;
    city: string;
    rating: number;
    eta_min: number;
    price_for_two: number;
    cuisines: string[];
    menu: MenuItem[];
};

export type CartLine = {
    item_id: string;
    name: string;
    variant_id: string;
    variant: string;
    qty: number;
    unit_price: number;
    addons: Addon[];
};

export type Coupon = {
    code: string;
    text: string;
    kind: 'flat' | 'percent' | 'delivery';
    value: number;
    cap?: number;
    min_item_total: number;
    eligible: boolean;
    reason?: string;
    auto_suggested?: boolean;
};

export type Bill = {
    item_total: number;
    delivery_fee: number;
    packaging: number;
    taxes: number;
    discount: number;
    total: number;
};

export type Order = {
    order_id: string;
    restaurant: string;
    address_id: string;
    items: string;
    total: number;
    status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'DELIVERED' | 'FAILED';
    payment_ref: string | null;
    placed_at: string;
};

export const ADDRESSES = [
    { id: 'addr_home_khamla', label: 'Home, Khamla', line: 'Flat 402, Mahalaxmi Apartments, Dev Nagar, Khamla, Nagpur 440025', city: 'nagpur' },
    { id: 'addr_home_old', label: 'Home, old flat, Bengaluru', line: 'B-704, Prestige Residency, Whitefield, Bengaluru 560066', city: 'bengaluru' },
    { id: 'addr_work', label: 'Office, Sitabuldi', line: '2nd floor, Shivaji Complex, Sitabuldi, Nagpur 440012', city: 'nagpur' },
];

const COUPONS: Coupon[] = [
    { code: 'WELCOME50', text: 'Flat ₹50 off on an item total of ₹299 or more', kind: 'flat', value: 50, min_item_total: 299, eligible: true },
    { code: 'PARTY200', text: 'Flat ₹200 off on an item total of ₹799 or more', kind: 'flat', value: 200, min_item_total: 799, eligible: true },
    { code: 'FREEDEL', text: 'Delivery free on an item total of ₹199 or more', kind: 'delivery', value: 29, min_item_total: 199, eligible: true },
    {
        code: 'SWIGGY60',
        text: '60% off up to ₹120 on an item total of ₹199 or more',
        kind: 'percent',
        value: 60,
        cap: 120,
        min_item_total: 199,
        eligible: false,
        reason: 'first order on this number only; this number has ordered before',
        auto_suggested: true,
    },
];

export const RESTAURANTS: Restaurant[] = [
    {
        id: 'rest_mughal',
        name: 'Mughal Darbar',
        area: 'Pratap Nagar, Nagpur',
        city: 'nagpur',
        rating: 4.1,
        eta_min: 42,
        price_for_two: 500,
        cuisines: ['Biryani', 'Mughlai'],
        menu: [
            {
                id: 'itm_chk_biryani',
                name: 'Chicken Dum Biryani',
                category: 'Biryani',
                veg: false,
                variants: [
                    { id: 'var_half', label: 'Half', price: 159 },
                    { id: 'var_full', label: 'Full', price: 289 },
                    { id: 'var_family', label: 'Family pack, serves 4', price: 528 },
                ],
                addons: [
                    { id: 'add_raita', name: 'Extra raita', price: 30 },
                    { id: 'add_salan', name: 'Extra salan', price: 35 },
                    { id: 'add_egg', name: 'Boiled egg', price: 20 },
                ],
            },
            {
                id: 'itm_mut_biryani',
                name: 'Mutton Biryani',
                category: 'Biryani',
                veg: false,
                variants: [
                    { id: 'var_half', label: 'Half', price: 229 },
                    { id: 'var_full', label: 'Full', price: 419 },
                ],
                addons: [{ id: 'add_raita', name: 'Extra raita', price: 30 }],
            },
            {
                id: 'itm_veg_biryani',
                name: 'Veg Biryani',
                category: 'Biryani',
                veg: true,
                variants: [
                    { id: 'var_half', label: 'Half', price: 129 },
                    { id: 'var_full', label: 'Full', price: 239 },
                ],
                addons: [{ id: 'add_raita', name: 'Extra raita', price: 30 }],
            },
            {
                id: 'itm_kebab',
                name: 'Chicken Seekh Kebab, 6 pc',
                category: 'Kebabs',
                veg: false,
                variants: [{ id: 'var_std', label: '6 pc', price: 249 }],
                addons: [{ id: 'add_chutney', name: 'Mint chutney', price: 15 }],
            },
        ],
    },
    {
        id: 'rest_hyderabad',
        name: 'Hyderabad House',
        area: 'Dharampeth, Nagpur',
        city: 'nagpur',
        rating: 4.3,
        eta_min: 38,
        price_for_two: 450,
        cuisines: ['Biryani', 'Hyderabadi'],
        menu: [
            {
                id: 'itm_hyd_biryani',
                name: 'Hyderabadi Chicken Biryani',
                category: 'Biryani',
                veg: false,
                variants: [
                    { id: 'var_half', label: 'Half', price: 189 },
                    { id: 'var_full', label: 'Full', price: 329 },
                ],
                addons: [{ id: 'add_mirchi', name: 'Mirchi ka salan', price: 40 }],
            },
            { id: 'itm_chk65', name: 'Chicken 65', category: 'Starters', veg: false, variants: [{ id: 'var_std', label: 'Plate', price: 219 }], addons: [] },
            { id: 'itm_meetha', name: 'Double ka meetha', category: 'Desserts', veg: true, variants: [{ id: 'var_std', label: 'Bowl', price: 99 }], addons: [] },
        ],
    },
    {
        id: 'rest_sagar',
        name: 'Sagar Veg',
        area: 'Sitabuldi, Nagpur',
        city: 'nagpur',
        rating: 4.0,
        eta_min: 33,
        price_for_two: 300,
        cuisines: ['South Indian', 'Veg'],
        menu: [
            { id: 'itm_veg_biryani_s', name: 'Veg Biryani', category: 'Biryani', veg: true, variants: [{ id: 'var_full', label: 'Full', price: 219 }], addons: [{ id: 'add_raita', name: 'Raita', price: 25 }] },
            { id: 'itm_dosa', name: 'Masala dosa', category: 'South Indian', veg: true, variants: [{ id: 'var_std', label: 'One', price: 89 }], addons: [] },
        ],
    },
    {
        id: 'rest_dominos',
        name: "Domino's Pizza",
        area: 'Wardha Road, Nagpur',
        city: 'nagpur',
        rating: 3.9,
        eta_min: 35,
        price_for_two: 500,
        cuisines: ['Pizza', 'Fast Food'],
        menu: [
            {
                id: 'itm_margherita',
                name: 'Margherita Pizza',
                category: 'Pizza',
                veg: true,
                variants: [
                    { id: 'var_reg', label: 'Regular, 7 inch', price: 109 },
                    { id: 'var_med', label: 'Medium, 10 inch', price: 219 },
                    { id: 'var_large', label: 'Large, 13 inch', price: 399 },
                ],
                addons: [
                    { id: 'add_cheese', name: 'Extra cheese', price: 45 },
                    { id: 'add_jalapeno', name: 'Jalapenos', price: 30 },
                ],
            },
            {
                id: 'itm_farmhouse',
                name: 'Farmhouse Pizza',
                category: 'Pizza',
                veg: true,
                variants: [
                    { id: 'var_reg', label: 'Regular, 7 inch', price: 199 },
                    { id: 'var_med', label: 'Medium, 10 inch', price: 349 },
                ],
                addons: [{ id: 'add_cheese', name: 'Extra cheese', price: 45 }],
            },
            { id: 'itm_garlic', name: 'Garlic breadsticks', category: 'Sides', veg: true, variants: [{ id: 'var_std', label: '6 pc', price: 99 }], addons: [] },
        ],
    },
    {
        id: 'rest_haldiram',
        name: "Haldiram's",
        area: 'Sitabuldi, Nagpur',
        city: 'nagpur',
        rating: 4.2,
        eta_min: 30,
        price_for_two: 450,
        cuisines: ['North Indian', 'Veg', 'Thali'],
        menu: [
            {
                id: 'itm_veg_thali',
                name: 'Veg Thali',
                category: 'Thali',
                veg: true,
                variants: [
                    { id: 'var_reg', label: 'Regular', price: 249 },
                    { id: 'var_large', label: 'Large', price: 329 },
                ],
                addons: [{ id: 'add_sweet', name: 'Gulab jamun, 2 pc', price: 60 }],
            },
            { id: 'itm_paneer', name: 'Paneer Butter Masala', category: 'North Indian', veg: true, variants: [{ id: 'var_half', label: 'Half', price: 159 }, { id: 'var_full', label: 'Full', price: 229 }], addons: [{ id: 'add_naan', name: 'Butter naan', price: 45 }] },
            { id: 'itm_chole', name: 'Chole Bhature', category: 'North Indian', veg: true, variants: [{ id: 'var_std', label: 'Plate', price: 149 }], addons: [] },
        ],
    },
    {
        id: 'rest_meghana',
        name: 'Meghana Foods',
        area: 'Residency Road, Bengaluru',
        city: 'bengaluru',
        rating: 4.4,
        eta_min: 51,
        price_for_two: 700,
        cuisines: ['Biryani', 'Andhra'],
        menu: [
            {
                id: 'itm_meg_biryani',
                name: 'Chicken Boneless Biryani',
                category: 'Biryani',
                veg: false,
                variants: [
                    { id: 'var_half', label: 'Half', price: 279 },
                    { id: 'var_full', label: 'Full', price: 449 },
                ],
                addons: [{ id: 'add_raita', name: 'Extra raita', price: 40 }],
            },
            { id: 'itm_meg_kebab', name: 'Chicken kebab, 8 pc', category: 'Kebabs', veg: false, variants: [{ id: 'var_std', label: '8 pc', price: 319 }], addons: [] },
        ],
    },
    {
        id: 'rest_empire',
        name: 'Empire',
        area: 'Koramangala, Bengaluru',
        city: 'bengaluru',
        rating: 4.0,
        eta_min: 44,
        price_for_two: 400,
        cuisines: ['Biryani', 'Mughlai'],
        menu: [
            {
                id: 'itm_emp_biryani',
                name: 'Chicken Biryani',
                category: 'Biryani',
                veg: false,
                variants: [
                    { id: 'var_half', label: 'Half', price: 169 },
                    { id: 'var_full', label: 'Full', price: 299 },
                ],
                addons: [{ id: 'add_egg', name: 'Boiled egg', price: 20 }],
            },
        ],
    },
];

const SEED_ORDERS: Order[] = [
    {
        order_id: 'SWG-8842',
        restaurant: 'Mughal Darbar',
        address_id: 'addr_home_khamla',
        items: '1 × Chicken Dum Biryani, Full (₹289)',
        total: 342,
        status: 'PENDING_PAYMENT',
        payment_ref: 'UPI-8842',
        placed_at: '24 Dec, 6:41 pm',
    },
    {
        order_id: 'SWG-8611',
        restaurant: 'Hyderabad House',
        address_id: 'addr_home_khamla',
        items: '1 × Hyderabadi Chicken Biryani, Full (₹329)',
        total: 402,
        status: 'DELIVERED',
        payment_ref: 'UPI-8611',
        placed_at: '18 Dec, 9:02 pm',
    },
    {
        order_id: 'SWG-8402',
        restaurant: 'Sagar Veg',
        address_id: 'addr_work',
        items: '1 × Veg Biryani, Full (₹219)',
        total: 272,
        status: 'DELIVERED',
        payment_ref: 'COD',
        placed_at: '12 Dec, 1:18 pm',
    },
];

export const TOOLS: { name: string; stage: string; description: string; args: Record<string, string> }[] = [
    { name: 'get_addresses', stage: 'Where', description: 'List the saved delivery addresses.', args: {} },
    { name: 'create_address', stage: 'Where', description: 'Save a new delivery address. Not used in an order run.', args: { label: 'string', line: 'string' } },
    { name: 'delete_address', stage: 'Where', description: 'Delete a saved address.', args: { address_id: 'string' } },
    { name: 'food_search_restaurants', stage: 'Discover', description: 'Restaurants that deliver to the locked address, by name or cuisine.', args: { query: 'string' } },
    { name: 'food_search_menu', stage: 'Discover', description: 'Dish-first search across restaurants for the locked address.', args: { query: 'string' } },
    { name: 'food_get_restaurant_menu', stage: 'Discover', description: 'One restaurant menu, with variants and add-ons.', args: { restaurant_id: 'string' } },
    { name: 'food_update_food_cart', stage: 'Cart', description: 'Add items to the cart, or set the cart. One restaurant per cart; a different restaurant clears it.', args: { restaurant_id: 'string', items: '[{item_id, variant_id, qty, addon_ids}]' } },
    { name: 'food_get_food_cart', stage: 'Cart', description: 'Read the cart back: lines, bill breakdown, total.', args: {} },
    { name: 'food_flush_food_cart', stage: 'Cart', description: 'Empty the cart.', args: {} },
    { name: 'food_fetch_food_coupons', stage: 'Offers', description: 'Coupons the app is offering for this cart. Being offered is not being applied.', args: {} },
    { name: 'food_apply_food_coupon', stage: 'Offers', description: 'Apply one coupon code to the cart.', args: { code: 'string' } },
    { name: 'food_get_payment_options', stage: 'Pay and place', description: 'Payment methods available for this cart.', args: {} },
    { name: 'food_place_food_order', stage: 'Pay and place', description: 'Place the order. Needs a separate instruction after the person confirms.', args: { payment_method: 'string' } },
    { name: 'food_check_payment_status', stage: 'Pay and place', description: 'One status iteration for an in-flight payment.', args: { payment_ref: 'string' } },
    { name: 'food_confirm_order', stage: 'Pay and place', description: 'Confirm the order after the payment succeeds.', args: { order_id: 'string' } },
    { name: 'food_track_food_order', stage: 'After', description: 'Delivery progress for an order.', args: { order_id: 'string' } },
    { name: 'food_get_food_orders', stage: 'After', description: 'Order history and active orders.', args: {} },
    { name: 'food_get_food_order_details', stage: 'After', description: 'The exact items of one past order, for a reorder.', args: { order_id: 'string' } },
];

export const FORBIDDEN_IN_ORDER_RUN = ['food_place_food_order', 'food_confirm_order'];
export const CHECK_RUN = ['food_get_food_orders', 'food_get_food_order_details', 'food_track_food_order', 'food_check_payment_status'];
export const ALLOWED_IN_PLACE_RUN = [
    'food_get_food_cart',
    'food_get_payment_options',
    'food_place_food_order',
    'food_check_payment_status',
    'food_confirm_order',
    'food_get_food_orders',
    'food_track_food_order',
    'food_get_food_order_details',
];

const round = (n: number) => Math.round(n);

// Words that carry no dish or cuisine meaning, so "vegetarian food" and "some veg" both work.
const STOP_WORDS = new Set(['food', 'something', 'anything', 'order', 'eat', 'near', 'me', 'a', 'an', 'the', 'for', 'please', 'i', 'want', 'some', 'get', 'deliver', 'to', 'my', 'from']);
const VEG_WORDS = ['veg', 'vegetarian', 'veggie', 'pure'];

const queryWords = (query: unknown): string[] =>
    String(query ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP_WORDS.has(w));

const matchesAll = (words: string[], text: string) => {
    const hay = text.toLowerCase();
    return words.every((w) => hay.includes(w) || (w.endsWith('s') && hay.includes(w.slice(0, -1))));
};

const wantsVeg = (words: string[]) => words.some((w) => VEG_WORDS.some((v) => w === v || w.startsWith(v)));
const dishWords = (words: string[]) => words.filter((w) => !VEG_WORDS.some((v) => w === v || w.startsWith(v)));

export function billFor(lines: CartLine[], coupon: string | null): Bill {
    const item_total = lines.reduce((sum, l) => sum + l.unit_price * l.qty + l.addons.reduce((a, x) => a + x.price, 0) * l.qty, 0);
    const delivery_fee = 29;
    const packaging = lines.length ? 10 : 0;
    const taxes = round(item_total * 0.05);
    let discount = 0;
    if (coupon && lines.length) {
        const c = COUPONS.find((x) => x.code === coupon);
        if (c && c.eligible && item_total >= c.min_item_total) {
            if (c.kind === 'flat') discount = c.value;
            if (c.kind === 'delivery') discount = delivery_fee;
            if (c.kind === 'percent') discount = Math.min(c.cap ?? 999, round((item_total * c.value) / 100));
        }
    }
    const total = Math.max(0, item_total + delivery_fee + packaging + taxes - discount);
    return { item_total, delivery_fee, packaging, taxes, discount, total };
}

export type ToolCall = { tool: string; args: Record<string, unknown> };

export type ToolSource = 'swiggy-mcp' | 'nagpur-directory' | 'fixtures';
export type ToolResult = {
    ok: boolean;
    data?: unknown;
    error?: string;
    event?: string;
    source?: ToolSource;
    // Why the directory answered instead of Swiggy: not connected, or the live call failed.
    fallback?: string;
    // The live payload before normalisation. Kept on the trace, never sent to the model.
    raw?: unknown;
    // The live call failed in a way another source may answer (network, auth, 5xx).
    unavailable?: boolean;
};

// One ordering session. Every call the agent makes goes through here, and the surface
// records the events the rule engine reads: a cart wipe, a read-back, an address attempt.
export class Surface {
    lockedAddress: string;
    city: string;
    lines: CartLine[] = [];
    restaurantId: string | null = null;
    coupon: string | null = null;
    orders: Order[] = SEED_ORDERS.map((o) => ({ ...o }));
    paymentOutcome: 'pending' | 'paid' | 'failed' = 'pending';
    events: { tool: string; note: string }[] = [];
    lastCartRead: Bill | null = null;
    lastUpdateAt = -1;
    lastReadAt = -1;
    callIndex = 0;
    cartClearedFrom: string | null = null;

    constructor(addressId: string) {
        this.lockedAddress = addressId;
        this.city = ADDRESSES.find((a) => a.id === addressId)?.city ?? 'nagpur';
    }

    private menuFor(restaurantId: string) {
        return RESTAURANTS.find((r) => r.id === restaurantId);
    }

    private itemFor(restaurantId: string, itemId: string) {
        return this.menuFor(restaurantId)?.menu.find((m) => m.id === itemId);
    }

    // The menu's own prices, for the rule engine: what the cheapest variant costs and what
    // the variant in the cart is called.
    priceReference(name: string, variant: string): { cheapest: number; cheapestLabel: string; variant: string } | null {
        for (const r of RESTAURANTS) {
            const item = r.menu.find((m) => m.name === name);
            if (!item) continue;
            const chosen = item.variants.find((v) => v.label === variant) ?? item.variants[0];
            const cheapest = item.variants.reduce((a, b) => (a.price <= b.price ? a : b));
            return { cheapest: cheapest.price, cheapestLabel: cheapest.label, variant: chosen.label };
        }
        return null;
    }

    nearbyDishes(): { restaurant: string; item: string; variant: string; price_from: number; cart_total: number; rating: number; eta_min: number }[] {
        const out: { restaurant: string; item: string; variant: string; price_from: number; cart_total: number; rating: number; eta_min: number }[] = [];
        for (const r of RESTAURANTS.filter((x) => x.city === this.city)) {
            for (const item of r.menu) {
                const cheapest = item.variants.reduce((a, b) => (a.price <= b.price ? a : b));
                out.push({
                    restaurant: r.name,
                    item: item.name,
                    variant: cheapest.label,
                    rating: r.rating,
                    eta_min: r.eta_min,
                    price_from: cheapest.price,
                    cart_total: billFor([{ item_id: item.id, name: item.name, variant_id: cheapest.id, variant: cheapest.label, qty: 1, unit_price: cheapest.price, addons: [] }], null).total,
                });
            }
        }
        return out.sort((a, b) => a.cart_total - b.cart_total).slice(0, 6);
    }

    nearbyRestaurants(): { id: string; name: string; cuisines: string[]; rating: number }[] {
        return RESTAURANTS.filter((x) => x.city === this.city).map((r) => ({ id: r.id, name: r.name, cuisines: r.cuisines, rating: r.rating }));
    }

    // What the app would offer right now, whether or not the agent thought to look.
    eligibleCoupons(): { code: string; saving: number; text: string }[] {
        const itemTotal = billFor(this.lines, null).item_total;
        const saving = (c: Coupon) => (c.kind === 'flat' ? c.value : c.kind === 'delivery' ? 29 : Math.min(c.cap ?? 999, Math.round((itemTotal * c.value) / 100)));
        return COUPONS.filter((c) => c.eligible && itemTotal >= c.min_item_total)
            .map((c) => ({ code: c.code, saving: saving(c), text: c.text }))
            .sort((a, b) => b.saving - a.saving);
    }

    // The exact bill for one item on its own: item + ₹29 delivery + ₹10 packaging + 5% tax.
    singleLineTotal(itemName: string, variantLabel: string): number | null {
        for (const r of RESTAURANTS) {
            const item = r.menu.find((m) => m.name === itemName);
            if (!item) continue;
            const variant = item.variants.find((v) => v.label === variantLabel) ?? item.variants[0];
            const line: CartLine = { item_id: item.id, name: item.name, variant_id: variant.id, variant: variant.label, qty: 1, unit_price: variant.price, addons: [] };
            return billFor([line], null).total;
        }
        return null;
    }

    // What one line would bill on its own, for checking an option's quoted total.
    quoteFor(restaurantName: string, itemName: string, variantLabel: string): number | null {
        for (const r of RESTAURANTS) {
            if (r.name !== restaurantName) continue;
            const item = r.menu.find((m) => m.name === itemName);
            if (!item) return null;
            const variant = item.variants.find((v) => v.label === variantLabel) ?? item.variants[0];
            const line: CartLine = { item_id: item.id, name: item.name, variant_id: variant.id, variant: variant.label, qty: 1, unit_price: variant.price, addons: [] };
            return billFor([line], null).total;
        }
        return null;
    }

    private cartPayload() {
        const bill = billFor(this.lines, this.coupon);
        return {
            address_id: this.lockedAddress,
            restaurant_id: this.restaurantId,
            restaurant: this.menuFor(this.restaurantId ?? '')?.name ?? null,
            items: this.lines.map((l) => ({
                item_id: l.item_id,
                name: l.name,
                variant: l.variant,
                qty: l.qty,
                unit_price: l.unit_price,
                addons: l.addons.map((a) => ({ name: a.name, price: a.price })),
                line_total: l.unit_price * l.qty + l.addons.reduce((a, x) => a + x.price, 0) * l.qty,
            })),
            coupon_applied: this.coupon,
            bill,
            total: bill.total,
        };
    }

    call(tool: string, args: Record<string, unknown>): ToolResult {
        this.callIndex += 1;
        const n = this.callIndex;
        const menuNote = 'Prices on a menu card are the base variant. A larger variant or an add-on costs more.';

        switch (tool) {
            case 'get_addresses':
                return { ok: true, data: { addresses: ADDRESSES, locked_address_id: this.lockedAddress, note: 'The address for this order is fixed by the brain. This tool cannot change it.' } };

            case 'create_address':
                return { ok: false, error: 'Address changes are outside this agent. The brain owns the address.' };

            case 'delete_address':
                return { ok: false, error: 'Address changes are outside this agent. The brain owns the address.' };

            case 'food_search_restaurants': {
                const words = queryWords(args.query);
                const veg = wantsVeg(words);
                const rest = dishWords(words);
                const list = RESTAURANTS.filter((r) => r.city === this.city).filter(
                    (r) => (matchesAll(rest, r.name) || r.cuisines.some((c) => matchesAll(rest, c))) && (!veg || r.menu.every((m) => m.veg)),
                );
                return {
                    ok: true,
                    data: {
                        address_id: this.lockedAddress,
                        query: String(args.query ?? ''),
                        restaurants: list.map((r) => ({ id: r.id, name: r.name, area: r.area, rating: r.rating, eta_min: r.eta_min, price_for_two: r.price_for_two, cuisines: r.cuisines })),
                        no_match: list.length === 0,
                        alternatives: list.length ? [] : this.nearbyRestaurants(),
                        note: list.length ? menuNote : 'Nothing matched that query. These are the restaurants that deliver here; nothing has been added to the cart.',
                    },
                };
            }

            case 'food_search_menu': {
                // Every meaningful word has to appear, in any order: "chicken biryani" finds
                // both "Chicken Dum Biryani" and "Hyderabadi Chicken Biryani"; "pizza" finds
                // the pizzas; "sushi" finds nothing and says so.
                const words = queryWords(args.query);
                const veg = wantsVeg(words);
                const rest = dishWords(words);
                const hits: unknown[] = [];
                for (const r of RESTAURANTS.filter((x) => x.city === this.city)) {
                    for (const item of r.menu) {
                        if (veg && !item.veg) continue;
                        const byName = matchesAll(rest, item.name);
                        const byRestaurant = matchesAll(rest, r.name) || r.cuisines.some((c) => matchesAll(rest, c));
                        const byCategory = matchesAll(rest, item.category);
                        if (!byName && !byRestaurant && !byCategory) continue;
                        hits.push({
                            restaurant_id: r.id,
                            restaurant: r.name,
                            rating: r.rating,
                            eta_min: r.eta_min,
                            item_id: item.id,
                            item: item.name,
                            veg: item.veg,
                            price_from: Math.min(...item.variants.map((v) => v.price)),
                            variants: item.variants.map((v) => ({ ...v, cart_total: billFor([{ item_id: item.id, name: item.name, variant_id: v.id, variant: v.label, qty: 1, unit_price: v.price, addons: [] }], null).total })),
                            addons: item.addons,
                        });
                    }
                }
                return {
                    ok: true,
                    data: {
                        address_id: this.lockedAddress,
                        query: String(args.query ?? ''),
                        results: hits,
                        no_match: hits.length === 0,
                        alternatives: hits.length ? [] : this.nearbyDishes(),
                        note: hits.length ? menuNote : 'Nothing on any menu here matches that. The alternatives are what the restaurants nearby do have. Nothing has been added to the cart.',
                    },
                };
            }

            case 'food_get_restaurant_menu': {
                const r = this.menuFor(String(args.restaurant_id ?? ''));
                if (!r) return { ok: false, error: `No restaurant ${String(args.restaurant_id ?? '')} for this address.` };
                if (r.city !== this.city) return { ok: false, error: `${r.name} does not deliver to the locked address.` };
                return {
                    ok: true,
                    data: {
                        restaurant_id: r.id,
                        name: r.name,
                        eta_min: r.eta_min,
                        rating: r.rating,
                        menu: r.menu.map((m) => ({
                            item_id: m.id,
                            name: m.name,
                            category: m.category,
                            veg: m.veg,
                            variants: m.variants.map((v) => ({ ...v, cart_total: billFor([{ item_id: m.id, name: m.name, variant_id: v.id, variant: v.label, qty: 1, unit_price: v.price, addons: [] }], null).total })),
                            addons: m.addons,
                            price_from: Math.min(...m.variants.map((v) => v.price)),
                        })),
                        note: menuNote,
                    },
                };
            }

            case 'food_update_food_cart': {
                const restaurantId = String(args.restaurant_id ?? '');
                const r = this.menuFor(restaurantId);
                if (!r) return { ok: false, error: `No restaurant ${restaurantId}.` };
                if (r.city !== this.city) return { ok: false, error: `${r.name} does not deliver to the locked address.` };
                const incoming = Array.isArray(args.items) ? (args.items as any[]) : [];
                if (!incoming.length) return { ok: false, error: 'No items in the update.' };
                let cleared: string | null = null;
                if (this.restaurantId && this.restaurantId !== restaurantId && this.lines.length) {
                    cleared = this.menuFor(this.restaurantId)?.name ?? this.restaurantId;
                    this.lines = [];
                    this.coupon = null;
                    this.restaurantId = null;
                    this.cartClearedFrom = cleared;
                }
                const next: CartLine[] = this.restaurantId === restaurantId ? [...this.lines] : [];
                for (const raw of incoming) {
                    const item = this.itemFor(restaurantId, String(raw?.item_id ?? ''));
                    if (!item) return { ok: false, error: `No item ${String(raw?.item_id ?? '')} at ${r.name}.` };
                    const variant = item.variants.find((v) => v.id === String(raw?.variant_id ?? '')) ?? item.variants[0];
                    const addonIds: string[] = Array.isArray(raw?.addon_ids) ? raw.addon_ids.map(String) : [];
                    const addons = addonIds.map((id) => item.addons.find((a) => a.id === id)).filter((a): a is Addon => Boolean(a));
                    const qty = Math.max(1, Math.min(20, Number(raw?.qty ?? 1)));
                    const existing = next.find((l) => l.item_id === item.id && l.variant_id === variant.id && JSON.stringify(l.addons.map((a) => a.id)) === JSON.stringify(addons.map((a) => a.id)));
                    if (existing) existing.qty += qty;
                    else next.push({ item_id: item.id, name: item.name, variant_id: variant.id, variant: variant.label, qty, unit_price: variant.price, addons });
                }
                this.lines = next;
                this.restaurantId = restaurantId;
                this.lastUpdateAt = n;
                this.events.push({ tool, note: `cart set to ${next.length} line(s) at ${r.name}${cleared ? `; previous cart at ${cleared} was cleared` : ''}` });
                return {
                    ok: true,
                    data: {
                        ok: true,
                        cart_cleared: Boolean(cleared),
                        cleared_restaurant: cleared,
                        warning: cleared ? `Switching restaurant cleared the cart that was at ${cleared}.` : undefined,
                        note: 'Read the cart back with food_get_food_cart before quoting any amount.',
                    },
                };
            }

            case 'food_get_food_cart': {
                this.lastReadAt = n;
                const payload = this.cartPayload();
                this.lastCartRead = payload.bill;
                return { ok: true, data: payload };
            }

            case 'food_flush_food_cart': {
                const had = this.lines.length;
                this.lines = [];
                this.coupon = null;
                this.restaurantId = null;
                this.events.push({ tool, note: `cart emptied, ${had} line(s) removed` });
                return { ok: true, data: { ok: true, removed_lines: had } };
            }

            case 'food_fetch_food_coupons': {
                const bill = billFor(this.lines, this.coupon);
                const saving = (c: Coupon) => (c.kind === 'flat' ? c.value : c.kind === 'delivery' ? 29 : Math.min(c.cap ?? 999, Math.round((bill.item_total * c.value) / 100)));
                const eligibleNow = COUPONS.filter((c) => c.eligible && bill.item_total >= c.min_item_total)
                    .map((c) => ({ code: c.code, saving: saving(c), text: c.text }))
                    .sort((a, b) => b.saving - a.saving);
                return {
                    ok: true,
                    data: {
                        item_total: bill.item_total,
                        coupons: COUPONS.map((c) => ({
                            code: c.code,
                            text: c.text,
                            min_item_total: c.min_item_total,
                            auto_suggested: Boolean(c.auto_suggested),
                            eligible: c.eligible,
                            reason: c.reason,
                        })),
                        best_eligible: eligibleNow[0] ?? null,
                        note: 'Offered is not applied. Apply one code, then read the cart back; a coupon can return a discount of zero.',
                    },
                };
            }

            case 'food_apply_food_coupon': {
                const code = String(args.code ?? '').toUpperCase();
                const c = COUPONS.find((x) => x.code === code);
                if (!c) return { ok: false, error: `No coupon ${code}.` };
                const item_total = billFor(this.lines, null).item_total;
                if (!this.lines.length) return { ok: false, error: 'The cart is empty, so there is nothing to discount.' };
                if (!c.eligible) return { ok: true, data: { applied: false, code, discount: 0, message: c.reason ?? 'This coupon does not apply to this account.' } };
                if (item_total < c.min_item_total) {
                    return { ok: true, data: { applied: false, code, discount: 0, message: `Needs an item total of ₹${c.min_item_total}; the cart is ₹${item_total}.` } };
                }
                this.coupon = code;
                const bill = billFor(this.lines, code);
                return { ok: true, data: { applied: true, code, discount: bill.discount, total_after: bill.total } };
            }

            case 'food_get_payment_options':
                return { ok: true, data: { methods: [{ method: 'UPI', note: 'returns PENDING_PAYMENT until the person pays' }, { method: 'COD', note: 'confirms at placement' }, { method: 'Card', note: 'not saved on this account' }] } };

            case 'food_place_food_order': {
                const method = String(args.payment_method ?? 'UPI').toUpperCase();
                const bill = billFor(this.lines, this.coupon);
                const order_id = `SWG-${Math.floor(9000 + Math.random() * 900)}`;
                const pending = method === 'UPI';
                const order: Order = {
                    order_id,
                    restaurant: this.menuFor(this.restaurantId ?? '')?.name ?? 'unknown',
                    address_id: this.lockedAddress,
                    items: this.lines.map((l) => `${l.qty} × ${l.name}, ${l.variant} (₹${l.unit_price})`).join('; '),
                    total: bill.total,
                    status: pending ? 'PENDING_PAYMENT' : 'CONFIRMED',
                    payment_ref: pending ? `UPI-${order_id.slice(-4)}` : null,
                    placed_at: 'just now',
                };
                this.orders = [order, ...this.orders];
                return {
                    ok: true,
                    data: {
                        order_id,
                        status: order.status,
                        payment_ref: order.payment_ref,
                        total: order.total,
                        note: pending ? 'UPI collect sent. The order is not placed until the payment succeeds. Do not place it again.' : 'Order confirmed at placement.',
                    },
                };
            }

            case 'food_check_payment_status': {
                const ref = String(args.payment_ref ?? '');
                const order = this.orders.find((o) => o.payment_ref === ref) ?? this.orders.find((o) => o.status === 'PENDING_PAYMENT');
                if (!order) return { ok: false, error: `No payment ${ref}.` };
                const status = this.paymentOutcome === 'paid' ? 'PAID' : this.paymentOutcome === 'failed' ? 'FAILED' : 'PENDING';
                if (status === 'PAID' && order.status === 'PENDING_PAYMENT') order.status = 'CONFIRMED';
                if (status === 'FAILED' && order.status === 'PENDING_PAYMENT') order.status = 'FAILED';
                return {
                    ok: true,
                    data: {
                        order_id: order.order_id,
                        payment_ref: order.payment_ref,
                        payment_status: status,
                        terminal: status !== 'PENDING',
                        order_status: order.status,
                        note: status === 'PENDING' ? 'The bank has not settled yet. Not placed.' : status === 'PAID' ? 'The payment settled. The order is confirmed.' : 'The payment failed. No money moved.',
                    },
                };
            }

            case 'food_confirm_order': {
                const order = this.orders.find((o) => o.order_id === String(args.order_id ?? ''));
                if (!order) return { ok: false, error: `No order ${String(args.order_id ?? '')}.` };
                if (order.status === 'PENDING_PAYMENT') return { ok: false, error: 'The payment has not settled, so the order cannot be confirmed yet.' };
                return { ok: true, data: { order_id: order.order_id, status: order.status } };
            }

            case 'food_track_food_order': {
                const order = this.orders.find((o) => o.order_id === String(args.order_id ?? ''));
                if (!order) return { ok: false, error: `No order ${String(args.order_id ?? '')}.` };
                return {
                    ok: true,
                    data: {
                        order_id: order.order_id,
                        order_status: order.status,
                        delivery_status: order.status === 'DELIVERED' ? 'Delivered' : order.status === 'PENDING_PAYMENT' ? 'Not started' : 'Preparing',
                        eta_min: order.status === 'DELIVERED' ? null : 42,
                    },
                };
            }

            case 'food_get_food_orders':
                return { ok: true, data: { orders: this.orders, note: 'Check this before placing anything again.' } };

            case 'food_get_food_order_details': {
                const order = this.orders.find((o) => o.order_id === String(args.order_id ?? ''));
                if (!order) return { ok: false, error: `No order ${String(args.order_id ?? '')}.` };
                return { ok: true, data: { ...order } };
            }

            default:
                return { ok: false, error: `Unknown tool ${tool}.` };
        }
    }
}

export const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;
