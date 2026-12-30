import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";

// Gestores com login isolado na Central. Registros em managers.json no
// bucket privado links-fotos (mesmo padrao de manager-keys.json).
// Dono conferido no servidor: toda rota resolve o ator e filtra por ele.
const BUCKET = "links-fotos";
const PATH = "managers.json";
const ACTIVITY_PATH = "manager-activities.json";

function base() { return String(process.env.SUPABASE_URL || "").replace(/\/$/, ""); }
function key() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }

async function readJson(path, fallback) {
  try {
    const r = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + path, {
      headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store"
    });
    if (!r.ok) return fallback;
    const d = await r.json().catch(() => fallback);
    return d ?? fallback;
  } catch { return fallback; }
}
async function writeJson(path, value) {
  const r = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(value)
  });
  if (!r.ok) throw new Error("Não foi possível salvar os dados do gestor.");
}

export async function getManagers() {
  const d = await readJson(PATH, []);
  return Array.isArray(d) ? d : [];
}
export async function saveManagers(managers) { await writeJson(PATH, managers); }
export async function findManagerById(id) {
  return (await getManagers()).find((m) => m.id === id) || null;
}
export async function findManagerByEmail(email) {
  const wanted = String(email || "").trim().toLowerCase();
  return (await getManagers()).find((m) => String(m.email || "").toLowerCase() === wanted) || null;
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, 64).toString("hex");
  return salt + ":" + hash;
}
export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(String(password || ""), salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
export function hashToken(token) { return createHash("sha256").update(String(token)).digest("hex"); }

export function monthKey(date = new Date()) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}

// Vagas do mes: cada ficha ativada consome uma vaga do mes; desativar nao
// devolve (anti-burla), exceto folga de 24h para erro de clique, tratada
// na desativacao. Vaga adicional comprada soma no mes dela (ou todo mes
// se recurring). Reativar ficha ja contada no mes nao consome de novo.
export function managerQuota(manager, date = new Date()) {
  const month = monthKey(date);
  const usage = Array.isArray(manager.monthUsage?.[month]) ? manager.monthUsage[month] : [];
  const extra = (manager.extraSlots || [])
    .filter((s) => s.month === month || s.recurring)
    .reduce((sum, s) => sum + (Number(s.qty) || 0), 0);
  const limit = (Number(manager.maxLocations) || 0) + extra;
  const usedThisMonth = new Set(usage.map((u) => u.locationId)).size;
  return {
    month, limit, extra, usedThisMonth,
    activeCount: new Set((manager.activeLocationIds || []).map(locationIdOf).filter(Boolean)).size,
    remaining: Math.max(0, limit - usedThisMonth)
  };
}

export function locationIdOf(name) {
  return String(name || "").match(/locations\/([^/]+)/)?.[1] || String(name || "").trim();
}
export function isLocationActiveForManager(manager, locationId) {
  const wanted = locationIdOf(locationId);
  return Boolean(manager && wanted && (manager.activeLocationIds || []).some((id) => locationIdOf(id) === wanted));
}

// Ativa ficha respeitando a trava mensal. Retorna {ok} ou {ok:false,message}.
export function activateLocation(manager, locationId, now = new Date()) {
  const id = locationIdOf(locationId);
  manager.activeLocationIds = [...new Set((manager.activeLocationIds || []).map(locationIdOf).filter(Boolean))];
  if (manager.activeLocationIds.includes(id)) return { ok: true, already: true };
  const month = monthKey(now);
  manager.monthUsage = manager.monthUsage || {};
  const usage = manager.monthUsage[month] = manager.monthUsage[month] || [];
  const counted = usage.some((u) => locationIdOf(u.locationId) === id);
  const quota = managerQuota(manager, now);
  if (!counted && quota.usedThisMonth >= quota.limit) {
    return { ok: false, message: "Limite do plano atingido neste mês: " + quota.usedThisMonth + " de " + quota.limit + " fichas. Desativar não devolve a vaga do mês. Libere uma vaga adicional ou peça aumento de plano." };
  }
  if (!counted) usage.push({ locationId: id, activatedAt: now.toISOString() });
  manager.activeLocationIds.push(id);
  return { ok: true };
}

// Desativa ficha. Folga de 24h: se ativou ha menos de 24h e nao operou,
// devolve a vaga do mes (erro de clique). Depois disso, vaga fica consumida.
export function deactivateLocation(manager, locationId, now = new Date()) {
  const id = locationIdOf(locationId);
  manager.activeLocationIds = [...new Set((manager.activeLocationIds || []).map(locationIdOf).filter(Boolean))].filter((x) => x !== id);
  const month = monthKey(now);
  const usage = manager.monthUsage?.[month] || [];
  const entry = usage.find((u) => locationIdOf(u.locationId) === id);
  let refunded = false;
  if (entry && now.getTime() - new Date(entry.activatedAt).getTime() < 24 * 60 * 60 * 1000) {
    manager.monthUsage[month] = usage.filter((u) => locationIdOf(u.locationId) !== id);
    refunded = true;
  }
  return { ok: true, refunded };
}

export async function logActivity(entry) {
  try {
    const list = await readJson(ACTIVITY_PATH, []);
    const rows = Array.isArray(list) ? list : [];
    rows.push({ at: new Date().toISOString(), ...entry });
    await writeJson(ACTIVITY_PATH, rows.slice(-2000));
  } catch {}
}
export async function getActivities(managerId) {
  const list = await readJson(ACTIVITY_PATH, []);
  const rows = Array.isArray(list) ? list : [];
  return managerId ? rows.filter((r) => r.managerId === managerId) : rows;
}

// Preco por ficha ativada no mes, sem minimo: ativou, deveu no mes.
// Faixa pelo total de fichas do mes: ate 10 = 9,90; 11 a 20 = 7,90;
// 21 em diante = 6,90, sempre por ficha.
export function locationUnitPrice(count) {
  const n = Number(count) || 0;
  if (n <= 0) return 0;
  if (n <= 10) return 9.9;
  if (n <= 20) return 7.9;
  return 6.9;
}
export const MAP_PACKAGE_LIMIT = 25;
export const MAP_PACKAGE_PRICE = 14.9;

// Contador de mapas do mes por gestor. Pacote padrao: 25 mapas por
// R$ 14,90. Rafael pode ajustar o limite (mapMonthlyLimit) ou liberar
// sem custo (freePartner), para os primeiros gestores parceiros.
export function managerMapQuota(manager, date = new Date()) {
  const month = monthKey(date);
  const used = Number(manager?.mapUsage?.[month]) || 0;
  const free = manager?.freePartner === true;
  const limit = free ? null : Math.max(0, Number(manager?.mapMonthlyLimit ?? MAP_PACKAGE_LIMIT) || 0);
  return {
    month, used, limit, free,
    packagePrice: free ? 0 : Number(manager?.mapPackagePrice ?? MAP_PACKAGE_PRICE),
    remaining: limit == null ? null : Math.max(0, limit - used)
  };
}
// Consome 1 mapa do mes. Retorna {ok, quota} ou {ok:false, message, quota}.
export function consumeMap(manager, now = new Date()) {
  const quota = managerMapQuota(manager, now);
  if (quota.limit != null && quota.used >= quota.limit) {
    return { ok: false, quota, message: "Limite de mapas do mês atingido: " + quota.used + " de " + quota.limit + " mapas usados. O pacote é de " + MAP_PACKAGE_LIMIT + " mapas por R$ 14,90/mês. Peça aumento do limite para gerar mais mapas." };
  }
  const month = monthKey(now);
  manager.mapUsage = manager.mapUsage || {};
  manager.mapUsage[month] = (Number(manager.mapUsage[month]) || 0) + 1;
  return { ok: true, quota: managerMapQuota(manager, now) };
}

// Valor estimado do mes: fichas ativadas no mes pela faixa + pacote de
// mapas se ja gerou algum mapa. Parceiro sem custo: zero.
export function managerBilling(manager, date = new Date()) {
  const quota = managerQuota(manager, date);
  const maps = managerMapQuota(manager, date);
  const free = manager?.freePartner === true;
  const unitPrice = locationUnitPrice(quota.usedThisMonth);
  const locationsTotal = free ? 0 : Math.round(quota.usedThisMonth * unitPrice * 100) / 100;
  const mapsTotal = free || maps.used === 0 ? 0 : maps.packagePrice;
  return {
    month: quota.month, free,
    locationsUsed: quota.usedThisMonth, activeCount: quota.activeCount,
    unitPrice, locationsTotal,
    mapsUsed: maps.used, mapLimit: maps.limit, mapsTotal,
    total: Math.round((locationsTotal + mapsTotal) * 100) / 100
  };
}

export function publicManager(manager) {
  if (!manager) return null;
  const { passHash, inviteHash, ...rest } = manager;
  return { ...rest, quota: managerQuota(manager), mapQuota: managerMapQuota(manager), billing: managerBilling(manager) };
}
