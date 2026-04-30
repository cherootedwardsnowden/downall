require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const http = require('http');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs-extra');
const { spawn } = require('child_process');
const NodeCache = require('node-cache');
const sanitize = require('sanitize-filename');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const cache = new NodeCache({ stdTTL: 600 });
const activeJobs = new Map();

const DOWNLOAD_DIR = path.join(__dirname, 'downloads');
const PORT = process.env.PORT || 3000;

fs.ensureDirSync(DOWNLOAD_DIR);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/downloads', express.static(DOWNLOAD_DIR));

// ── Helpers ──────────────────────────────────────────────────────────────────

function detectPlatform(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace('www.', '');
    if (h.includes('youtube.com') || h.includes('youtu.be')) return 'youtube';
    if (h.includes('instagram.com')) return 'instagram';
    if (h.includes('tiktok.com')) return 'tiktok';
    if (h.includes('twitter.com') || h.includes('x.com')) return 'twitter';
    if (h.includes('reddit.com')) return 'reddit';
    if (h.includes('facebook.com') || h.includes('fb.watch')) return 'facebook';
    if (h.includes('twitch.tv')) return 'twitch';
    if (h.includes('vimeo.com')) return 'vimeo';
    if (h.includes('dailymotion.com')) return 'dailymotion';
    if (h.includes('soundcloud.com')) return 'soundcloud';
    if (h.includes('spotify.com')) return 'spotify';
    if (h.includes('bilibili.com')) return 'bilibili';
    if (h.includes('xvideos.com') || h.includes('xnxx.com') || h.includes('pornhub.com') ||
        h.includes('xhamster.com') || h.includes('redtube.com') || h.includes('youporn.com') ||
        h.includes('tube8.com') || h.includes('spankbang.com') || h.includes('eporner.com') ||
        h.includes('xvideos2.com') || h.includes('thisvid.com') || h.includes('4tube.com')) return 'nsfw';
    return 'generic';
  } catch {
    return 'unknown';
  }
}

function getYtdlpArgs(url, format, quality, jobId) {
  const outputPath = path.join(DOWNLOAD_DIR, jobId, '%(title)s.%(ext)s');
  fs.ensureDirSync(path.join(DOWNLOAD_DIR, jobId));

  const baseArgs = [
    url,
    '-o', outputPath,
    '--no-playlist',
    '--progress',
    '--newline',
    '--no-warnings',
  ];

  if (format === 'audio') {
    return [...baseArgs,
      '-x',
      '--audio-format', 'mp3',
      '--audio-quality', '0',
      '--embed-thumbnail',
      '--add-metadata',
    ];
  }

  // Video quality mapping
  const qualityMap = {
    '2160': 'bestvideo[height<=2160]+bestaudio/best[height<=2160]',
    '1440': 'bestvideo[height<=1440]+bestaudio/best[height<=1440]',
    '1080': 'bestvideo[height<=1080]+bestaudio/best[height<=1080]',
    '720':  'bestvideo[height<=720]+bestaudio/best[height<=720]',
    '480':  'bestvideo[height<=480]+bestaudio/best[height<=480]',
    '360':  'bestvideo[height<=360]+bestaudio/best[height<=360]',
    'best': 'bestvideo+bestaudio/best',
  };

  const fmt = qualityMap[quality] || qualityMap['best'];

  return [...baseArgs,
    '-f', fmt,
    '--merge-output-format', 'mp4',
    '--embed-subs',
    '--write-auto-sub',
    '--sub-langs', 'en',
  ];
}

// ── Info endpoint ─────────────────────────────────────────────────────────────

app.post('/api/info', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  const cacheKey = `info_${url}`;
  const cached = cache.get(cacheKey);
  if (cached) return res.json(cached);

  const args = [
    url,
    '--dump-json',
    '--no-playlist',
    '--no-warnings',
    '--skip-download',
  ];

  let output = '';
  let errOutput = '';
  const proc = spawn('yt-dlp', args);

  proc.stdout.on('data', d => { output += d.toString(); });
  proc.stderr.on('data', d => { errOutput += d.toString(); });

  proc.on('close', code => {
    if (code !== 0) {
      return res.status(500).json({ error: errOutput || 'Failed to fetch info' });
    }
    try {
      // yt-dlp may emit multiple JSON lines for playlists; take the first
      const lines = output.trim().split('\n').filter(Boolean);
      const info = JSON.parse(lines[0]);
      const result = {
        title: info.title,
        thumbnail: info.thumbnail,
        duration: info.duration,
        uploader: info.uploader || info.channel,
        view_count: info.view_count,
        like_count: info.like_count,
        description: info.description ? info.description.slice(0, 300) : '',
        platform: detectPlatform(url),
        formats: (info.formats || [])
          .filter(f => f.height && f.vcodec !== 'none')
          .map(f => ({ format_id: f.format_id, height: f.height, ext: f.ext, fps: f.fps }))
          .sort((a, b) => (b.height || 0) - (a.height || 0))
          .filter((v, i, a) => a.findIndex(t => t.height === v.height) === i)
          .slice(0, 8),
        webpage_url: info.webpage_url || url,
      };
      cache.set(cacheKey, result);
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: 'Failed to parse info' });
    }
  });
});

// ── Formats endpoint ──────────────────────────────────────────────────────────

app.post('/api/formats', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  const proc = spawn('yt-dlp', [url, '--list-formats', '--no-warnings', '--skip-download']);
  let out = '', err = '';
  proc.stdout.on('data', d => { out += d.toString(); });
  proc.stderr.on('data', d => { err += d.toString(); });
  proc.on('close', code => {
    if (code !== 0) return res.status(500).json({ error: err });
    res.json({ formats: out });
  });
});

// ── Download endpoint ─────────────────────────────────────────────────────────

app.post('/api/download', (req, res) => {
  const { url, format = 'video', quality = 'best' } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });

  const jobId = uuidv4();
  const args = getYtdlpArgs(url, format, quality, jobId);

  res.json({ jobId });

  const proc = spawn('yt-dlp', args);
  activeJobs.set(jobId, { proc, status: 'downloading', progress: 0, url });

  proc.stdout.on('data', data => {
    const line = data.toString().trim();
    const progressMatch = line.match(/(\d+\.?\d*)%/);
    const speedMatch = line.match(/(\d+\.?\d*[KMG]iB\/s)/);
    const etaMatch = line.match(/ETA\s+(\d+:\d+)/);
    const sizeMatch = line.match(/of\s+([\d.]+[KMG]iB)/);

    if (progressMatch) {
      const progress = parseFloat(progressMatch[1]);
      const job = activeJobs.get(jobId);
      if (job) {
        job.progress = progress;
        job.speed = speedMatch ? speedMatch[1] : job.speed;
        job.eta = etaMatch ? etaMatch[1] : job.eta;
        job.size = sizeMatch ? sizeMatch[1] : job.size;
      }
      io.to(jobId).emit('progress', {
        progress,
        speed: speedMatch ? speedMatch[1] : null,
        eta: etaMatch ? etaMatch[1] : null,
        size: sizeMatch ? sizeMatch[1] : null,
        line,
      });
    }
  });

  proc.stderr.on('data', data => {
    io.to(jobId).emit('log', { message: data.toString().trim() });
  });

  proc.on('close', async code => {
    if (code === 0) {
      const jobDir = path.join(DOWNLOAD_DIR, jobId);
      const files = await fs.readdir(jobDir).catch(() => []);
      const fileList = files.map(f => ({
        name: f,
        url: `/downloads/${jobId}/${encodeURIComponent(f)}`,
        size: fs.statSync(path.join(jobDir, f)).size,
      }));
      io.to(jobId).emit('complete', { files: fileList });
      activeJobs.delete(jobId);

      // Auto-cleanup after 1 hour
      setTimeout(() => {
        fs.remove(jobDir).catch(() => {});
      }, 3600000);
    } else {
      io.to(jobId).emit('error', { message: 'Download failed. Check the URL and try again.' });
      activeJobs.delete(jobId);
    }
  });
});

// ── Cancel endpoint ───────────────────────────────────────────────────────────

app.post('/api/cancel/:jobId', (req, res) => {
  const job = activeJobs.get(req.params.jobId);
  if (job) {
    job.proc.kill('SIGTERM');
    activeJobs.delete(req.params.jobId);
    fs.remove(path.join(DOWNLOAD_DIR, req.params.jobId)).catch(() => {});
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Job not found' });
  }
});

// ── Status endpoint ───────────────────────────────────────────────────────────

app.get('/api/status/:jobId', (req, res) => {
  const job = activeJobs.get(req.params.jobId);
  if (!job) return res.json({ status: 'not_found' });
  res.json({ status: job.status, progress: job.progress, speed: job.speed, eta: job.eta });
});

// ── Health ────────────────────────────────────────────────────────────────────

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '1.0.0', uptime: process.uptime() });
});

// ── yt-dlp version ────────────────────────────────────────────────────────────

app.get('/api/ytdlp-version', (req, res) => {
  const proc = spawn('yt-dlp', ['--version']);
  let out = '';
  proc.stdout.on('data', d => { out += d.toString(); });
  proc.on('close', () => res.json({ version: out.trim() }));
});

// ── Supported sites ───────────────────────────────────────────────────────────

app.get('/api/supported-sites', (req, res) => {
  const proc = spawn('yt-dlp', ['--list-extractors']);
  let out = '';
  proc.stdout.on('data', d => { out += d.toString(); });
  proc.on('close', () => {
    const sites = out.trim().split('\n').slice(0, 200);
    res.json({ sites, count: out.trim().split('\n').length });
  });
});

// ── Batch download ────────────────────────────────────────────────────────────

app.post('/api/batch', (req, res) => {
  const { urls, format = 'video', quality = 'best' } = req.body;
  if (!urls || !Array.isArray(urls)) return res.status(400).json({ error: 'URLs array required' });

  const batchId = uuidv4();
  const jobs = urls.map(url => {
    const jobId = uuidv4();
    return { jobId, url };
  });

  res.json({ batchId, jobs: jobs.map(j => j.jobId) });

  jobs.forEach(({ jobId, url }) => {
    const args = getYtdlpArgs(url, format, quality, jobId);
    const proc = spawn('yt-dlp', args);
    activeJobs.set(jobId, { proc, status: 'downloading', progress: 0, url });

    proc.stdout.on('data', data => {
      const line = data.toString().trim();
      const progressMatch = line.match(/(\d+\.?\d*)%/);
      if (progressMatch) {
        io.to(batchId).emit('batch_progress', { jobId, progress: parseFloat(progressMatch[1]), url });
      }
    });

    proc.on('close', async code => {
      if (code === 0) {
        const jobDir = path.join(DOWNLOAD_DIR, jobId);
        const files = await fs.readdir(jobDir).catch(() => []);
        const fileList = files.map(f => ({ name: f, url: `/downloads/${jobId}/${encodeURIComponent(f)}` }));
        io.to(batchId).emit('batch_item_complete', { jobId, url, files: fileList });
      } else {
        io.to(batchId).emit('batch_item_error', { jobId, url });
      }
      activeJobs.delete(jobId);
    });
  });
});

// ── Socket.IO ─────────────────────────────────────────────────────────────────

io.on('connection', socket => {
  socket.on('join', jobId => socket.join(jobId));
  socket.on('leave', jobId => socket.leave(jobId));
  socket.on('join_batch', batchId => socket.join(batchId));
});

// ── Catch-all → index.html ────────────────────────────────────────────────────

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

server.listen(PORT, () => {
  console.log(`🚀 DLPSite running on port ${PORT}`);
  console.log(`📁 Downloads saved to: ${DOWNLOAD_DIR}`);
});
