#!/usr/bin/env node
import { readdir, readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract } from '../src/extract.js';
import { crawl } from '../src/crawl.js';

const [command, dir, ...flags] = process.argv.slice(2);
if (command !== 'build' || !dir) {
  console.error('Usage: tiny-site-bot build <site-folder> [--exclude=drafts,admin] [--also=https://docs.example.com,https://apps.example.com]');
  process.exit(1);
}
const exclude = flags.find(f => f.startsWith('--exclude='))?.slice(10).split(',').filter(Boolean) || [];
const skip = new Set(['node_modules', 'tiny-site-bot', '404.html']);

async function* pages(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || skip.has(entry.name)) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* pages(path);
    else if (/\.html?$/i.test(entry.name)) yield path;
  }
}

await stat(dir);
const docs = [];
let count = 0;
for await (const file of pages(dir)) {
  const path = relative(dir, file).split(sep).join('/');
  if (exclude.some(x => path === x || path.startsWith(x + '/'))) continue;
  const url = path.replace(/(^|\/)index\.html?$/, '$1') || './';
  const found = extract(await readFile(file, 'utf8'), url === './' ? '' : url);
  if (found.length) count++;
  docs.push(...found);
}

// Pull in subdomains or other sites you own. Their links stay absolute.
const also = flags.find(f => f.startsWith('--also='))?.slice(7).split(',').filter(Boolean) || [];
for (const site of also) {
  const found = await crawl(site, { maxPages: 60, absolute: true });
  console.log(found.length ? `Crawled ${site} (${found.length} chunks)` : `Warning: nothing indexed from ${site}`);
  docs.push(...found);
}

const out = join(dir, 'tiny-site-bot');
const src = fileURLToPath(new URL('../src/', import.meta.url));
await mkdir(out, { recursive: true });
for (const file of await readdir(src)) {
  if (file !== 'sw.js') await copyFile(join(src, file), join(out, file));
}
await copyFile(join(src, 'sw.js'), join(dir, 'tsb-sw.js'));
await writeFile(join(out, 'rag.json'), JSON.stringify({ docs }));
console.log(`Indexed ${count} pages (${docs.length} chunks) into ${out}`);
console.log('\n★ Enjoying tiny-site-bot? A star helps others find it: https://github.com/builds-stream/tiny-site-bot');
