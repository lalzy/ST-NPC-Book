// Identity trait values as they are stored. Age is a whole number of years (an ancient fairy: 99999); a value that
// is not one is not kept. Every other trait is text.

export function traitValue(key, value) {
    const s = String(value ?? '').trim();
    if (String(key ?? '').trim().toLowerCase() !== 'age') return s;
    const n = Number(s);
    return s !== '' && Number.isInteger(n) && n >= 0 ? String(n) : '';
}
