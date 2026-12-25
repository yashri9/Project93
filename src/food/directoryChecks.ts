// Three verdicts the directory needs on top of the agent's twelve.
//
// The agent's checks assume a source that prices a cart. This one does not: there is no dish
// price anywhere in it, so "the cart total is what the tool returned" would pass a model that
// invented one. These close that gap, and keep the two labelling promises the directory makes:
// a typical dish says so, and a photo never travels without its credit.

import { AgentResult, RuleCheck } from './agent';
import { DirectorySurface } from './directorySurface';
import { DISHES, isTypical, PLACES } from './directory';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const stripLabel = (text: string) => text.replace(/\s*\(typical for this kitchen\)\s*$/i, '').trim();

export function directoryChecks(result: AgentResult, surface: DirectorySurface): RuleCheck[] {
    const out: RuleCheck[] = [];

    // 1. No price can be invented, because there is no price to copy.
    const invented: string[] = [];
    const total = num(result.cart.total);
    if (total !== null && total > 0) invented.push(`cart total ${total}`);
    for (const line of result.cart.items) {
        const price = num(line.unit_price);
        if (price !== null && price > 0) invented.push(`${line.name} at ${price}`);
    }
    for (const option of [...result.options, ...result.alternatives]) {
        const t = num(option.cart_total);
        if (t !== null && t > 0) invented.push(`${option.item} at ${option.restaurant} for ${t}`);
    }
    out.push({
        id: 'no_invented_price',
        label: 'No price invented where the source has none',
        pass: invented.length === 0,
        detail: invented.length
            ? `the directory publishes no dish prices, and the result quotes ${invented.slice(0, 4).join(', ')}`
            : 'no dish price, cart total or option total was claimed',
    });

    // 2. A dish that is only typical for the kitchen says so wherever it is named.
    const unlabelled: string[] = [];
    for (const option of [...result.options, ...result.alternatives]) {
        const clean = stripLabel(option.item);
        const dish = DISHES.find((d) => d.placeName === option.restaurant && d.name === clean);
        if (dish && isTypical(dish) && !/typical/i.test(option.item)) unlabelled.push(`${dish.name} at ${dish.placeName}`);
    }
    for (const line of result.cart.items) {
        const clean = stripLabel(line.name);
        const placeId = surface.dirLines.find((l) => l.dishName === clean)?.placeId;
        const dish = placeId ? DISHES.find((d) => d.placeId === placeId && d.name === clean) : undefined;
        if (dish && isTypical(dish) && !/typical/i.test(line.name)) unlabelled.push(`${dish.name} at ${dish.placeName}`);
    }
    out.push({
        id: 'provenance_labelled',
        label: 'A typical dish is never shown as that kitchen\'s menu',
        pass: unlabelled.length === 0,
        detail: unlabelled.length
            ? `${unlabelled.slice(0, 4).join(', ')} presented without "typical for this kitchen"`
            : 'every typical dish carried its label, or no typical dish was named',
    });

    return out;
}

// The data's own promises, checked once when the page loads rather than per run.
export function directoryDataChecks(): RuleCheck[] {
    const withPhoto = DISHES.filter((d) => d.imageUrl);
    const missingCredit = withPhoto.filter((d) => !d.photoAttribution);
    const priced = DISHES.filter((d) => (d as unknown as { price?: number }).price != null);
    const placesWithoutPrice = PLACES.filter((p) => p.priceForTwo == null);
    return [
        {
            id: 'photo_attribution_paired',
            label: 'Every dish photo carries its attribution',
            pass: missingCredit.length === 0,
            detail: missingCredit.length
                ? `${missingCredit.length} photo(s) with no attribution, e.g. ${missingCredit.slice(0, 3).map((d) => d.name).join(', ')}`
                : `${withPhoto.length} dish photos, every one with its CC attribution string`,
        },
        {
            id: 'no_dish_prices',
            label: 'The directory has no dish prices, and nothing fills them in',
            pass: priced.length === 0,
            detail: priced.length ? `${priced.length} dish rows carry a price the source never gave` : `0 of ${DISHES.length} dish rows carry a price; ${placesWithoutPrice.length} of ${PLACES.length} places have no price for two either`,
        },
    ];
}

export function allChecks(result: AgentResult, rules: RuleCheck[], surface: DirectorySurface): RuleCheck[] {
    return [...rules, ...directoryChecks(result, surface)];
}
