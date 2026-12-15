// Renders the contribution city film frame by frame in headless Chrome,
// then encodes it twice with ffmpeg: a sharp 960x540 24fps animated AVIF, and a
// lighter 640x360 12fps animated WebP for browsers without animated AVIF.
//
//   node render.mjs --days days.json --out out/city        # writes out/city.avif and out/city.webp
//   node render.mjs --days days.json --only 0,40,90        # a few stills, for checking shots
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const daysFile = arg('days', path.join(here, '..', 'metrics', 'days.json'));
const out = arg('out', path.join(here, 'out', 'city'));
const only = arg('only', null);
const quality = arg('quality', '50');      // WebP fallback quality
const crf = arg('crf', '42');               // AV1 quality: lower is sharper and bigger
const W = 960, H = 540, FPS = 24;
const { login, days, events = [] } = JSON.parse(fs.readFileSync(daysFile, 'utf8'));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(here, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(here) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const port = server.address().port;

const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H });
page.on('pageerror', e => console.error('page error:', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
await page.goto(`http://127.0.0.1:${port}/scene.html`);
await page.waitForFunction('window.__ready === true', { timeout: 60000 });
const n = await page.evaluate((d, l, e) => window.__setup(d, l, e), days, login, events);

if (process.argv.includes('--plan')) console.log(await page.evaluate(() => window.__plan()));
const dir = path.join(here, 'frames');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const list = only ? only.split(',').map(Number) : [...Array(n).keys()];
const started = Date.now();
for (const [k, i] of list.entries()) {
  const shot = await page.evaluate(f => window.__frame(f), i);
  await page.screenshot({ path: path.join(dir, `f${String(only ? k : i).padStart(4, '0')}.png`), clip: { x: 0, y: 0, width: W, height: H } });
  if (only || i % 60 === 0) console.log(`frame ${i}/${n} ${shot} (${((Date.now() - started) / 1000).toFixed(0)}s)`);
}
await browser.close();
server.close();

if (!only) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const frames = path.join(dir, 'f%04d.png');
  const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
  const av1 = { libsvtav1: ['-crf', crf, '-preset', '6', '-svtav1-params', 'tune=0'],
                'libaom-av1': ['-crf', crf, '-b:v', '0', '-cpu-used', '6', '-row-mt', '1'] };
  for (const [codec, opts] of Object.entries(av1)) {
    try {
      ff('-framerate', String(FPS), '-i', frames, '-c:v', codec, ...opts, '-pix_fmt', 'yuv420p', '-g', '240', '-loop', '0', `${out}.avif`);
      break;
    } catch (e) { console.error(`${codec} failed, trying the next AV1 encoder`); }
  }
  ff('-framerate', String(FPS), '-i', frames, '-vf', `fps=12,scale=640:360:flags=lanczos`,
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', quality, '-compression_level', '5', '-loop', '0', `${out}.webp`);
  for (const ext of ['avif', 'webp']) console.log(`${n} frames -> ${out}.${ext} (${(fs.statSync(`${out}.${ext}`).size / 1048576).toFixed(2)} MB)`);
}
