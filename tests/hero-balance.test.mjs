import test from 'node:test';
import assert from 'node:assert/strict';
import { Hero } from '../src/sim/hero.js';

function runner() {
  return Object.assign(Object.create(Hero.prototype), {
    x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 2, speed: 2, rig: { count: 3 },
    rigid(joints, q) {
      assert.deepEqual(joints, [0, 1, 2]);
      assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-5);
    },
  });
}

test('companions bank into a strafe and settle without twisting the torso', () => {
  for (const sign of [-1, 1]) {
    const h = runner();
    h.poseLean(0);
    assert.equal(h.leanBank, 0);
    h.vx = sign * 2;
    h.poseLean(1 / 60);
    assert.ok(h.leanBank * sign > 0 && Math.abs(h.leanBank) <= .15);
    for (let i = 0; i < 60; i++) h.poseLean(1 / 60);
    assert.ok(Math.abs(h.leanBank) < .0001);
  }
});

test('a skill, attack or mount owns the pose through a lateral reversal', () => {
  for (const state of ['action', 'swing', 'jump', 'surf', 'rideW', 'charge']) {
    const h = runner();
    h[state] = 1;
    h.poseLean(1 / 60);
    for (const x of [-6, 6]) {
      h.vx = x;
      h.poseLean(1 / 60);
      assert.equal(h.leanBank, 0);
    }
  }
});
