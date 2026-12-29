// Dedicated module worker: holds the index and the optional models, off the main thread.
import { createIndex, respond, grounded } from './engine.js';
import { crawl } from './crawl.js';

let config, index, vectors, embed, generate;

async function loadIndex() {
  const res = await fetch(config.indexUrl).catch(() => null);
  const docs = res?.ok ? (await res.json()).docs : await crawl(config.siteRoot, { maxPages: config.maxPages });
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
    out.push(...await embed(rows.slice(i, i + 8).map(r => `${r.doc.title}. ${r.doc.section}. ${r.doc.text}`)));
    await new Promise(r => setTimeout(r)); // let chat messages through
  }
  vectors = out;

  if (config.llm.enabled) {
    const llm = await pipeline('text-generation', config.llm.name, { dtype: config.llm.dtype });
    generate = async (question, passages) => {
      const messages = [
        { role: 'system', content: `You are a friendly website helper. Reply in at most two sentences using only these facts.\n${passages.join('\n').slice(0, 1800)}` },
        { role: 'user', content: question },
      ];
      const res = await llm(messages, { max_new_tokens: 80, do_sample: false, repetition_penalty: 1.1 });
      return res[0].generated_text.at(-1).content.trim();
    };
  }
  postMessage({ type: 'model-ready' });
}

async function answer(message, context) {
  const reply = await respond(index, message, config, context, { vectors, embed });
  if (generate && reply.passages) {
    const text = await generate(message, reply.passages).catch(() => '');
    // Small models can invent things, so keep the quoted answer unless this one checks out.
    if (text && grounded(text, reply.passages)) reply.text = text;
  }
  delete reply.passages;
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
      postMessage({ type: 'reply', id: data.id, reply: await answer(data.message, data.context) });
    }
  } catch (error) {
    postMessage({ type: 'error', id: data.id, error: String(error) });
  }
};
