import assert from 'node:assert/strict';
import test from 'node:test';

import { qrMatrix, qrSvg } from '../src/qr.mjs';

test('qrMatrix builds a path for a short link', () => {
  const qr = qrMatrix('https://example.com/#b=1,2', { margin: 4 });
  assert.ok(qr);
  assert.ok(qr.count >= 21);
  assert.equal(qr.size, qr.count + 8);
  assert.match(qr.path, /^M\d+ \d+h\d+v1h-\d+z/);
});

test('qrSvg escapes its label and draws a light background plus dark path', () => {
  const svg = qrSvg('https://example.com/#b=1,2', { label: 'Scan & open <plan>' });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /aria-label="Scan &amp; open &lt;plan&gt;"/);
  assert.match(svg, /<rect width="\d+" height="\d+" fill="#ffffff"\/>/);
  assert.match(svg, /<path d="M/);
  assert.match(svg, /fill="#141517"\/>/);
});

test('qrMatrix and qrSvg handle empty and oversized values without throwing', () => {
  assert.equal(qrMatrix(''), null);
  assert.equal(qrSvg(''), '');
  assert.equal(qrMatrix(`https://example.com/#b=${'x'.repeat(4000)}`), null);
  assert.equal(qrSvg(`https://example.com/#b=${'x'.repeat(4000)}`), '');
});
