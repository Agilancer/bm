// Auto-play's way, a point at a time (src/ui/autobrain.js passWay, trimWay). It used to be done with a point only once it
// stood within a hand of it or a stride past it; the sim walks it on at 120 a second and the brain thinks once a frame, so on
// a slow frame, at a run, it went a metre and more past a point, was neither, and turned round to go back and touch it: the
// owner's "swinging back and forth". Now it's done with one it went by since last frame, or is on down the stretch after,
// but not by cutting the inside of a sharp bend, nor through a doorway's jamb, nor onto a bridge from the street under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passWay, trimWay } from '../src/ui/autobrain.js';

const at = (x, z, y = 0) => ({ x, z, y });

test('a point gone by on a slow frame is done with, not walked back to', () => {
  const P = [[0, 0], [0, 10], [0, 20]];
  assert.equal(passWay(P, at(0, 1.6), at(0, -1.2)), 1);
  assert.deepEqual(P[0], [0, 10]);
});

test('short of a point, it walks on to it', () => {
  const P = [[0, 0], [0, 10]];
  assert.equal(passWay(P, at(0, -1), at(0, -1.1)), 0);
  assert.equal(passWay(P, at(0.6, -0.3), at(0.6, -0.35)), 0);
});

test('already on down the stretch after a point, wide of it on the outside of the bend: on', () => {
  const P = [[0, 0], [0, 10]];
  P.from = [-10, 0];
  // (A left turn at (0, 0): carried on past it to the right, the outside.)
  assert.equal(passWay(P, at(1.4, 0.4), at(1.35, 0.38)), 1);
});

test('never across the inside of a sharp bend', () => {
  const P = [[0, 0], [0, 10]];
  P.from = [-10, 0];
  // (Short of the corner, in on the turn's side: the line to the next point cuts it.)
  assert.equal(passWay(P, at(-1, 0.5), at(-1.05, 0.5)), 0);
  assert.equal(passWay(P, at(-1.6, 1.2), at(-1.65, 1.2)), 0);
});

test('straight on down a gentle bend from either side', () => {
  const P = [[0, 0], [1, 10]];
  P.from = [-1, -10];
  assert.equal(passWay(P, at(-1.2, 1), at(-1.2, 0.95)), 1);
});

test('a doorway is come at square on, and done with once through', () => {
  const P = [[0, 0, 0, 5], [0, 1.2, 0, 5], [0, 6]];
  // (Beside the frame, past its line: not through.)
  assert.equal(passWay(P, at(0.9, 0.3), at(0.9, 0.25)), 0);
  // (In the doorway, on the line through it.)
  assert.equal(passWay(P, at(0.1, 0.5), at(0.1, 0.45)), 1);
  // (Its far place gone by in one frame.)
  assert.equal(passWay(P, at(0, 1.6), at(0, 1.0)), 1);
  assert.deepEqual(P[0], [0, 6]);
});

test('on the east: a bridge over the street is not the street', () => {
  const y = (p) => p[4];
  const bridge = () => [[0, 0, 0, -1, 5], [0, 10, 0, -1, 5], [0, 20, 0, -1, 5]];
  assert.equal(passWay(bridge(), at(0, 0.3, 0), at(0, -0.3, 0), { r: 0.5, y }), 0);
  assert.equal(passWay(bridge(), at(0, 3, 0), at(0, 2.9, 0), { r: 0.5, y }), 0);
  assert.equal(passWay(bridge(), at(0, 0.3, 5), at(0, -0.3, 5), { r: 0.5, y }), 1);
  // (Down a slope, overshot: at the stretch's own height there, not the point's.)
  const slope = [[0, 0, 0, -1, 0], [0, 10, 0, -1, 2], [0, 20, 0, -1, 4]];
  assert.equal(passWay(slope, at(0.3, 2, 0.4), at(0.3, 1.95, 0.39), { r: 0.5, y }), 1);
});

test('a stair is a tight stretch: not ticked off from beside its foot', () => {
  const y = (p) => p[4];
  const P = [[0, 0, 0, -1, 0], [0, 2, 0, -1, 1.4], [0, 4, 0, -1, 2.8]];
  assert.equal(passWay(P, at(1.2, 0.6, 0), at(1.2, 0.5, 0), { r: 0.5, y }), 0);
  assert.equal(passWay(P, at(0.1, 0.4, 0.3), at(0.1, 0.35, 0.28), { r: 0.5, y }), 1);
});

test('the last point is never done with here', () => {
  const P = [[0, 0]];
  assert.equal(passWay(P, at(0, 0), at(0, -1)), 0);
  assert.equal(P.length, 1);
});

test('a lost frame or a seal is not a line it went along', () => {
  const P = [[0, 0], [30, 0]];
  assert.equal(passWay(P, at(0, 20), at(0, -20)), 0);
});

test('a way that came in from where it was: trimmed to the stretch it is beside, two metres off it too', () => {
  const P = [[0, 0], [0, 4], [0, 8], [0, 12]];
  trimWay(P, at(2.1, 5));
  assert.deepEqual(P[0], [0, 8]);
  // (Beside two stretches, nearer one within TRIM_NEAR wins over a wider, further one.)
  const Q = [[0, 0], [0, 4], [3, 4], [3, 0]];
  trimWay(Q, at(1, 2));
  assert.deepEqual(Q[0], [0, 4]);
});
