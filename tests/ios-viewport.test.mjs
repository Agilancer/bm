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

test('from the home screen the game keeps the whole screen when WebKit reports a shorter window', () => {
  const events = new EventTarget(), vv = Object.assign(new EventTarget(), { height: 377, scale: 1, offsetTop: 0 });
  const heights = [], frames = new Set();
  const doc = Object.assign(new EventTarget(), { documentElement: {
    classList: { add() {} }, style: { setProperty: (_, h) => heights.push(h) },
  } });
  let reported = 377;
  const win = Object.assign(events, {
    document: doc, innerWidth: 956, visualViewport: vv, scrollY: 0,
    navigator: { standalone: true }, screen: { width: 440, height: 956 },
    requestAnimationFrame(fn) { frames.add(fn); return 1; },
    setTimeout() { return 0; }, clearTimeout() {}, scrollTo() {},
  });
  Object.defineProperty(win, 'innerHeight', { configurable: true, enumerable: true, get: () => reported });
  installIOSViewport(win);
  frames.forEach(fn => fn()); frames.clear();
  assert.deepEqual(heights, ['440px']);
  assert.equal(win.innerHeight, 440);
  // Upright, the screen's long side.
  win.innerWidth = 440; reported = 880;
  assert.equal(win.innerHeight, 956);
  // A window narrower than the screen (an iPad's split view) is left as it's reported.
  win.innerWidth = 600; reported = 700;
  assert.equal(win.innerHeight, 700);
});
