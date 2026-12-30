import { getGoogleAccessToken, safeEqual, hasValidSession, buildGoogleLocalPost } from "../lib/google.js";
import { getActor, actorLocationRefusal } from "../lib/auth.js";
import { resolveGoogleLocationName } from "../lib/resolve-google-location.js";

const ACTIONS = new Set(["BOOK","ORDER","SHOP","LEARN_MORE","SIGN_UP","CALL"]);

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

function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });

  const accountKey = req.body?.accountKey;
  const bearerToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const { locationName, sourceUrl, summary, callToAction, scheduledTime, topicType, eventTitle, eventStartDate, eventEndDate, offerCouponCode, offerRedeemOnlineUrl, offerTermsConditions } = req.body || {};
  const text = typeof summary === "string" ? summary.trim() : "";

  const actor = await getActor(req);
  if (accountKey && !actor && !hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) return res.status(401).json({ message: "Chave administrativa inválida para esta conta Google." });
  if (accountKey && actor) { const refusal = await actorLocationRefusal(actor, { accountKey, locationName: req.body?.locationName }); if (refusal) return res.status(403).json({ message: refusal }); }
  if (!accountKey && !bearerToken) return res.status(401).json({ message: "Conecte sua conta Google novamente." });
  if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(locationName || "") && !/^locations\/[^/]+$/.test(locationName || "")) return res.status(400).json({ message: "Ficha Google inválida." });
  if (!validPublicImageUrl(sourceUrl || "")) return res.status(400).json({ message: "Informe um link público HTTPS válido para a imagem." });
  if (!text || text.length > 1500) return res.status(400).json({ message: "O texto da atualização deve ter entre 1 e 1.500 caracteres." });

  let normalizedScheduledTime = null;
  if (scheduledTime !== undefined && scheduledTime !== null && scheduledTime !== "") {
    const parsedSchedule = new Date(scheduledTime);
    if (typeof scheduledTime !== "string" || Number.isNaN(parsedSchedule.getTime())) {
      return res.status(400).json({ message: "Informe uma data e horário válidos para o agendamento." });
    }
    if (parsedSchedule.getTime() <= Date.now()) {
      return res.status(400).json({ message: "A data e o horário do agendamento precisam estar no futuro." });
    }
    normalizedScheduledTime = parsedSchedule.toISOString();
  }

  let normalizedCallToAction = null;
  if (callToAction) {
    if (!ACTIONS.has(callToAction.actionType)) return res.status(400).json({ message: "Tipo de botão inválido." });
    if (callToAction.actionType === "CALL") {
      normalizedCallToAction = { actionType: "CALL" };
    } else {
      if (!validHttpsUrl(callToAction.url || "")) return res.status(400).json({ message: "Informe um link HTTPS válido para o botão." });
      normalizedCallToAction = { actionType: callToAction.actionType, url: callToAction.url };
    }
  }
  if (offerRedeemOnlineUrl && !validHttpsUrl(offerRedeemOnlineUrl)) return res.status(400).json({ message: "Informe um link HTTPS válido para resgatar a oferta." });

  let post;
  try {
    post = buildGoogleLocalPost({
      summary: text,
      sourceUrl,
      callToAction: normalizedCallToAction,
      scheduledTime: normalizedScheduledTime,
      topicType,
      eventTitle,
      eventStartDate,
      eventEndDate,
      offerCouponCode,
      offerRedeemOnlineUrl,
      offerTermsConditions
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  try {
    const token = accountKey ? await getGoogleAccessToken(accountKey) : bearerToken;
    const resolvedLocationName = await resolveGoogleLocationName(token, locationName);
    const response = await fetch("https://mybusiness.googleapis.com/v4/" + resolvedLocationName + "/localPosts", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(post),
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ message: data.error?.message || data.message || "O Google não conseguiu criar a atualização." });
    return res.status(200).json({ success: true, post: data, message: normalizedScheduledTime ? "Atualização programada no Perfil da Empresa." : "Atualização publicada no Perfil da Empresa." });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao criar atualização." });
  }
}
