// Pure retrieval and answer logic. Used by the worker, and by the page if the worker fails.
const STOP = new Set('a an and are as at be been by can could did do does for from get got had has have how i if in into is it its me my of on or our please so some tell than that the their them then there these they this those to us want was we were what when where which who why will with would you your about find show page any also just much many'.split(' '));

// Words visitors use -> words site owners write.
const GROUPS = [
  'install setup add integrate embed start quickstart',
  'price pricing cost free fee paid pay charge license mit',
  'contact email reach message touch',
  'app tool game utility',
  'project package library code repo repository source github',
  'privacy private data track store saved server',
  'hour open opening close closed time',
  'old past previous archive earlier',
  'configure config option setting customize customise theme style',
];

const stem = w => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : w);
const words = text => (String(text).toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []).map(stem);
export const tokenize = text => words(text).filter(w => !STOP.has(w));

const SYN = new Map();
for (const g of GROUPS) {
  const list = g.split(' ').map(stem);
  for (const w of list) SYN.set(w, list.filter(x => x !== w));
}

export function createIndex(docs) {
  const rows = docs.map(doc => {
    const tf = new Map();
    const add = (text, weight) => { for (const w of tokenize(text)) tf.set(w, (tf.get(w) || 0) + weight); };
    add(doc.heading, 4); add(doc.title, 2); add(doc.section, 1); add(doc.text, 1); add(doc.code, 1);
    return { doc, tf, len: [...tf.values()].reduce((a, b) => a + b, 0) };
  });
  const df = new Map();
  for (const r of rows) for (const w of r.tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  const avg = rows.reduce((n, r) => n + r.len, 0) / (rows.length || 1) || 1;
  return { rows, df, avg };
}

// True if a and b differ by one insert, delete, swap or substitution.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** Query words, each with its accepted alternatives (typo fix, synonyms). */
function expand(index, query) {
  return [...new Set(tokenize(query))].map(term => {
    let word = term;
    if (!index.df.has(term) && !SYN.has(term) && term.length > 4) {
      word = [...index.df.keys()].find(v => near(term, v)) || term;
    }
    return [[word, 1], ...(SYN.get(word) || []).map(s => [s, 0.45])];
  });
}

const idf = (index, w) => Math.log(1 + (index.rows.length - (index.df.get(w) || 0) + 0.5) / ((index.df.get(w) || 0) + 0.5));

export function keywordScores(index, query) {
  const terms = expand(index, query);
  const total = terms.reduce((n, alts) => n + idf(index, alts[0][0]), 0) || 1;
  return index.rows.map(r => {
    let score = 0, covered = 0;
    for (const alts of terms) {
      let best = 0;
      for (const [w, weight] of alts) {
        const f = r.tf.get(w);
        if (f) best = Math.max(best, weight * idf(index, w) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * r.len / index.avg)));
      }
      if (best) { score += best; covered += idf(index, alts[0][0]); }
    }
    return { score, coverage: covered / total };
  });
}

const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const named = (query, name) => name && ` ${words(query).join(' ')} `.includes(` ${words(name).join(' ')} `);

/** Hybrid search: reciprocal rank fusion of keyword and meaning rankings. */
export function search(index, query, { vectors, queryVector, minSimilarity = 0.35, limit = 2 } = {}) {
  const kw = keywordScores(index, query);
  const rows = index.rows.map((r, i) => ({ doc: r.doc, kw: kw[i], sim: queryVector && vectors?.[i] ? dot(queryVector, vectors[i]) : 0, score: 0 }));
  for (const key of [x => x.kw.score, x => x.sim]) {
    [...rows].sort((a, b) => key(b) - key(a)).forEach((x, rank) => { if (key(x) > 0) x.score += 1 / (10 + rank); });
  }
  for (const x of rows) {
    x.exact = named(query, x.doc.heading);
    if (x.exact) x.score += 0.2;
  }
  const seen = new Set();
  return rows.filter(x => x.exact || x.sim >= minSimilarity || x.kw.coverage >= 0.5)
    .sort((a, b) => b.score - a.score)
    .filter(({ doc }) => { const k = `${doc.url}|${doc.heading}`; return !seen.has(k) && seen.add(k); })
    .slice(0, limit).map(x => x.doc);
}

/* ---------- Conversation ---------- */

const INTENTS = {
  greeting: /^(hi+|hey+|hello+|yo|hiya|good (morning|afternoon|evening))( there)?$/,
  howAreYou: /^((hi|hey|hello) )?(how are (you|u)|how r u|hows it going|how do you do)( today| doing)?$/,
  thanks: /^(ok |great |cool |awesome )?(thanks|thank you|thx|cheers|ta)( so much| a lot)?$/,
  bye: /^(bye|goodbye|see you|see ya|cya)$/,
  human: /^(are|r) (you|u) (a |an )?(real |actual )?(human|person|bot|robot|ai)( or .*)?$|^is this (a )?(real person|bot|human)$/,
  identity: /^(who are (you|u)|whats your name|what are you)$/,
  capabilities: /^(what can (you|u) (do|help( me)?( with)?)|what can i ask( you)?|how (can|do) you help( me)?)$/,
  help: /^(help|help me|i need help|support|talk to (a )?(human|person))$/,
};

const clean = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const fill = (s, config) => String(s).replaceAll('{name}', config.name || 'the site helper');

/** Fixed answers first: your custom rules, then small talk. Returns null if neither applies. */
export function cannedReply(message, config) {
  const text = clean(message);
  for (const rule of config.responses || []) {
    if (rule.match.some(m => ` ${text} `.includes(` ${clean(m)} `))) {
      return { text: rule.text, links: rule.link ? [rule.link] : [] };
    }
  }
  for (const [name, re] of Object.entries(INTENTS)) {
    if (re.test(text) && config.messages[name]) {
      const links = (name === 'help' || name === 'human') && config.helpLink ? [config.helpLink] : [];
      return { text: fill(config.messages[name], config), links };
    }
  }
  return null;
}

const link = d => ({ label: d.heading || d.page || d.title, url: d.url });
const uniq = list => [...new Map(list.map(l => [l.label, l])).values()];
const pick = (list, seed) => list[seed.length % list.length];
const sentences = text => String(text || '').split(/\n|(?<=[.!?])\s+(?=["“(]?[\p{Lu}\p{N}])/u).map(s => s.trim()).filter(s => s.length > 15 && s.length < 320);
const join = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** "What is this site?" and "what apps do you have?" need a summary or a list, not one passage. */
function overviewReply(index, message, config) {
  const text = clean(message);
  const docs = index.rows.map(r => r.doc);
  if (/^(what is|whats|tell me about|explain|describe) (this|the) (site|website|page|place)( about)?$|^what (is this|do you (do|offer))$|^whats this( about)?$/.test(text)) {
    const home = docs.find(d => d.summary && /^(\.\/)?$|^https?:\/\/[^/]+\/$/.test(d.url)) || docs.find(d => d.summary) || docs[0];
    if (!home) return null;
    return { text: config.about || sentences(home.text).slice(0, 2).join(' ') || home.text, links: [link(home)], topic: '' };
  }
  const ask = text.match(/^(?:what|which|list|show( me)?|do you have)\b(?: are)?(?: the| your| all)*(?: kind of| sort of)? (.+?)(?: (?:do|can) (?:you|i) .*| (?:are )?(?:there|here|available)| do you have)?$/);
  if (!ask) return null;
  const wanted = tokenize(ask[2]);
  if (!wanted.length || wanted.length > 3) return null;
  const hit = w => wanted.some(t => t === w || SYN.get(t)?.includes(w));
  const sections = [...new Set(docs.map(d => d.section).filter(Boolean))];
  const section = sections.map(s => ({ s, n: tokenize(s).filter(hit).length + (tokenize(s).some(w => wanted.includes(w)) ? 1 : 0) }))
    .filter(x => x.n).sort((a, b) => b.n - a.n)[0]?.s;
  if (!section) return null;
  const items = uniq(docs.filter(d => d.section === section && d.heading).map(link));
  if (items.length < 2) return null;
  return { text: `Under ${section} there’s ${join(items.slice(0, 8).map(i => i.label))}. Want to hear about one?`, links: items.slice(0, 4), suggestions: items.slice(0, 3).map(i => `What is ${i.label}?`), topic: '' };
}

/** Resolve "it" / "that one" / "and the price?" using the last topic. */
export function withContext(index, message, context = {}) {
  if (!context.topic) return message;
  const refers = /\b(it|its|that|this one|that one|them|they)\b|^(and|what about|how about)\b/i.test(message);
  const namesSomething = index.rows.some(r => named(message, r.doc.heading));
  return !namesSomething && (refers || tokenize(message).length < 2) ? `${message} ${context.topic}` : message;
}

/** Best sentences from the top passages. `similarity` adds meaning scores when the model is ready. */
export function compose(index, query, docs, similarity) {
  const terms = expand(index, query);
  const [top] = docs;
  const pool = docs.filter(d => d.url.split('#')[0] === top.url.split('#')[0])
    .flatMap((d, rank) => sentences(d.text).map((s, i) => ({ s, i: rank * 100 + i, d })));
  if (!pool.length) return '';
  const definition = /^(what|who)( is|s| are)\b|^(tell me about|explain|describe)\b/.test(clean(query));
  const sims = similarity?.(pool.map(p => p.s));
  pool.forEach((p, n) => {
    const set = new Set(tokenize(p.s));
    p.score = terms.reduce((sum, alts) => sum + Math.max(0, ...alts.map(([w, k]) => (set.has(w) ? k * idf(index, w) : 0))), 0)
      + (sims ? sims[n] * 4 : 0) + (p.i === 0 ? (definition ? 3 : 0.8) : 0) - p.i * 0.01;
  });
  const chosen = definition ? pool.slice(0, 2) : [...pool].sort((a, b) => b.score - a.score).slice(0, 2).sort((a, b) => a.i - b.i);
  return [...new Set(chosen.map(p => (/[.!?:…]$/.test(p.s) ? p.s : `${p.s}.`)))].join(' ');
}

export function resultReply(docs, config, { index, query = '', similarity } = {}) {
  if (!docs.length) {
    return { text: config.messages.unknown, links: config.helpLink ? [config.helpLink] : [], unknown: true };
  }
  const [top] = docs;
  let answer = index ? compose(index, query, docs, similarity) : '';
  const howTo = /\b(how|install|setup|command)\b/i.test(query);
  const code = howTo ? docs.find(d => d.code)?.code : undefined;
  if (code && !answer) answer = 'Here’s the command.';
  const opener = answer ? pick(config.messages.openers || [''], query) : '';
  const name = top.heading;
  return {
    text: answer ? `${opener}${opener ? ' ' : ''}${answer}` : config.messages.found,
    code,
    links: uniq(docs.map(link)).slice(0, 2),
    topic: name || '',
    suggestions: name && !/how/i.test(query) ? [`How does ${name} work?`] : [],
    passages: docs.map(d => `${d.heading || d.page}: ${d.text}`),
  };
}

/** The whole pipeline: fixed rules, overviews and lists, then retrieval. */
export async function respond(index, message, config, context = {}, { vectors, embed } = {}) {
  const fixed = cannedReply(message, config) || overviewReply(index, message, config);
  if (fixed) return fixed;
  const query = withContext(index, message, context);
  const [queryVector] = vectors ? await embed([query]) : [];
  const docs = search(index, query, { vectors, queryVector, minSimilarity: config.model?.minSimilarity, limit: 3 });
  let similarity;
  if (queryVector && docs.length) {
    const all = docs.flatMap(d => sentences(d.text));
    const vecs = all.length ? await embed(all) : [];
    const map = new Map(all.map((s, i) => [s, dot(queryVector, vecs[i])]));
    similarity = list => list.map(s => map.get(s) || 0);
  }
  return resultReply(docs, config, { index, query, similarity });
}

/** Rejects generated text that uses words or numbers the passages don't contain. */
export function grounded(answer, passages) {
  const source = new Set(tokenize(passages.join(' ')));
  const used = tokenize(answer);
  return used.length > 0 && used.filter(w => source.has(w)).length / used.length >= 0.8
    && used.filter(w => /\d/.test(w)).every(w => source.has(w));
}
