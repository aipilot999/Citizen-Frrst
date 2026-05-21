import express from 'express';

// This proxy uses the global `fetch` available in Node 18+.

const app = express();
const PORT = process.env.PORT || 4000;
const CACHE_TTL_SECONDS = Number(process.env.PROXY_CACHE_TTL_SECONDS || 900);
const DEFAULT_CSV = 'https://www.dol.gov/sites/dolgov/files/ETA/FLAG/Performance/Performance.csv';

const cache = new Map();

function buildCacheKey(route, url) {
  return `${route}::${url}`;
}

function getCachedBody(cacheKey) {
  const entry = cache.get(cacheKey);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    cache.delete(cacheKey);
    return null;
  }
  return entry.body;
}

function setCachedBody(cacheKey, body) {
  cache.set(cacheKey, {
    body,
    expires: Date.now() + CACHE_TTL_SECONDS * 1000,
  });
}

function respondCsv(res, body, fallbackHeader) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'text/csv;charset=utf-8');
  if (fallbackHeader) {
    res.setHeader('X-Proxy-Fallback', fallbackHeader);
  }
  return res.send(body);
}

async function fetchCsv(url) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Upstream fetch failed: ${resp.status} ${resp.statusText}`);
  }
  return resp.text();
}

async function readSampleCsv(filename) {
  const fs = await import('fs');
  const path = await import('path');
  const samplePath = path.resolve(process.cwd(), 'server', filename);
  if (fs.existsSync(samplePath)) {
    return fs.readFileSync(samplePath, { encoding: 'utf-8' });
  }
  return null;
}

app.get('/api/dol-flag', async (req, res) => {
  const url = (req.query.url || DEFAULT_CSV).toString();
  const cacheKey = buildCacheKey('/api/dol-flag', url);

  const cached = getCachedBody(cacheKey);
  if (cached) {
    return respondCsv(res, cached);
  }

  try {
    const body = await fetchCsv(url);
    setCachedBody(cacheKey, body);
    return respondCsv(res, body);
  } catch (err) {
    console.warn('Upstream fetch failed, falling back to sample CSV', err);
    const sample = await readSampleCsv('sample_performance.csv');
    if (sample) {
      return respondCsv(res, sample, 'sample');
    }
    return res.status(502).send(err instanceof Error ? err.message : 'Proxy fetch error');
  }
});

app.get('/api/opt', async (req, res) => {
  const url = req.query.url?.toString();
  const cacheKey = url ? buildCacheKey('/api/opt', url) : null;

  if (cacheKey) {
    const cached = getCachedBody(cacheKey);
    if (cached) {
      return respondCsv(res, cached);
    }
  }

  try {
    if (url) {
      const body = await fetchCsv(url);
      if (cacheKey) {
        setCachedBody(cacheKey, body);
      }
      return respondCsv(res, body);
    }

    const sample = await readSampleCsv('sample_opt.csv');
    if (sample) {
      return respondCsv(res, sample, 'opt-sample');
    }

    return res.status(502).send('OPT source unavailable');
  } catch (err) {
    console.error('OPT proxy error', err);
    const sample = await readSampleCsv('sample_opt.csv');
    if (sample) {
      return respondCsv(res, sample, 'opt-sample');
    }
    return res.status(500).send('OPT proxy error');
  }
});

app.get('/', (req, res) => res.send('Citizen-First proxy running'));

app.listen(PORT, () => {
  console.log(`Proxy server listening on http://localhost:${PORT}`);
});
