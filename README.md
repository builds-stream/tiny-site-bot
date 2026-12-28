# tiny-site-bot

A small helper bot for static websites. It says hi, points visitors to the right page, and admits when it doesn't know. No server, no API key.

## Quick start

```sh
npm install --save-dev @builds-stream/tiny-site-bot
npx tiny-site-bot build ./public      # your site's final HTML folder
```

Add to your pages (use a path that reaches `tiny-site-bot/` from each page, such as `/tiny-site-bot/…`):

```html
<script type="module">
  import { createBot } from '/tiny-site-bot/tiny-site-bot.js';
  createBot({ name: 'Pip', helpLink: { label: 'Contact us', url: 'contact.html' } });
</script>
```

Run `build` after every site build, then deploy. Serve over HTTPS or localhost (not `file://`).

## How it works

1. `build` reads your HTML and writes `tiny-site-bot/rag.json`: page text split by headings.
2. Nothing loads until the visitor opens the chat and accepts the terms.
3. A **web worker** loads the index. Keyword search (BM25) works straight away.
4. A small embedding model (`all-MiniLM-L6-v2`, about 25 MB with the first download) then loads in the background to match meaning, not just words.
5. A **service worker** (`tsb-sw.js`) caches the bot's files and library for faster return visits.

The model runs in a web worker, not the service worker: browsers stop idle service workers and block the dynamic imports the model library needs.

It returns fixed replies and links. It does not write answers unless you turn on the experimental LLM.

## Options

| Option | Default | What it does |
|---|---|---|
| `name`, `placeholder` | `Site helper` | Bot name and input hint |
| `launcher` | `?` | Button text or emoji |
| `buttonShape` | `circle` | `circle`, `rounded`, `square`, `pill` |
| `position` | `right` | `right` or `left` |
| `chatStyle` | `bubbles` | `bubbles` or `minimal` |
| `colorScheme` | `auto` | `auto`, `light`, `dark` |
| `theme` | `{}` | `accent`, `accentText`, `bg`, `text`, `soft`, `line`, `radius`, `font` |
| `css` | `''` | Extra CSS for the widget |
| `terms` | built in | `{ version, text, button, url }`. Change `version` to ask again |
| `messages` | built in | `welcome`, `greeting`, `howAreYou`, `thanks`, `bye`, `help`, `found`, `unknown`, `loading`, `slow`, `failed` |
| `responses` | `[]` | `[{ match: ['refund'], text: '…', link: { label, url } }]`, checked first |
| `helpLink` | `null` | Shown when the bot is unsure |
| `model` | on | `{ enabled, name, dtype, library, minSimilarity, maxChunks }` |
| `llm` | off | `{ enabled, name, dtype }` |
| `timeouts` | ms | `{ index: 8000, reply: 4000, llmReply: 15000, model: 30000 }` |
| `serviceWorker` | `true` | Set `false` to skip |
| `assetBase` | script folder | Where the built bot files live |
| `siteRoot` | parent of `assetBase` | Base for page links |

You can also style from your own CSS with `::part(launcher)`, `::part(panel)`, `::part(message)`, `::part(bot)`, `::part(user)` and `::part(sign)`.

`createBot()` returns `{ open, close, destroy }`.

## Frameworks

Works with any site that ends up as HTML: plain, Hugo, Jekyll, Eleventy, Astro, Vite, Next static export. In React, Vue or Svelte, call it once on mount and clean up on unmount:

```js
useEffect(() => {
  const bot = createBot({ assetBase: '/tiny-site-bot/' });
  return () => bot.destroy();
}, []);
```

Run `build` on the output folder. Client-rendered apps with empty HTML need pre-rendering, or there is nothing to index.

## Speed and mobile

- Search runs off the main thread.
- The model is skipped on data saver, 2G/3G and devices reporting 2 GB of memory or less (where the browser exposes this).
- If the worker is slow or fails, the page falls back to keyword search. If that fails, the visitor gets a clear message and your help link.
- For the lightest setup use `model: { enabled: false }`.

## Optional tiny LLM

`llm: { enabled: true }` uses SmolLM2-135M to write one short sentence above the links. It adds a download of well over 100 MB, is slow on many phones and **can make things up**. It is off by default. Update your terms text if you enable it.

## Excluding pages

Add `<meta name="tsb" content="ignore">` to a page, or run `build ./public --exclude=drafts,admin`. Pages marked `noindex` are skipped. `rag.json` is public, so never index private pages.

## Privacy and terms

Messages stay in the browser and are not saved. The model library comes from jsDelivr and model files from Hugging Face, so those hosts see the visitor's IP address. The default terms are a placeholder, not legal advice. Strict Content Security Policies must allow those hosts and WebAssembly.

## Troubleshooting

- **No service worker:** if your site already has one, the bot leaves it alone and works without its own.
- **No `rag.json`:** the bot crawls `sitemap.xml` or same-site links (30 pages max). Building is faster.
- **Old answers:** run `build` again; cached files refresh on the next visit.

## Repo layout

```
src/    widget, worker, service worker, search, HTML extraction, styles
bin/    build command
demo/   example site (npm run demo)
test/   tests (npm test)
```

## Contributing

Contributions are welcome. Fork, create a branch, keep changes small, run `npm test`, try `npm run demo` on a phone-sized screen, then open a pull request saying what changed and why. Avoid new dependencies where possible. By contributing you agree your work is released under the MIT License.

## Security

Please do not open a public issue for a vulnerability. Use **Security → Report a vulnerability** on GitHub (maintainers: enable private vulnerability reporting in the repo settings). Include steps to reproduce.

## License

[MIT](LICENSE)
