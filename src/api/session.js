import { clearSessionCookie, createSessionCookie, hasValidSession, safeEqual } from "../lib/google.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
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
