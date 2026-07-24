#!/usr/bin/env python3
"""Render the two route-comparison panels used in the Gridnberg paper as a PNG."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Callable

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin


ROOT = Path(__file__).resolve().parents[2]
SUMMARY_PATH = Path(__file__).with_name("dataset_summary.json")
ROUTING_PATH = ROOT / "app" / "data" / "routing-data.json"
OUTPUT_PATH = ROOT / "paper" / "figures" / "route_cases.png"

WIDTH = 1500
HEIGHT = 735
DPI = 300
OUTER_MARGIN = 18
GUTTER = 36
PANEL_WIDTH = (WIDTH - 2 * OUTER_MARGIN - GUTTER) // 2
MAP_TOP = 84
MAP_BOTTOM = 565
MAP_HEIGHT = MAP_BOTTOM - MAP_TOP

WHITE = "#FFFFFF"
INK = "#25222B"
TEXT = "#35313B"
ROUTE_STYLES = {
    "distance": ("#16BDEB", None, 7),
    "comfort": ("#BB197F", None, 10),
    "accessible": ("#F47F61", (13, 8), 6),
}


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


TITLE_FONT = load_font(34, bold=True)
LEGEND_FONT = load_font(27)
MARKER_FONT = load_font(25, bold=True)


def slope_color(maximum_grade: float) -> str:
    if maximum_grade >= 25:
        return "#E8A08A"
    if maximum_grade >= 8.333333:
        return "#D9A4C5"
    if maximum_grade >= 5:
        return "#C8B0D6"
    return "#E3DFE9"


def route_bounds(case: dict[str, Any]) -> tuple[float, float, float, float]:
    points = [
        point
        for profile in case["profiles"].values()
        for point in profile["coordinates"]
    ]
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    x_padding = max((max_x - min_x) * 0.12, 0.0008)
    y_padding = max((max_y - min_y) * 0.12, 0.0008)
    return (
        min_x - x_padding,
        min_y - y_padding,
        max_x + x_padding,
        max_y + y_padding,
    )


def projector(
    bounds: tuple[float, float, float, float],
) -> Callable[[list[float]], tuple[int, int]]:
    min_x, min_y, max_x, max_y = bounds
    mid_lat = (min_y + max_y) / 2
    longitude_scale = math.cos(math.radians(mid_lat))
    world_width = (max_x - min_x) * longitude_scale
    world_height = max_y - min_y
    scale = min(PANEL_WIDTH / world_width, MAP_HEIGHT / world_height)
    drawn_width = world_width * scale
    drawn_height = world_height * scale
    left = (PANEL_WIDTH - drawn_width) / 2
    top = (MAP_HEIGHT - drawn_height) / 2

    def project(point: list[float]) -> tuple[int, int]:
        return (
            round(left + (point[0] - min_x) * longitude_scale * scale),
            round(top + (max_y - point[1]) * scale),
        )

    return project


def intersects(
    segment: dict[str, Any], bounds: tuple[float, float, float, float]
) -> bool:
    min_x, min_y, max_x, max_y = bounds
    xs = [point[0] for point in segment["g"]]
    ys = [point[1] for point in segment["g"]]
    return not (
        max(xs) < min_x or min(xs) > max_x or max(ys) < min_y or min(ys) > max_y
    )


def dashed_line(
    draw: ImageDraw.ImageDraw,
    points: list[tuple[int, int]],
    fill: str,
    width: int,
    dash: tuple[int, int],
) -> None:
    dash_length, gap_length = dash
    drawing = True
    remaining = float(dash_length)
    for start, end in zip(points, points[1:]):
        x0, y0 = start
        x1, y1 = end
        dx = x1 - x0
        dy = y1 - y0
        length = math.hypot(dx, dy)
        if length == 0:
            continue
        travelled = 0.0
        while travelled < length:
            step = min(remaining, length - travelled)
            next_travelled = travelled + step
            if drawing:
                a = travelled / length
                b = next_travelled / length
                draw.line(
                    (
                        round(x0 + dx * a),
                        round(y0 + dy * a),
                        round(x0 + dx * b),
                        round(y0 + dy * b),
                    ),
                    fill=fill,
                    width=width,
                )
            travelled = next_travelled
            remaining -= step
            if remaining <= 1e-6:
                drawing = not drawing
                remaining = float(dash_length if drawing else gap_length)


def draw_polyline(
    draw: ImageDraw.ImageDraw,
    points: list[list[float]],
    project: Callable[[list[float]], tuple[int, int]],
    color: str,
    width: int,
    dash: tuple[int, int] | None = None,
) -> None:
    if len(points) < 2:
        return
    projected = [project(point) for point in points]
    if dash:
        dashed_line(draw, projected, color, width, dash)
    else:
        draw.line(projected, fill=color, width=width, joint="curve")


def draw_marker(
    draw: ImageDraw.ImageDraw,
    point: list[float],
    project: Callable[[list[float]], tuple[int, int]],
    label: str,
) -> None:
    x, y = project(point)
    radius = 20
    draw.ellipse(
        (x - radius, y - radius, x + radius, y + radius),
        fill=WHITE,
        outline=INK,
        width=4,
    )
    draw.text((x, y + 1), label, font=MARKER_FONT, fill=INK, anchor="mm")


def format_profile(label: str, profile: dict[str, Any]) -> str:
    return (
        f"{label}: {profile['length_m'] / 1000:.2f} km; "
        f"gain {profile['net_segment_gain_m']:.0f} m; "
        f"max {profile['maximum_reported_local_grade_pct']:.1f}%"
    )


def draw_map(case: dict[str, Any], segments: list[dict[str, Any]]) -> Image.Image:
    bounds = route_bounds(case)
    project = projector(bounds)
    panel = Image.new("RGB", (PANEL_WIDTH, MAP_HEIGHT), WHITE)
    draw = ImageDraw.Draw(panel)

    for segment in segments:
        if intersects(segment, bounds):
            draw_polyline(
                draw,
                segment["g"],
                project,
                slope_color(float(segment.get("st", 0.0))),
                2,
            )

    for profile_name in ("distance", "comfort", "accessible"):
        draw_polyline(
            draw,
            case["profiles"][profile_name]["coordinates"],
            project,
            WHITE,
            15,
        )
    for profile_name in ("distance", "comfort", "accessible"):
        color, dash, width = ROUTE_STYLES[profile_name]
        draw_polyline(
            draw,
            case["profiles"][profile_name]["coordinates"],
            project,
            color,
            width,
            dash,
        )

    draw_marker(draw, case["snapped_origin"], project, "O")
    draw_marker(draw, case["snapped_destination"], project, "D")
    return panel


def draw_panel(
    image: Image.Image,
    panel_x: int,
    panel_label: str,
    case: dict[str, Any],
    segments: list[dict[str, Any]],
) -> None:
    draw = ImageDraw.Draw(image)
    short_label = case["label"].split(",", maxsplit=1)[0]
    draw.text(
        (panel_x, 24),
        f"{panel_label}  {short_label}",
        font=TITLE_FONT,
        fill=INK,
    )
    image.paste(draw_map(case, segments), (panel_x, MAP_TOP))

    legend_labels = {
        "distance": "Distance",
        "comfort": "Comfort",
        "accessible": "Accessible",
    }
    legend_y = 588
    for profile_name in ("distance", "comfort", "accessible"):
        color, dash, width = ROUTE_STYLES[profile_name]
        legend_points = [(panel_x, legend_y + 10), (panel_x + 48, legend_y + 10)]
        if dash:
            dashed_line(draw, legend_points, color, width, dash)
        else:
            draw.line(legend_points, fill=color, width=width)
        draw.text(
            (panel_x + 60, legend_y),
            format_profile(legend_labels[profile_name], case["profiles"][profile_name]),
            font=LEGEND_FONT,
            fill=TEXT,
        )
        legend_y += 42


def main() -> None:
    summary = json.loads(SUMMARY_PATH.read_text(encoding="utf-8"))
    routing = json.loads(ROUTING_PATH.read_text(encoding="utf-8"))
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    image = Image.new("RGB", (WIDTH, HEIGHT), WHITE)
    draw_panel(
        image,
        OUTER_MARGIN,
        "A",
        summary["route_cases"]["morningside"],
        routing["segments"],
    )
    draw_panel(
        image,
        OUTER_MARGIN + PANEL_WIDTH + GUTTER,
        "B",
        summary["route_cases"]["st_george"],
        routing["segments"],
    )

    info = PngImagePlugin.PngInfo()
    info.add_text("Title", "Gridnberg illustrative route comparisons")
    info.add_text("Author", "Ariel Noyman")
    image.save(
        OUTPUT_PATH,
        format="PNG",
        dpi=(DPI, DPI),
        pnginfo=info,
        optimize=True,
    )
    print(f"Wrote {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
