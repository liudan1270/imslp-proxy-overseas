import express from 'express';
import puppeteer from 'puppeteer';
import cors from 'cors';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

let browserInstance = null;
let lastUsed = 0;
const BROWSER_IDLE_MS = 5 * 60 * 1000;

async function getBrowser() {
  const now = Date.now();
  if (browserInstance && now - lastUsed < BROWSER_IDLE_MS) {
    lastUsed = now;
    return browserInstance;
  }
  if (browserInstance) {
    try { await browserInstance.close(); } catch {}
  }
  browserInstance = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
      '--window-size=1920,1080',
    ],
  });
  lastUsed = now;
  return browserInstance;
}

async function resolveDownloadUrl(fileId, timeoutMs = 20000) {
  if (!fileId || !/^\d+$/.test(fileId)) {
    throw new Error('Invalid IMSLP file id');
  }

  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );

    const url = `https://imslp.org/wiki/Special:ImageFromIndex/${fileId}`;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: timeoutMs });

    // Wait for the countdown element injected by IMSLP JS
    await page.waitForSelector('#sm_dl_wait', { timeout: timeoutMs });

    const realUrl = await page.evaluate(() => {
      const el = document.getElementById('sm_dl_wait');
      return el ? el.getAttribute('data-id') : null;
    });

    return realUrl || null;
  } finally {
    await page.close();
  }
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/resolve', async (req, res) => {
  const { id } = req.query;
  if (!id) {
    return res.status(400).json({ error: 'Missing file id' });
  }

  try {
    const url = await resolveDownloadUrl(String(id));
    if (!url) {
      return res.status(502).json({ error: 'Failed to resolve download URL' });
    }
    res.json({ url });
  } catch (err) {
    console.error('Resolve error:', err.message);
    res.status(502).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`IMSLP overseas proxy listening on port ${PORT}`);
});

// Graceful shutdown
function gracefulShutdown() {
  if (browserInstance) {
    browserInstance.close().catch(() => {});
  }
  process.exit(0);
}
process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
