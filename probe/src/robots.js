// robots.txt rules for "User-agent: *" (RFC 9309: longest match wins, Allow wins a tie, * and $ supported).
export function robotsAllows(txt, url) {
    const u = new URL(url); const path = u.pathname + u.search;
    let agents = []; let inRules = false; const rules = [];
    for (const raw of String(txt || '').split(/\r?\n/)) {
        const m = raw.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/); if (!m) continue;
        const k = m[1].toLowerCase();
        if (k === 'user-agent') { if (inRules) { agents = []; inRules = false; } agents.push(m[2].toLowerCase()); }
        else if (k === 'allow' || k === 'disallow') { inRules = true; if (agents.includes('*') && m[2]) rules.push({ allow: k === 'allow', p: m[2] }); }
    }
    let best = null;
    for (const r of rules) {
        const re = new RegExp('^' + r.p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
        if (re.test(path) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.allow))) best = r;
    }
    return { allowed: !best || best.allow, rule: best ? `${best.allow ? 'Allow' : 'Disallow'}: ${best.p}` : null };
}
