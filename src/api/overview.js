import { hasValidSession, listGoogleLocalPosts, listGoogleMedia, listGoogleReviews, listLocationsAcrossAccounts, safeEqual } from "../lib/google.js";
import { listPhotos, listVideos } from "../lib/photos.js";

let overviewCache = { at: 0, value: null };
let healthCache = { at: 0, value: null };

function daysSince(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!time) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86400000));
}

async function buildHealth(locations, cutoffTime = () => 0) {
  const rows = [];
  const queue = [...locations];
  async function worker() {
    while (queue.length) {
      const location = queue.shift();
      const token = location.accessToken;
      const row = { title: location.title, name: location.name, accountKey: location.accountKey, accountLabel: location.accountLabel,
        lastPostDays: null, nextPostAt: null, scheduledCount: 0, postsLive: 0,
        lastMediaDays: null, mediaCount: 0, lastReviewDays: null, pendingReviews: 0,
        movement: { reviews: [0,0,0], posts: [0,0,0], media: [0,0,0] } };
      const countMovement = (dates, bucket) => {
        const now = Date.now();
        for (const value of dates) {
          const time = new Date(value).getTime();
          if (!time) continue;
          if (now - time < 86400000) bucket[0]++;
          if (now - time < 7 * 86400000) bucket[1]++;
          if (now - time < 30 * 86400000) bucket[2]++;
        }
      };
      try {
        const posts = await listGoogleLocalPosts(token, location.name);
        const live = posts.filter((post) => post.state === "LIVE")
          .map((post) => post.scheduledTime || post.createTime).filter(Boolean).sort();
        row.lastPostDays = daysSince(live[live.length - 1]);
        row.postsLive = live.length;
        countMovement(live, row.movement.posts);
        const upcoming = posts.filter((post) => ["SCHEDULED", "PROCESSING"].includes(post.state) && post.scheduledTime && new Date(post.scheduledTime).getTime() > Date.now())
          .map((post) => post.scheduledTime).sort();
        row.nextPostAt = upcoming[0] || null;
        row.scheduledCount = upcoming.length;
      } catch {}
      try {
        const media = await listGoogleMedia(token, location.name);
        row.mediaCount = media.length;
        const dates = media.map((item) => item.createTime).filter(Boolean).sort();
        row.lastMediaDays = daysSince(dates[dates.length - 1]);
        countMovement(dates, row.movement.media);
      } catch {}
      try {
        const reviews = await listGoogleReviews(token, location, false, 1);
        const dates = reviews.map((review) => review.createTime).filter(Boolean).sort();
        row.lastReviewDays = daysSince(dates[dates.length - 1]);
        row.pendingReviews = reviews.filter((review) => !review.hasReply && new Date(review.createTime).getTime() >= cutoffTime(location.name)).length;
        countMovement(dates, row.movement.reviews);
      } catch {}
      const score = Math.max(row.lastPostDays ?? 999, row.lastMediaDays ?? 999, row.lastReviewDays ?? 999);
      row.status = row.nextPostAt && (row.lastPostDays ?? 999) <= 7 ? "ok" : score <= 14 ? "ok" : score <= 45 ? "warn" : "bad";
      rows.push(row);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  rows.sort((a, b) => (b.lastPostDays ?? 9999) - (a.lastPostDays ?? 9999));
  return rows;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  if (!hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) {
    return res.status(401).json({ message: "Entre na Central para ver a caixa de entrada." });
  }
  try {
    const forceRefresh = req.body?.refresh === true;
    const cutoffs = req.body?.cutoffs && typeof req.body.cutoffs === "object" ? req.body.cutoffs : {};
    const cutoffTime = (locationName) => {
      const value = cutoffs[locationName];
      const time = value ? new Date(value).getTime() : 0;
      return time || 0;
    };
    if (req.body?.action === "health" && !forceRefresh && !Object.keys(cutoffs).length && healthCache.value && Date.now() - healthCache.at < 10 * 60 * 1000) {
      return res.status(200).json({ ...healthCache.value, cached: true });
    }
    if (!req.body?.action && !forceRefresh && !Object.keys(cutoffs).length && overviewCache.value && Date.now() - overviewCache.at < 3 * 60 * 1000) {
      return res.status(200).json({ ...overviewCache.value, cached: true });
    }
    const { locations, perAccount } = await listLocationsAcrossAccounts(forceRefresh);
    if (req.body?.action === "geogrid") {
      const apiKey = process.env.PLACES_API_KEY;
      if (!apiKey) return res.status(400).json({ message: "Falta ativar a Places API e salvar a chave PLACES_API_KEY na Vercel." });
      const keyword = String(req.body?.keyword || "").trim();
      if (!keyword) return res.status(400).json({ message: "Informe a palavra-chave." });
      const grid = [3, 5, 7, 9].includes(Number(req.body?.grid)) ? Number(req.body.grid) : 5;
      const radiusKm = Math.min(20, Math.max(0.5, Number(req.body?.radiusKm) || 3));
      const location = locations.find((item) => item.name === req.body?.locationName);
      if (!location) return res.status(404).json({ message: "Empresa não encontrada." });
      if (!location.placeId || !location.latlng?.latitude) return res.status(400).json({ message: "Esta ficha não tem Place ID ou coordenadas no Google." });
      const centerLat = location.latlng.latitude;
      const centerLng = location.latlng.longitude;
      const stepKm = grid > 1 ? (radiusKm * 2) / (grid - 1) : 0;
      const points = [];
      for (let rowIndex = 0; rowIndex < grid; rowIndex++) {
        for (let colIndex = 0; colIndex < grid; colIndex++) {
          const dy = (grid / 2 - 0.5 - rowIndex) * stepKm;
          const dx = (colIndex - grid / 2 + 0.5) * stepKm;
          points.push({
            row: rowIndex, col: colIndex,
            latitude: centerLat + dy / 111.32,
            longitude: centerLng + dx / (111.32 * Math.cos(centerLat * Math.PI / 180))
          });
        }
      }
      const queue = [...points];
      async function geogridWorker() {
        while (queue.length) {
          const point = queue.shift();
          try {
            const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "places.id" },
              body: JSON.stringify({
                textQuery: keyword,
                languageCode: "pt-BR",
                regionCode: "BR",
                pageSize: 20,
                locationBias: { circle: { center: { latitude: point.latitude, longitude: point.longitude }, radius: Math.max(500, stepKm * 1000) } }
              })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error?.message || "Places API recusou a busca.");
            const ids = (data.places || []).map((place) => place.id);
            const index = ids.indexOf(location.placeId);
            point.rank = index >= 0 ? index + 1 : null;
          } catch (error) {
            point.rank = null;
            point.error = error.message;
          }
        }
      }
      await Promise.all(Array.from({ length: 6 }, geogridWorker));
      points.sort((a, b) => a.row - b.row || a.col - b.col);
      const ranked = points.filter((point) => point.rank);
      return res.status(200).json({
        keyword, grid, radiusKm, title: location.title,
        points,
        summary: {
          top3: points.filter((point) => point.rank && point.rank <= 3).length,
          ranked: ranked.length,
          total: points.length,
          average: ranked.length ? +(ranked.reduce((sum, point) => sum + point.rank, 0) / ranked.length).toFixed(1) : null
        },
        generatedAt: new Date().toISOString()
      });
    }
    if (req.body?.action === "health") {
      const rows = await buildHealth(locations, cutoffTime);
      const movement = { reviews: [0,0,0], posts: [0,0,0], media: [0,0,0] };
      for (const row of rows) for (const key of Object.keys(movement)) row.movement[key].forEach((n, i) => movement[key][i] += n);
      const summary = {
        locations: rows.length,
        postsLive: rows.reduce((sum, row) => sum + row.postsLive, 0),
        media: rows.reduce((sum, row) => sum + row.mediaCount, 0),
        pendingReviews: rows.reduce((sum, row) => sum + row.pendingReviews, 0),
        scheduled: rows.reduce((sum, row) => sum + row.scheduledCount, 0),
        inactive: {
          posts: rows.filter((row) => (row.lastPostDays ?? 999) > 7).length,
          media: rows.filter((row) => (row.lastMediaDays ?? 999) > 7).length,
          reviews: rows.filter((row) => (row.lastReviewDays ?? 999) > 7).length
        }
      };
      const value = { rows, locationsCount: locations.length, movement, summary, generatedAt: new Date().toISOString() };
      healthCache = { at: Date.now(), value };
      return res.status(200).json(value);
    }
    const reportMode = req.body?.action === 'report';
    const reportRows = [];
    const pending = [];
    const scheduled = [];
    const recentPhotos = [];
    const locationsCount = locations.length;
    const health = perAccount.map(({ account, locations: count, error }) => ({
      label: account.label,
      status: error ? "error" : "connected",
      ...(error ? { message: error } : { locations: count }),
      connectedDays: Math.floor((Date.now() - new Date(account.createdAt).getTime()) / 86400000)
    }));
    const queue = [...locations];
    async function worker() {
      while (queue.length) {
        const location = queue.shift();
        const token = location.accessToken;
        try {
          const reviews = await listGoogleReviews(token, location, !reportMode);
          if (reportMode) reportRows.push({ title: location.title, reviews });
          for (const review of reviews) { if (new Date(review.createTime).getTime() >= cutoffTime(location.name)) pending.push({ ...review, accountKey: location.accountKey }); }
        } catch {}
        try {
          const folder = String(location.name).match(/locations\/([^/]+)$/)?.[1];
          if (folder) {
            const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
            const photos = await listPhotos(folder);
            for (const photo of photos) {
              if (new Date(photo.createdAt).getTime() >= weekAgo) recentPhotos.push({ ...photo, kind: "photo", businessName: location.title, locationName: location.name });
            }
            const videos = await listVideos(folder).catch(() => []);
            for (const video of videos) {
              if (new Date(video.createdAt).getTime() >= weekAgo) recentPhotos.push({ ...video, kind: "video", businessName: location.title, locationName: location.name });
            }
          }
        } catch {}
        try {
          const posts = await listGoogleLocalPosts(token, location.name);
          for (const post of posts) {
            if (post.state === "SCHEDULED") scheduled.push({ ...post, businessName: location.title });
            if (reportMode) { const row = reportRows.find(r => r.title === location.title); if (row) { row.postsLive = (row.postsLive||0) + (post.state==='LIVE'?1:0); row.postsScheduled = (row.postsScheduled||0) + (post.state==='SCHEDULED'?1:0); } }
          }
        } catch {}
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    pending.sort((a, b) => String(b.createTime).localeCompare(String(a.createTime)));
    scheduled.sort((a, b) => String(a.scheduledTime).localeCompare(String(b.scheduledTime)));
    if (reportMode) {
      const days = Number(req.body?.days) || 90;
      const since = Date.now() - days*86400000;
      const rows = reportRows.map(r => {
        const recent = r.reviews.filter(x => new Date(x.createTime).getTime() >= since);
        const starMap={ONE:1,TWO:2,THREE:3,FOUR:4,FIVE:5}; const stars = recent.map(x => starMap[x.starRating]||Number(x.starRating)||0).filter(Boolean);
        return { title: r.title, reviews: recent.length, average: stars.length ? +(stars.reduce((a,b)=>a+b,0)/stars.length).toFixed(2) : null,
          answered: recent.filter(x=>x.hasReply).length, pending: recent.filter(x=>!x.hasReply).length,
          postsLive: r.postsLive||0, postsScheduled: r.postsScheduled||0 };
      }).sort((a,b)=>b.reviews-a.reviews);
      return res.status(200).json({ days, locationsCount, rows, generatedAt: new Date().toISOString() });
    }
    const overviewValue = {
      locationsCount,
      pendingCount: pending.length,
      pendingRecent: pending.slice(0, 30),
      scheduled: scheduled.slice(0, 30),
      recentPhotos: recentPhotos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20),
      recentUploads: (() => {
        const groups = new Map();
        for (const item of recentPhotos) {
          const day = String(item.createdAt || "").slice(0, 10);
          const key = item.locationName + "|" + day;
          if (!groups.has(key)) groups.set(key, { businessName: item.businessName, locationName: item.locationName, day, count: 0, latestAt: item.createdAt });
          const group = groups.get(key);
          group.count++;
          if (String(item.createdAt) > String(group.latestAt)) group.latestAt = item.createdAt;
        }
        return [...groups.values()].sort((a, b) => String(b.latestAt).localeCompare(String(a.latestAt)));
      })(),
      health,
      generatedAt: new Date().toISOString()
    };
    overviewCache = { at: Date.now(), value: overviewValue };
    return res.status(200).json(overviewValue);
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao montar a caixa de entrada." });
  }
}
