import os
from PIL import Image, ImageDraw, ImageFont

# Choose: "sleeping_tab", "pause_tab", or "zz_monogram"
SELECTED_STYLE = "zz_monogram"
OUTPUT_DIR = "icons"
SIZES = (16, 48, 128)
BASE_SIZE = 512  # Render at 4x resolution for crisp anti-aliased downscaling


def draw_sleeping_tab(size=BASE_SIZE):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Safe padding (~10% for Chrome Web Store guidelines)
    pad = int(size * 0.08)
    radius = int(size * 0.22)
    bg_color = (26, 115, 232, 255)  # Google Blue #1a73e8

    # Rounded background tile
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=bg_color,
    )

    # White browser tab outline
    tab_left = int(size * 0.22)
    tab_top = int(size * 0.24)
    tab_right = int(size * 0.78)
    tab_bottom = int(size * 0.76)
    stroke = max(4, int(size * 0.055))

    draw.rounded_rectangle(
        [tab_left, tab_top, tab_right, tab_bottom],
        radius=int(size * 0.09),
        outline=(255, 255, 255, 255),
        width=stroke,
    )

    # Top browser tab header bar
    header_y = int(size * 0.37)
    draw.line(
        [(tab_left, header_y), (tab_right, header_y)],
        fill=(255, 255, 255, 255),
        width=stroke,
    )

    # Crescent moon centered in the lower tab body
    cx = int(size * 0.49)
    cy = int(size * 0.56)
    r = int(size * 0.115)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255))
    draw.ellipse(
        [
            cx - r + int(r * 0.55),
            cy - r - int(r * 0.35),
            cx + r + int(r * 0.55),
            cy + r - int(r * 0.35),
        ],
        fill=bg_color,
    )

    return img


def draw_pause_tab(size=BASE_SIZE):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(size * 0.08)
    radius = int(size * 0.22)
    bg_color = (13, 148, 136, 255)  # Teal #0d9488

    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=bg_color,
    )

    # Bold white pause bars inside a soft circle
    circle_pad = int(size * 0.23)
    draw.ellipse(
        [circle_pad, circle_pad, size - circle_pad, size - circle_pad],
        outline=(255, 255, 255, 255),
        width=max(4, int(size * 0.055)),
    )

    bar_w = int(size * 0.075)
    bar_h = int(size * 0.24)
    gap = int(size * 0.06)
    cy = size // 2
    cx = size // 2

    # Left pause bar
    draw.rounded_rectangle(
        [cx - gap - bar_w, cy - bar_h // 2, cx - gap, cy + bar_h // 2],
        radius=bar_w // 3,
        fill=(255, 255, 255, 255),
    )
    # Right pause bar
    draw.rounded_rectangle(
        [cx + gap, cy - bar_h // 2, cx + gap + bar_w, cy + bar_h // 2],
        radius=bar_w // 3,
        fill=(255, 255, 255, 255),
    )

    return img


def draw_zz_monogram(size=BASE_SIZE):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(size * 0.08)
    radius = int(size * 0.22)
    bg_color = (15, 23, 42, 255)      # Deep Slate Navy #0f172a
    accent_color = (56, 189, 248, 255)  # Sky Cyan #38bdf8

    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=bg_color,
        outline=accent_color,
        width=max(4, int(size * 0.04)),
    )

    # Draw crisp geometric "z" and "Z" using thick vector strokes (no external font needed)
    stroke = max(5, int(size * 0.065))

    # Lowercase "z" (left-bottom)
    z1_x1, z1_y1 = int(size * 0.25), int(size * 0.46)
    z1_x2, z1_y2 = int(size * 0.45), int(size * 0.68)
    draw.line([(z1_x1, z1_y1), (z1_x2, z1_y1)], fill=(255, 255, 255, 255), width=stroke)
    draw.line([(z1_x2, z1_y1), (z1_x1, z1_y2)], fill=(255, 255, 255, 255), width=stroke)
    draw.line([(z1_x1, z1_y2), (z1_x2, z1_y2)], fill=(255, 255, 255, 255), width=stroke)

    # Uppercase "Z" (right-top, highlighted in cyan)
    z2_x1, z2_y1 = int(size * 0.50), int(size * 0.30)
    z2_x2, z2_y2 = int(size * 0.76), int(size * 0.60)
    draw.line([(z2_x1, z2_y1), (z2_x2, z2_y1)], fill=accent_color, width=stroke)
    draw.line([(z2_x2, z2_y1), (z2_x1, z2_y2)], fill=accent_color, width=stroke)
    draw.line([(z2_x1, z2_y2), (z2_x2, z2_y2)], fill=accent_color, width=stroke)

    return img


STYLE_BUILDERS = {
    "sleeping_tab": draw_sleeping_tab,
    "pause_tab": draw_pause_tab,
    "zz_monogram": draw_zz_monogram,
}


def main():
    if SELECTED_STYLE not in STYLE_BUILDERS:
        raise ValueError(f"Unknown style '{SELECTED_STYLE}'. Choose from {list(STYLE_BUILDERS)}")

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    master_icon = STYLE_BUILDERS[SELECTED_STYLE](BASE_SIZE)

    for target_size in SIZES:
        resized = master_icon.resize((target_size, target_size), Image.Resampling.LANCZOS)
        out_path = os.path.join(OUTPUT_DIR, f"icon{target_size}.png")
        resized.save(out_path, format="PNG")
        print(f"Saved {out_path} ({target_size}x{target_size})")


if __name__ == "__main__":
    main()
