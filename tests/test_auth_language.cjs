const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../static/language.js'), 'utf8');
const parent = { closest: () => null };
const originals = [
  'Your scans are saved to your account, not shared with other farmers.',
  'Read our privacy & feedback notice',
  'Plant health workspace',
  'By creating an account, your name, email and usage counts may be visible to the LeafCare owner for administration.'
];
const nodes = originals.map(nodeValue => ({ nodeValue, parentElement: parent }));
const attrs = new Map([['aria-label','Show password']]);
const button = { closest: () => null, getAttribute: key => attrs.get(key) ?? null, setAttribute: (key, value) => attrs.set(key,value) };
const listeners = {};
const document = {
  body: { nodeType: 1 }, documentElement: {}, getElementById: () => null,
  querySelectorAll: selector => selector === '[placeholder],[aria-label]' ? [button] : [],
  createTreeWalker: () => { let i = 0; return { nextNode: () => nodes[i++] }; },
  addEventListener: (event, cb) => { listeners[event] = cb; }, dispatchEvent: () => {}
};
const window = {};
vm.runInNewContext(source, { document, window, localStorage: {getItem: () => null, setItem: () => {}}, NodeFilter: {SHOW_TEXT: 4}, CustomEvent: class {} });
function select(language) { listeners.change({target: { matches: () => true, value: language }}); }
for (const language of ['hi','mr']) {
  select(language);
  assert.equal(document.documentElement.lang, language);
  nodes.forEach((n,i) => { assert.notEqual(n.nodeValue, originals[i]); assert.match(n.nodeValue, /[\u0900-\u097f]/); });
  assert.match(attrs.get('aria-label'), /[\u0900-\u097f]/);
  button.setAttribute('aria-label','Hide password');
  window.leafcareTranslate();
  assert.match(attrs.get('aria-label'), /[\u0900-\u097f]/);
  select('en');
  assert.deepEqual(nodes.map(n => n.nodeValue), originals);
  assert.equal(attrs.get('aria-label'), 'Hide password');
  button.setAttribute('aria-label','Show password');
}
console.log('Auth localization and English restoration passed');
