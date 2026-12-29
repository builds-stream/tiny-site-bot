// Same-site crawler, shared by the build command and the worker's no-index fallback.
import { extract } from './extract.js';

export async function crawl(root, { maxPages = 30, absolute = false } = {}) {
  const get = async u => {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      return r.ok ? { text: await r.text(), url: r.url || String(u) } : null;
    } catch { return null; }
  };
  // Follow redirects first, so builds.stream -> www.builds.stream still counts as the same site.
  const home = await get(root);
  const base = new URL('./', home?.url || root);
  const sitemap = (await get(new URL('sitemap.xml', base)))?.text || '';
  const queue = [base.href, ...[...sitemap.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)]
    .map(m => new URL(new URL(m[1], base).pathname, base).href)];
  const seen = new Set(), docs = [];
  while (queue.length && seen.size < maxPages) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const page = url === base.href && home ? home : await get(url);
    if (!page) continue;
    docs.push(...extract(page.text, absolute ? url : url.slice(base.href.length)));
    for (const [, href] of page.text.matchAll(/<a\b[^>]*\shref=["']([^"'#?]+)/gi)) {
      const next = new URL(href, page.url);
      if (next.href.startsWith(base.href) && /(\/|\.html?|\/[^./]+)$/.test(next.pathname)) queue.push(next.href);
    }
  }
  return docs;
}
