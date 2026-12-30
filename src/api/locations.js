import { hasValidSession, listLocationsAcrossAccounts } from "../lib/google.js";
import { getActor, actorAccountScope } from "../lib/auth.js";
import { locationIdOf } from "../lib/managers.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const actor = await getActor(req);
  if (!token && (hasValidSession(req) || actor)) {
    try {
      let { locations } = await listLocationsAcrossAccounts(false, {
        accountScope: actorAccountScope(actor)
      });
      let managerSetup = null;
      if (actor?.type === "manager") {
        const availableCount = locations.length;
        const active = new Set((actor.manager.activeLocationIds || []).map(locationIdOf).filter(Boolean));
        locations = locations.filter((l) => active.has(locationIdOf(l.name)));
        managerSetup = {
          availableCount,
          activeCount: locations.length,
          needsActivation: availableCount > 0 && locations.length === 0,
          message: availableCount > 0 && locations.length === 0
            ? "Sua conta Google está conectada, mas nenhuma ficha está ativa no plano. Abra Meu plano e fichas e ative as fichas que você gerencia."
            : availableCount === 0
              ? "Nenhuma ficha encontrada na conta conectada. Confira a conexão em Meu plano e fichas."
              : ""
        };
      }
      return res.status(200).json({
        locations: locations.map(({ accessToken, ...location }) => location),
        managerSetup,
        ...(managerSetup?.message ? { message: managerSetup.message } : {})
      });
    } catch (e) { return res.status(500).json({ message: e.message || "Erro ao consultar fichas." }); }
  }
  if (!token) return res.status(401).json({ message: "Conecte sua conta Google novamente." });
  try {
    const all = [];
    let pageToken = "";
    do {
      const url = new URL("https://mybusinessbusinessinformation.googleapis.com/v1/accounts/-/locations");
      url.searchParams.set("readMask", "name,title,storefrontAddress,websiteUri");
      url.searchParams.set("pageSize", "100");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const r = await fetch(url, { headers: { Authorization: "Bearer " + token } });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json(data);
      all.push(...(data.locations || []));
      pageToken = data.nextPageToken || "";
    } while (pageToken);
    return res.status(200).json({ locations: all });
  } catch (e) { return res.status(500).json({ message: e.message || "Erro ao consultar fichas." }); }
}
