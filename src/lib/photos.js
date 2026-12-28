const BUCKET = "fotos-clientes";
const VIDEO_BUCKET = "videos-clientes";
const LINK_BUCKET = "links-fotos";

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
  await ensurePhotoBucket();
  const data = await storageRequest("object/upload/sign/" + BUCKET + "/" + path, { method: "POST", body: "{}" });
  return supabaseBase() + "/storage/v1" + data.url;
}

export function publicPhotoUrl(path) {
  return supabaseBase() + "/storage/v1/object/public/" + BUCKET + "/" + path;
}

export async function listPhotos(prefix) {
  await ensurePhotoBucket();
  const folders = await storageRequest("object/list/" + BUCKET, {
    method: "POST",
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
  });
  const photos = [];
  for (const entry of folders || []) {
    if (entry.id) {
      photos.push({ name: entry.name, path: prefix + "/" + entry.name, createdAt: entry.created_at, size: entry.metadata?.size || null, url: publicPhotoUrl(prefix + "/" + entry.name) });
    } else {
      const files = await storageRequest("object/list/" + BUCKET, {
        method: "POST",
        body: JSON.stringify({ prefix: prefix + "/" + entry.name, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
      });
      for (const file of files || []) {
        if (!file.id) continue;
        const path = prefix + "/" + entry.name + "/" + file.name;
        photos.push({ name: file.name, path, createdAt: file.created_at, size: file.metadata?.size || null, url: publicPhotoUrl(path) });
      }
    }
  }
  photos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return photos;
}

export async function deletePhotos(paths) {
  await ensurePhotoBucket();
  return storageRequest("object/" + BUCKET, { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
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
  await ensureVideoBucket();
  const data = await storageRequest("object/upload/sign/" + VIDEO_BUCKET + "/" + path, { method: "POST", body: "{}" });
  return supabaseBase() + "/storage/v1" + data.url;
}
export function publicVideoUrl(path) {
  return supabaseBase() + "/storage/v1/object/public/" + VIDEO_BUCKET + "/" + path;
}
async function listBucketFiles(bucket, prefix, urlFor) {
  const folders = await storageRequest("object/list/" + bucket, {
    method: "POST",
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
  });
  const files = [];
  for (const entry of folders || []) {
    if (entry.id) {
      files.push({ name: entry.name, path: prefix + "/" + entry.name, createdAt: entry.created_at, size: entry.metadata?.size || null, url: urlFor(prefix + "/" + entry.name) });
    } else {
      const inner = await storageRequest("object/list/" + bucket, {
        method: "POST",
        body: JSON.stringify({ prefix: prefix + "/" + entry.name, limit: 1000, sortBy: { column: "created_at", order: "desc" } })
      });
      for (const file of inner || []) {
        if (!file.id) continue;
        const path = prefix + "/" + entry.name + "/" + file.name;
        files.push({ name: file.name, path, createdAt: file.created_at, size: file.metadata?.size || null, url: urlFor(path) });
      }
    }
  }
  return files;
}
export async function listVideos(prefix) {
  await ensureVideoBucket();
  const videos = await listBucketFiles(VIDEO_BUCKET, prefix, publicVideoUrl);
  videos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return videos;
}
export async function deleteVideos(paths) {
  await ensureVideoBucket();
  return storageRequest("object/" + VIDEO_BUCKET, { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
}
export async function cleanupOldVideos(prefix) {
  const videos = await listVideos(prefix);
  const limit = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const old = videos.filter((video) => new Date(video.createdAt).getTime() < limit);
  if (old.length) await deleteVideos(old.map((video) => video.path));
  return old.length;
}
