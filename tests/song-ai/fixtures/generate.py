#!/usr/bin/env python3
"""Generate deterministic synthetic geometric raster fixtures, never user art.
Pillow is only an offline fixture tool, not an application dependency."""
from pathlib import Path
from PIL import Image, ImageDraw
import hashlib
import json

root = Path(__file__).resolve().parent

def sample(w, h, offset=0):
    img = Image.new("RGB", (w, h), "#1a2848")
    draw = ImageDraw.Draw(img)
    draw.rectangle((w//7,h//9,w//2,h//2),fill="#b47091")
    draw.ellipse((w//3-offset,h//3,w*3//4-offset,h*3//4),fill="#f8cf90")
    draw.line((0,h-1,w-1,0),fill="#2be7e7",width=13)
    return img

for name,fmt,w,h in (
    ("static-square.png","PNG",1024,1024),
    ("static-landscape.jpg","JPEG",1536,1024),
    ("static-portrait.webp","WEBP",1024,1536),
):
    sample(w,h).save(root/name,fmt)

for fmt,ext in (("PNG","png"),("WEBP","webp")):
    sample(1024,1024).save(root/f"animated-square.{ext}",fmt,save_all=True,
                         append_images=[sample(1024,1024,120)],duration=200,loop=0)
with Image.open(root/"static-landscape.jpg") as image:
    image.save(root/"progressive-landscape.jpg","JPEG",progressive=True)
report={}
for file in sorted(p for p in root.iterdir() if p.suffix in (".png",".webp",".jpg")):
    with Image.open(file) as im:
        im.load()
        report[file.name]=dict(bytes=file.stat().st_size,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                               size=list(im.size),format=im.format,frames=getattr(im,"n_frames",1))
(root/"manifest.json").write_text(json.dumps(report, indent=2)+"\n")
