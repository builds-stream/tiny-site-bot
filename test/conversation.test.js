import test from 'node:test';
import assert from 'node:assert/strict';
import { createIndex, respond, grounded } from '../src/engine.js';
import { extract } from '../src/extract.js';

const html = `<title>Builds Stream</title><meta name="description" content="Open-source packages, useful web apps and games, and past projects."><main>
<h1>Small code. Useful tools.</h1>
<h2>Code &amp; developer tools</h2><h3>tiny-site-bot</h3><p>A small in-browser helper bot for static websites. It never needs a server or API key.</p><pre>npm i -D @builds-stream/tiny-site-bot</pre><h3>Static CMS</h3><p>A lightweight content management option for static websites.</p>
<h2>Web apps &amp; games</h2><h3>Glass Harp</h3><p>Drag across glowing glass strings to play ambient melodies.</p><h3>Handfont</h3><p>Draw each character, then download your handwriting as a font. Free, no sign-up.</p></main>`;
const index = createIndex(extract(html, ''));
const config = { name: 'Pebble', messages: { unknown: 'unknown', found: 'found', human: 'I am automated.' } };
const ask = (q, context) => respond(index, q, config, context);

test('explains the site', async () => assert.match((await ask('what is this site?')).text, /Open-source packages/));
test('lists a section', async () => assert.match((await ask('what apps do you have?')).text, /Glass Harp and Handfont/));
test('answers in words', async () => assert.match((await ask('what is glass harp')).text, /glass strings/));
test('follows up on "it"', async () => {
  const first = await ask('what is handfont?');
  assert.match((await ask('is it free?', { topic: first.topic })).text, /Free, no sign-up/);
});
test('gives the install command', async () => assert.match((await ask('how do I install tiny-site-bot?')).code, /npm i -D/));
test('forgives typos', async () => assert.match((await ask('handwritting font')).text, /handwriting/));
test('admits not knowing', async () => assert.equal((await ask('quantum physics')).text, 'unknown'));
test('is honest about being a bot', async () => assert.equal((await ask('are you a real person?')).text, 'I am automated.'));
test('rejects invented text', () => assert.equal(grounded('It costs 40 dollars monthly', ['Free, no sign-up.']), false));
