#!/usr/bin/env node
// Render a reproducible 29-second film from the real app and routing data.
// Usage: node video/render_instagram_video.cjs [--stills] [--draft]
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'output/instagram-video-v2');
const stills = process.argv.includes('--stills');
const draft = process.argv.includes('--draft');
const fps = draft ? 15 : 30;
const scale = draft ? 1 : 2;
let playwright;
for (const candidate of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) {
  try { playwright = require(candidate); break; } catch {}
}
if (!playwright) throw new Error('Run npm ci --prefix video or set PLAYWRIGHT_MODULE.');
const chromePath = process.env.CHROME_PATH || (fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined);
const mime = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.geojson':'application/json' };
const server = http.createServer((req, res) => {
  const relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, 'app', '.' + (relative === '/' ? '/index.html' : relative));
  if (!file.startsWith(path.join(root, 'app') + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length':stat.size});
    fs.createReadStream(file).pipe(res);
  });
});

async function main() {
  fs.mkdirSync(output, {recursive:true});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const browser = await playwright.chromium.launch({
    executablePath: chromePath,
    headless: true,
    chromiumSandbox: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport:{width:540,height:960}, deviceScaleFactor:scale });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error('Page:',e.message); });
    page.on('requestfailed', req => {if(req.failure()?.errorText!=='net::ERR_ABORTED')console.warn('Asset request failed:',req.url(),req.failure()?.errorText);});
    page.on('console', message => {if(message.text().startsWith('FILM:'))console.log(message.text());});
    console.log('Loading the current app…');
    await page.goto(`http://127.0.0.1:${server.address().port}/`, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => document.getElementById('loading-modal')?.hidden && document.documentElement.dataset.reachableBoundaryState === 'ready');
    console.log('Preparing storyboard states…');
    await page.addStyleTag({path:path.join(__dirname,'instagram.css')});
    await page.addScriptTag({path:path.join(__dirname,'instagram-storyboard.js')});
    let preparationTimer;
    let facts;
    try {
      facts = await Promise.race([page.evaluate(() => window.film.prepare()),new Promise((_,reject)=>{preparationTimer=setTimeout(()=>reject(new Error('Storyboard preparation timed out')),120000);})]);
    } finally { clearTimeout(preparationTimer); }
    fs.writeFileSync(path.join(output,'render-facts.json'),JSON.stringify(facts,null,2)+'\n');
    console.log(`App ready: ${facts.segmentCount.toLocaleString()} segments, two calculated journeys, six feature scenes.`);
    // Warm the map tile cache and deck.gl before any output frames.
    for (const t of [0,1.8,3.8,5.8,9.8,13.2,16.8,20.5,23.8,27.8]) {
      await page.evaluate(t => window.film.frame(t), t);
      await page.waitForTimeout(650);
    }
    if (stills) {
      for (const t of [0.8,3.6,6.5,10.8,13.6,17.5,20.8,24.8,28.2]) {
        await page.evaluate(t => window.film.frame(t), t);
        await page.waitForTimeout(300);
        const file = path.join(output,`review-${String(t).replace('.','-')}.png`);
        await page.screenshot({path:file});
        console.log('Review frame:',file);
      }
      return;
    }
    const filename = draft ? 'gridnberg-instagram-draft.mp4' : 'gridnberg-instagram.mp4';
    const video = path.join(output,filename);
    const encoder = spawn('ffmpeg', ['-hide_banner','-loglevel','warning','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','png','-i','pipe:0','-an','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',video], {stdio:['pipe','ignore','pipe']});
    let encoderError = '';
    encoder.stderr.on('data',data => { encoderError += data; });
    const finished = once(encoder, 'close');
    for (let i=0; i<29*fps; i++) {
      await page.evaluate(t => window.film.frame(t),i/fps);
      const bytes = await page.screenshot({type:'png'});
      if (!encoder.stdin.write(bytes)) await once(encoder.stdin,'drain');
      if (i % (fps*2) === 0) console.log(`Rendered ${(i/fps).toFixed(0)} / 29 seconds`);
    }
    encoder.stdin.end();
    const [code] = await finished;
    if (code !== 0) throw new Error(encoderError);
    if (errors.length) throw new Error(`Rendered with page errors: ${errors.join('; ')}`);
    console.log('Finished:',video);
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(e => { console.error(e); server.close(); process.exitCode=1; });
