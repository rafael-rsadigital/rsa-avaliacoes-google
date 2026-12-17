import { getGoogleAccessToken, hasValidSession, listGoogleLocalPosts, listGoogleLocations, listGoogleOAuthAccounts, listGoogleReviews, safeEqual } from "../lib/google.js";
import { listPhotos } from "../lib/photos.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  if (!hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) {
    return res.status(401).json({ message: "Entre na Central para ver a caixa de entrada." });
  }
  try {
    const accounts = await listGoogleOAuthAccounts();
    const pending = [];
    const scheduled = [];
    const health = [];
    const recentPhotos = [];
    let locationsCount = 0;
    for (const account of accounts) {
      const ageDays = Math.floor((Date.now() - new Date(account.createdAt).getTime()) / 86400000);
      try {
        const token = await getGoogleAccessToken(account.id);
        const locations = await listGoogleLocations(token);
        locationsCount += locations.length;
        health.push({ label: account.label, status: "connected", locations: locations.length, connectedDays: ageDays });
        const queue = [...locations];
        async function worker() {
          while (queue.length) {
            const location = queue.shift();
            try {
              const reviews = await listGoogleReviews(token, location, true);
              for (const review of reviews) pending.push({ ...review, accountKey: account.id });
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
              }
            } catch {}
          }
        }
        await Promise.all(Array.from({ length: 6 }, worker));
      } catch (error) {
        health.push({ label: account.label, status: "error", message: error.message, connectedDays: ageDays });
      }
    }
    pending.sort((a, b) => String(b.createTime).localeCompare(String(a.createTime)));
    scheduled.sort((a, b) => String(a.scheduledTime).localeCompare(String(b.scheduledTime)));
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
