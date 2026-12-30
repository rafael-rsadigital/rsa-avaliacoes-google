import { clearSessionCookie, createSessionCookie, hasValidSession, safeEqual } from "../lib/google.js";
import { getPublicProposal, getPublicProposalByCode } from "../lib/proposals.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    const code = String(req.query?.proposal || "");
    const token = String(req.query?.token || "");
    if (code || token) {
      try {
        const proposal = code
          ? await getPublicProposalByCode(code, { countView: !hasValidSession(req) })
          : await getPublicProposal(token, { countView: !hasValidSession(req) });
        return res.status(200).json({ proposal });
      } catch (error) {
        return res.status(error.status || 500).json({ message: error.message || "Não foi possível abrir esta proposta." });
      }
    }
    return res.status(200).json({ authenticated: hasValidSession(req) });
  }
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", clearSessionCookie());
    return res.status(200).json({ authenticated: false });
  }
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  if (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET)) {
    return res.status(401).json({ message: "Chave incorreta. Tente novamente." });
  }
  res.setHeader("Set-Cookie", createSessionCookie());
  return res.status(200).json({ authenticated: true });
}
