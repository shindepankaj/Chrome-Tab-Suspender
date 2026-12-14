import os
from PIL import Image, ImageDraw

os.makedirs("icons", exist_ok=True)

def create_icon(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded blue background
    pad = max(1, size // 16)
    radius = size // 4
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=(26, 115, 232, 255)
    )

    # White browser tab outline
    t_pad = int(size * 0.22)
    b_pad = int(size * 0.78)
    draw.rounded_rectangle(
        [t_pad, t_pad, b_pad, b_pad],
        radius=max(2, size // 12),
        outline=(255, 255, 255, 255),
        width=max(2, size // 16)
    )

    # Crescent moon inside tab
    cx, cy = int(size * 0.48), int(size * 0.50)
    r = int(size * 0.14)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255))
    draw.ellipse(
        [cx - r + int(r * 0.55), cy - r - int(r * 0.35),
         cx + r + int(r * 0.55), cy + r - int(r * 0.35)],
        fill=(26, 115, 232, 255)
    )

    img.save(f"icons/icon{size}.png")

for s in (16, 48, 128):
    create_icon(s)
print("Icons generated in icons/")
