import { hasValidSession, listGoogleLocalPosts, listGoogleReviews, listLocationsAcrossAccounts, safeEqual } from "../lib/google.js";
import { listPhotos } from "../lib/photos.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  if (!hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) {
    return res.status(401).json({ message: "Entre na Central para ver a caixa de entrada." });
  }
  try {
    const { locations, perAccount } = await listLocationsAcrossAccounts();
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
          for (const review of reviews) pending.push({ ...review, accountKey: location.accountKey });
        } catch {}
        try {
          const folder = String(location.name).match(/locations\/([^/]+)$/)?.[1];
          if (folder) {
            const photos = await listPhotos(folder);
            const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
            for (const photo of photos) {
              if (new Date(photo.createdAt).getTime() >= weekAgo) recentPhotos.push({ ...photo, businessName: location.title });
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
    return res.status(200).json({
      locationsCount,
      pendingCount: pending.length,
      pendingRecent: pending.slice(0, 30),
      scheduled: scheduled.slice(0, 30),
      recentPhotos: recentPhotos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20),
      health,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao montar a caixa de entrada." });
  }
}
