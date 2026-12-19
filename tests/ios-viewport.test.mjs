import test from 'node:test';
import assert from 'node:assert/strict';
import { installIOSViewport } from '../src/ui/ios-viewport.js';

function phone() {
  const events = new EventTarget(), vv = Object.assign(new EventTarget(), { height: 430, scale: 1, offsetTop: 0 });
  const heights = [], frames = new Set(), timers = new Set();
  const doc = Object.assign(new EventTarget(), { documentElement: {
    classList: { add() {} }, style: { setProperty: (_, h) => heights.push(h) },
  } });
  const win = Object.assign(events, {
    document: doc, innerHeight: 430, visualViewport: vv, scrollY: 0,
    requestAnimationFrame(fn) { frames.add(fn); return 1; },
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    scrollTo(x, y) { win.scrollY = y; },
  });
  const flush = () => { frames.forEach(fn => fn()); frames.clear(); };
  installIOSViewport(win);
  flush();
  return { win, doc, vv, heights, flush, settle: () => { timers.forEach(fn => fn()); flush(); } };
}

test('a delayed keyboard close restores the game after the name prompt', () => {
  const { win, doc, vv, heights, flush, settle } = phone();
  doc.activeElement = { matches: () => true };
  vv.height = 163;
  win.scrollY = 170;
  vv.dispatchEvent(new Event('resize'));
  flush();
  assert.equal(win.scrollY, 170);
  doc.activeElement = null;
  doc.dispatchEvent(new Event('focusout'));
  flush();
  assert.equal(win.scrollY, 0);
  // WebKit scrolls again after the submit callback has already run.
  win.scrollY = 61;
  vv.height = 430;
  settle();
  assert.equal(win.scrollY, 0);
  assert.deepEqual(heights, ['430px']);
});

test('toolbar, rotation and page restoration coalesce and respect zoom', () => {
  const { win, vv, heights, flush } = phone();
  win.innerHeight = 369;
  vv.height = 369;
  win.dispatchEvent(new Event('resize'));
  vv.dispatchEvent(new Event('resize'));
  flush();
  vv.height = 430;
  vv.dispatchEvent(new Event('resize'));
  flush();
  win.innerHeight = vv.height = 932;
  win.dispatchEvent(new Event('orientationchange'));
  flush();
  win.innerHeight = vv.height = 430;
  win.dispatchEvent(new Event('pageshow'));
  flush();
  vv.scale = 2;
  win.scrollY = 10;
  vv.dispatchEvent(new Event('scroll'));
  flush();
  assert.equal(win.scrollY, 10);
  assert.deepEqual(heights, ['430px', '369px', '430px', '932px', '430px']);
});
