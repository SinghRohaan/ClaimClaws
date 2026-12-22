// Renders film.html frame by frame.
//   node render.cjs stills 1,5,12 out-dir      -> PNG stills at those seconds
//   node render.cjs video out.mp4 [fps]         -> silent MP4 (needs ffmpeg)
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
(async () => {
  const [mode, a, b] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const extra = process.env.FILM_INIT ? fs.readFileSync(process.env.FILM_INIT, 'utf8') : '';
  if (extra) await page.addInitScript(extra);
  await page.goto('file://' + path.join(__dirname, 'film.html'));
  await page.evaluate(() => window.ready);
  await page.waitForTimeout(800);
  const dur = await page.evaluate(() => window.DURATION);
  if (mode === 'stills') {
    fs.mkdirSync(b, { recursive: true });
    for (const s of a.split(',').map(Number)) { await page.evaluate((t) => window.render(t), s); await page.screenshot({ path: `${b}/t${String(s).padStart(5, '0')}.png` }); }
  } else {
    const fps = Number(b ?? 30); const n = Math.ceil(dur * fps);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', a], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < n; i++) {
      await page.evaluate((t) => window.render(t), i / fps);
      const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % 150 === 0) console.log(`${i}/${n}`);
    }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  }
  console.log(`duration ${dur.toFixed(1)}s`);
  await browser.close();
})();
