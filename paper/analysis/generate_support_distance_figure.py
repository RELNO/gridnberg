#!/usr/bin/env python3
"""Render the paired support-distance graphs as a native black-and-white PNG."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin


ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = Path(__file__).with_name("support_distance_distribution.json")
OUTPUT_PATH = ROOT / "paper" / "figures" / "support_distance_pair.png"

WIDTH = 1500
HEIGHT = 700
DPI = 300
OUTER_MARGIN = 18
GUTTER = 36
PANEL_WIDTH = (WIDTH - 2 * OUTER_MARGIN - GUTTER) // 2
PLOT_LEFT_INSET = 94
PLOT_RIGHT_INSET = 12
PLOT_TOP = 92
PLOT_BOTTOM = 532

WHITE = "#FFFFFF"
INK = "#222222"
MUTED = "#666666"
GRID = "#D8D8D8"
BAR = "#6E6E6E"
CURVE = "#202020"
MARKER = "#555555"


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    names = (
        ("Arial Bold.ttf", "Arial.ttf"),
        ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf"),
    )
    for bold_name, regular_name in names:
        try:
            return ImageFont.truetype(bold_name if bold else regular_name, size)
        except OSError:
            continue
    return ImageFont.load_default()


TITLE_FONT = load_font(38, bold=True)
LABEL_FONT = load_font(31)
TICK_FONT = load_font(27)
VALUE_FONT = load_font(25, bold=True)
MARKER_FONT = load_font(25, bold=True)


def plot_bounds(panel_x: int) -> tuple[int, int, int, int]:
    return (
        panel_x + PLOT_LEFT_INSET,
        PLOT_TOP,
        panel_x + PANEL_WIDTH - PLOT_RIGHT_INSET,
        PLOT_BOTTOM,
    )


def draw_rotated_label(
    image: Image.Image,
    center: tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
) -> None:
    probe = ImageDraw.Draw(image)
    box = probe.textbbox((0, 0), text, font=font)
    label = Image.new(
        "RGBA",
        (box[2] - box[0] + 12, box[3] - box[1] + 12),
        (0, 0, 0, 0),
    )
    label_draw = ImageDraw.Draw(label)
    label_draw.text((6 - box[0], 6 - box[1]), text, font=font, fill=INK)
    rotated = label.rotate(90, expand=True, resample=Image.Resampling.BICUBIC)
    image.alpha_composite(
        rotated,
        (center[0] - rotated.width // 2, center[1] - rotated.height // 2),
    )


def draw_axes(
    image: Image.Image,
    panel_x: int,
    x_ticks: Iterable[float],
    y_ticks: Iterable[float],
    x_max: float,
    y_max: float,
    y_label: str,
) -> tuple[ImageDraw.ImageDraw, tuple[int, int, int, int]]:
    draw = ImageDraw.Draw(image)
    left, top, right, bottom = plot_bounds(panel_x)
    for value in y_ticks:
        y = round(bottom - value / y_max * (bottom - top))
        draw.line((left, y, right, y), fill=GRID, width=2)
        draw.text(
            (left - 13, y),
            f"{value:g}",
            font=TICK_FONT,
            fill=MUTED,
            anchor="rm",
        )

    draw.line((left, top, left, bottom), fill=INK, width=3)
    draw.line((left, bottom, right, bottom), fill=INK, width=3)
    for value in x_ticks:
        x = round(left + value / x_max * (right - left))
        draw.line((x, bottom, x, bottom + 7), fill=INK, width=3)
        draw.text(
            (x, bottom + 13),
            f"{value:g}",
            font=TICK_FONT,
            fill=MUTED,
            anchor="ma",
        )

    draw_rotated_label(
        image,
        (panel_x + 27, (top + bottom) // 2),
        y_label,
        LABEL_FONT,
    )
    return draw, (left, top, right, bottom)


def draw_histogram(image: Image.Image, panel_x: int, data: dict) -> None:
    draw, (left, top, right, bottom) = draw_axes(
        image,
        panel_x,
        x_ticks=(0, 10, 20, 30, 40, 50),
        y_ticks=(0, 10, 20, 30),
        x_max=50,
        y_max=35,
        y_label="Supported vertices (%)",
    )
    draw.text(
        (panel_x + 6, 22),
        "A  Nearest distance",
        font=TITLE_FONT,
        fill=INK,
    )

    shares = data["histogram"]["shares_pct"]
    slot = (right - left) / len(shares)
    for index, share in enumerate(shares):
        x0 = round(left + index * slot + 4)
        x1 = round(left + (index + 1) * slot - 4)
        y = round(bottom - share / 35 * (bottom - top))
        draw.rectangle((x0, y, x1, bottom - 1), fill=BAR)
        draw.text(
            ((x0 + x1) // 2, y - 8),
            f"{share:.1f}",
            font=VALUE_FONT,
            fill=INK,
            anchor="ms",
        )


def dashed_vertical(
    draw: ImageDraw.ImageDraw,
    x: int,
    y0: int,
    y1: int,
    width: int = 3,
    dash: int = 11,
    gap: int = 9,
) -> None:
    y = y0
    while y < y1:
        draw.line((x, y, x, min(y + dash, y1)), fill=MARKER, width=width)
        y += dash + gap


def draw_percentile_marker(
    draw: ImageDraw.ImageDraw,
    bounds: tuple[int, int, int, int],
    distance: float,
    percentile: float,
    label: str,
    label_xy: tuple[int, int],
    anchor: str,
) -> None:
    left, top, right, bottom = bounds
    x = round(left + distance / 50 * (right - left))
    y = round(bottom - percentile / 100 * (bottom - top))
    dashed_vertical(draw, x, y, bottom)
    draw.ellipse(
        (x - 8, y - 8, x + 8, y + 8),
        fill=WHITE,
        outline=MARKER,
        width=4,
    )
    draw.text(label_xy, label, font=MARKER_FONT, fill=MARKER, anchor=anchor)


def draw_ecdf(image: Image.Image, panel_x: int, data: dict) -> None:
    draw, bounds = draw_axes(
        image,
        panel_x,
        x_ticks=(0, 10, 20, 30, 40, 50),
        y_ticks=(0, 25, 50, 75, 100),
        x_max=50,
        y_max=100,
        y_label="Cumulative supported (%)",
    )
    left, top, right, bottom = bounds
    draw.text(
        (panel_x + 6, 22),
        "B  Cumulative distribution",
        font=TITLE_FONT,
        fill=INK,
    )

    points = [(left, bottom)]
    for distance, share in zip(
        data["ecdf"]["distance_m"], data["ecdf"]["cumulative_share_pct"]
    ):
        points.append(
            (
                round(left + distance / 50 * (right - left)),
                round(bottom - share / 100 * (bottom - top)),
            )
        )
    draw.line(points, fill=CURVE, width=7, joint="curve")

    stats = data["nearest_distance_m"]
    median_x = round(left + stats["median"] / 50 * (right - left))
    median_y = round(bottom - 0.5 * (bottom - top))
    p90_x = round(left + stats["p90"] / 50 * (right - left))
    p99_x = round(left + stats["p99"] / 50 * (right - left))
    draw_percentile_marker(
        draw,
        bounds,
        stats["median"],
        50,
        "M 10.14",
        (median_x + 12, median_y - 18),
        "ls",
    )
    draw_percentile_marker(
        draw,
        bounds,
        stats["p90"],
        90,
        "P90 19.97",
        (p90_x - 12, top + 37),
        "rs",
    )
    draw_percentile_marker(
        draw,
        bounds,
        stats["p99"],
        99,
        "P99 36.52",
        (p99_x - 12, top + 74),
        "rs",
    )


def main() -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    image = Image.new("RGBA", (WIDTH, HEIGHT), WHITE)
    draw_histogram(image, OUTER_MARGIN, data)
    draw_ecdf(image, OUTER_MARGIN + PANEL_WIDTH + GUTTER, data)

    draw = ImageDraw.Draw(image)
    draw.text(
        (WIDTH // 2, 650),
        "Distance to nearest contributing elevation observation (m)",
        font=LABEL_FONT,
        fill=INK,
        anchor="mm",
    )

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    info = PngImagePlugin.PngInfo()
    info.add_text("Title", "Distance from source vertices to elevation observations")
    info.add_text("Author", "Ariel Noyman")
    info.add_text(
        "Subject",
        "Black-and-white histogram and empirical cumulative distribution",
    )
    image.convert("RGB").save(
        OUTPUT_PATH,
        format="PNG",
        dpi=(DPI, DPI),
        pnginfo=info,
        optimize=True,
    )
    print(f"Wrote {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
