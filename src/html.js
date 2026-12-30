// Page text as a list of words and figures, in page order
export const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&middot;/g, '·').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));

export const visible = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
export function htmlToTokens(html) {
    return decode(visible(html).replace(/<[^>]+>/g, '|')).split('|').map((x) => x.trim()).filter(Boolean);
}
// A short text cut out of a page keeps the whole page in memory (about 6 MB for Google's). What is kept per hotel must be a real copy.
export const ownCopy = (x) => structuredClone(x);
