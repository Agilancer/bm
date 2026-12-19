import test from 'node:test';
import assert from 'node:assert/strict';
import { Chart, CHARTS } from '../src/ui/undermap.js';
import { DELVES } from '../src/core/dungeon.js';

test('restoring explored dungeons leaves their grids and canvases packed', () => {
  for (const d of DELVES) {
    const chart = CHARTS.find(c => c.key === d.key);
    chart.load('AQ==');
    assert.equal(chart.kind, null);
    assert.equal(chart.save(), 'AQ==');
    chart.load(null);
    assert.equal(chart.save(), '');
  }
});

test('leaving a dungeon releases its chart and preserves exploration on return', t => {
  const original = globalThis.document;
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  globalThis.document = { createElement: () => ({ getContext: () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {}, clearRect() {},
  }) }) };
  const chart = new Chart('test', 'Test', c => {
    c.lay(0, 0, 50, 50);
    c.kind.fill(1);
    c.labels.push({ text: 'Test' });
    return true;
  });
  chart.see(2, 3);
  const first = chart.save(), canvas = chart.canvas;
  assert.ok(first);
  chart.unload();
  assert.equal(canvas.width, 0);
  assert.equal(chart.img, null);
  assert.equal(chart.queue, null);
  assert.equal(chart.save(), first);
  chart.ready();
  assert.equal(chart.labels.length, 1);
  assert.ok(chart.isSeen(2, 3));
  assert.ok(!chart.isSeen(48, 49));
  assert.equal(chart.save(), first);
  chart.see(48, 49);
  assert.notEqual(chart.save(), first);
  chart.load(first);
  chart.ready();
  assert.ok(chart.isSeen(2, 3));
  assert.ok(!chart.isSeen(48, 49));
  chart.load(null);
  chart.ready();
  assert.ok(!chart.isSeen(2, 3));
});
