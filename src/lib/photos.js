import { createHash, createHmac } from "node:crypto";

const BUCKET = "fotos-clientes";
const VIDEO_BUCKET = "videos-clientes";
const LINK_BUCKET = "links-fotos";

// ---------------------------------------------------------------------------
// Cloudflare R2 (envio novo). Sem as variáveis R2_* o sistema continua
// gravando no Supabase, então ligar o R2 é só preencher as variáveis na
// Vercel: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
// R2_BUCKET (opcional) e R2_PUBLIC_BASE (domínio público do bucket).
// Envios antigos do Supabase seguem listados e gerenciáveis junto com os
// novos; itens do R2 levam path com prefixo "r2:" para a exclusão saber
// onde apagar sem mudar as telas.
// ---------------------------------------------------------------------------
function r2Config() {
  const accountId = process.env.R2_ACCOUNT_ID || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || "";
  const bucket = process.env.R2_BUCKET || "rsa-fotos-clientes";
  const publicBase = String(process.env.R2_PUBLIC_BASE || "https://fotos.rsadigitalconsultoria.com.br").replace(/\/$/, "");
  if (!accountId || !accessKeyId || !secretAccessKey) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, publicBase, host: accountId + ".r2.cloudflarestorage.com" };
}
export function r2Enabled() {
  return Boolean(r2Config());
}
function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}
function hmac(key, value) {
  return createHmac("sha256", key).update(value).digest();
}
function r2SigningKey(cfg, dateStamp) {
  const kDate = hmac("AWS4" + cfg.secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  return hmac(kService, "aws4_request");
}
function encodeKey(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}
// URL assinada (SigV4 por query) para o navegador enviar direto ao R2.
function r2PresignedPutUrl(cfg, key, expiresSeconds = 3600) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = dateStamp + "/auto/s3/aws4_request";
  const canonicalUri = "/" + cfg.bucket + "/" + encodeKey(key);
  const params = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": cfg.accessKeyId + "/" + scope,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSeconds),
    "X-Amz-SignedHeaders": "host"
  });
  const canonicalRequest = ["PUT", canonicalUri, params.toString(), "host:" + cfg.host + "\n", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", r2SigningKey(cfg, dateStamp)).update(stringToSign).digest("hex");
  return "https://" + cfg.host + canonicalUri + "?" + params.toString() + "&X-Amz-Signature=" + signature;
}
// Requisição assinada (SigV4 por cabeçalho) para listar/excluir no servidor.
async function r2Request(cfg, method, key, query = {}, body = null, contentType = "") {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = dateStamp + "/auto/s3/aws4_request";
  const canonicalUri = "/" + cfg.bucket + (key ? "/" + encodeKey(key) : "");
  const qs = new URLSearchParams(Object.entries(query).sort(([a],[b])=>a.localeCompare(b))).toString();
  const payloadHash = sha256Hex(body || "");
  const canonicalHeaders = "host:" + cfg.host + "\nx-amz-content-sha256:" + payloadHash + "\nx-amz-date:" + amzDate + "\n";
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [method, canonicalUri, qs, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", r2SigningKey(cfg, dateStamp)).update(stringToSign).digest("hex");
  const response = await fetch("https://" + cfg.host + canonicalUri + (qs ? "?" + qs : ""), {
    method,
    headers: {
      ...(contentType ? { "Content-Type": contentType } : {}),
      Authorization: "AWS4-HMAC-SHA256 Credential=" + cfg.accessKeyId + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate
    },
    ...(body ? { body } : {}),
    cache: "no-store"
  });
  const text = await response.text().catch(() => "");
  if (!response.ok) throw new Error("Erro no armazenamento R2 (" + response.status + ").");
  return text;
}
function xmlTag(block, tag) {
  const match = block.match(new RegExp("<" + tag + ">([^<]*)</" + tag + ">"));
  return match ? match[1] : "";
}
async function listR2Files(prefix) {
  const cfg = r2Config();
  if (!cfg) return [];
  const files = [];
  let token = "";
  do {
    const query = { "list-type": "2", prefix: prefix + "/", "max-keys": "1000" };
    if (token) query["continuation-token"] = token;
    const xml = await r2Request(cfg, "GET", "", query);
    for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || []) {
      const key = xmlTag(block, "Key");
      if (!key || key.endsWith("/")) continue;
      files.push({
        name: key.split("/").pop(),
        path: "r2:" + key,
        createdAt: xmlTag(block, "LastModified"),
        size: Number(xmlTag(block, "Size")) || null,
        url: cfg.publicBase + "/" + encodeKey(key),
        storage: "r2"
      });
    }
    token = xmlTag(xml, "NextContinuationToken");
  } while (token);
  return files;
}
async function deleteR2Files(paths) {
  const cfg = r2Config();
  if (!cfg) return;
  for (const path of paths) {
    await r2Request(cfg, "DELETE", path.replace(/^r2:/, ""));
  }
}
function r2PublicUrl(path) {
  const cfg = r2Config();
  return cfg ? cfg.publicBase + "/" + encodeKey(path.replace(/^r2:/, "")) : "";
}

function supabaseBase() {
  return String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
}
function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}
async function storageRequest(path, options = {}) {
  const response = await fetch(supabaseBase() + "/storage/v1/" + path, {
    ...options,
    headers: {
      ...(contentType ? { "Content-Type": contentType } : {}),
      Authorization: "Bearer " + serviceKey(),
      apikey: serviceKey(),
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || "Erro no armazenamento de fotos (" + response.status + ").");
  return data;
}

let bucketReady = false;
export async function ensurePhotoBucket() {
  if (bucketReady) return;
  try {
    await storageRequest("bucket/" + BUCKET, { method: "GET" });
  } catch {
    await storageRequest("bucket", {
      method: "POST",
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 15728640, allowed_mime_types: ["image/jpeg", "image/png", "image/webp"] })
    });
  }
  bucketReady = true;
}

export function slugifyFileName(comment, fallback) {
  const base = String(comment || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || fallback;
}

export async function createSignedUpload(path) {
  const cfg = r2Config();
  if (cfg) return r2PresignedPutUrl(cfg, path);
  await ensurePhotoBucket();
  const data = await storageRequest("object/upload/sign/" + BUCKET + "/" + path, { method: "POST", body: "{}" });
  return supabaseBase() + "/storage/v1" + data.url;
}

function supabasePhotoUrl(path) {
  return supabaseBase() + "/storage/v1/object/public/" + BUCKET + "/" + path;
}
export function publicPhotoUrl(path) {
  if (String(path).startsWith("r2:")) return r2PublicUrl(path);
  return r2Enabled() ? r2PublicUrl(path) : supabasePhotoUrl(path);
}

async function listSupabasePhotos(prefix) {
  await ensurePhotoBucket();
  const folders = await storageRequest("object/list/" + BUCKET, {
    method: "POST",
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
  });
  const photos = [];
  for (const entry of folders || []) {
    if (entry.id) {
      photos.push({ name: entry.name, path: prefix + "/" + entry.name, createdAt: entry.created_at, size: entry.metadata?.size || null, url: supabasePhotoUrl(prefix + "/" + entry.name), storage: "supabase" });
    } else {
      const files = await storageRequest("object/list/" + BUCKET, {
        method: "POST",
        body: JSON.stringify({ prefix: prefix + "/" + entry.name, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
      });
      for (const file of files || []) {
        if (!file.id) continue;
        const path = prefix + "/" + entry.name + "/" + file.name;
        photos.push({ name: file.name, path, createdAt: file.created_at, size: file.metadata?.size || null, url: supabasePhotoUrl(path), storage: "supabase" });
      }
    }
  }
  return photos;
}

export async function listPhotos(prefix) {
  const [supabase, r2] = await Promise.all([
    listSupabasePhotos(prefix).catch(() => []),
    listR2Files(prefix).then((files) => files.filter((f) => !/\.(mp4|mov)$/i.test(f.name))).catch(() => [])
  ]);
  const photos = [...r2, ...supabase];
  photos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return photos;
}

export async function deletePhotos(paths) {
  const r2Paths = paths.filter((p) => String(p).startsWith("r2:"));
  const supabasePaths = paths.filter((p) => !String(p).startsWith("r2:"));
  if (r2Paths.length) await deleteR2Files(r2Paths);
  if (supabasePaths.length) {
    await ensurePhotoBucket();
    await storageRequest("object/" + BUCKET, { method: "DELETE", body: JSON.stringify({ prefixes: supabasePaths }) });
  }
}

export async function cleanupOldPhotos(prefix) {
  const photos = await listPhotos(prefix);
  const limit = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const old = photos.filter((photo) => new Date(photo.createdAt).getTime() < limit);
  if (old.length) await deletePhotos(old.map((photo) => photo.path));
  return old.length;
}

let linkBucketReady = false;
async function ensureLinkBucket() {
  if (linkBucketReady) return;
  try {
    await storageRequest("bucket/" + LINK_BUCKET, { method: "GET" });
  } catch {
    await storageRequest("bucket", {
      method: "POST",
      body: JSON.stringify({ id: LINK_BUCKET, name: LINK_BUCKET, public: false, allowed_mime_types: ["application/json"] })
    });
  }
  linkBucketReady = true;
}

export async function savePhotoLink(slug, data) {
  await ensureLinkBucket();
  return storageRequest("object/" + LINK_BUCKET + "/" + slug + ".json", {
    method: "POST",
    headers: { "x-upsert": "true" },
    body: JSON.stringify(data)
  });
}

export async function readPhotoLink(slug) {
  await ensureLinkBucket();
  try {
    return await storageRequest("object/" + LINK_BUCKET + "/" + slug + ".json", { method: "GET" });
  } catch {
    return null;
  }
}

let videoBucketReady = false;
export async function ensureVideoBucket() {
  if (videoBucketReady) return;
  try {
    await storageRequest("bucket/" + VIDEO_BUCKET, { method: "GET" });
  } catch {
    await storageRequest("bucket", {
      method: "POST",
      body: JSON.stringify({ id: VIDEO_BUCKET, name: VIDEO_BUCKET, public: true, file_size_limit: 78643200, allowed_mime_types: ["video/mp4", "video/quicktime"] })
    });
  }
  videoBucketReady = true;
}
export async function createSignedVideoUpload(path) {
  const cfg = r2Config();
  if (cfg) return r2PresignedPutUrl(cfg, path);
  await ensureVideoBucket();
  const data = await storageRequest("object/upload/sign/" + VIDEO_BUCKET + "/" + path, { method: "POST", body: "{}" });
  return supabaseBase() + "/storage/v1" + data.url;
}
function supabaseVideoUrl(path) {
  return supabaseBase() + "/storage/v1/object/public/" + VIDEO_BUCKET + "/" + path;
}
export function publicVideoUrl(path) {
  if (String(path).startsWith("r2:")) return r2PublicUrl(path);
  return r2Enabled() ? r2PublicUrl(path) : supabaseVideoUrl(path);
}
async function listBucketFiles(bucket, prefix, urlFor) {
  const folders = await storageRequest("object/list/" + bucket, {
    method: "POST",
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
  });
  const files = [];
  for (const entry of folders || []) {
    if (entry.id) {
      files.push({ name: entry.name, path: prefix + "/" + entry.name, createdAt: entry.created_at, size: entry.metadata?.size || null, url: urlFor(prefix + "/" + entry.name), storage: "supabase" });
    } else {
      const inner = await storageRequest("object/list/" + bucket, {
        method: "POST",
        body: JSON.stringify({ prefix: prefix + "/" + entry.name, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
      });
      for (const file of inner || []) {
        if (!file.id) continue;
        const path = prefix + "/" + entry.name + "/" + file.name;
        files.push({ name: file.name, path, createdAt: file.created_at, size: file.metadata?.size || null, url: urlFor(path), storage: "supabase" });
      }
    }
  }
  return files;
}
export async function listVideos(prefix) {
  const [supabase, r2] = await Promise.all([
    (async () => { await ensureVideoBucket(); return listBucketFiles(VIDEO_BUCKET, prefix, supabaseVideoUrl); })().catch(() => []),
    listR2Files(prefix).then((files) => files.filter((f) => /\.(mp4|mov)$/i.test(f.name))).catch(() => [])
  ]);
  const videos = [...r2, ...supabase];
  videos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return videos;
}
export async function deleteVideos(paths) {
  const r2Paths = paths.filter((p) => String(p).startsWith("r2:"));
  const supabasePaths = paths.filter((p) => !String(p).startsWith("r2:"));
  if (r2Paths.length) await deleteR2Files(r2Paths);
  if (supabasePaths.length) {
    await ensureVideoBucket();
    await storageRequest("object/" + VIDEO_BUCKET, { method: "DELETE", body: JSON.stringify({ prefixes: supabasePaths }) });
  }
}
export async function cleanupOldVideos(prefix) {
  const videos = await listVideos(prefix);
  const limit = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const old = videos.filter((video) => new Date(video.createdAt).getTime() < limit);
  if (old.length) await deleteVideos(old.map((video) => video.path));
  return old.length;
}


// ---------------------------------------------------------------------------
// Conversão HEIC -> JPG no servidor. O cliente envia o HEIC original do
// iPhone sem converter no navegador (travava); aqui baixa do R2, converte
// com heic-convert (libheif em WASM, roda em serverless) e grava o JPG no
// lugar, apagando o original. Chamado logo após o envio e, como reserva,
// na listagem da Central para HEIC que tenha ficado sem converter.
// ---------------------------------------------------------------------------
export function isHeicName(name) {
  return /\.hei[cf]$/i.test(String(name || ""));
}
export async function convertHeicPhoto(path) {
  const cfg = r2Config();
  if (!cfg) throw new Error("Armazenamento R2 não configurado para converter HEIC.");
  const key = String(path || "").replace(/^r2:/, "");
  if (!isHeicName(key) || key.includes("..")) throw new Error("Arquivo HEIC inválido.");
  const source = await fetch(cfg.publicBase + "/" + encodeKey(key), { cache: "no-store" });
  if (!source.ok) throw new Error("Não foi possível baixar a foto HEIC para converter.");
  const buffer = Buffer.from(await source.arrayBuffer());
  const heicConvert = (await import("heic-convert")).default;
  const jpeg = await heicConvert({ buffer, format: "JPEG", quality: 0.9 });
  const jpgKey = key.replace(/\.hei[cf]$/i, ".jpg");
  await r2Request(cfg, "PUT", jpgKey, {}, Buffer.from(jpeg), "image/jpeg");
  await r2Request(cfg, "DELETE", key).catch(() => {});
  return { name: jpgKey.split("/").pop(), path: "r2:" + jpgKey, url: cfg.publicBase + "/" + encodeKey(jpgKey), storage: "r2", kind: "photo" };
}
