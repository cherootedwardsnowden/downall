# DLPSite 🎬

**Evrensel Medya İndirici** — yt-dlp ile desteklenen 1000+ platform

## Özellikler

- 🎬 Video & 🎵 Ses (MP3) indirme
- 📦 Toplu indirme
- 📋 İndirme geçmişi
- 🔍 Otomatik platform algılama & video bilgisi
- ⚡ Gerçek zamanlı ilerleme (Socket.IO)
- 🔞 NSFW platform desteği
- 🌐 1000+ desteklenen site
- 🍔 Açılır/kapanır burger menü
- ⚙️ Ayarlar & kalite seçimi
- 📱 Mobil uyumlu

## Desteklenen Platformlar

YouTube, Instagram, TikTok, Twitter/X, Reddit, Facebook, Twitch, Vimeo, Dailymotion, SoundCloud, Bilibili, XVideos, PornHub, XNXX, xHamster ve 1000+ daha...

## Railway Deployment

### 1. Repoyu Railway'e Bağla

```bash
# Railway CLI ile
railway login
railway new
railway up
```

### 2. Veya GitHub üzerinden

1. GitHub'a push et
2. Railway'de "New Project" → "Deploy from GitHub repo"
3. Dockerfile otomatik algılanır
4. Deploy!

## Local Geliştirme

```bash
# Bağımlılıkları kur
npm install

# yt-dlp kur (Linux/Mac)
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
chmod a+rx /usr/local/bin/yt-dlp

# ffmpeg kur
apt install ffmpeg   # Ubuntu/Debian
brew install ffmpeg  # macOS

# Başlat
npm start
# → http://localhost:3000
```

## API Endpoints

| Method | Endpoint | Açıklama |
|--------|----------|----------|
| POST | `/api/info` | Video bilgisi al |
| POST | `/api/download` | İndirme başlat |
| POST | `/api/batch` | Toplu indirme |
| POST | `/api/cancel/:jobId` | İndirme iptal |
| GET | `/api/status/:jobId` | İş durumu |
| GET | `/api/health` | Sağlık kontrolü |
| GET | `/api/ytdlp-version` | yt-dlp versiyonu |
| GET | `/api/supported-sites` | Desteklenen siteler |
| GET | `/api/formats` | Mevcut formatlar |

## Ortam Değişkenleri

| Değişken | Varsayılan | Açıklama |
|----------|-----------|----------|
| `PORT` | `3000` | Sunucu portu |
