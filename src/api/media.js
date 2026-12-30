import { getGoogleAccessToken, safeEqual, hasValidSession, signState, verifyState, photoLinkCode } from "../lib/google.js";
import { BANNER_JPEG_BASE64 } from "../lib/banner.js";
import { cleanupOldPhotos, createSignedUpload, deletePhotos, listPhotos, publicPhotoUrl, cleanupOldVideos, createSignedVideoUpload, deleteVideos, listVideos, publicVideoUrl, slugifyFileName, savePhotoLink, readPhotoLink, convertHeicPhoto, isHeicName } from "../lib/photos.js";
import { resolveGoogleLocationName } from "../lib/resolve-google-location.js";
import { getActor, actorLocationRefusal } from "../lib/auth.js";
import { findManagerById, isLocationActiveForManager, logActivity } from "../lib/managers.js";

const CATEGORIES = new Set(["ADDITIONAL","EXTERIOR","INTERIOR","PRODUCT","AT_WORK","FOOD_AND_DRINK","MENU","COMMON_AREA","ROOMS","TEAMS"]);

function validPublicImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)) return false;
    return true;
  } catch { return false; }
}




function locationFolder(locationName) {
  const match = String(locationName || "").match(/locations\/([^/]+)$/);
  if (!match) throw new Error("Ficha inválida.");
  return match[1];
}

async function photosHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  const action = req.body?.action;
  try {
    if (action === "create-link") {
      const actor = await getActor(req);
      if (!actor) return res.status(401).json({ message: "Entre na Central para ver o link." });
      const refusal = await actorLocationRefusal(actor, { accountKey: req.body?.accountKey, locationName: req.body?.locationName });
      if (refusal) return res.status(403).json({ message: refusal });
      const { locationName, title, customSlug } = req.body || {};
      const folder = locationFolder(locationName);
      const cleanCustom = slugifyFileName(customSlug || "", "").slice(0, 60).replace(/-+$/, "");
      if (customSlug && cleanCustom.length < 3) return res.status(400).json({ message: "Apelido do link muito curto. Use pelo menos 3 letras ou números." });
      if (cleanCustom) {
        const existing = await readPhotoLink(cleanCustom).catch(() => null);
        if (existing?.folder && (existing.folder !== folder || (existing.ownerId || null) !== (actor.type === "manager" ? actor.manager.id : null))) return res.status(409).json({ message: "Esse apelido já está em uso. Escolha outro." });
      }
      const slug = cleanCustom || slugifyFileName(title, "empresa").slice(0, 40).replace(/-+$/, "") + "-" + photoLinkCode(folder);
      await savePhotoLink(slug, { folder, title: title || "", locationName, ownerId: actor.type === "manager" ? actor.manager.id : null, updatedAt: new Date().toISOString() });
      if (actor.type === "manager") await logActivity({ managerId: actor.manager.id, action: "photo-link-created", locationId: folder, origin: "central" });
      const origin = "https://" + req.headers.host;
      return res.status(200).json({ url: origin + "/f/" + slug, slug });
    }

    if (action === "resolve-link") {
      const slug = String(req.body?.slug || "").toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) throw new Error("Link de envio inválido.");
      const link = await readPhotoLink(slug);
      if (!link?.folder) throw new Error("Link de envio não encontrado. Peça o link novamente.");
      if (link.ownerId) {
        const owner = await findManagerById(link.ownerId);
        if (!owner || owner.status !== "active" || !isLocationActiveForManager(owner, link.folder)) {
          throw new Error("Este link está indisponível no momento. Fale com a empresa para enviar suas fotos.");
        }
      }
      const token = signState({ scope: "photo-upload", folder: link.folder, title: link.title || "", exp: Date.now() + 24 * 60 * 60 * 1000 });
      return res.status(200).json({ title: link.title || "", token });
    }

    if (action === "sign-upload") {
      const payload = verifyState(req.body?.token);
      if (payload.scope !== "photo-upload") throw new Error("Link de upload inválido.");
      const ext = String(req.body?.extension || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const isVideo = ["mp4", "mov"].includes(ext);
      if (!isVideo && !["jpg", "jpeg", "png", "webp", "heic", "heif", "gif", "bmp", "avif"].includes(ext)) throw new Error("Envie apenas fotos JPG, PNG ou WebP e vídeos MP4 ou MOV de até 30 segundos e no máximo 75 MB.");
      const stamp = new Date().toISOString().slice(0, 10);
      const name = slugifyFileName(req.body?.comment, (isVideo ? "video-" : "foto-") + Date.now()) + "-" + Math.random().toString(36).slice(2, 7) + "." + (ext === "jpeg" ? "jpg" : ext);
      const path = payload.folder + "/" + stamp + "/" + name;
      const uploadUrl = isVideo ? await createSignedVideoUpload(path) : await createSignedUpload(path);
      cleanupOldPhotos(payload.folder).catch(() => {});
      cleanupOldVideos(payload.folder).catch(() => {});
      return res.status(200).json({ uploadUrl, path, publicUrl: isVideo ? publicVideoUrl(path) : publicPhotoUrl(path), fileName: name, kind: isVideo ? "video" : "photo" });
    }

    if (action === "convert-uploaded") {
      const payload = verifyState(req.body?.token);
      if (payload.scope !== "photo-upload") throw new Error("Link de upload inválido.");
      const path = String(req.body?.path || "");
      if (!path.startsWith(payload.folder + "/") || path.includes("..")) throw new Error("Arquivo inválido.");
      const converted = await convertHeicPhoto(path);
      return res.status(200).json({ converted });
    }

    const actor = await getActor(req);
    if (!actor) return res.status(401).json({ message: "Entre na Central para gerenciar as fotos." });

    if (action === "list") {
      const refusal = await actorLocationRefusal(actor, { locationName: req.body?.locationName });
      if (refusal) return res.status(403).json({ message: refusal });
      const folder = locationFolder(req.body?.locationName);
      const removed = (await cleanupOldPhotos(folder).catch(() => 0)) + (await cleanupOldVideos(folder).catch(() => 0));
      let listed = await listPhotos(folder);
      // Reserva: HEIC que ficou sem converter vira JPG aqui, até 3 por
      // listagem para não estourar o tempo da função.
      let pendingConversion = 0;
      const heicItems = listed.filter((item) => isHeicName(item.name));
      for (const item of heicItems.slice(0, 3)) {
        try { await convertHeicPhoto(item.path); } catch { pendingConversion++; }
      }
      if (heicItems.length > 3) pendingConversion += heicItems.length - 3;
      if (heicItems.length) listed = await listPhotos(folder);
      const photos = listed.map((item) => ({ ...item, kind: "photo" }));
      const videos = (await listVideos(folder).catch(() => [])).map((item) => ({ ...item, kind: "video" }));
      const all = [...photos, ...videos].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return res.status(200).json({ photos: all, removedExpired: removed, pendingConversion });
    }

    if (action === "delete") {
      const paths = Array.isArray(req.body?.paths) ? req.body.paths.filter((p) => typeof p === "string" && !p.includes("..")) : [];
      if (actor.type === "manager" && paths.some((path) => !isLocationActiveForManager(actor.manager, String(path).replace(/^r2:/, "").split("/")[0]))) {
        return res.status(403).json({ message: "Ficha não encontrada ou sem acesso." });
      }
      if (!paths.length) throw new Error("Selecione ao menos uma foto ou vídeo.");
      const videoPaths = paths.filter((p) => /\.(mp4|mov)$/i.test(p));
      const photoPaths = paths.filter((p) => !/\.(mp4|mov)$/i.test(p));
      if (photoPaths.length) await deletePhotos(photoPaths);
      if (videoPaths.length) await deleteVideos(videoPaths);
      return res.status(200).json({ deleted: paths.length });
    }

    return res.status(400).json({ message: "Ação inválida." });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao processar fotos." });
  }
}

export default async function handler(req, res) {
  if (req.method === "GET" && req.query?.action === "banner") {
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(200).send(Buffer.from(BANNER_JPEG_BASE64, "base64"));
  }
  if (req.body?.action) return photosHandler(req, res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });

  const accountKey = req.body?.accountKey;
  const bearerToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const { locationName, sourceUrl, category = "ADDITIONAL", mediaFormat = "PHOTO" } = req.body || {};
  const actor = await getActor(req);
  if (accountKey && !actor && !hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) return res.status(401).json({ message: "Chave administrativa inválida para esta conta Google." });
  if (actor) { const refusal = await actorLocationRefusal(actor, { accountKey, locationName }); if (refusal) return res.status(403).json({ message: refusal }); }
  if (!accountKey && !bearerToken) return res.status(401).json({ message: "Conecte sua conta Google novamente." });
  if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(locationName || "") && !/^locations\/[^/]+$/.test(locationName || "")) return res.status(400).json({ message: "Ficha Google inválida." });
  if (!validPublicImageUrl(sourceUrl || "")) return res.status(400).json({ message: "Informe um link público HTTPS válido para a mídia." });
  if (!["PHOTO", "VIDEO"].includes(mediaFormat)) return res.status(400).json({ message: "Formato de mídia inválido." });
  if (!CATEGORIES.has(category)) return res.status(400).json({ message: "Categoria de foto inválida." });

  try {
    const token = accountKey ? await getGoogleAccessToken(accountKey) : bearerToken;
    const resolvedLocationName = await resolveGoogleLocationName(token, locationName);
    const response = await fetch("https://mybusiness.googleapis.com/v4/" + resolvedLocationName + "/media", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        mediaFormat,
        locationAssociation: { category },
        sourceUrl
      }),
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ message: data.error?.message || data.message || "O Google não conseguiu adicionar a mídia à galeria. Vídeo precisa ter até 30 segundos, no máximo 75 MB e ao menos 720p." });
    return res.status(200).json({ success: true, media: data, message: mediaFormat === "VIDEO" ? "Vídeo enviado ao Perfil da Empresa." : "Foto enviada ao Perfil da Empresa." });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao publicar foto na galeria." });
  }
}
