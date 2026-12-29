// HTML -> structured search chunks. No DOM needed, so it runs in Node and in a worker.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…', copy: '©' };
const decode = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
const strip = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();
const meta = (html, name) => decode(html.match(new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=(["'])([\\s\\S]*?)\\1`, 'i'))?.[2] || '');

// Keep one line per block so sentences never run into each other.
const lines = s => s
  .replace(/\s+/g, ' ')
  .replace(/<\/t[dh]>\s*(?=<t[dh])/gi, ' — ')
  .replace(/<\/?(p|div|li|ul|ol|tr|table|section|article|h[1-6]|br|dt|dd|blockquote)\b[^>]*>/gi, '\n')
  .split('\n').map(strip).filter(l => /[\p{L}\p{N}]{2}/u.test(l));

export function extract(html, url, size = 700) {
  if (/<meta[^>]+(content=["'][^"']*noindex|name=["']tsb["'][^>]+ignore)/i.test(html)) return [];
  const page = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || url || 'Home';
  const description = meta(html, 'description');
  let body = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg|nav|footer|head|button|form)\b[\s\S]*?<\/\1>/gi, ' ');
  body = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || body;

  const chunks = [];
  if (description) chunks.push({ url, title: page, page, heading: '', level: 0, section: '', text: description, summary: true });
  let section = '';
  // h1-h4, so cards in a grid become their own entries under their section.
  for (const part of body.split(/(?=<h[1-4]\b)/i)) {
    const head = part.match(/^<h([1-4])\b([^>]*)>([\s\S]*?)<\/h\1>/i);
    const level = head ? +head[1] : 0;
    const heading = head ? strip(head[3]) : '';
    const id = head?.[2].match(/\sid=["']([^"']+)["']/)?.[1];
    const parent = level > 2 ? section : '';
    if (level && level <= 2) section = heading;
    let rest = head ? part.slice(head[0].length) : part;
    const code = [...rest.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)].map(m => decode(m[1].replace(/<[^>]+>/g, '')).trim())[0];
    rest = rest.replace(/<pre\b[\s\S]*?<\/pre>/gi, ' ');

    const base = { url: id ? `${url}#${id}` : url, title: heading && !page.includes(heading) ? `${heading} – ${page}` : page, page, heading, level, section: parent };
    let text = '', first = true;
    const push = () => {
      if (!text && !(first && (heading || code))) return;
      chunks.push({ ...base, text, ...(first && code && { code: code.slice(0, 400) }) });
      text = '';
      first = false;
    };
    for (const line of lines(rest)) {
      if (text && text.length + line.length > size) push();
      text += (text ? '\n' : '') + line;
    }
    push();
  }
  return chunks;
}
