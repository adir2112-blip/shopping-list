"""קנינו+ : מייצר את כל האייקונים (אתר + אנדרואיד) מציור אחד ב-PIL."""
import os, sys
from PIL import Image, ImageDraw

S = 4096  # ציור ברזולוציה גבוהה ואז הקטנה (החלקת קצוות)
G1, G2 = (0x14, 0xA0, 0x6F), (0x07, 0x57, 0x3C)
GOLD, DARK, CHECK = (0xF5, 0xB8, 0x41), (0x07, 0x57, 0x3C), (0x0E, 0x7A, 0x55)

def gradient(size):
    im = Image.new('RGB', (size, size))
    px = im.load()
    for y in range(size):
        for x in range(size):
            pass
    # אלכסוני מהיר: שורה אחרי שורה עם ממוצע
    d = ImageDraw.Draw(im)
    for i in range(2 * size):
        t = i / (2 * size - 1)
        c = tuple(int(G1[k] + (G2[k] - G1[k]) * t) for k in range(3))
        d.line([(i, 0), (0, i)], fill=c, width=2)
    return im

def artwork(size, scale=1.0, badge=True):
    """הסל + הוי + הפלוס על שקוף. scale = כמה מהקנבס הציור תופס."""
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    u = size / 1024 * scale
    ox = oy = size * (1 - scale) / 2
    P = lambda x, y: (ox + x * u, oy + y * u)
    # ידית
    r = 118
    d.arc([P(512 - r, 372 - r), P(512 + r, 372 + r)], 180, 360, fill='white', width=int(54 * u))
    # גוף הסל (טרפז עם פינות מעוגלות למטה)
    body = [P(250, 372), P(774, 372), P(722, 742), P(302, 742)]
    d.polygon(body, fill='white')
    d.rounded_rectangle([P(300, 640), P(724, 770)], radius=int(48 * u), fill='white')
    # וי
    d.line([P(392, 556), P(482, 646), P(646, 482)], fill=CHECK, width=int(70 * u), joint='curve')
    for x, y in [(392, 556), (646, 482)]:
        rr = 35 * u; cx, cy = P(x, y); d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=CHECK)
    if badge:
        cx, cy = P(772, 282)
        R = 132 * u
        d.ellipse([cx - R - 26 * u, cy - R - 26 * u, cx + R + 26 * u, cy + R + 26 * u], fill=(0x0B, 0x6B, 0x4B))
        d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=GOLD)
        a, w = 70 * u, 34 * u
        d.rounded_rectangle([cx - a, cy - w / 2, cx + a, cy + w / 2], radius=w / 2, fill=DARK)
        d.rounded_rectangle([cx - w / 2, cy - a, cx + w / 2, cy + a], radius=w / 2, fill=DARK)
    return im

def icon(rounded=True, scale=0.92):
    bg = gradient(S).convert('RGBA')
    bg.alpha_composite(artwork(S, scale))
    if rounded:
        mask = Image.new('L', (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.225), fill=255)
        out = Image.new('RGBA', (S, S), (0, 0, 0, 0)); out.paste(bg, (0, 0), mask); return out
    return bg

web = sys.argv[1]; res = sys.argv[2]
full = icon(rounded=True)
square = icon(rounded=False, scale=0.92)
mask_ = icon(rounded=False, scale=0.72)   # maskable: הציור בתוך אזור בטוח
for n, im in [(1024, full), (512, full), (192, full), (32, full)]:
    im.resize((n, n), Image.LANCZOS).save(os.path.join(web, f'icon-{n}.png'), optimize=True)
for n in (1024, 512):
    mask_.resize((n, n), Image.LANCZOS).convert('RGB').save(os.path.join(web, f'icon-maskable-{n}.png'), optimize=True)
full.resize((64, 64), Image.LANCZOS).save(os.path.join(web, '..', 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
# אנדרואיד: אייקון רגיל/עגול + חזית לאייקון מסתגל (108dp, אזור בטוח 66dp)
fg = artwork(S, 0.60)
for dname, n in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    folder = os.path.join(res, 'mipmap-' + dname)
    square.resize((n, n), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher.png'))
    rnd = icon(rounded=False, scale=0.80).resize((n, n), Image.LANCZOS)
    m = Image.new('L', (n, n), 0); ImageDraw.Draw(m).ellipse([0, 0, n - 1, n - 1], fill=255)
    o = Image.new('RGBA', (n, n), (0, 0, 0, 0)); o.paste(rnd, (0, 0), m); o.save(os.path.join(folder, 'ic_launcher_round.png'))
    fg.resize((int(n * 2.25), int(n * 2.25)), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher_foreground.png'))
print('ok')
