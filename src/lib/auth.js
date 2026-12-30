import { hasValidSession, listGoogleOAuthAccounts, signState, verifyState } from "./google.js";
import { findManagerById, isLocationActiveForManager, locationIdOf } from "./managers.js";
export { findManagerById as getManagerById };

// Ator da requisicao: Rafael (sessao central) ou gestor (sessao propria).
// Gestor suspenso/encerrado nao vira ator.
const MANAGER_COOKIE = "rsa_manager";
const DAYS = 30;

export function createManagerSessionCookie(manager) {
  const exp = Date.now() + DAYS * 24 * 60 * 60 * 1000;
  const value = signState({ scope: "manager", managerId: manager.id, v: manager.sessionVersion || 1, exp });
  return MANAGER_COOKIE + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + DAYS * 24 * 60 * 60;
}
export function clearManagerSessionCookie() {
  return MANAGER_COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
function cookieValue(req, name) {
  const cookie = String(req.headers.cookie || "");
  const match = cookie.split(";").map((p) => p.trim()).find((p) => p.startsWith(name + "="));
  return match ? match.slice(name.length + 1) : "";
}

export async function getActor(req) {
  if (hasValidSession(req)) return { type: "owner" };
  const raw = cookieValue(req, MANAGER_COOKIE);
  if (!raw) return null;
  try {
    const payload = verifyState(raw);
    if (payload.scope !== "manager" || !payload.managerId) return null;
    const manager = await findManagerById(payload.managerId);
    if (!manager || manager.status !== "active") return null;
    if ((manager.sessionVersion || 1) !== (payload.v || 1)) return null;
    return { type: "manager", manager };
  } catch { return null; }
}

// Contas Google que o ator pode operar. Owner: todas (null = sem filtro).
// Gestor: so as vinculadas a ele (por accountKey ou identificacao).
export function actorAccountFilter(actor) {
  if (!actor || actor.type === "owner") return null;
  const m = actor.manager;
  return { accountKeys: m.accountKeys || [], accountLabels: m.accountLabels || [] };
}
export function accountBelongsToActor(actor, account) {
  const filter = actorAccountFilter(actor);
  if (!filter) return true;
  return filter.accountKeys.includes(account.id) || filter.accountLabels.includes(account.label);
}
export function actorAccountScope(actor) {
  return actor?.type === "manager" ? actorAccountFilter(actor) : null;
}

// Confere se o ator pode operar a ficha. Owner: sim. Gestor: ficha ativa
// dele e conta vinculada a ele. Retorna mensagem de recusa generica ou null.
export async function actorLocationRefusal(actor, { accountKey, locationName } = {}) {
  if (!actor) return "Entre na Central para continuar.";
  if (actor.type === "owner") return null;
  const m = actor.manager;
  const locationId = locationIdOf(locationName);
  if (locationId && !isLocationActiveForManager(m, locationId)) {
    return "Ficha não encontrada ou sem acesso.";
  }
  if (accountKey && !(m.accountKeys || []).includes(accountKey)) {
    // Reconectar cria uma conexão nova; a identificação vinculada continua
    // valendo, como no MCP. Só aceita se a conexão for dessa identificação.
    const account = (await listGoogleOAuthAccounts()).find((a) => a.id === accountKey);
    if (!account || !(m.accountLabels || []).includes(account.label)) {
      return "Ficha não encontrada ou sem acesso.";
    }
  }
  return null;
}
