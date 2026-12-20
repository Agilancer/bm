// Attachment positions in metres on a 1.8 m wielder. Both the WebGPU
// renderer and the bestiary use this table. Offsets are measured across
// the shaft at the grip, away from pommels and hanging decorations.
const height = {
  staff: 0.42,
  sword: 0.1,
  dagger: 0.14,
  axe: 0.18,
  mace: 0.18,
  spear: 0.42,
  lance: 0.3,
  great_axe: 0.3,
  great_mace: 0.3,
  bow: 0.5,
  boomerang: 0.5,
};
const centres = {
  death_staff: [0.041, 0.06, 0.28],
  skullhorn_staff: [-0.035, -0.056],
  wraith_staff: [0.017, -0.034],
  falchion: [0.012, -0.01],
  iron_sword: [-0.014, 0],
  greengrip_sword: [0.011, 0.001],
  bonecrown_mace: [0.013, -0.009],
  moss_axe: [-0.008, -0.016],
  bone_axe: [-0.006, -0.011],
  horned_axe: [0, -0.027],
  vine_axe: [0.001, -0.024],
  rust_axe: [0.001, -0.022],
  bearded_axe: [0, 0.024],
  horned_hatchet: [0.001, 0.017],
  green_grip_axe: [0, 0.017],
};
const edged = new Set(['sword', 'axe', 'great_axe', 'great_mace', 'dagger']);
export function weaponGrip(id, kind, length, fitted) {
  const [x, z, point] = (fitted && centres[id]) || [0, 0];
  return { x, z, y: (point ?? height[kind] ?? 0.15) * length, edge: fitted && edged.has(kind) };
}
