# Instagram demonstration film

The renderer creates a 29-second, 9:16 video from the current local Gridnberg
application. Every displayed route, metric, reachable outline, and elevation
path comes from the app's existing code and data. The section titles and cards
are recording-only graphics; they do not change the deployed interface.

## Render

Requires Node.js 20+, FFmpeg on `PATH`, and Google Chrome or Playwright Chromium.
Internet access is needed for the app's pinned map libraries and basemap tiles.
The routing data is already included in `app/data/`.

Install the pinned recording dependency from the repository root:

```sh
npm ci --prefix video
```

On macOS, the renderer uses Google Chrome when installed in `/Applications`.
On other systems, install Playwright Chromium with
`cd video && npx playwright install chromium`, or set `CHROME_PATH` to an
existing browser executable. `PLAYWRIGHT_MODULE` can point to an existing
Playwright installation instead of installing it here.

From the repository root:

```sh
npm run stills --prefix video
npm run draft --prefix video
npm run render --prefix video
```

The revised output is written to `output/instagram-video-v2/`. The master is
`gridnberg-instagram.mp4`: 1080 × 1920, 30 fps, H.264, YUV420p, 29 seconds,
without audio, suitable for adding music inside Instagram. The draft is
540 × 960 at 15 fps.

## Sequence

| Time | Demonstration |
| --- | --- |
| 0–4 s | Citywide slope network and fly-in to Brooklyn |
| 4–8 s | Street hover inspection and slope-network opacity |
| 8–14 s | Height boost and a rotating 3D view of northern Manhattan |
| 14–18 s | Distance, accessible, and comfort routes with real route metrics |
| 18–22 s | Destination movement and the recalculated alternatives |
| 22–29 s | Individual reachable boundaries, then all three together |

The revised film uses simple section titles. It omits the promotional copy,
upper-right location label, on-screen source credits, and closing title card.
All generated files stay in the Git-ignored `output/` directory. No video,
review image, or render report needs to be committed.

## Source files

- `render_instagram_video.cjs`: local app server, browser capture, and encoding.
- `instagram-storyboard.js`: six scenes, camera motion, titles, and route states.
- `instagram.css`: recording overlay and layout.
- `legacy/capture_social_videos.cjs`: recovered source for the original five
  clips, retained for reference. It does not create the current six-part edit
  and has not been revalidated against the latest app. Its exports go to
  `output/legacy-social-video/`.

The route results are calculated before recording so computation and asset
loading do not interrupt the edit. Camera positions and overlay state are
controlled by exact frame times. The destination movement uses the same
endpoints as those calculations. Boundary scores are each scenario's own
route-cost score; the film does not present them as travel times.

## Basemap

The app's legacy CARTO raster tiles returned an “API key required” watermark
during production. The capture uses the public Esri World Dark Gray Base
service instead. Its source attribution is retained here: Esri, HERE, Garmin,
© OpenStreetMap contributors, and the GIS user community. Raster requests are capped
at zoom 16 and enlarged above that level to avoid unavailable detailed tiles.
This override exists only in the recording script; the shipped app is untouched.

Service: https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer

## Review

The still pass produces representative frames for layout review. The renderer
rejects app JavaScript errors and records the actual route metrics and camera
settings in `render-facts.json`. Decode the finished file with FFmpeg and
inspect its metadata with FFprobe before delivery.

```sh
ffmpeg -v error -i output/instagram-video-v2/gridnberg-instagram.mp4 -f null -
ffprobe -v error -show_streams -show_format output/instagram-video-v2/gridnberg-instagram.mp4
```
