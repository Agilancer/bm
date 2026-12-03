"""Cuts the trailer together from the filmed shots (tools/trailer/film.mjs), the title cards (titles.py) and the music.

    python tools/trailer/edit.py FRAMES_DIR CARDS_DIR MUSIC OUT.mp4 [--draft]

The cut is the EDL below: each clip is a shot's frames from `in` for `len` seconds (at `speed`, 1 = as filmed), with a card
laid over it if it has one. Cards over black are clips with shot None. Everything is graded the same way (a little contrast,
warm highlights and cool shadows, a vignette) and letterboxed to 2.39:1 inside the 1920x1080 frame. The music is Sentient
Plague (Vectorclad's soundtrack, THEDEMONMECHANIZEDMACHINEDESTROYER): its intro, then on from the bar at 112.2 s to its end,
with the game's own church bells (assets/title/title_bells.mp3) over the opening and the logo.
--draft: half size, fast, for looking at the cut. --edl=PATH: another cut than edl.json beside this.
"""
import json
import os
import subprocess
import sys

FPS = 30
W, H = 1920, 1080


def run(cmd):
    print(' '.join(cmd[:6]), '...')
    subprocess.run(cmd, check=True)


def frames_of(d):
    return sorted(f for f in os.listdir(d) if f.endswith('.png'))


def clip(frames_dir, cards_dir, tmp, i, c, draft):
    """One clip as a short lossless-ish file: its frames, sped, graded, with its card faded in and out over it."""
    out = os.path.join(tmp, f'c{i:03d}.mp4')
    n = int(round(c['len'] * FPS))
    vf = []
    inputs = []
    if c.get('shot'):
        d = os.path.join(frames_dir, c['shot'])
        have = len(frames_of(d))
        speed = c.get('speed', 1)
        start = c.get('in', 0)
        inputs += ['-framerate', str(FPS * speed), '-start_number', str(int(start * FPS)), '-i', os.path.join(d, '%05d.png')]
        if have < int(start * FPS) + int(n * speed):
            print(f"  note: {c['shot']} has {have} frames, the clip wants {int(start * FPS) + int(n * speed)}: held on its last")
        base = f"[0:v]fps={FPS},tpad=stop_mode=clone:stop_duration={c['len']},trim=duration={c['len']},setpts=PTS-STARTPTS"
        # A slow push in, for a still-feeling shot.
        if c.get('push'):
            z = c['push']
            base += f",scale={int(W * (1 + z))}:-1,crop={W}:{H}:(iw-{W})/2+0*t:(ih-{H})/2,zoompan=z='1+{z}*on/{n}':d=1:s={W}x{H}:fps={FPS}"
    else:
        inputs += ['-f', 'lavfi', '-i', f"color=c=black:s={W}x{H}:r={FPS}:d={c['len']}"]
        base = '[0:v]setpts=PTS-STARTPTS'
    # The grade.
    grade = ("eq=contrast=1.07:saturation=1.06:gamma=0.98,"
             "colorbalance=rs=-0.03:gs=-0.01:bs=0.04:rh=0.04:gh=0.01:bh=-0.04,"
             "vignette=angle=PI/4.6,"
             # A fine moving grain, as film has: it hides the banding in dark skies and dungeon gloom.
             "noise=c0s=5:c0f=t+u:c1s=2:c2s=2:allf=t")
    chain = f"{base},{grade}" if c.get('shot') else base
    # A dark shot lifted out of its gloom (its shadows, not its lamps).
    if c.get('lift'):
        chain += f",eq=gamma={c['lift']}:saturation=1.04"
    if c.get('dark'):
        chain += f",eq=brightness={-c['dark']}"
    k = 1
    if c.get('card'):
        inputs += ['-loop', '1', '-t', str(c['len']), '-i', os.path.join(cards_dir, f"{c['card']}.png")]
        a, b = c.get('card_in', 0.0), c.get('card_out', c['len'])
        fi = c.get('card_fade', 0.5)
        card = f"[{k}:v]format=rgba,fade=t=in:st={a}:d={fi}:alpha=1,fade=t=out:st={max(a, b - fi)}:d={fi}:alpha=1"
        if c.get('card_drift'):
            # A slow grow while it's up, as trailers' words do.
            card += f",scale=w='iw*(1+{c['card_drift']}*t/{c['len']})':h=-1:eval=frame,crop={W}:{H}"
        chain = f"{chain}[bg];{card}[cd];[bg][cd]overlay=(W-w)/2:(H-h)/2:format=auto"
        k += 1
    # Fades at its ends, to and from black.
    if c.get('fade_in'):
        chain += f",fade=t=in:st=0:d={c['fade_in']}"
    if c.get('fade_out'):
        chain += f",fade=t=out:st={c['len'] - c['fade_out']}:d={c['fade_out']}"
    # A white flash in, for a hit on the music.
    if c.get('flash'):
        chain += f",fade=t=in:st=0:d={c['flash']}:color=white"
    # Letterbox: 2.39:1 inside 16:9.
    bar = int((H - W / 2.39) / 2)
    chain += f",drawbox=x=0:y=0:w={W}:h={bar}:color=black:t=fill,drawbox=x=0:y={H - bar}:w={W}:h={bar}:color=black:t=fill"
    if draft:
        chain += ',scale=960:540'
    chain += ',format=yuv420p[v]'
    run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', chain, '-map', '[v]', '-frames:v', str(n),
         '-c:v', 'libx264', '-preset', 'ultrafast' if draft else 'fast', '-crf', '24' if draft else '10', '-r', str(FPS), out])
    return out


def main():
    frames_dir, cards_dir, music, out = sys.argv[1:5]
    draft = '--draft' in sys.argv
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(os.path.dirname(here))
    edl_path = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--edl=')), os.path.join(here, 'edl.json'))
    edl = json.load(open(edl_path))
    tmp = os.path.join(os.path.dirname(os.path.abspath(out)), 'edit_tmp')
    os.makedirs(tmp, exist_ok=True)
    clips = [clip(frames_dir, cards_dir, tmp, i, c, draft) for i, c in enumerate(edl['clips'])]
    with open(os.path.join(tmp, 'list.txt'), 'w') as f:
        for p in clips:
            f.write(f"file '{p}'\n")
    picture = os.path.join(tmp, 'picture.mp4')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', os.path.join(tmp, 'list.txt'), '-c', 'copy', picture])
    total = sum(c['len'] for c in edl['clips'])
    # The music: its intro to the bar at `a`, then on from the bar at `b`, joined over a beat; the bells over the start and the end.
    m = edl['music']
    bells = os.path.join(root, 'assets', 'title', 'title_bells.mp3')
    a, b, xf = m['cut_from'], m['cut_to'], m['xfade']
    af = (f"[0:a]atrim=0:{a + xf},asetpts=PTS-STARTPTS[m1];"
          f"[1:a]atrim={b}:{m.get('end', 9999)},asetpts=PTS-STARTPTS[m2];"
          f"[m1][m2]acrossfade=d={xf}:c1=tri:c2=tri,volume={m.get('gain', 1.0)}[mus];"
          f"[2:a]volume={m.get('bells_gain', 0.8)},afade=t=out:st={m.get('bells_len', 9) - 2}:d=2,atrim=0:{m.get('bells_len', 9)}[b1];"
          f"[3:a]volume={m.get('bells_gain', 0.8)},adelay={int(m['bells_end_at'] * 1000)}|{int(m['bells_end_at'] * 1000)}[b2];"
          f"[mus][b1][b2]amix=inputs=3:duration=first:normalize=0,afade=t=in:d=0.3,afade=t=out:st={total - m.get('fade_out', 2.5)}:d={m.get('fade_out', 2.5)},"
          f"atrim=0:{total},alimiter=limit=0.95[a]")
    run(['ffmpeg', '-v', 'error', '-y', '-i', music, '-i', music, '-i', bells, '-i', bells, '-filter_complex', af, '-map', '[a]',
         '-c:a', 'aac', '-b:a', '320k', os.path.join(tmp, 'audio.m4a')])
    run(['ffmpeg', '-v', 'error', '-y', '-i', picture, '-i', os.path.join(tmp, 'audio.m4a'), '-map', '0:v', '-map', '1:a',
         '-c:v', 'libx264', '-preset', 'veryfast' if draft else 'slow', '-crf', '26' if draft else '16', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
         '-c:a', 'copy', '-movflags', '+faststart', '-shortest', out])
    print('wrote', out, f'{total:.2f} s')


if __name__ == '__main__':
    main()
