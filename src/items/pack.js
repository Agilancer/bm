// What the player carries: a grid of cells, and the slots on the body. Items take a footprint of cells. It's a part of every save
// (main.js), and it stays with you through a new fight; only New Game starts it over.
import { WEAPONS } from '../core/layout.js';
import { settleSkull } from './skins.js';
import { sizeOfHG } from './partygear.js';
import { COOLDOWN, beaconStone, isBeacon } from './beacon.js';
import { GEMS, GEM_GRADES, MAX_SOCKETS, ROBES, SKULLS, makeRng, gemGrade, robeSize, rollGem, rollRobe, rollShield, rollSkull, rollStarterStaff, rollWeapon } from './items.js';

const freshRng = () => makeRng((Math.random() * 2 ** 32) >>> 0);

export const PACK_W = 12, PACK_H = 8;
// Room bought from Wes Harrow the tanner (src/ui/folk.js letOut): a cell at a time, laid on below the pack's eight rows a row
// at a time, the dearer the more there is. (Pinnacle points' bag space can add to `extra` the same way.)
export const MAX_EXTRA = 48;
// What the next cell costs, in gold, with n bought already: 30 gold, then a tenth more each, to about 2,600 for the last.
// (To the gold: each step's at least 3, so each cell is dearer than the one before.)
export const slotPrice = (n) => Math.round(30 * 1.1 ** n);
export const SLOTS = ['head', 'neck', 'main', 'chest', 'off', 'shoulders', 'skull', 'ring1', 'legs', 'feet', 'ring2'];

// A bit of everything and a pouch of gems, to try it all out. The game proper starts with a common staff and shield and nothing else: leave this false.
const TEST_KIT = false;

export const sizeOf = (item) => (item.type === 'hgear' ? sizeOfHG(item) : item.type === 'weapon' ? { w: 1, h: 4 } : item.type === 'shield' ? { w: 2, h: 3 } : item.type === 'robe' ? robeSize(item.base) : item.type === 'skull' ? { w: 2, h: 2 } : { w: 1, h: 1 });

const SOCKETED = new Set(['weapon', 'skull', 'shield']);
// From before Tessariel put away his swords and his plate: neither comes back out of a save.
const RETIRED = (it) => it.type === 'armor' || (it.type === 'weapon' && (WEAPONS.find((w) => w?.id === it.base)?.hands || 1) !== 3);

export class Pack {
  constructor() {
    this.slots = Object.fromEntries(SLOTS.map((s) => [s, null]));
    this.entries = [];   // { item, x, y }
    this.gold = 0; this.copper = 0;
    this.mats = {};      // what's in the satchel, by kind (items.js MATS)
    this.xp = 0; this.level = 1;
    this.charms = [];    // the charm pouch: charm ids (src/ui/lands.js CHARMS)
    this.extra = 0;      // cells bought past the first PACK_W x PACK_H
    this.beaconCd = 0;   // seconds of play till the beacon stone can be used again (src/ui/beacon.js)
  }

  // The rows there are, the last of them only partly open while the room bought doesn't fill it; and the cells, in all.
  get rows() { return PACK_H + Math.ceil(this.extra / PACK_W); }
  get cells() { return PACK_W * PACK_H + this.extra; }
  // Whether a cell is the pack's: the first eight rows, and of the rows past them, the cells bought, across from the left.
  isOpen(x, y) { return x >= 0 && x < PACK_W && y >= 0 && (y < PACK_H || (y - PACK_H) * PACK_W + x < this.extra); }
  // Where the beacon stone is in the pack, if it is.
  beacon() { return this.entries.find((e) => isBeacon(e.item)) || null; }

  // The entries an item would land on, at (x, y). Null if it would stick out of the grid.
  under(item, x, y) {
    const { w, h } = sizeOf(item);
    if (x < 0 || y < 0 || x + w > PACK_W || y + h > this.rows) return null;
    // (Over a cell not bought yet, at the end of the last row: no.)
    if (y + h > PACK_H && !this.isOpen(x + w - 1, y + h - 1)) return null;
    return this.entries.filter((e) => {
      const o = sizeOf(e.item);
      return x < e.x + o.w && e.x < x + w && y < e.y + o.h && e.y < y + h;
    });
  }

  at(x, y) {
    return this.entries.find((e) => { const o = sizeOf(e.item); return x >= e.x && x < e.x + o.w && y >= e.y && y < e.y + o.h; }) || null;
  }

  // Sets an item at (x, y), and hands back what that lifted. False if it can't go there: off the grid, or on more than one thing.
  place(item, x, y) {
    const hit = this.under(item, x, y);
    if (!hit || hit.length > 1) return false;
    let lifted = null;
    if (hit.length) { lifted = hit[0].item; this.remove(hit[0]); }
    this.entries.push({ item, x, y });
    return lifted;
  }

  // Into the first room there is, top left first. False if there's none.
  add(item) {
    for (let x = 0; x < PACK_W; x++) {
      for (let y = 0; y < this.rows; y++) {
        const hit = this.under(item, x, y);
        if (hit && !hit.length) { this.entries.push({ item, x, y }); return true; }
      }
    }
    return false;
  }

  // Into the first room there is reading across, top row first: what sort() lays out by.
  addRowwise(item) {
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < PACK_W; x++) {
        const hit = this.under(item, x, y);
        if (hit && !hit.length) { this.entries.push({ item, x, y }); return true; }
      }
    }
    return false;
  }

  remove(entry) { const i = this.entries.indexOf(entry); if (i >= 0) this.entries.splice(i, 1); }

  // Tidies the pack: the beacon stone in the corner, staffs, then skulls, shields, what's worn head to foot, and gems last, the rarest of each first. If it
  // won't all fit that way, biggest first; if not even that, it stays as it was. False then.
  sort() {
    const was = this.entries, items = was.map((e) => e.item);
    const KIND = { beacon: -1, weapon: 0, skull: 1, shield: 2, robe: 3, hgear: 4, gem: 5 };
    const ROBE_ORDER = ['head', 'shoulders', 'chest', 'legs', 'feet'];
    const HG = ['weapon', 'off', 'helm', 'shoulders', 'chest', 'arms', 'legs', 'boots'];
    const rank = (it) => (KIND[it.type] ?? 4.5) * 10 + (it.type === 'robe' ? ROBE_ORDER.indexOf(ROBES[it.base]?.slot) : it.type === 'hgear' ? HG.indexOf(it.slot) : 0);
    const name = (it) => `${it.base || it.name || ''}${it.kind || ''}`;
    const byKind = (a, b) => rank(a) - rank(b) || (b.rarity ?? b.grade ?? 0) - (a.rarity ?? a.grade ?? 0) || name(a).localeCompare(name(b));
    const area = (it) => { const { w, h } = sizeOf(it); return w * h * 10 + h; };
    const bySize = (a, b) => area(b) - area(a) || byKind(a, b);
    for (const order of [byKind, bySize]) {
      this.entries = [];
      if ([...items].sort(order).every((it) => this.addRowwise(it))) return true;
    }
    this.entries = was;
    return false;
  }

  // Coin: gold, and the copper the town counts in. Ten copper to the gold; a purse breaks a gold piece when it has to.
  purse() { return this.gold * 10 + this.copper; }
  pay(copper) {
    if (this.purse() < copper) return false;
    let c = this.copper - copper;
    while (c < 0) { this.gold--; c += 10; }
    this.copper = c;
    return true;
  }
  earn(copper) { this.copper += copper; this.gold += Math.floor(this.copper / 10); this.copper %= 10; }
  has(kind, n) { return (this.mats[kind] || 0) >= n; }
  addMat(kind, n) { this.mats[kind] = (this.mats[kind] || 0) + n; }
  takeMat(kind, n) { if (!this.has(kind, n)) return false; this.mats[kind] -= n; return true; }

  // A gem into a weapon, for good. False if it has no open socket.
  socket(weapon, gem) {
    if (!SOCKETED.has(weapon.type) || gem.type !== 'gem' || (weapon.gems ||= []).length >= Math.min(weapon.sockets || 0, weapon.type === 'skull' ? 6 : MAX_SOCKETS) || !GEMS[gem.kind]) return false;
    weapon.gems.push(gem);
    return true;
  }

  // The loose gems of one kind and cut, as they lie: top row first, left to right. (What's in a socket is there for good.)
  looseGems(kind, grade) {
    return this.entries.filter((e) => e.item?.type === 'gem' && e.item.kind === kind && e.item.grade === grade).sort((a, b) => a.y - b.y || a.x - b.x);
  }

  // What could be combined now: every kind and cut (short of the finest) there are three or more loose of, the finest first.
  combinable() {
    const n = new Map();
    for (const { item } of this.entries) if (item?.type === 'gem' && GEMS[item.kind] && item.grade < GEM_GRADES.length - 1) n.set(`${item.kind}:${item.grade}`, (n.get(`${item.kind}:${item.grade}`) || 0) + 1);
    return [...n].filter(([, count]) => count >= 3).map(([k, count]) => ({ kind: k.split(':')[0], grade: +k.split(':')[1], count }))
      .sort((a, b) => b.grade - a.grade || a.kind.localeCompare(b.kind));
  }

  // Three gems of a kind and a cut into one of the next cut, which lies where the first of the three lay. opts.held: one of
  // the three that's in the hand, not the pack; opts.at: the entry the new one is to lie at (one of them). The new gem, or
  // null if there aren't three, or no finer cut.
  combine(kind, grade, opts = {}) {
    if (!GEMS[kind] || !Number.isInteger(grade) || grade < 0 || grade >= GEM_GRADES.length - 1) return null;
    const held = opts.held?.type === 'gem' && opts.held.kind === kind && opts.held.grade === grade ? 1 : 0;
    const have = this.looseGems(kind, grade);
    if (have.length + held < 3) return null;
    const first = opts.at && have.includes(opts.at) ? opts.at : have[0];
    const used = [first, ...have.filter((e) => e !== first)].slice(0, 3 - held);
    const made = { type: 'gem', kind, grade: grade + 1 };
    for (const e of used) if (e !== first) this.remove(e);
    first.item = made;
    return made;
  }

  // Everything that can be combined, and whatever that makes combined in its turn, till there's nothing left that can be.
  // Every gem made on the way, in order (some of them gone into the next).
  combineAll() {
    const made = [];
    for (let list = this.combinable(); list.length; list = this.combinable()) {
      for (const c of list) for (let g = this.combine(c.kind, c.grade); g; g = this.combine(c.kind, c.grade)) made.push(g);
    }
    return made;
  }

  // What goes in a save. Items are plain data.
  save() { return structuredClone({ slots: this.slots, entries: this.entries, gold: this.gold, copper: this.copper, mats: this.mats, kite: true, xp: this.xp, level: this.level, charms: this.charms, extra: this.extra, beaconCd: this.beaconCd }); }

  // A saved pack back in hand, or with null, what a new game starts with.
  load(d) {
    this.slots = Object.fromEntries(SLOTS.map((s) => [s, null]));
    this.entries = [];
    this.gold = d?.gold || 0; this.copper = d?.copper || 0;
    this.mats = { ...(d?.mats || {}) };
    this.xp = d?.xp || 0; this.level = d?.level || 1;
    this.charms = [...(d?.charms || [])];
    this.extra = Math.max(0, Math.min(MAX_EXTRA, d?.extra | 0));
    this.beaconCd = Math.max(0, Math.min(COOLDOWN, +d?.beaconCd || 0));
    this.owesBeacon = false;
    if (!d) { this.startingKit(); return; }
    // (Only the slots there are, and a list of what's carried that is one: a save gone wrong loads as much as it can.)
    if (d.slots && typeof d.slots === 'object') for (const k of Object.keys(this.slots)) if (k in d.slots) this.slots[k] = d.slots[k] || null;
    this.entries = Array.isArray(d.entries) ? d.entries : [];
    // A gem of no kind there is goes; a cut there isn't (a save from another day, or one gone wrong) becomes the nearest there is.
    const gemOk = (g) => g?.type !== 'gem' || (GEMS[g.kind] ? ((g.grade = gemGrade(g.grade)), true) : false);
    this.entries = this.entries.filter((e) => e?.item && gemOk(e.item));
    for (const it of [...Object.values(this.slots), ...this.entries.map((e) => e.item)]) if (Array.isArray(it?.gems)) it.gems = it.gems.filter((g) => g && gemOk(g));
    // (A save from before the beacon stone, or a pack with a second one in it somehow: one, kept.)
    let seen = false;
    this.entries = this.entries.filter((e) => !isBeacon(e.item) || (!seen && (seen = true)));
    for (const k of Object.keys(this.slots)) if (isBeacon(this.slots[k])) this.slots[k] = null;
    // A save from before the kite shields: everyone starts with one.
    if (!d.kite && !this.slots.off) this.slots.off = rollShield(makeRng(1793), { base: 'kite_cross' });
    // A save from before shields had stats: roll them, keeping the gems and sockets it already has.
    for (const it of [...Object.values(this.slots), ...this.entries.map((e) => e.item)]) {
      if (it?.type !== 'shield' || it.armor !== undefined) continue;
      const { armor, affixes, power } = rollShield(makeRng((Math.random() * 2 ** 32) >>> 0), { base: it.base });
      Object.assign(it, { armor, affixes, power });
    }
    // A save from before skulls had skins and patterns.
    for (const it of [...Object.values(this.slots), ...this.entries.map((e) => e.item)]) if (it?.type === 'skull') settleSkull(it);
    // A save from when the old greatsword was still about.
    delete this.slots.hands;
    for (const k of Object.keys(this.slots)) if (this.slots[k] && RETIRED(this.slots[k])) this.slots[k] = null;
    this.entries = this.entries.filter((e) => !RETIRED(e.item));
    // (A save keeps what it has, the old test kit's eight staffs, Aurora skull and gems too if it had them; nothing is put in.)
    if (!this.slots.main) {
      const staff = this.entries.find((e) => e.item.type === 'weapon');
      if (staff) { this.slots.main = staff.item; this.remove(staff); } else this.slots.main = rollStarterStaff(freshRng());
    }
    // Everyone carries a beacon stone: a save from before it was made is given one, tidied in if there's no room as it lies,
    // and with no room at all, owed till there is (giveBeacon).
    if (!seen) this.giveBeacon();
  }

  // The beacon stone into the pack, if it isn't there yet: true once it is.
  giveBeacon() {
    if (this.beacon()) { this.owesBeacon = false; return true; }
    const ok = this.add(beaconStone()) || (this.sort() && this.add(beaconStone()));
    this.owesBeacon = !ok;
    return ok;
  }

  // A new game: a common staff, of a different kind most games, a plain kite shield, and the beacon stone. No skull and no gems: the first
  // skull is the reward for Bram Kettle's errand (src/folk/quests.js bed_and_bell), and gems are found.
  startingKit() {
    const rng = freshRng();
    this.slots.main = rollStarterStaff(rng);
    this.slots.off = rollShield(rng, { base: 'kite_cross' });
    // And the beacon stone, in the pack's corner: home to Bellmourn's seal (src/items/beacon.js).
    this.entries.push({ item: beaconStone(), x: 0, y: 0 });
    if (!TEST_KIT) return;
    for (const base of ['crystal_staff', 'greenwood_staff', 'gnarled_crook']) this.add(rollWeapon(rng, { base, rarity: 2, sockets: 3 }));
    for (const base of Object.keys(SKULLS).slice(0, 3)) this.add(rollSkull(rng, { base, rarity: 3, sockets: 3 }));
    for (const kind of Object.keys(GEMS)) this.add(rollGem(rng, { kind, grade: 2 }));
    for (const base of Object.keys(ROBES).slice(0, 4)) this.add(rollRobe(rng, { base, rarity: 2 }));
  }
}
