// Stained glass as inset facets in the masonry mesh. The lead between panes is the
// backing showing through. Keep the panes off the floor, away from attack markers.
const tau = 2 * Math.PI;
const gold = 'gold', iron = 'iron', ruby = 'char:flame', ice = 'royal:flame';

export function rose(K, x, y, z, nx, nz, size, cold = false) {
  const normal = [nx, 0, nz];
  const at = (u, v, depth) => [x + size * (nz * u + nx * depth), y + size * v, z + size * (-nx * u + nz * depth)];
  const ray = (a, r, d) => at(Math.cos(a) * r, Math.sin(a) * r, d);
  const pane = (m, ...p) => K.quad(m, ...p, normal);
  const count = K.lean ? 7 : cold ? 9 : 11;
  for (let i = 0; i < 2 * count; i++) {
    const a = tau * i / (2 * count), b = tau * (i + 1) / (2 * count);
    // Bevel the outer rim down to the wall to close the sides at oblique angles.
    K.quad('pale:stone', ray(a, 1, -.13), ray(b, 1, -.13), ray(b, .94, .04), ray(a, .94, .04));
    pane('obsidian', ray(a, .94, .04), ray(b, .94, .04), ray(b, .16, .04), ray(a, .16, .04));
    for (const r of [.2, .88]) pane(gold, ray(a, r, .057), ray(b, r, .057), ray(b, r - .033, .057), ray(a, r - .033, .057));
  }
  for (let i = 0; i < count; i++) {
    const step = tau / count, a = i * step + Math.PI / 2, b = a + step * .5;
    const petal = (m, angle, start, waist, end, spread, d) => pane(m, ray(angle, start, d), ray(angle - step * spread, waist, d), ray(angle, end, d), ray(angle + step * spread, waist, d));
    petal(cold ? ice : ruby, a, .23, .57, .85, .38, .055);
    petal(cold ? 'pale:stone' : 'umber:flame', a, .33, .54, .67, .105, .067);
    petal(cold ? 'eve:flame' : gold, b, .57, .76, .835, .24, .055);
  }
  pane(iron, at(-.18, -.18, .045), at(.18, -.18, .045), at(.18, .18, .045), at(-.18, .18, .045));
  pane(cold ? ice : 'umber:flame', at(0, -.155, .07), at(.13, 0, .07), at(0, .155, .07), at(-.13, 0, .07));
}

// A pointed, leaded light. The two halves meet on a raised spine of iron.
export function lancet(K, x, y, z, nx, nz, w, h, cold = false) {
  const at = (u, v, d) => [x + nz * u * w + nx * d, y + v * h, z - nx * u * w + nz * d];
  const pane = (mat, ...pts) => K.quad(mat, ...pts, [nx, 0, nz]);
  for (const s of [-1, 1]) {
    pane('pale:stone', at(s, 0, -.3), at(s, .76, -.3), at(s * .82, .73, .13), at(s * .82, 0, .13));
    pane(gold, at(s, .76, -.3), at(0, 1, -.3), at(0, .945, .13), at(s * .82, .73, .13));
    pane(iron, at(0, 0, .13), at(s * .82, 0, .13), at(s * .82, .73, .13), at(0, .945, .13));
    pane(cold ? ice : ruby, at(s * .12, .07, .18), at(s * .67, .15, .18), at(s * .67, .71, .18), at(s * .12, .865, .18));
    pane(cold ? 'pale:stone' : 'umber:flame', at(s * .27, .28, .2), at(s * .47, .45, .2), at(s * .36, .7, .2), at(s * .24, .54, .2));
  }
}
