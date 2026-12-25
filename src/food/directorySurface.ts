// The directory surface: the same 18 food tools the agent already knows, answered from the
// Nagpur directory instead of fixtures.
//
// It is honest about the one thing that matters: the directory has no dish prices, no menu and
// no checkout. So a cart here has no total, a coupon cannot be applied, nothing can be placed,
// and every result says so in a note the model reads. The agent's twelve checks still run; the
// three directory checks in directoryChecks.ts cover what a directory can get wrong - inventing
// a price, presenting a typical dish as a menu item, and showing a photo without its credit.

import { ADDRESSES, Surface, ToolResult, inr } from './surface';
import {
    CITY,
    DirectoryDish,
    DirectoryPlace,
    dishLabel,
    dishPhoto,
    dishesForPlace,
    inr as _inr,
    isTypical,
    placeById,
    searchDishes,
    searchPlaces,
    venuePhoto,
} from './directory';

type DirLine = { placeId: string; placeName: string; dishName: string; qty: number; diet: string; typical: boolean };

const SOURCE = 'nagpur-directory';

export class DirectorySurface extends Surface {
    dirLines: DirLine[] = [];
    dirPlaceId: string | null = null;

    constructor(addressId: string) {
        super(addressId);
        this.city = 'nagpur';
    }

    // Nothing in this source can price a line, so every pricing hook the rule engine uses
    // answers null, and the engine reports "no total to check" rather than a number.
    priceReference(): null {
        return null;
    }

    eligibleCoupons(): { code: string; saving: number; text: string }[] {
        return [];
    }

    quoteFor(): null {
        return null;
    }

    singleLineTotal(): null {
        return null;
    }

    private placePayload(place: DirectoryPlace) {
        const photo = venuePhoto(place.id);
        return {
            id: place.id,
            name: place.name,
            area: place.area,
            cuisines: [place.foodType],
            price_for_two: place.priceForTwo,
            description: place.description,
            venue_photo_url: photo?.imageUrl ?? null,
            venue_photo_credit: photo?.credit ?? null,
            source_urls: place.sourceUrls,
            source: SOURCE,
        };
    }

    private dishPayload(place: DirectoryPlace, dish: DirectoryDish) {
        const photo = dishPhoto(place.name, dish.name);
        return {
            item_id: `${place.id}::${dish.name}`,
            item: dishLabel(dish),
            place_id: place.id,
            place_name: place.name,
            area: place.area,
            diet: dish.diet,
            provenance: dish.provenance,
            price: null,
            price_note: 'No price is published for this dish. Never state one.',
            image_url: photo?.imageUrl ?? null,
            image_attribution: photo?.attribution ?? null,
            image_licence: photo?.licence ?? null,
        };
    }

    private dirCartPayload() {
        return {
            address_id: this.lockedAddress,
            restaurant_id: this.dirPlaceId,
            restaurant: this.dirPlaceId ? placeById(this.dirPlaceId)?.name ?? null : null,
            items: this.dirLines.map((l) => ({
                name: l.dishName,
                place: l.placeName,
                qty: l.qty,
                diet: l.diet,
                typical: l.typical,
                unit_price: null,
                line_total: null,
            })),
            coupon_applied: null,
            bill: null,
            total: null,
            pricing: 'unavailable',
            pricing_note: 'The directory publishes no dish prices, so this cart has no total. Say so; never estimate one.',
            source: SOURCE,
        };
    }

    call(tool: string, args: Record<string, unknown>): ToolResult {
        this.callIndex += 1;
        const n = this.callIndex;
        const priceNote = 'The directory publishes no dish prices, so no total can be quoted. A place does have a price for two where a source gave one.';

        switch (tool) {
            case 'get_addresses':
                return {
                    ok: true,
                    data: {
                        addresses: ADDRESSES,
                        locked_address_id: this.lockedAddress,
                        note: 'The address is the brain\'s. This source has no delivery boundary, so every place in the city is reachable from any of them.',
                        source: SOURCE,
                    },
                };

            case 'create_address':
            case 'delete_address':
                return { ok: false, error: 'Address changes are outside this agent. The brain owns the address.' };

            case 'food_search_restaurants': {
                const places = searchPlaces(args.query);
                const alternatives = places.length ? [] : searchPlaces('').slice(0, 6).map((p) => this.placePayload(p));
                return {
                    ok: true,
                    data: {
                        query: String(args.query ?? ''),
                        city: CITY,
                        restaurants: places.slice(0, 6).map((p) => this.placePayload(p)),
                        matched: places.length,
                        no_match: places.length === 0,
                        alternatives,
                        note: places.length
                            ? `Real places from the Nagpur directory. ${priceNote}`
                            : 'No place in the directory matches that. The alternatives are the places it does have.',
                        source: SOURCE,
                    },
                };
            }

            case 'food_search_menu': {
                const hits = searchDishes(args.query);
                const alternatives = hits.length
                    ? []
                    : searchDishes('')
                          .slice(0, 6)
                          .map((h) => this.dishPayload(h.place, h.dish));
                return {
                    ok: true,
                    data: {
                        query: String(args.query ?? ''),
                        city: CITY,
                        results: hits.slice(0, 8).map((h) => this.dishPayload(h.place, h.dish)),
                        result_count: hits.length,
                        no_match: hits.length === 0,
                        alternatives,
                        note: hits.length
                            ? `Dish names come from public sources. Ones marked "typical for this kitchen" are not that restaurant's published menu. ${priceNote}`
                            : 'Nothing in the directory matches that. The alternatives are what it does have.',
                        source: SOURCE,
                    },
                };
            }

            case 'food_get_restaurant_menu': {
                const place = placeById(String(args.restaurant_id ?? ''));
                if (!place) return { ok: false, error: `No place ${String(args.restaurant_id ?? '')} in the directory.` };
                const dishes = dishesForPlace(place.id);
                return {
                    ok: true,
                    data: {
                        ...this.placePayload(place),
                        dishes: dishes.map((d) => this.dishPayload(place, d)),
                        note: `This is not a menu. ${dishes.filter((d) => isTypical(d)).length} of ${dishes.length} dishes are typical for this kitchen rather than named in a source, and no dish has a price. ${priceNote}`,
                    },
                };
            }

            case 'food_update_food_cart': {
                const placeId = String(args.restaurant_id ?? '');
                const place = placeById(placeId);
                if (!place) return { ok: false, error: `No place ${placeId} in the directory.` };
                const incoming = Array.isArray(args.items) ? (args.items as any[]) : [];
                if (!incoming.length) return { ok: false, error: 'No items in the update.' };
                let cleared: string | null = null;
                if (this.dirPlaceId && this.dirPlaceId !== placeId && this.dirLines.length) {
                    cleared = placeById(this.dirPlaceId)?.name ?? this.dirPlaceId;
                    this.dirLines = [];
                    this.dirPlaceId = null;
                    this.cartClearedFrom = cleared;
                }
                const menu = dishesForPlace(placeId);
                const next = this.dirPlaceId === placeId ? [...this.dirLines] : [];
                for (const raw of incoming) {
                    const wanted = String(raw?.item_id ?? raw?.name ?? raw?.item ?? '');
                    const dish = menu.find((d) => `${place.id}::${d.name}` === wanted || d.name === wanted || d.name.toLowerCase() === wanted.toLowerCase());
                    if (!dish) return { ok: false, error: `"${wanted}" is not one of ${place.name}'s dishes in the directory.` };
                    const qty = Math.max(1, Math.min(20, Number(raw?.qty ?? 1)));
                    const existing = next.find((l) => l.dishName === dish.name);
                    if (existing) existing.qty += qty;
                    else next.push({ placeId: place.id, placeName: place.name, dishName: dish.name, qty, diet: dish.diet, typical: isTypical(dish) });
                }
                this.dirLines = next;
                this.dirPlaceId = placeId;
                this.lastUpdateAt = n;
                this.events.push({ tool, note: `cart set to ${next.length} dish(es) at ${place.name}${cleared ? `; the cart at ${cleared} was cleared` : ''}` });
                return {
                    ok: true,
                    data: {
                        ok: true,
                        cart_cleared: Boolean(cleared),
                        cleared_restaurant: cleared,
                        warning: cleared ? `Switching place cleared the cart that was at ${cleared}.` : undefined,
                        note: `Read the cart back before saying anything about it. ${priceNote}`,
                    },
                };
            }

            case 'food_get_food_cart': {
                this.lastReadAt = n;
                const payload = this.dirCartPayload();
                this.lastCartRead = null;
                return { ok: true, data: payload };
            }

            case 'food_flush_food_cart': {
                const had = this.dirLines.length;
                this.dirLines = [];
                this.dirPlaceId = null;
                this.events.push({ tool, note: `cart emptied, ${had} dish(es) removed` });
                return { ok: true, data: { ok: true, removed_lines: had } };
            }

            case 'food_fetch_food_coupons':
                return {
                    ok: true,
                    data: {
                        coupons: [],
                        item_total: null,
                        best_eligible: null,
                        no_match: true,
                        note: 'This source publishes no offers, and there is no item total to price them against.',
                        source: SOURCE,
                    },
                };

            case 'food_apply_food_coupon':
                return {
                    ok: true,
                    data: {
                        applied: false,
                        code: String(args.code ?? ''),
                        discount: 0,
                        message: 'No offers exist in this source. Nothing was applied.',
                        source: SOURCE,
                    },
                };

            case 'food_get_payment_options':
                return {
                    ok: true,
                    data: {
                        methods: [],
                        note: 'This source has no checkout. Paying happens in the restaurant or in a delivery app; this page cannot pay.',
                        source: SOURCE,
                    },
                };

            case 'food_place_food_order':
            case 'food_confirm_order':
                return { ok: false, error: 'The directory cannot place orders. It has no cart totals and no payment. Hand the choice to the person.' };

            case 'food_check_payment_status':
                return { ok: false, error: 'No payment exists here. The directory never takes one.' };

            case 'food_track_food_order':
                return { ok: false, error: 'Nothing to track: no order was placed from this source.' };

            case 'food_get_food_orders':
                return { ok: true, data: { orders: [], note: 'This source keeps no order history.', source: SOURCE } };

            case 'food_get_food_order_details':
                return { ok: false, error: 'No order history in this source.' };

            default:
                return { ok: false, error: `Unknown tool ${tool}.` };
        }
    }
}

export { _inr as inrDirectory };
