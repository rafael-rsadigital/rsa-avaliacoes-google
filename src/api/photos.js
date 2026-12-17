import { hasValidSession, signState, verifyState } from "../lib/google.js";
import { cleanupOldPhotos, createSignedUpload, deletePhotos, listPhotos, publicPhotoUrl, slugifyFileName } from "../lib/photos.js";

function locationFolder(locationName) {
  const match = String(locationName || "").match(/locations\/([^/]+)$/);
  if (!match) throw new Error("Ficha inválida.");
  return match[1];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  const action = req.body?.action;
  try {
    if (action === "create-link") {
      if (!hasValidSession(req)) return res.status(401).json({ message: "Entre na Central para gerar o link." });
      const { locationName, accountKey, title } = req.body || {};
      const folder = locationFolder(locationName);
      const token = signState({ scope: "photo-upload", folder, title: title || "", exp: Date.now() + 90 * 24 * 60 * 60 * 1000 });
      const origin = "https://" + req.headers.host;
      return res.status(200).json({ url: origin + "/upload.html?token=" + encodeURIComponent(token) });
    }

    if (action === "sign-upload") {
      const payload = verifyState(req.body?.token);
      if (payload.scope !== "photo-upload") throw new Error("Link de upload inválido.");
      const ext = String(req.body?.extension || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!["jpg", "jpeg", "png", "webp"].includes(ext)) throw new Error("Envie apenas fotos JPG, PNG ou WebP.");
      const stamp = new Date().toISOString().slice(0, 10);
      const name = slugifyFileName(req.body?.comment, "foto-" + Date.now()) + "-" + Math.random().toString(36).slice(2, 7) + "." + (ext === "jpeg" ? "jpg" : ext);
      const path = payload.folder + "/" + stamp + "/" + name;
      const uploadUrl = await createSignedUpload(path);
      cleanupOldPhotos(payload.folder).catch(() => {});
      return res.status(200).json({ uploadUrl, path, publicUrl: publicPhotoUrl(path), fileName: name });
    }

    if (!hasValidSession(req)) return res.status(401).json({ message: "Entre na Central para gerenciar as fotos." });

    if (action === "list") {
      const folder = locationFolder(req.body?.locationName);
      const removed = await cleanupOldPhotos(folder).catch(() => 0);
      const photos = await listPhotos(folder);
      return res.status(200).json({ photos, removedExpired: removed });
    }

    if (action === "delete") {
      const paths = Array.isArray(req.body?.paths) ? req.body.paths.filter((p) => typeof p === "string" && !p.includes("..")) : [];
      if (!paths.length) throw new Error("Selecione ao menos uma foto.");
      await deletePhotos(paths);
      return res.status(200).json({ deleted: paths.length });
    }

    return res.status(400).json({ message: "Ação inválida." });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao processar fotos." });
  }
}
