import { clearSessionCookie, createSessionCookie, hasValidSession, safeEqual } from "../lib/google.js";
import { getPublicProposal, getPublicProposalByCode, resolveActor } from "../lib/proposals.js";
import { getActor, createManagerSessionCookie, clearManagerSessionCookie } from "../lib/auth.js";
import {
  getManagers, saveManagers, findManagerByEmail, verifyPassword, hashPassword,
  hashToken, publicManager, logActivity
} from "../lib/managers.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    const code = String(req.query?.proposal || "");
    const token = String(req.query?.token || "");
    if (code || token) {
      try {
        // O link abre só aquela proposta, sem login. O actor (quando houver
        // sessão) serve apenas para a prévia do dono não contar visualização.
        const actor = await resolveActor(req);
        const proposal = code
          ? await getPublicProposalByCode(code, { actor })
          : await getPublicProposal(token, { actor });
        return res.status(200).json(proposal);
      } catch (error) {
        return res.status(error.status || 500).json({ message: error.message || "Não foi possível abrir esta proposta." });
      }
    }
    const actor = await getActor(req);
    return res.status(200).json({
      authenticated: Boolean(actor),
      actor: actor?.type || null,
      manager: actor?.type === "manager" ? publicManager(actor.manager) : null
    });
  }
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", [clearSessionCookie(), clearManagerSessionCookie()]);
    return res.status(200).json({ authenticated: false });
  }
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  const action = String(req.body?.action || "");
  if (action === "manager-login") {
    const manager = await findManagerByEmail(req.body?.email);
    if (!manager || !verifyPassword(req.body?.password, manager.passHash)) {
      return res.status(401).json({ message: "E-mail ou senha incorretos." });
    }
    if (manager.status === "suspended") return res.status(403).json({ message: "Acesso pausado. Fale com a RSA Digital para reativar." });
    if (manager.status !== "active") return res.status(403).json({ message: "Acesso indisponível. Fale com a RSA Digital." });
    await logActivity({ managerId: manager.id, action: "login", origin: "central" });
    res.setHeader("Set-Cookie", createManagerSessionCookie(manager));
    return res.status(200).json({ authenticated: true, actor: "manager", manager: publicManager(manager) });
  }
  if (action === "manager-invite-accept") {
    const token = String(req.body?.token || "");
    const password = String(req.body?.password || "");
    if (password.length < 8) return res.status(400).json({ message: "A senha precisa ter pelo menos 8 caracteres." });
    const managers = await getManagers();
    const manager = managers.find((m) => m.inviteHash && m.inviteHash === hashToken(token));
    if (!manager || !manager.inviteExp || manager.inviteExp < Date.now()) {
      return res.status(400).json({ message: "Convite inválido ou vencido. Peça um novo link à RSA Digital." });
    }
    manager.passHash = hashPassword(password);
    manager.inviteHash = null;
    manager.inviteExp = null;
    manager.status = "active";
    manager.sessionVersion = (manager.sessionVersion || 1) + 1;
    await saveManagers(managers);
    await logActivity({ managerId: manager.id, action: "invite-accepted", origin: "central" });
    res.setHeader("Set-Cookie", createManagerSessionCookie(manager));
    return res.status(200).json({ authenticated: true, actor: "manager", manager: publicManager(manager) });
  }
  if (action === "manager-change-password") {
    const actor = await getActor(req);
    if (actor?.type !== "manager") return res.status(401).json({ message: "Entre na Central para continuar." });
    if (!verifyPassword(req.body?.currentPassword, actor.manager.passHash)) {
      return res.status(401).json({ message: "Senha atual incorreta." });
    }
    const password = String(req.body?.password || "");
    if (password.length < 8) return res.status(400).json({ message: "A nova senha precisa ter pelo menos 8 caracteres." });
    const managers = await getManagers();
    const manager = managers.find((m) => m.id === actor.manager.id);
    manager.passHash = hashPassword(password);
    manager.sessionVersion = (manager.sessionVersion || 1) + 1;
    await saveManagers(managers);
    await logActivity({ managerId: manager.id, action: "password-changed", origin: "central" });
    res.setHeader("Set-Cookie", createManagerSessionCookie(manager));
    return res.status(200).json({ ok: true });
  }
  if (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET)) {
    return res.status(401).json({ message: "Chave incorreta. Tente novamente." });
  }
  res.setHeader("Set-Cookie", createSessionCookie());
  return res.status(200).json({ authenticated: true, actor: "owner" });
}
