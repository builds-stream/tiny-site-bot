// Dedicated module worker: holds the index and the optional model, off the main thread.
import { createIndex, search, cannedReply, resultReply } from './engine.js';
import { extract } from './extract.js';

let config, index, vectors, embed, generate;

async function crawl(root) {
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(5000) }); return r.ok ? r.text() : ''; };
  const sitemap = await get(new URL('sitemap.xml', root)).catch(() => '');
  const queue = [...sitemap.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map(m => new URL(new URL(m[1]).pathname, root).href);
  if (!queue.length) queue.push(root);
  const seen = new Set(), docs = [];
  while (queue.length && seen.size < config.maxPages) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const html = await get(url).catch(() => '');
    docs.push(...extract(html, url));
    for (const [, href] of html.matchAll(/<a\b[^>]*\shref=["']([^"'#?]+)/gi)) {
      const next = new URL(href, url);
      if (next.href.startsWith(root) && /(\/|\.html?|\/[^./]+)$/.test(next.pathname)) queue.push(next.href);
    }
  }
  return docs;
}

async function loadIndex() {
  const res = await fetch(config.indexUrl).catch(() => null);
  const docs = res?.ok ? (await res.json()).docs : await crawl(config.siteRoot);
  index = createIndex(docs);
}

async function loadModel() {
  const { pipeline } = await import(config.model.library);
  const progress_callback = p => {
    if (p.status === 'progress_total') postMessage({ type: 'progress', value: Math.round(p.progress) });
  };
  const extractor = await pipeline('feature-extraction', config.model.name, { dtype: config.model.dtype, progress_callback });
  embed = async texts => (await extractor(texts, { pooling: 'mean', normalize: true })).tolist();

  const out = [];
  const rows = index.rows.slice(0, config.model.maxChunks);
  for (let i = 0; i < rows.length; i += 8) {
    out.push(...await embed(rows.slice(i, i + 8).map(r => `${r.doc.title}. ${r.doc.text}`)));
    await new Promise(r => setTimeout(r)); // let chat messages through
  }
  vectors = out;

  if (config.llm.enabled) {
    const llm = await pipeline('text-generation', config.llm.name, { dtype: config.llm.dtype });
    generate = async (question, doc) => {
      const messages = [
        { role: 'system', content: `Answer in one short sentence using only this text. If unsure, say "See the page below."\n${doc.text}` },
        { role: 'user', content: question },
      ];
      const res = await llm(messages, { max_new_tokens: 40, do_sample: false });
      return res[0].generated_text.at(-1).content.trim();
    };
  }
  postMessage({ type: 'model-ready' });
}

async function answer(message) {
  const canned = cannedReply(message, config);
  if (canned) return canned;
  const [queryVector] = vectors ? await embed([message]) : [];
  const docs = search(index, message, { vectors, queryVector, minSimilarity: config.model.minSimilarity });
  const reply = resultReply(docs, config);
  if (generate && docs.length) reply.text = (await generate(message, docs[0])) || reply.text;
  return reply;
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      config = data.config;
      await loadIndex();
      postMessage({ type: 'ready', docs: index.rows.map(r => r.doc) });
      if (data.useModel) loadModel().catch(e => postMessage({ type: 'model-error', error: String(e) }));
    } else if (data.type === 'ask') {
      postMessage({ type: 'reply', id: data.id, reply: await answer(data.message) });
    }
  } catch (error) {
    postMessage({ type: 'error', id: data.id, error: String(error) });
  }
};
