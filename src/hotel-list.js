// Where the hotels of some big chains are, from the open lists of All the Places (CC0): name, position and the hotel's own page.
// No prices. Built by tools/build-hotel-list.py; only chains whose list is complete enough and was collected within the site's rules are in it, the others are found on Google.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { distanceKm, plain, splitCountry } from './match.js';

const CITY_KM = 40; // 19 of 20 hotels Google lists for a city are nearer than this (London 37, Manchester 27, Dubai 21; New York 48)
let data = null;
const load = () => (data ||= JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('./hotel-list.json.gz.b64', import.meta.url), 'latin1'), 'base64')).toString()));
export const listDate = () => load().date;
export const hasList = (chain) => Object.hasOwn(load().chains, chain);

// "Manchester" or "Manchester, UK" -> centre and radius. Null when the lists do not know the place, or when it can be two places
// ("Birmingham"): then Google decides what is meant.
export function findPlace(location) {
    const known = (text) => (Object.hasOwn(load().places, text) ? load().places[text] : null);
    const { text, country } = splitCountry(location);
    const name = known(plain(location)) ? plain(location) : text;
    const all = known(name)?.filter((x) => name !== text || !country || x[0] === country) || [];
    const [a, b] = all;
    if (!a || a[3] < 3 || (b && b[3] * 3 > a[3])) return null;
    const center = [a[1], a[2]];
    // Other cities of some size around it: a hotel nearer to one of them is not a hotel of this place (Liverpool for Manchester, Ajman for Dubai),
    // unless the place is in its name (Travelodge London Romford)
    const others = Object.values(load().places).flat().filter((x) => { const km = distanceKm(center, [x[1], x[2]]); return x[3] >= 3 && km < 2 * CITY_KM && (km > 25 || (km > 15 && x[3] * 4 >= a[3])); }).map((x) => [x[1], x[2]]);
    return { center, radiusKm: CITY_KM, others, name };
}

// Hotels of a chain in the area, nearest first. Marriott's addresses there are marriott.com/CODE.
export function listedHotels(chain, { center, radiusKm, others = [], name: city = '' }) {
    if (!hasList(chain)) return [];
    const { base, hotels } = load().chains[chain];
    return hotels.map(([name, lat, lon, page, code]) => ({ name, geo: [lat, lon], website: base + page, chainCode: code || (chain === 'marriott' ? page : null), km: distanceKm(center, [lat, lon]) }))
        .filter((h) => h.km <= radiusKm && (!others.some((o) => distanceKm(o, h.geo) < h.km) || ` ${plain(h.name)} `.includes(` ${city} `))).sort((x, y) => x.km - y.km);
}
