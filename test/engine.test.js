import test from 'node:test';
import assert from 'node:assert/strict';
import { createIndex, search, cannedReply } from '../src/engine.js';
import { extract } from '../src/extract.js';

const docs = [
  ...extract('<title>Opening hours</title><main><h1>Opening hours</h1><p>We open at 7am.</p></main>', 'hours.html'),
  ...extract('<title>Contact</title><main><p>Email us to order a cake.</p></main>', 'contact.html'),
];
const config = { messages: { greeting: 'hi', howAreYou: 'fine' }, responses: [{ match: ['price'], text: 'p' }] };

test('finds the right page', () => assert.equal(search(createIndex(docs), 'when are your opening hours?')[0].url, 'hours.html'));
test('returns nothing when unsure', () => assert.equal(search(createIndex(docs), 'quantum physics').length, 0));
test('small talk and custom rules', () => {
  assert.equal(cannedReply('Hello!', config).text, 'hi');
  assert.equal(cannedReply('hi, how are you?', config).text, 'fine');
  assert.equal(cannedReply('what is the price?', config).text, 'p');
  assert.equal(cannedReply('hello world tutorial', config), null);
});
test('respects noindex', () => assert.equal(extract('<meta name="robots" content="noindex"><p>x</p>', 'a').length, 0));
