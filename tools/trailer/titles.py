"""Title cards for the trailer: gold lettering on transparent 1920x1080 PNGs, laid over the footage by tools/trailer/edit.py.

    python tools/trailer/titles.py OUT_DIR FONT_DIR

FONT_DIR holds Cinzel-400.ttf, Cinzel-700.ttf and Cinzel-900.ttf (Cinzel, SIL Open Font License, the game's own title face).
Each card is written as OUT_DIR/<key>.png. The logo is the game's own (assets/title/bellmourn.webp).
"""
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

W, H = 1920, 1080
GOLD = (236, 200, 120)
GOLD_HI = (255, 236, 186)

# key: (lines, size, weight, tracking, where)  where: 'mid' (the middle), 'low' (a lower third), 'top'
CARDS = {
    'presents': (['BLASTORAMA GAMING PRESENTS'], 30, 400, 0.42, 'mid'),
    'dead': (['THE DEAD ARE RISING'], 64, 700, 0.30, 'mid'),
    'throne': (['AND VELSCOUR', 'WAITS ON HIS THRONE'], 58, 700, 0.26, 'mid'),
    'wizard': (['ONE WIZARD'], 76, 700, 0.30, 'mid'),
    'spells': (['SIXTY SPELLS', 'SIX SCHOOLS OF MAGIC'], 54, 700, 0.26, 'mid'),
    'company': (['A COMPANY', 'AT YOUR BACK'], 64, 700, 0.28, 'mid'),
    'surf': (['RIDE THE SHIELD'], 70, 700, 0.30, 'mid'),
    'delves': (['TWENTY-FIVE DUNGEONS'], 66, 700, 0.28, 'mid'),
    'gods': (['FACE THE ELDER DRAGON GODS'], 54, 700, 0.24, 'mid'),
    'phobos': (['CITY STATE PHOBOS'], 70, 700, 0.30, 'mid'),
    'castle': (['CASTLE VELSCOUR'], 78, 900, 0.30, 'mid'),
    'end': (['PLAY IT IN YOUR BROWSER'], 30, 400, 0.40, 'low'),
}


def tracked(draw, text, font, tracking):
    """Width of a line with `tracking` (a share of the font size) between letters."""
    size = font.size
    w = 0
    for i, ch in enumerate(text):
        w += draw.textlength(ch, font=font)
        if i < len(text) - 1:
            w += size * tracking
    return w


def draw_line(draw, x, y, text, font, tracking, fill):
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + font.size * tracking


def card(lines, size, weight, tracking, where, fonts):
    font = ImageFont.truetype(os.path.join(fonts, f'Cinzel-{weight}.ttf'), size)
    text = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(text)
    gap = int(size * 0.42)
    asc, desc = font.getmetrics()
    lh = asc + desc
    total = len(lines) * lh + (len(lines) - 1) * gap
    y0 = {'mid': (H - total) // 2, 'low': int(H * 0.78) - total // 2, 'top': int(H * 0.2)}[where]
    for i, ln in enumerate(lines):
        w = tracked(d, ln, font, tracking)
        draw_line(d, (W - w) / 2, y0 + i * (lh + gap), ln, font, tracking, GOLD + (255,))
    # A warm glow under it, and a lighter edge along its top: gilt, not flat yellow.
    alpha = text.split()[3]
    glow = Image.new('RGBA', (W, H), (255, 170, 70, 0))
    glow.putalpha(alpha.filter(ImageFilter.GaussianBlur(size * 0.28)).point(lambda v: int(v * 0.55)))
    shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    # (Two shadows: a tight one for the letters' edges, and a wide soft one so they read over a bright sky.)
    tight = alpha.filter(ImageFilter.GaussianBlur(size * 0.12)).point(lambda v: int(v * 0.75))
    wide = alpha.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(size * 0.7)).point(lambda v: min(150, int(v * 2.2)))
    shade.putalpha(ImageChops.lighter(tight, wide))
    hi = Image.new('RGBA', (W, H), GOLD_HI + (0,))
    hi.putalpha(alpha.transform((W, H), Image.AFFINE, (1, 0, 0, 0, 1, int(size * 0.03))).point(lambda v: int(v * 0.45)))
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out.alpha_composite(shade)
    out.alpha_composite(glow)
    out.alpha_composite(text)
    hi_masked = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    hi_masked.paste(hi, (0, 0), Image.composite(hi.split()[3], Image.new('L', (W, H), 0), alpha))
    out.alpha_composite(hi_masked)
    return out


def logo(root):
    """The game's logo, centred, about 62% of the width, with its own soft glow."""
    im = Image.open(os.path.join(root, 'assets', 'title', 'bellmourn.webp')).convert('RGBA')
    tw = int(W * 0.62)
    im = im.resize((tw, int(im.height * tw / im.width)), Image.LANCZOS)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    x, y = (W - im.width) // 2, (H - im.height) // 2 - 30
    glow = Image.new('RGBA', (W, H), (255, 170, 70, 0))
    a = Image.new('L', (W, H), 0)
    a.paste(im.split()[3], (x, y))
    glow.putalpha(a.filter(ImageFilter.GaussianBlur(26)).point(lambda v: int(v * 0.5)))
    out.alpha_composite(glow)
    out.alpha_composite(im, (x, y))
    return out, (x, y, im.width, im.height)


def main():
    out_dir, fonts = sys.argv[1], sys.argv[2]
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    os.makedirs(out_dir, exist_ok=True)
    for key, spec in CARDS.items():
        card(*spec, fonts).save(os.path.join(out_dir, f'{key}.png'))
    lg, box = logo(root)
    lg.save(os.path.join(out_dir, 'logo.png'))
    with open(os.path.join(out_dir, 'logo_box.txt'), 'w') as f:
        f.write(' '.join(map(str, box)))
    # The studio's own card from the game's title (assets/title/blastorama.webp), as the game shows it.
    for name in ('blastorama', 'herrington'):
        im = Image.open(os.path.join(root, 'assets', 'title', f'{name}.webp')).convert('RGBA')
        tw = int(W * 0.5)
        im = im.resize((tw, int(im.height * tw / im.width)), Image.LANCZOS)
        o = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        o.alpha_composite(im, ((W - im.width) // 2, (H - im.height) // 2))
        o.save(os.path.join(out_dir, f'{name}.png'))
    print('cards in', out_dir)


if __name__ == '__main__':
    main()
