#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
// Recovered capture script for the original five social clips.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const APP_URL = `file://${path.join(PROJECT_ROOT, "app", "index.html")}`;
const OUTPUT_DIR = path.join(PROJECT_ROOT, "output/legacy-social-video");
const RAW_DIR = path.join(OUTPUT_DIR, "raw-webm");
const WORK_DIR = path.join(OUTPUT_DIR, ".playwright-video");
const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const CLIP_SECONDS = 5;
const CHROME_PATH = process.env.CHROME_PATH || (fs.existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome") ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined);

const ROUTES = {
  default: {
    origin: [-73.989501, 40.665623],
    dest: [-73.97337292730204, 40.66892073171586],
  },
  parkSlope: {
    origin: [-73.989356, 40.66567],
    dest: [-73.969963, 40.675005],
  },
  southSlope: {
    origin: [-73.989501, 40.665623],
    dest: [-73.987564, 40.650128],
  },
  centralHarlem: {
    origin: [-73.955824, 40.806221],
    dest: [-73.94067, 40.819048],
  },
};

const clips = [
  {
    id: "01_citywide_overview",
    title: "Citywide slope-network overview",
    prepare: async (page) => {
      await page.evaluate(async ({ origin, dest }) => {
        await window.__gridCapture.set3d(0);
        window.__gridCapture.setPanelCollapsed(true);
        window.__gridCapture.setNetworkIntensity(82);
        await window.__gridCapture.setRoute(origin, dest, false);
        window.__gridCapture.setRoutes(["distance", "accessible", "comfort"]);
        state.map.jumpTo({ pitch: 0, bearing: 0 });
        state.map.fitBounds(state.bounds, {
          padding: { top: 170, right: 56, bottom: 170, left: 56 },
          duration: 0,
        });
        await window.__gridCapture.idle();
      }, ROUTES.default);
    },
    action: async (page) => {
      await page.evaluate(async () => {
        await window.__gridCapture.wait(250);
        state.map.flyTo({
          center: [-73.9812, 40.6673],
          zoom: 14.92,
          pitch: 52,
          bearing: -28,
          speed: 0.62,
          curve: 1.18,
          duration: 4750,
          essential: true,
        });
        await window.__gridCapture.wait(5000);
      });
    },
  },
  {
    id: "02_route_profiles_reveal",
    title: "Scenario route reveal",
    prepare: async (page) => {
      await page.evaluate(async ({ origin, dest }) => {
        await window.__gridCapture.set3d(0);
        window.__gridCapture.setPanelCollapsed(false);
        window.__gridCapture.setNetworkIntensity(58);
        await window.__gridCapture.setRoute(origin, dest, true);
        window.__gridCapture.setRoutes([]);
        await window.__gridCapture.idle();
      }, ROUTES.default);
    },
    action: async (page) => {
      await page.evaluate(async () => {
        await window.__gridCapture.wait(450);
        window.__gridCapture.setRoutes(["distance"]);
        await window.__gridCapture.wait(950);
        window.__gridCapture.setRoutes(["distance", "accessible"]);
        await window.__gridCapture.wait(950);
        window.__gridCapture.setRoutes(["distance", "accessible", "comfort"]);
        await window.__gridCapture.wait(2650);
      });
    },
  },
  {
    id: "03_drag_reroute",
    title: "Drag destination and reroute",
    prepare: async (page) => {
      await page.evaluate(async ({ origin, dest, target }) => {
        await window.__gridCapture.set3d(0);
        window.__gridCapture.setPanelCollapsed(true);
        window.__gridCapture.setNetworkIntensity(64);
        await window.__gridCapture.setRoute(origin, dest, false);
        const bounds = new maplibregl.LngLatBounds();
        bounds.extend(origin);
        bounds.extend(dest);
        bounds.extend(target);
        state.map.fitBounds(bounds, {
          padding: { top: 290, right: 120, bottom: 290, left: 120 },
          duration: 0,
          maxZoom: 14.55,
        });
        await window.__gridCapture.idle();
      }, {
        origin: ROUTES.default.origin,
        dest: ROUTES.default.dest,
        target: ROUTES.southSlope.dest,
      });
    },
    action: async (page) => {
      await page.waitForTimeout(350);
      const drag = await page.evaluate((target) => {
        const marker = document.querySelector(".pin--dest");
        const markerRect = marker.getBoundingClientRect();
        const targetPoint = state.map.project(target);
        return {
          sx: markerRect.left + markerRect.width / 2,
          sy: markerRect.top + markerRect.height / 2,
          tx: targetPoint.x,
          ty: targetPoint.y,
        };
      }, ROUTES.southSlope.dest);

      await page.mouse.move(drag.sx, drag.sy);
      await page.mouse.down();
      await page.mouse.move(drag.tx, drag.ty, { steps: 34 });
      await page.mouse.up();
      await page.waitForFunction(
        () => document.getElementById("status")?.textContent?.startsWith("Routes updated"),
        { timeout: 10000 },
      );
      await page.evaluate(() => hideSlopeHover());
      await page.waitForTimeout(3650);
    },
  },
  {
    id: "04_3d_height_reveal",
    title: "3D height boost reveal",
    prepare: async (page) => {
      await page.waitForFunction(
        () => Boolean(window.deck?.MapboxOverlay && window.deck?.PathLayer),
        { timeout: 30000 },
      );
      await page.evaluate(async ({ origin, dest }) => {
        await window.__gridCapture.set3d(0);
        window.__gridCapture.setPanelCollapsed(false);
        window.__gridCapture.setNetworkIntensity(86);
        await window.__gridCapture.setRoute(origin, dest, true);
        state.map.easeTo({
          center: [-73.948, 40.812],
          zoom: 14.3,
          pitch: 0,
          bearing: 0,
          duration: 0,
          essential: true,
        });
        await window.__gridCapture.idle();
      }, ROUTES.centralHarlem);
    },
    action: async (page) => {
      await page.evaluate(async () => {
        await window.__gridCapture.wait(250);
        const start = performance.now();
        const duration = 1550;
        while (performance.now() - start < duration) {
          const t = Math.min(1, (performance.now() - start) / duration);
          window.__gridCapture.set3d(Math.round(95 * t));
          await window.__gridCapture.wait(50);
        }
        window.__gridCapture.set3d(95);
        state.map.easeTo({
          pitch: 64,
          bearing: -58,
          zoom: 14.85,
          duration: 3000,
          essential: true,
        });
        await window.__gridCapture.wait(3200);
      });
    },
  },
  {
    id: "05_slope_inspection",
    title: "Path type movement sweep",
    prepare: async (page) => {
      await page.evaluate(async ({ origin, dest }) => {
        await window.__gridCapture.set3d(0);
        window.__gridCapture.setPanelCollapsed(true);
        window.__gridCapture.setNetworkIntensity(52);
        await window.__gridCapture.setRoute(origin, dest, true);
        window.__gridCapture.setRoutes(["distance", "accessible", "comfort"]);
        await window.__gridCapture.idle();
      }, ROUTES.default);
    },
    action: async (page) => {
      await page.evaluate(async () => {
        await window.__gridCapture.wait(250);
        window.__gridCapture.setRoutes(["distance", "accessible", "comfort"]);
        state.map.easeTo({
          center: [-73.9827, 40.6668],
          zoom: 15.12,
          pitch: 38,
          bearing: -34,
          duration: 1100,
          essential: true,
        });
        await window.__gridCapture.wait(1180);
        state.map.easeTo({
          center: [-73.9816, 40.669],
          zoom: 15.42,
          pitch: 44,
          bearing: -18,
          duration: 1150,
          essential: true,
        });
        await window.__gridCapture.wait(1180);
        state.map.easeTo({
          center: [-73.9824, 40.6674],
          zoom: 15.58,
          pitch: 48,
          bearing: -42,
          duration: 1150,
          essential: true,
        });
        await window.__gridCapture.wait(1180);
        state.map.easeTo({
          center: [-73.9776, 40.6672],
          zoom: 15.28,
          pitch: 40,
          bearing: -28,
          duration: 980,
          essential: true,
        });
        await window.__gridCapture.wait(1120);
      });
    },
  },
];

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(WORK_DIR, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: [
      "--allow-file-access-from-files",
      "--disable-web-security",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
    ],
  });

  try {
    for (const clip of clips) {
      await captureClip(browser, clip);
    }
  } finally {
    await browser.close();
  }
}

async function captureClip(browser, clip) {
  console.log(`\nCapturing ${clip.id}: ${clip.title}`);

  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    recordVideo: {
      dir: WORK_DIR,
      size: { width: WIDTH, height: HEIGHT },
    },
  });
  const page = await context.newPage();
  const pageCreatedAt = Date.now();

  page.on("pageerror", (error) => {
    console.warn(`[${clip.id}] page error: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      console.warn(`[${clip.id}] console error: ${message.text()}`);
    }
  });

  await loadApp(page);
  await installCaptureHelpers(page);
  await clip.prepare(page);
  await page.waitForTimeout(350);

  const clipStartAt = Date.now();
  await clip.action(page);
  await page.waitForTimeout(900);

  const video = page.video();
  await page.close();
  await context.close();

  const rawPath = await video.path();
  const rawTarget = path.join(RAW_DIR, `${clip.id}.webm`);
  fs.copyFileSync(rawPath, rawTarget);

  const mp4Path = path.join(OUTPUT_DIR, `${clip.id}.mp4`);
  encodeMp4(rawTarget, mp4Path, Math.max(0, (clipStartAt - pageCreatedAt) / 1000));
  console.log(`Wrote ${path.relative(PROJECT_ROOT, mp4Path)}`);
}

async function loadApp(page) {
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(
    () => {
      const modal = document.getElementById("loading-modal");
      const status = document.getElementById("status");
      return modal?.hidden && status?.textContent?.startsWith("Routes updated");
    },
    { timeout: 60000 },
  );
  await page.waitForTimeout(700);
}

async function installCaptureHelpers(page) {
  await page.evaluate(() => {
    window.__gridCapture = {
      wait(ms) {
        return new Promise((resolve) => window.setTimeout(resolve, ms));
      },
      idle(timeout = 1800) {
        return new Promise((resolve) => {
          let done = false;
          let timer = null;
          const finish = () => {
            if (done) return;
            done = true;
            if (timer) window.clearTimeout(timer);
            resolve();
          };
          timer = window.setTimeout(finish, timeout);
          if (!state.map || (!state.map.isMoving() && state.map.loaded())) {
            finish();
          } else {
            state.map.once("idle", finish);
          }
        });
      },
      setPanelCollapsed(collapsed) {
        setPanelCollapsed(collapsed);
      },
      setRoutes(keys) {
        for (const scenario of SCENARIOS) {
          const visible = keys.includes(scenario.key);
          setRouteVisibility(scenario.key, visible);
          const input = document.querySelector(`[data-route-toggle="${scenario.key}"]`);
          if (input) input.checked = visible;
        }
      },
      setNetworkIntensity(value) {
        const slider = document.getElementById("network-intensity");
        if (slider) slider.value = String(value);
        setNetworkIntensity(value);
      },
      async set3d(value) {
        const slider = document.getElementById("mesh-3d-boost");
        if (slider) slider.value = String(value);
        setMesh3dBoost(value);
        await this.wait(40);
      },
      async setRoute(origin, dest, fit = true) {
        state.originNode = findNearestNode(origin);
        state.destNode = findNearestNode(dest);
        state.originMarker.setLngLat(nodeLngLat(state.originNode));
        state.destMarker.setLngLat(nodeLngLat(state.destNode));
        await routeAll({ fit });
        await this.idle();
      },
    };
  });
}

function encodeMp4(inputPath, outputPath, trimStartSeconds) {
  const args = [
    "-y",
    "-i",
    inputPath,
    "-ss",
    trimStartSeconds.toFixed(3),
    "-t",
    CLIP_SECONDS.toFixed(3),
    "-vf",
    `fps=${FPS},scale=${WIDTH}:${HEIGHT}:flags=lanczos,format=yuv420p`,
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    outputPath,
  ];

  const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed for ${outputPath}\n${result.stderr}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
