"""Fit the field guide's non-human creatures, then bake world-axis joint motion.

Inputs are dequantized Tripo exports (bind pose, any source animation discarded).
All distances below are fractions of standing height. Keep rigid pieces such as
the grate on their own joints. The runtime only needs the regular GLB player.
"""
import os
import numpy as np
from scipy.spatial import cKDTree

import atlas
import humanoids
from beasts import Skeleton, load, mesh_world, write_beast, up, yaw, roll, qmul
from rig_humanoid import bind_skin


def fade(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Fit:
    def __init__(self, doc, buf, ident):
        facing = 'diagonal' if ident == 'mastiff' else 'x'
        prims = mesh_world(doc, buf)
        p = np.concatenate([m[2] for m in prims])
        basis = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0]]) if facing == 'x' else np.eye(3)
        if facing == 'diagonal':
            t = np.radians(-51)
            basis = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
        basis = basis / np.ptp(p[:, 1])
        shift = (p.max(0) + p.min(0)) / 2
        shift[1] = p[:, 1].min()
        self.parts = [(i, j, (v - shift) @ basis.T, basis @ r, js, wt) for i, j, v, r, js, wt in prims]
        if ident == 'mantis':
            # The two metal sickles exported as loose islands. Socket each
            # grip on the outer knuckle before assigning forearm weights.
            for _, _, v, _, _, _ in self.parts:
                for side in [-1, 1]:
                    blade = (v[:, 0] * side > .25) & (v[:, 1] > .65)
                    metal = v[blade]
                    grip = np.median(metal[metal[:, 0] * side < .34], axis=0)
                    grip = metal[np.argmin(np.linalg.norm(metal - grip, axis=1))]
                    hand = v[(v[:, 0] * side > .115) & (v[:, 0] * side < .23) & (v[:, 1] < .78)]
                    socket = hand[np.argmin(np.linalg.norm(hand - [side*.175, .72, .22], axis=1))]
                    v[blade] += socket - grip
        self.p = np.concatenate([m[2] for m in self.parts])
        self.names, self.parent, self.pos, self.weights = [], [], [], []

    def bone(self, name, pivot, mask=0, parent='Body'):
        self.parent.append(self.names.index(parent) if self.names else -1)
        self.names.append(name)
        self.pos.append(pivot)
        self.weights.append(np.broadcast_to(mask, len(self.p)).astype(float))

    def finish(self, doc, buf):
        weights = np.array(self.weights).T
        weights[:, 0] = np.maximum(0, 1 - weights.sum(1))
        # Share weights across coincident seam vertices and soften joins.
        d, ix = cKDTree(self.p).query(self.p, k=10)
        blend = np.exp(-(d / .022) ** 2)
        weights = np.einsum('ij,ijk->ik', blend, weights[ix])
        joints = np.argsort(-weights, axis=1)[:, :4]
        w = np.take_along_axis(weights, joints, axis=1)
        w /= w.sum(1)[:, None]
        assert np.all(w >= 0) and np.isfinite(w).all() and np.allclose(w.sum(1), 1)
        rotations = np.tile(np.eye(3), (len(self.names), 1, 1))
        return bind_skin(doc, buf, self.parts, self.names, self.parent, rotations, np.array(self.pos), joints, w)


def fit(f, ident):
    x, y, z = f.p.T
    a = abs(x)
    f.bone('Body', [0, .48, 0])
    if ident == 'greatworm':
        # The sewer grate is one rigid piece. Stop bending below the first tooth.
        section = np.minimum(y * 12, 7)
        for j in range(1, 8):
            f.bone(f'Spine{j}', [0, j / 12, -.07], np.maximum(0, 1 - abs(section - j)),
                   'Body' if j == 1 else f'Spine{j-1}')
        f.bone('Grate', [0, .694, .276], fade(z, .08, .17) * fade(y, .33, .4), 'Spine7')
        f.weights[7] *= 1 - f.weights[-1]
        return
    if ident == 'wheel':
        # Wheel and spokes are welded to the upright in the source mesh.
        # A small rocking movement keeps those joins intact.
        f.bone('Hub', [0, .58, 0], fade(y, .31, .48) * fade(a, .4, .33))
    if ident == 'brass':
        f.bone('Pendulum', [0, .52, -.05], fade(a, .069, .032) * fade(y, .557, .478))
        f.bone('Dial', [0, .75, .105], fade(y, .44, .565))
    if ident == 'spore':
        f.bone('Caps', [0, .61, .05], fade(y, .61, .72))
    if ident == 'mantis':
        f.bone('Head', [0, .72, .09], fade(y, .72, .81) * fade(a, .17, .1))
    if ident == 'spiderqueen':
        f.bone('Crown', [0, .56, 0], fade(y, .56, .75))
    if ident == 'bell':
        bell = fade(z, .13, .23) * fade(y, .51, .57) * fade(y, .83, .77)
        f.bone('Head', [0, .77, .04], fade(y, .68, .84) * fade(a, .35, .2) * (1 - bell))
        f.bone('Chime', [0, .82, .25], bell, 'Head')
    if ident == 'storm_mother':
        f.bone('Head', [0, .72, 0], fade(y, .7, .86) * fade(a, .16, .1))
    if ident in ('quill', 'lantern', 'mastiff', 'rime'):
        f.bone('Head', [0, .66, .35], fade(z, .24, .55) * fade(y, .38, .65))
        f.bone('Tail', [0, .62, -.54], fade(z, -.56, -.79) * fade(y, .12, .38))
    for sign, side in [(-1, 'R'), (1, 'L')]:
        half = (sign * x >= 0)
        if ident in ('bell', 'storm_mother'):
            bird = ident == 'storm_mother'
            if bird:
                wing = fade(a, .105, .23) * fade(y, .3, .49) * half
                tip = fade(a, .38, .54)
                f.bone(side+'Wing', [sign*.13, .58, 0], wing * (1-tip))
                f.bone(side+'Tip', [sign*.41, .8, -.035], wing * tip, side+'Wing')
            else:
                f.bone(side+'Arm', [sign*.29, .71, -.07], half * fade(a, .205, .3) * fade(y, .35, .48))
            leg = half * fade(y, .465, .25) * fade(a, .0, .08)
            knee = fade(y, .24, .15)
            f.bone(side+'Leg', [sign*.14, .39, -.06], leg * (1-knee))
            f.bone(side+'Knee', [sign*.14, .21, .02], leg * knee, side+'Leg')
        elif ident in ('quill', 'lantern', 'mastiff', 'rime'):
            for fore, label in [(1, 'F'), (-1, 'B')]:
                # Opposite legs share a diagonal stride. The tail stays free.
                leg = half * fade(fore*z, -.01, .13) * fade(y, .62, .32) * fade(a, 0, .06)
                if fore < 0:
                    leg *= fade(z, -.81, -.65)
                knee = fade(y, .32, .19)
                pivot = .34 if fore > 0 else -.33
                f.bone(side+label, [sign*.12, .54, pivot], leg * (1-knee))
                f.bone(side+label+'Knee', [sign*.12, .27, pivot], leg*knee, side+label)
        else:
            fit_other(f, ident, sign, side, half, x, y, z, a)

def fit_other(f, ident, sign, side, half, x, y, z, a):
    if ident in ('wheel', 'brass'):
        if ident == 'wheel':
            f.bone(side+'Arm', [sign*.35, .61, 0], half * fade(a, .32, .4))
            leg = half * fade(y, .146, .087)
            f.bone(side+'Leg', [sign*.1, .13, 0], leg)
        else:
            leg = half * fade(a, .05, .1) * fade(y, .56, .46)
            knee = fade(y, .33, .24)
            f.bone(side+'Leg', [sign*.12, .51, .01], leg * (1-knee))
            f.bone(side+'Knee', [sign*.15, .29, 0], leg * knee, side+'Leg')
        return
    if ident == 'mantis':
        f.bone(side+'Arm', [sign*.067, .66, .11], half * fade(a, .057, .112) * fade(y, .45, .51))
        leg = half * fade(a, .053, .125) * fade(y, .52, .42)
        angles, h = [-22, 29], .29
    elif ident == 'spiderqueen':
        leg = half * fade(a, .072, .178) * fade(y, .65, .52)
        angles, h = [-63, -25, 25, 63], .39
    elif ident == 'salt':
        leg = half * fade(a, .15, .29) * fade(y, .39, .28)
        f.bone(side+'Arm', [sign*.218, .433, .1], half * fade(a, .17, .29) * fade(y, .38, .56))
        angles, h = [-35, 0, 33], .24
    else:
        assert ident == 'spore'
        leg = half * fade(a, .13, .29) * fade(y, .39, .29)
        angles, h = [-41, -6, 39], .28
    # Each leg sweeps a sector about the abdomen. Smooth the boundaries
    # where a pair of roots share a patch of the shell.
    theta = np.degrees(np.arctan2(z, a))
    sector = np.exp(-((theta[:, None] - angles) / 12) ** 2)
    sector /= sector.sum(1)[:, None]
    for n, angle in enumerate(angles):
        f.bone(side+'Foot'+str(n), [sign*.14, h, .2*np.sin(np.radians(angle))], leg * sector[:, n])


def motion(sk, ident, name, duration):
    t = np.linspace(0, duration, round(duration * 30) + 1)
    u = t / duration
    phase = 2 * np.pi * u
    g = np.zeros((len(t), sk.J, 4))
    g[:, :, 3] = 1
    r = np.zeros((len(t), 3))

    def turn(j, pitch=0, swivel=0, bank=0):
        if j in sk.names:
            g[:, sk.names.index(j)] = qmul(qmul(up(pitch+0*u), yaw(swivel+0*u)), roll(bank+0*u))

    move = name in ('walk', 'run', 'fly')
    fast = name in ('run', 'fly')
    attack = name.startswith('atk')
    shout = name in ('roar', 'breath')
    wind = fade(u, 0, .28) * fade(u, .49, .28) * attack
    strike = fade(u, .28, .47) * fade(u, 1, .57) * attack
    cross = (-1 if name == 'atk2' else 1) * (wind - strike)
    flare = fade(u, 0, .35) * fade(u, 1, .79) * shout
    fall = fade(u, .05, .79) * (name == 'death')
    hit = fade(u, 0, .22) * fade(u, 1, .22) * (name == 'hit')
    leap = np.sin(np.pi*u)**2 * (name == 'jump')
    breath = np.sin(phase) * name.startswith('idle')
    step = np.sin(phase) * move
    r[:, 1] = (.005*breath + (.028 if fast else .016)*step**2 + .22*leap
               - .038*wind + .023*strike - .26*fall)
    r[:, 2] = -.067*wind + .136*strike - .064*hit
    turn('Body', 8*wind - 11*strike + 9*hit + 4*flare, 9*cross, 2*step + 74*fall)
    turn('Head', 2*breath + 12*flare - 9*strike + 6*wind - 3*step, 4*breath - 7*cross)
    turn('Tail', 5*breath + 9*step, 11*breath + 15*step + 18*cross)
    turn('Chime', 8*breath + 17*step - 28*cross + 23*flare*np.sin(phase*3))
    turn('Hub', 0, 0, 4*breath + 6*step + 9*cross)
    turn('Caps', 4*breath - 12*cross, 5*step, 6*flare*np.sin(phase*3))
    turn('Crown', 3*breath + 11*flare - 8*strike, 4*step + 10*cross)
    turn('Dial', 0, 0, 5*breath - 8*step - 14*cross)
    turn('Pendulum', 0, 0, 11*breath + 20*step + 48*cross)
    for sign, side in [(-1, 'R'), (1, 'L')]:
        swing = step * sign
        stride = (31 if fast else 21) * swing
        turn(side+'Leg', stride - 16*leap + 18*fall)
        turn(side+'Knee', -18*np.maximum(0, swing) - 14*leap)
        for label, s in [('F', 1), ('B', -1)]:
            lift = np.maximum(0, s*sign*np.cos(phase)) * move
            turn(side+label, s*stride + 9*s*lift + 11*s*leap)
            turn(side+label+'Knee', -s*(24*lift + 25*leap + 28*fall))
        for n in range(4):
            gait = swing * (-1)**n
            lift = np.maximum(0, sign*(-1)**n*np.cos(phase)) * move
            turn(side+'Foot'+str(n), 8*gait, -sign*19*gait,
                 sign*(12*lift + 19*leap + 7*wind - 24*fall))
        lead = sign == (-1 if name == 'atk2' else 1) or name == 'atk3'
        turn(side+'Arm', -stride*.61 + (22*wind - 31*strike if lead else 7*cross) + 7*flare,
             -sign*(14*strike - 6*wind), sign*(3*breath + 12*flare + 9*wind))
        flap = (32 if fast else 18)*step + 6*breath + 14*wind - 32*strike + 17*flare
        turn(side+'Wing', 0, sign*(10*wind - 17*strike), sign*(flap - 43*fall))
        turn(side+'Tip', 0, 0, sign*(flap*.32 - 17*np.cos(phase)*move))
    if ident == 'storm_mother':
        r[:, 1] += (.22 + .064*np.cos(phase)) * (name == 'fly')
    if ident == 'greatworm':
        turn('Body', 0, 0, 0)
        r[:, 1] -= 1.06*(fade(u, 0, 1)*(name == 'burrow') + fade(u, 1, 0)*(name == 'emerge'))
        for j in range(1, 8):
            sway = np.sin(phase - j*.47)
            turn(f'Spine{j}', 2*wind - 5*strike + 1.5*flare + 2*hit - 9*fall + .64*sway,
                 (3*cross if j > 3 else 0), sway*(2.8 if move else 1.25))
        turn('Grate', 0, 0, 5*breath + 19*cross + 28*flare)
    return t, g, r


def bake(e, src):
    ident = e['id']
    doc, buf = load(str(src))
    f = Fit(doc, buf, ident)
    fit(f, ident)
    buf = f.finish(doc, buf)
    sk = Skeleton(doc, buf)
    durations = dict(idle=3.6, walk=1.06, run=.61, hit=.52, death=1.72,
                     atk1=1.05, atk2=1.18, atk3=1.4, roar=1.94, jump=.9)
    extra = {}
    kind = 'beast'
    if ident == 'storm_mother':
        durations.update(fly=.84)
    if ident == 'spiderqueen':
        kind = 'spider'
    if ident == 'greatworm':
        kind = 'worm'
        durations.update(burrow=1.8, emerge=1.8, breath=2.6, atk4=1.7)
        extra.update(breath='acid', mouth='Grate', mouthDir=[0, .2, 1], mouthOff=0, breathWin=[.2, .9])
    entry = dict(id=e['model'], kind=kind, height=e['height'], group=e['group'])
    clips = {name: motion(sk, ident, name, duration) for name, duration in durations.items()}
    meta = write_beast(entry, sk, doc, buf, clips, extra)
    atlas.merge(entry['id'])
    meta['bytes'] = os.path.getsize(os.path.join(humanoids.OUT, entry['id']+'.glb'))
    humanoids.save_roster([meta])
