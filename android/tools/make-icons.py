"""Draws the NetPath AI app icon and writes every Android icon resource.

The icon is the site's node-graph mark: four white nodes joined to a dark centre
node by thick spokes, on the brand orange tile.

Run from the android/ folder:  python3 tools/make-icons.py
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

BRAND = (255, 60, 0, 255)
NODE_DARK = (26, 22, 18, 255)
NODE_LIGHT = (255, 255, 255, 255)

BASE = 512          # design grid, matches the source artwork
DRAW = 2048         # working canvas, downsampled at the end

CENTER = (256.0, 256.0)
NODE_DISTANCE = 150.0
NODE_RADIUS = 30.0
SPOKE_HALF_WIDTH = 14.0
TILT = math.radians(5.0)


def scaled(value: float) -> float:
    return value * DRAW / BASE


def node_points() -> list[tuple[float, float]]:
    """Four nodes on the diagonals, the whole cross tilted a few degrees."""
    points = []
    for degrees in (225.0, 315.0, 45.0, 135.0):
        angle = math.radians(degrees) + TILT
        x = CENTER[0] + NODE_DISTANCE * math.cos(angle)
        y = CENTER[1] + NODE_DISTANCE * math.sin(angle)
        points.append((scaled(x), scaled(y)))
    return points


def draw_graph(size: int, scale: float = 1.0) -> Image.Image:
    """The node graph on a transparent square of `size` pixels."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = size / 2.0, size / 2.0
    k = size / DRAW * scale

    points = [((x - DRAW / 2) * k + cx, (y - DRAW / 2) * k + cy) for x, y in node_points()]
    half = SPOKE_HALF_WIDTH * DRAW / BASE * k
    radius = NODE_RADIUS * DRAW / BASE * k

    for x, y in points:
        # A thick spoke from the centre to the node, squared at both ends.
        dx, dy = x - cx, y - cy
        length = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / length * half, dx / length * half
        d.polygon(
            [
                (cx + nx, cy + ny),
                (x + nx, y + ny),
                (x - nx, y - ny),
                (cx - nx, cy - ny),
            ],
            fill=NODE_DARK,
        )

    d.ellipse(
        [cx - radius, cy - radius, cx + radius, cy + radius],
        fill=NODE_LIGHT,
    )
    for x, y in points:
        d.ellipse([x - radius, y - radius, x + radius, y + radius], fill=NODE_LIGHT)

    centre = radius * 1.5
    d.ellipse([cx - centre, cy - centre, cx + centre, cy + centre], fill=NODE_DARK)
    return layer


def legacy_icon(size: int) -> Image.Image:
    """Rounded brand tile with the graph, for launchers without adaptive icons."""
    tile = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    ImageDraw.Draw(tile).rounded_rectangle(
        [0, 0, DRAW - 1, DRAW - 1],
        radius=scaled(100),
        fill=BRAND,
    )
    tile.alpha_composite(draw_graph(DRAW, scale=0.82))
    return tile.resize((size, size), Image.LANCZOS)


def main() -> None:
    base = Path(__file__).resolve().parent.parent
    res = base / "app/src/main/res"

    # Adaptive foreground: the graph alone, inside the 66% safe zone of the
    # 108dp layer, so launcher shapes never clip a node.
    foreground = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
    foreground.alpha_composite(draw_graph(432, scale=0.72))
    (res / "drawable-xxxhdpi").mkdir(parents=True, exist_ok=True)
    save_png(foreground, res / "drawable-xxxhdpi/ic_launcher_foreground.png")

    (res / "drawable").mkdir(parents=True, exist_ok=True)
    save_png(legacy_icon(512), res / "drawable/app_icon.png")

    for density, pixels in (
        ("mdpi", 48),
        ("hdpi", 72),
        ("xhdpi", 96),
        ("xxhdpi", 144),
        ("xxxhdpi", 192),
    ):
        folder = res / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        save_png(legacy_icon(pixels), folder / "ic_launcher.png")


def save_png(image: Image.Image, path: Path) -> None:
    """Small files: the artwork is three flat colours plus antialiasing."""
    image.quantize(colors=48, method=Image.FASTOCTREE).save(path, optimize=True)


if __name__ == "__main__":
    main()
