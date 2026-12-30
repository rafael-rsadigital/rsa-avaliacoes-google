import { createHash, randomBytes } from "node:crypto";
const BUCKET = "links-fotos";
const PATH = "manager-keys.json";
function base() { return String(process.env.SUPABASE_URL || "").replace(/\/$/, ""); }
function key() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }
export function hashKey(value) { return createHash("sha256").update(String(value)).digest("hex"); }
export async function getManagerKeys() {
  try {
    const r = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, { headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store" });
    if (!r.ok) return [];
    const d = await r.json().catch(() => []);
    return Array.isArray(d) ? d : [];
  } catch { return []; }
}
export async function createManagerKey({ label, accountKeys, accountLabels, maxLocations, managerId }) {
  const raw = "rsa_" + randomBytes(24).toString("base64url");
  const keys = await getManagerKeys();
  keys.push({ id: randomBytes(8).toString("hex"), label, hash: hashKey(raw), accountKeys, accountLabels: accountLabels || [], maxLocations, ...(managerId ? { managerId } : {}), createdAt: new Date().toISOString(), active: true });
  const r = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, { method: "POST", headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" }, body: JSON.stringify(keys) });
  if (!r.ok) throw new Error("Não foi possível salvar a chave do gestor.");
  return raw;
}
export async function findManagerKey(raw) {
  const hash = hashKey(raw);
  const keys = await getManagerKeys();
  return keys.find(k => k.active && k.hash === hash) || null;
}
export async function setManagerKeysActive(managerId, active) {
  const keys = await getManagerKeys();
  let changed = false;
  for (const k of keys) if (k.managerId === managerId && k.active !== active) { k.active = active; changed = true; }
  if (changed) {
    await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, { method: "POST", headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" }, body: JSON.stringify(keys) });
  }
  return changed;
}
