"""Genera icona.ico da icona-B.png; 16, 24 e 32 pixel sono ridisegnati sulla griglia per restare nitidi."""
from PIL import Image, ImageDraw
N, B = (11, 11, 12, 255), (255, 255, 255, 255)
# rettangoli (x, y, larghezza, altezza): barra, gambo, quattro vignette, cornice
PICCOLE = {
    16: (4, [(2, 2, 12, 1), (7, 3, 2, 1), (4, 5, 3, 3), (9, 5, 3, 3), (4, 9, 3, 3), (9, 9, 3, 3), (2, 5, 1, 9), (13, 5, 1, 9), (2, 13, 12, 1)]),
    24: (5, [(3, 3, 18, 2), (11, 5, 2, 2), (7, 8, 4, 4), (13, 8, 4, 4), (7, 13, 4, 4), (13, 13, 4, 4), (3, 8, 2, 13), (19, 8, 2, 13), (3, 19, 18, 2)]),
    32: (7, [(5, 5, 22, 2), (15, 7, 2, 3), (10, 11, 5, 5), (17, 11, 5, 5), (10, 18, 5, 5), (17, 18, 5, 5), (5, 11, 2, 16), (25, 11, 2, 16), (5, 25, 22, 2)]),
}
def piccola(l):
    r, pezzi = PICCOLE[l]
    g = Image.new("RGBA", (l * 8, l * 8)); ImageDraw.Draw(g).rounded_rectangle((0, 0, l * 8 - 1, l * 8 - 1), r * 8, fill=N)
    im = g.resize((l, l), Image.LANCZOS); d = ImageDraw.Draw(im)
    for x, y, w, h in pezzi: d.rectangle((x, y, x + w - 1, y + h - 1), fill=B)
    return im
grande = Image.open("icona-B.png").convert("RGBA")
ims = [piccola(l) for l in PICCOLE] + [grande.resize((l, l), Image.LANCZOS) for l in (48, 64, 128, 256)]
ims[-1].save("icona.ico", append_images=ims[:-1], sizes=[i.size for i in ims])
t = Image.new("RGB", (820, 300), "#F5F5F3"); x = 20
for i, k in ((0, 10), (1, 8), (2, 6)):
    m = ims[i].resize((ims[i].width * k,) * 2, Image.NEAREST); t.paste(m, (x, 20), m); t.paste(ims[i], (x, 240), ims[i]); x += m.width + 30
t.paste(ims[3], (x, 20), ims[3]); t.save("icona-misure.png"); print(Image.open("icona.ico").info["sizes"])
