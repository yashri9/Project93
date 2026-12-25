// The Nagpur directory: real places and real dish names from public sources, with no prices.
//
// What is in the file: 59 places (name, area, cuisine, a price for two on 34 of them, a venue
// photo on 25), and 741 dishes that carry only a name, a diet, and whether the dish was named
// in a source or is typical for that kitchen. There is not one dish price in it, and there is
// no menu. So everything here is a lookup, and anything the source does not say stays null.
//
// Two rules this module exists to keep:
//   - a null price is never filled in later; nothing downstream may invent one.
//   - "typical for this kitchen" is never presented as that restaurant's menu.

import data from './nagpur-directory.json';

export type DirectoryPlace = {
    id: string;
    name: string;
    area: string;
    foodType: string;
    priceForTwo: number | null;
    description: string;
    venuePhotoUrl: string | null;
    photoCredit: string | null;
    sourceUrls: string[];
};

export type DirectoryDish = {
    name: string;
    placeId: string;
    placeName: string;
    diet: 'veg' | 'non-veg' | string;
    provenance: 'named in a source' | 'typical for this kitchen' | string;
    imageUrl: string | null;
    photoAttribution: string | null;
    photoLicence: string | null;
};

export const CITY: string = data.city;
export const GENERATED_AT: string = data.generatedAt;
export const PLACES: DirectoryPlace[] = data.places as DirectoryPlace[];
export const DISHES: DirectoryDish[] = data.dishes as DirectoryDish[];

const byPlace = new Map<string, DirectoryDish[]>();
for (const dish of DISHES) {
    const list = byPlace.get(dish.placeId) ?? [];
    list.push(dish);
    byPlace.set(dish.placeId, list);
}

export const placeById = (id: string): DirectoryPlace | undefined => PLACES.find((p) => p.id === id);
export const dishesForPlace = (id: string): DirectoryDish[] => byPlace.get(id) ?? [];
export const isTypical = (dish: DirectoryDish | undefined): boolean => dish?.provenance === 'typical for this kitchen';

// The label a person sees. A typical dish always says so; a named dish does not need to.
export function dishLabel(dish: DirectoryDish): string {
    return isTypical(dish) ? `${dish.name} (typical for this kitchen)` : dish.name;
}

export function dishPhoto(placeName: string, dishName: string): { imageUrl: string; attribution: string; licence: string | null } | null {
    const dish = DISHES.find((d) => d.placeName === placeName && d.name === dishName);
    if (!dish || !dish.imageUrl || !dish.photoAttribution) return null;
    return { imageUrl: dish.imageUrl, attribution: dish.photoAttribution, licence: dish.photoLicence };
}

// A photo of the dish is not a photo of the kitchen: only a place's own venuePhotoUrl is that.
export function venuePhoto(placeId: string): { imageUrl: string; credit: string | null } | null {
    const place = placeById(placeId);
    if (!place || !place.venuePhotoUrl) return null;
    return { imageUrl: place.venuePhotoUrl, credit: place.photoCredit };
}

const STOP = new Set(['food', 'something', 'anything', 'order', 'eat', 'near', 'me', 'a', 'an', 'the', 'for', 'please', 'i', 'want', 'some', 'get', 'deliver', 'to', 'my', 'from', 'in', 'at', 'of']);
const VEG = ['veg', 'vegetarian', 'veggie', 'pure'];

export function queryWords(query: unknown): string[] {
    return String(query ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP.has(w));
}

export const wantsVeg = (words: string[]) => words.some((w) => VEG.some((v) => w === v || w.startsWith(v)));
export const dishWords = (words: string[]) => words.filter((w) => !VEG.some((v) => w === v || w.startsWith(v)));

export function matchesAll(words: string[], text: string): boolean {
    if (!words.length) return true;
    const hay = String(text).toLowerCase();
    return words.every((w) => hay.includes(w) || (w.endsWith('s') && hay.includes(w.slice(0, -1))));
}

export function searchPlaces(query: unknown): DirectoryPlace[] {
    const words = queryWords(query);
    const veg = wantsVeg(words);
    const rest = dishWords(words);
    return PLACES.filter((place) => {
        const hit = matchesAll(rest, place.name) || matchesAll(rest, place.area) || matchesAll(rest, place.foodType);
        if (!hit) return false;
        if (!veg) return true;
        const dishes = dishesForPlace(place.id);
        return dishes.length > 0 && dishes.every((d) => d.diet === 'veg');
    });
}

export type DishHit = { place: DirectoryPlace; dish: DirectoryDish };

export function searchDishes(query: unknown): DishHit[] {
    const words = queryWords(query);
    const veg = wantsVeg(words);
    const rest = dishWords(words);
    const hits: DishHit[] = [];
    for (const place of PLACES) {
        for (const dish of dishesForPlace(place.id)) {
            if (veg && dish.diet !== 'veg') continue;
            const hit = matchesAll(rest, dish.name) || matchesAll(rest, place.name) || matchesAll(rest, place.foodType) || matchesAll(rest, place.area);
            if (hit) hits.push({ place, dish });
        }
    }
    // A dish named in a source first, then the typical ones, then cheapest price for two.
    return hits.sort((a, b) => {
        const named = Number(isTypical(a.dish)) - Number(isTypical(b.dish));
        if (named !== 0) return named;
        return (a.place.priceForTwo ?? 99999) - (b.place.priceForTwo ?? 99999);
    });
}

export const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`;
