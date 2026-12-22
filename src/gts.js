// Builds Google Hotels `ts` state param (protobuf, base64url) for check-in/check-out, adults, currency.
const varint = (n) => { const o = []; do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; o.push(b); } while (n); return o; };
const fv = (f, v) => [...varint((f << 3) | 0), ...varint(v)];
const fl = (f, bytes) => [...varint((f << 3) | 2), ...varint(bytes.length), ...bytes];
const date = (iso) => { const [y, m, d] = iso.split('-').map(Number); return [...fv(1, y), ...fv(2, m), ...fv(3, d)]; };

export function buildTs({ checkIn, checkOut, adults = 2, currency = 'USD' }) {
    const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 864e5);
    const guests = []; for (let i = 0; i < adults; i++) guests.push(...fl(1, fv(1, 3)));
    const bytes = [
        ...fv(1, 1),
        ...fl(2, [...guests, ...fv(2, 0)]),
        ...fl(3, [...fl(1, fl(3, [])), ...fl(2, [...fl(2, [...fl(1, date(checkIn)), ...fl(2, date(checkOut)), ...fv(3, nights)]), ...fl(6, fv(2, 0))])]),
        ...fl(5, [...fl(1, fl(7, [...Buffer.from(currency)])), ...fl(3, [])]),
    ];
    return Buffer.from(bytes).toString('base64url');
}
