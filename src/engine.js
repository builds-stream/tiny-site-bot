// Pure search + reply logic. Used by the worker, and by the page if the worker fails.
const STOP = new Set('a an and are as at be by can do does for from get go have how i in is it me my of on or our page please show tell that the there this to us want we what when where which who with you your find about'.split(' '));

export function tokenize(text) {
  return (String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(w => !STOP.has(w))
    .map(w => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : w));
}

export function createIndex(docs) {
  const rows = docs.map(doc => {
    const tf = new Map();
    const title = tokenize(doc.title);
    const words = [...tokenize(doc.text), ...title, ...title, ...title];
    for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
    return { doc, tf, len: words.length };
  });
  const df = new Map();
  for (const r of rows) for (const w of r.tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  const avg = rows.reduce((n, r) => n + r.len, 0) / (rows.length || 1);
  return { rows, df, avg };
}

/** BM25 score per row, plus the share of query words each row contains. */
export function keywordScores(index, query) {
  const terms = [...new Set(tokenize(query))];
  return index.rows.map(r => {
    let score = 0, hits = 0;
    for (const t of terms) {
      const f = r.tf.get(t);
      if (!f) continue;
      hits++;
      const n = index.df.get(t);
      const idf = Math.log(1 + (index.rows.length - n + 0.5) / (n + 0.5));
      score += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * r.len / index.avg));
    }
    return { score, coverage: terms.length ? hits / terms.length : 0 };
  });
}

const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);

export function search(index, query, { vectors, queryVector, minSimilarity = 0.35, limit = 2 } = {}) {
  const kw = keywordScores(index, query);
  const max = Math.max(1e-9, ...kw.map(k => k.score));
  const ranked = index.rows.map((r, i) => {
    const sim = queryVector && vectors?.[i] ? dot(queryVector, vectors[i]) : 0;
    const match = sim >= minSimilarity || kw[i].coverage >= 0.5;
    return { doc: r.doc, match, score: sim + 0.5 * kw[i].score / max };
  }).filter(x => x.match).sort((a, b) => b.score - a.score);

  const seen = new Set(), out = [];
  for (const { doc } of ranked) {
    const page = doc.url.split('#')[0];
    if (seen.has(page)) continue;
    seen.add(page);
    out.push(doc);
    if (out.length === limit) break;
  }
  return out;
}

const INTENTS = {
  greeting: /^(hi+|hey+|hello+|yo|hiya|good (morning|afternoon|evening))( there)?$/,
  howAreYou: /^((hi|hey|hello) )?(how are (you|u)|how r u|hows it going|how do you do)( today| doing)?$/,
  thanks: /^(ok )?(thanks|thank you|thx|cheers|ta)( so much| a lot)?$/,
  bye: /^(bye|goodbye|see you|see ya|cya)$/,
  help: /^(help|help me|i need help|support|contact|talk to (a )?(human|person))$/,
};

const clean = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Fixed answers first: your custom rules, then small talk. Returns null if neither applies. */
export function cannedReply(message, config) {
  const text = clean(message);
  for (const rule of config.responses || []) {
    if (rule.match.some(m => ` ${text} `.includes(` ${clean(m)} `))) {
      return { text: rule.text, links: rule.link ? [rule.link] : [] };
    }
  }
  for (const [name, re] of Object.entries(INTENTS)) {
    if (re.test(text)) {
      const links = name === 'help' && config.helpLink ? [config.helpLink] : [];
      return { text: config.messages[name], links };
    }
  }
  return null;
}

export function resultReply(docs, config) {
  if (!docs.length) {
    return { text: config.messages.unknown, links: config.helpLink ? [config.helpLink] : [], unknown: true };
  }
  return { text: config.messages.found, links: docs.map(d => ({ label: d.title, url: d.url })) };
}
