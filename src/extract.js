// HTML -> search chunks. No DOM needed, so it runs in Node and in a worker.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = s => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, e) => ENTITIES[e]);
const strip = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function extract(html, url, size = 600) {
  if (/<meta[^>]+(content=["'][^"']*noindex|name=["']tsb["'][^>]+ignore)/i.test(html)) return [];
  const pageTitle = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || url || 'Home';
  const description = html.match(/<meta[^>]+name=["']description["'][^>]+content="([^"]*)"/i)?.[1] || '';
  let body = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg|nav|footer|head)\b[\s\S]*?<\/\1>/gi, ' ');
  body = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || body;

  const chunks = [];
  // Split before each h1-h3 so links can point at the right section.
  for (const part of body.split(/(?=<h[1-3]\b)/i)) {
    const head = part.match(/^<h[1-3]\b([^>]*)>([\s\S]*?)<\/h[1-3]>/i);
    const id = head?.[1].match(/\sid=["']([^"']+)["']/)?.[1];
    const heading = head ? strip(head[2]) : '';
    const text = strip(part);
    if (!text) continue;
    const title = heading && !pageTitle.includes(heading) ? `${heading} – ${pageTitle}` : pageTitle;
    for (let i = 0; i < text.length; i += size) {
      chunks.push({ url: id ? `${url}#${id}` : url, title, text: text.slice(i, i + size) });
    }
  }
  if (description) chunks.push({ url, title: pageTitle, text: decode(description) });
  return chunks;
}
