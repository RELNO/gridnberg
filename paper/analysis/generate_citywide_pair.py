#!/usr/bin/env python3
"""Compose the user-exported citywide maps into the paper's paired PNG.

The map pixels come directly from the QGIS exports. This script only adds
compact in-map legends and places the two square panels side by side; it does
not resample or recolor either scientific map.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
FIGURES = ROOT / "paper" / "figures"
ELEVATION_PATH = FIGURES / "gridnberg-elevation-map.png"
GRADE_PATH = FIGURES / "gridnberg-grade-map.png"
OUTPUT_PATH = FIGURES / "gridnberg-citywide-pair.png"

# Five-class QGIS ramp used in both supplied maps.
COLORS = ["#03051a", "#611f53", "#cb1b4f", "#f58860", "#faebdd"]
ELEVATION_LABELS = ["-0.3–5.3", "5.3–10", "10–16.5", "16.5–25.5", "25.5–121.1"]
GRADE_LABELS = ["0–5", "5–8.33", "8.33–15", "15–25", ">25"]

GAP = 16
LEGEND_X = 24
LEGEND_Y = 24
LEGEND_WIDTH = 326
LEGEND_HEIGHT = 230


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    """Use a system sans-serif font, with a portable fallback."""
    candidates = [
        Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf")
        if bold
        else Path("/System/Library/Fonts/Supplemental/Arial.ttf"),
        Path("/System/Library/Fonts/Supplemental/Helvetica.ttc"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
        if bold
        else Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ]
    for path in candidates:
        if path.exists():
            return ImageFont.truetype(str(path), size=size)
    return ImageFont.load_default()


TITLE_FONT = load_font(22, bold=True)
LABEL_FONT = load_font(20)


def add_legend(image: Image.Image, title: str, labels: list[str]) -> Image.Image:
    """Overlay a compact legend in the map's unobtrusive upper-left area."""
    panel = image.convert("RGBA")
    overlay = Image.new("RGBA", panel.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    box = (
        LEGEND_X,
        LEGEND_Y,
        LEGEND_X + LEGEND_WIDTH,
        LEGEND_Y + LEGEND_HEIGHT,
    )
    draw.rounded_rectangle(
        box,
        radius=8,
        fill=(5, 5, 7, 218),
        outline=(220, 220, 220, 170),
        width=1,
    )
    draw.text((LEGEND_X + 16, LEGEND_Y + 13), title, font=TITLE_FONT, fill="white")

    row_y = LEGEND_Y + 54
    for color, label in zip(COLORS, labels):
        swatch = (LEGEND_X + 17, row_y + 2, LEGEND_X + 77, row_y + 21)
        draw.rectangle(swatch, fill=color, outline=(230, 230, 230, 190), width=1)
        draw.text(
            (LEGEND_X + 94, row_y - 1),
            label,
            font=LABEL_FONT,
            fill=(242, 242, 242, 255),
        )
        row_y += 31

    return Image.alpha_composite(panel, overlay).convert("RGB")


def main() -> None:
    elevation = Image.open(ELEVATION_PATH)
    grade = Image.open(GRADE_PATH)
    if elevation.size != grade.size:
        raise ValueError(
            f"Panel dimensions must match: {elevation.size} != {grade.size}"
        )

    elevation = add_legend(elevation, "A  Assigned elevation (m)", ELEVATION_LABELS)
    grade = add_legend(grade, "B  Maximum local grade (%)", GRADE_LABELS)

    width, height = elevation.size
    output = Image.new("RGB", (width * 2 + GAP, height), "white")
    output.paste(elevation, (0, 0))
    output.paste(grade, (width + GAP, 0))
    output.save(OUTPUT_PATH, "PNG", optimize=True)
    print(f"Wrote {OUTPUT_PATH} ({output.width} x {output.height} px)")


if __name__ == "__main__":
    main()
