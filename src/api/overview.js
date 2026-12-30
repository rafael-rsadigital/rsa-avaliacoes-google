import { hasValidSession, listGoogleLocalPosts, listGoogleMedia, listGoogleReviews, listLocationsAcrossAccounts, safeEqual } from "../lib/google.js";
import { getGoogleLocationProfileDetails, parsePubSubEvent, recordProfileEvent } from "../lib/profile.js";
import { getVoiceProfiles, saveVoiceProfile, getHiddenLocations, saveHiddenLocation } from "../lib/voice.js";
import { listPhotos, listVideos } from "../lib/photos.js";
import { getActor, actorAccountScope } from "../lib/auth.js";
import { locationIdOf, getManagers, saveManagers, consumeMap, logActivity } from "../lib/managers.js";

let overviewCache = { at: 0, value: null };
const placeNameCache = new Map();
let healthCache = { at: 0, value: null };

function daysSince(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!time) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86400000));
}

function unitLabel(location) {
  const address = location.address || {};
  const line = (address.addressLines || [])[0] || "";
  const area = address.sublocality || address.locality || "";
  const detail = [line, area].filter(Boolean).join(", ");
  return detail ? location.title + " · " + detail : location.title;
}
async function buildHealth(locations, cutoffTime = () => 0) {
  const rows = [];
  const queue = [...locations];
  async function worker() {
    while (queue.length) {
      const location = queue.shift();
      const token = location.accessToken;
      const row = { title: location.title, label: unitLabel(location), name: location.name, accountKey: location.accountKey, accountLabel: location.accountLabel,
        lastPostDays: null, nextPostAt: null, scheduledCount: 0, postsLive: 0,
        lastMediaDays: null, mediaCount: 0, lastReviewDays: null, pendingReviews: 0,
        movement: { reviews: [0,0,0], posts: [0,0,0], media: [0,0,0] } };
      const countMovement = (dates, bucket) => {
        const now = Date.now();
        for (const value of dates) {
          const time = new Date(value).getTime();
          if (!time) continue;
          if (now - time < 86400000) bucket[0]++;
          if (now - time < 7 * 86400000) bucket[1]++;
          if (now - time < 30 * 86400000) bucket[2]++;
        }
      };
      try {
        const posts = await listGoogleLocalPosts(token, location.name);
        const live = posts.filter((post) => post.state === "LIVE")
          .map((post) => post.scheduledTime || post.createTime).filter(Boolean).sort();
        row.lastPostDays = daysSince(live[live.length - 1]);
        row.postsLive = live.length;
        countMovement(live, row.movement.posts);
        const upcoming = posts.filter((post) => ["SCHEDULED", "PROCESSING"].includes(post.state) && post.scheduledTime && new Date(post.scheduledTime).getTime() > Date.now())
          .map((post) => post.scheduledTime).sort();
        row.nextPostAt = upcoming[0] || null;
        row.scheduledCount = upcoming.length;
      } catch {}
      try {
        const media = await listGoogleMedia(token, location.name, 1);
        row.mediaCount = media.length;
        const dates = media.map((item) => item.createTime).filter(Boolean).sort();
        row.lastMediaDays = daysSince(dates[dates.length - 1]);
        countMovement(dates, row.movement.media);
      } catch {}
      try {
        const reviews = await listGoogleReviews(token, location, false, 1);
        const dates = reviews.map((review) => review.createTime).filter(Boolean).sort();
        row.lastReviewDays = daysSince(dates[dates.length - 1]);
        row.pendingReviews = reviews.filter((review) => !review.hasReply && new Date(review.createTime).getTime() >= cutoffTime(location.name)).length;
        countMovement(dates, row.movement.reviews);
      } catch {}
      const score = Math.max(row.lastPostDays ?? 999, row.lastMediaDays ?? 999, row.lastReviewDays ?? 999);
      row.status = row.nextPostAt && (row.lastPostDays ?? 999) <= 7 ? "ok" : score <= 14 ? "ok" : score <= 45 ? "warn" : "bad";
      rows.push(row);
    }
  }
  await Promise.all(Array.from({ length: 12 }, worker));
  rows.sort((a, b) => (b.lastPostDays ?? 9999) - (a.lastPostDays ?? 9999));
  return rows;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  // Push do Pub/Sub com eventos do Perfil da Empresa (avaliação nova, edição
  // do Google, foto de cliente). Reaproveita esta rota, sem função nova e
  // sem disparar WhatsApp nem e-mail: o evento fica registrado e aparece na
  // Visão Geral da ficha e no painel. Se PUBSUB_PUSH_TOKEN estiver salvo na
  // Vercel, a assinatura precisa chamar com ?token= igual.
  if (req.body?.message?.data && req.body?.subscription) {
    const expected = process.env.PUBSUB_PUSH_TOKEN;
    if (expected && !safeEqual(req.query?.token, expected)) {
      return res.status(401).json({ message: "Token do push inválido." });
    }
    try {
      const event = parsePubSubEvent(req.body);
      if (event) await recordProfileEvent(event);
      return res.status(200).json({ ok: true, recorded: Boolean(event) });
    } catch {
      // Responder 200 evita o Pub/Sub reenviar o mesmo evento sem parar.
      return res.status(200).json({ ok: true, recorded: false });
    }
  }
  const actor = await getActor(req);
  if (!actor && !hasValidSession(req) && (!process.env.GOOGLE_CONNECT_SECRET || !safeEqual(req.body?.key, process.env.GOOGLE_CONNECT_SECRET))) {
    return res.status(401).json({ message: "Entre na Central para ver a caixa de entrada." });
  }
  const isManager = actor?.type === "manager";
  const ownerId = isManager ? actor.manager.id : null;
  try {
    const forceRefresh = req.body?.refresh === true;
    const cutoffs = req.body?.cutoffs && typeof req.body.cutoffs === "object" ? req.body.cutoffs : {};
    const cutoffTime = (locationName) => {
      const value = cutoffs[locationName];
      const time = value ? new Date(value).getTime() : 0;
      return time || 0;
    };
    if (!isManager && req.body?.action === "health" && !forceRefresh && !Object.keys(cutoffs).length && healthCache.value && Date.now() - healthCache.at < 10 * 60 * 1000) {
      return res.status(200).json({ ...healthCache.value, cached: true });
    }
    if (!isManager && !req.body?.action && !forceRefresh && !Object.keys(cutoffs).length && overviewCache.value && Date.now() - overviewCache.at < 3 * 60 * 1000) {
      return res.status(200).json({ ...overviewCache.value, cached: true });
    }
    if (req.body?.action === "voice-profiles") {
      return res.status(200).json({ profiles: await getVoiceProfiles(ownerId) });
    }
    if (req.body?.action === "voice-profile-save") {
      const locationName = String(req.body?.locationName || "");
      if (!locationName) return res.status(400).json({ message: "Selecione uma empresa." });
      const profiles = await saveVoiceProfile(locationName, req.body?.profile || {}, ownerId);
      return res.status(200).json({ profiles });
    }
    if (req.body?.action === "hidden-save") {
      const locationName = String(req.body?.locationName || "");
      if (!locationName) return res.status(400).json({ message: "Selecione uma empresa." });
      const hidden = await saveHiddenLocation(locationName, req.body?.hidden === true, req.body?.title, ownerId);
      healthCache = { at: 0, value: null }; overviewCache = { at: 0, value: null };
      return res.status(200).json({ hidden });
    }
    if (req.body?.action === "generate-post") {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return res.status(400).json({ message: "Falta salvar a chave GEMINI_API_KEY na Vercel e fazer redeploy." });
      const business = String(req.body?.business || "").slice(0, 200);
      const topic = String(req.body?.topic || "").slice(0, 500);
      const draft = String(req.body?.draft || "").slice(0, 1500);
      if (!topic && !draft) return res.status(400).json({ message: "Escreva o tema ou um rascunho para gerar o texto." });
      const prompt = [
        "Você escreve postagens de atualização do Perfil da Empresa no Google para empresas locais brasileiras.",
        "Empresa: " + business,
        topic ? "Tema/serviço da postagem: " + topic : "",
        draft ? "Rascunho do gestor para aproveitar e melhorar: \"" + draft + "\"" : "",
        "Regras obrigatórias:",
        "- Texto otimizado para SEO local e GEO: inclua naturalmente o serviço principal e a cidade/bairro se forem conhecidos pelo nome da empresa ou pelo tema. Não invente cidade, endereço, telefone, preço ou promoção.",
        "- Aproveite bem o espaço: entre 600 e 1.200 caracteres, em 2 ou 3 parágrafos curtos.",
        "- Tom simples e natural, como o dono escreveria. Sem cara de IA, sem frases genéricas de efeito, sem 'descubra', 'não perca', 'venha conferir' em excesso.",
        "- Sem hashtag, sem emoji, sem travessão, sem asteriscos.",
        "- Feche com um convite simples para chamar no WhatsApp ou pedir orçamento, sem inventar número.",
        "- Não prometa resultado, prazo ou preço que não foi informado.",
        "Responda só com o texto da postagem, sem título, sem aspas e sem explicação."
      ].filter(Boolean).join("\n");
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 700 } })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(502).json({ message: data.error?.message || "O Gemini recusou a geração." });
      const text = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("").trim().replace(/^"|"$/g, "").slice(0, 1500);
      if (!text) return res.status(502).json({ message: "O Gemini não devolveu texto. Tente de novo." });
      return res.status(200).json({ post: text });
    }
    if (req.body?.action === "generate-reply") {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return res.status(400).json({ message: "Falta salvar a chave GEMINI_API_KEY na Vercel e fazer redeploy." });
      const business = String(req.body?.business || "").slice(0, 200);
      const reviewer = String(req.body?.reviewer || "cliente").slice(0, 100);
      const stars = Number(req.body?.stars) || 5;
      const comment = String(req.body?.comment || "").slice(0, 2000);
      const voiceProfile = String(req.body?.voiceProfile || "").trim().slice(0, 600);
      const voice = voiceProfile || (/soriano|íntima chique|intima chique/i.test(business)
        ? "Escreva no feminino, como a dona do negócio."
        : /lc3|bruno/i.test(business)
          ? "Escreva em primeira pessoa, como o dono do negócio."
          : "Escreva como a equipe do negócio, usando 'agradecemos' e 'nós'.");
      const prompt = [
        "Você escreve respostas a avaliações do Google para empresas locais brasileiras.",
        "Empresa: " + business,
        "Quem avaliou: " + reviewer + " (" + stars + " estrelas)",
        comment ? "Avaliação: \"" + comment + "\"" : "Avaliação só com estrelas, sem texto.",
        "Regras obrigatórias:",
        "- Simples e natural, como uma pessoa de verdade escreveria. 2 ou 3 frases curtas.",
        "- Comece pelo primeiro nome de quem avaliou.",
        "- Agradeça pela confiança e pela preferência.",
        "- NUNCA use 'Ficamos felizes', 'Saber que...', nem parafraseie a avaliação disfarçado.",
        "- Sem travessão, sem informalidade tipo 'valeu', sem emoji, sem hashtag.",
        "- " + voice,
        stars <= 3
          ? "- Avaliação negativa: peça desculpas sem discutir, reconheça o problema de forma breve e convide a pessoa a falar direto com a empresa para resolver. Não prometa o que não sabe."
          : "- Avaliação positiva: tom cordial e profissional, convide a voltar quando precisar.",
        "Exemplo de padrão aprovado: \"Wagner, agradecemos pela confiança e pela parceria de tantos anos! É muito importante para nós saber que nosso trabalho é reconhecido pela honestidade e seriedade. Obrigado pela preferência!\"",
        "Responda só com o texto da resposta, sem aspas e sem explicação."
      ].join("\n");
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 300 } })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(502).json({ message: data.error?.message || "O Gemini recusou a geração." });
      const text = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("").trim().replace(/^"|"$/g, "");
      if (!text) return res.status(502).json({ message: "O Gemini não devolveu texto. Tente de novo." });
      return res.status(200).json({ reply: text });
    }
    let { locations, perAccount } = await listLocationsAcrossAccounts(forceRefresh, {
      accountScope: actorAccountScope(actor)
    });
    let managerSetup = null;
    if (isManager) {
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
    if (req.body?.action === "prospect-search" || req.body?.action === "geogrid" || req.body?.action === "prospect-audit") {
      const apiKey = process.env.PLACES_API_KEY;
      if (!apiKey) return res.status(400).json({ message: "Falta ativar a Places API e salvar a chave PLACES_API_KEY na Vercel." });
      const placesSearch = async (textQuery, fieldMask, extra = {}) => {
        const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask },
          body: JSON.stringify({ textQuery, languageCode: "pt-BR", regionCode: "BR", ...extra })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error?.message || "Places API recusou a busca.");
        return data.places || [];
      };
      if (req.body?.action === "prospect-search") {
        const query = String(req.body?.query || "").trim();
        if (!query) return res.status(400).json({ message: "Informe o nome da empresa e a cidade." });
        const places = await placesSearch(query, "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.websiteUri,places.nationalPhoneNumber,places.primaryTypeDisplayName", { pageSize: 20 });
        return res.status(200).json({
          results: places.map((place) => ({
            placeId: place.id,
            title: place.displayName?.text || "Empresa",
            address: place.formattedAddress || "",
            latitude: place.location?.latitude,
            longitude: place.location?.longitude,
            rating: place.rating || null,
            reviewCount: place.userRatingCount || 0,
            website: place.websiteUri || "",
            phone: place.nationalPhoneNumber || "",
            category: place.primaryTypeDisplayName?.text || ""
          }))
        });
      }
      if (req.body?.action === "prospect-audit") {
        const placeId = String(req.body?.prospect?.placeId || "");
        const keyword = String(req.body?.keyword || "").trim().slice(0, 120);
        if (!placeId) return res.status(400).json({ message: "Escolha a empresa primeiro." });
        const detailResponse = await fetch("https://places.googleapis.com/v1/places/" + encodeURIComponent(placeId) + "?languageCode=pt-BR&regionCode=BR", {
          headers: { "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask": "id,displayName,formattedAddress,location,rating,userRatingCount,primaryTypeDisplayName,websiteUri,nationalPhoneNumber,regularOpeningHours,photos,editorialSummary,reviews" }
        });
        const place = await detailResponse.json().catch(() => ({}));
        if (!detailResponse.ok) return res.status(400).json({ message: place.error?.message || "Não foi possível ler a ficha pública." });
        const items = [];
        const add = (pillar, label, points, max, detail, fix = "") => items.push({ pillar, label, points, max, detail, fix });
        add("Cadastro", "Categoria principal", place.primaryTypeDisplayName?.text ? 10 : 0, 10, place.primaryTypeDisplayName?.text || "Não identificada", place.primaryTypeDisplayName?.text ? "" : "Definir a categoria principal correta.");
        add("Cadastro", "Telefone", place.nationalPhoneNumber ? 8 : 0, 8, place.nationalPhoneNumber || "Sem telefone público", place.nationalPhoneNumber ? "" : "Adicionar telefone e WhatsApp.");
        add("Cadastro", "Site", place.websiteUri ? 8 : 0, 8, place.websiteUri || "Sem site na ficha", place.websiteUri ? "" : "Adicionar site ou página de destino.");
        add("Cadastro", "Horários", place.regularOpeningHours ? 8 : 0, 8, place.regularOpeningHours ? "Horários definidos" : "Sem horários públicos", place.regularOpeningHours ? "" : "Completar os horários de funcionamento.");
        add("Cadastro", "Descrição", place.editorialSummary?.text ? 6 : 0, 6, place.editorialSummary?.text ? "Descrição presente" : "Sem descrição pública", place.editorialSummary?.text ? "" : "Escrever descrição com serviços e região.");
        const rating = place.rating || 0;
        add("Reputação", "Nota média", rating >= 4.8 ? 12 : rating >= 4.5 ? 10 : rating >= 4 ? 7 : rating ? 4 : 0, 12, rating ? String(rating).replace(".", ",") + "★" : "Sem nota", rating < 4.5 ? "Trabalhar atendimento e pedido de avaliação." : "");
        let competitorReviews = null;
        if (keyword && place.location) {
          const rivals = (await placesSearch(keyword, "places.id,places.displayName,places.rating,places.userRatingCount", {
            pageSize: 20, locationBias: { circle: { center: place.location, radius: 3000 } }
          })).filter((item) => item.id !== place.id && item.userRatingCount !== undefined);
          const top3 = rivals.slice(0, 3);
          if (top3.length) {
            const counts = top3.map((item) => item.userRatingCount).sort((a, b) => a - b);
            const median = counts[Math.floor(counts.length / 2)];
            const chart = [...rivals, place].map((item) => ({ name: item.displayName?.text || "Empresa", rating: item.rating ?? null, reviews: item.userRatingCount || 0, isTarget: item.id === place.id })).sort((a, b) => b.reviews - a.reviews);
            competitorReviews = { keyword, medianTop3: median, average: Math.round(chart.reduce((sum, item) => sum + item.reviews, 0) / chart.length),
              position: chart.findIndex((item) => item.isTarget) + 1, total: chart.length, top3: chart.slice(0, 15) };
            const ratio = (place.userRatingCount || 0) / median;
            add("Reputação", "Quantidade de avaliações x concorrentes", ratio >= 1 ? 14 : ratio >= 0.75 ? 11 : ratio >= 0.5 ? 8 : ratio >= 0.25 ? 5 : place.userRatingCount ? 3 : 0, 14,
              (place.userRatingCount || 0) + " avaliações · mediana do top 3: " + median,
              median > (place.userRatingCount || 0) ? "Faltam " + (median - (place.userRatingCount || 0)) + " avaliações para alcançar a mediana do top 3." : "");
          }
        }
        if (!competitorReviews) add("Reputação", "Quantidade de avaliações", (place.userRatingCount || 0) >= 100 ? 14 : (place.userRatingCount || 0) >= 50 ? 11 : (place.userRatingCount || 0) >= 20 ? 7 : place.userRatingCount ? 3 : 0, 14, (place.userRatingCount || 0) + " avaliações", "Criar rotina de pedido de avaliação.");
        const photoCount = place.photos?.length || 0;
        add("Conteúdo", "Fotos públicas", photoCount >= 10 ? 12 : photoCount >= 5 ? 9 : photoCount >= 1 ? 5 : 0, 12, photoCount >= 10 ? "10 ou mais fotos" : photoCount + " fotos visíveis", photoCount < 10 ? "Publicar fotos reais do trabalho, equipe e espaço." : "");
        add("Conteúdo", "Avaliações com comentário", (place.reviews || []).some((review) => review.text?.text) ? 12 : 0, 12,
          (place.reviews || []).length ? "Clientes comentam nas avaliações" : "Sem comentários visíveis", "Incentivar avaliação com comentário, citando o serviço.");
        const total = items.reduce((sum, item) => sum + item.max, 0);
        const score = Math.round(items.reduce((sum, item) => sum + item.points, 0) / total * 100);
        return res.status(200).json({ score, band: score >= 90 ? "Excelente" : score >= 80 ? "Bom" : score >= 55 ? "Atenção" : "Crítico",
          title: place.displayName?.text || "Empresa", address: place.formattedAddress || "", items, competitorReviews,
          facts: { rating: rating || null, reviews: place.userRatingCount || 0 } });
      }
      const keyword = String(req.body?.keyword || "").trim();
      if (!keyword) return res.status(400).json({ message: "Informe a palavra-chave." });
      // Gestor: grade travada em 5x5. Dono continua com 3x3 a 9x9.
      const grid = isManager ? 5 : ([3, 5, 7, 9].includes(Number(req.body?.grid)) ? Number(req.body.grid) : 5);
      const radiusKm = Math.min(20, Math.max(0.5, Number(req.body?.radiusKm) || 3));
      let target = null;
      if (req.body?.prospect?.placeId) {
        target = {
          title: String(req.body.prospect.title || "Empresa prospectada"),
          placeId: String(req.body.prospect.placeId),
          latitude: Number(req.body.prospect.latitude),
          longitude: Number(req.body.prospect.longitude)
        };
      } else {
        const location = locations.find((item) => item.name === req.body?.locationName);
        if (!location) return res.status(404).json({ message: "Empresa não encontrada." });
        target = {
          isServiceArea: Boolean(location.isServiceArea),
          title: location.title,
          placeId: location.placeId || null,
          latitude: location.latlng?.latitude,
          longitude: location.latlng?.longitude
        };
        if (!target.placeId || !target.latitude) {
          const locality = location.address?.locality || "";
          const found = await placesSearch((location.title + " " + locality).trim(),
            "places.id,places.displayName,places.formattedAddress,places.location", { pageSize: 5 });
          const match = found[0];
          if (match) {
            target.placeId = target.placeId || match.id;
            target.latitude = target.latitude || match.location?.latitude;
            target.longitude = target.longitude || match.location?.longitude;
          }
        }
      }
      if (!target.placeId || !target.latitude || !target.longitude) {
        return res.status(400).json({ message: "Não foi possível localizar esta empresa no Google. Informe um centro manual ou busque como prospectada." });
      }
      let centerLat = target.latitude;
      let centerLng = target.longitude;
      let centerLabel = "Endereço da empresa";
      if (Number(req.body?.center?.latitude) && Number(req.body?.center?.longitude)) {
        centerLat = Number(req.body.center.latitude);
        centerLng = Number(req.body.center.longitude);
        centerLabel = String(req.body.center.label || "Centro escolhido");
      } else if (String(req.body?.centerQuery || "").trim()) {
        const found = await placesSearch(String(req.body.centerQuery).trim(),
          "places.id,places.displayName,places.formattedAddress,places.location", { pageSize: 1 });
        if (!found[0]?.location) return res.status(400).json({ message: "Centro não encontrado. Tente cidade e estado." });
        centerLat = found[0].location.latitude;
        centerLng = found[0].location.longitude;
        centerLabel = found[0].formattedAddress || found[0].displayName?.text || String(req.body.centerQuery);
      }
      // Contador de mapas do gestor: cada mapa gerado conta 1 no mes.
      let mapQuota = null;
      if (isManager) {
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === actor.manager.id);
        if (!manager || manager.status !== "active") return res.status(403).json({ message: "Acesso indisponível." });
        const outcome = consumeMap(manager);
        if (!outcome.ok) return res.status(409).json({ message: outcome.message, mapQuota: outcome.quota });
        await saveManagers(managers);
        mapQuota = outcome.quota;
        await logActivity({ managerId: manager.id, action: "map-generated", origin: "central" });
      }
      const stepKm = grid > 1 ? (radiusKm * 2) / (grid - 1) : 0;
      const points = [];
      for (let rowIndex = 0; rowIndex < grid; rowIndex++) {
        for (let colIndex = 0; colIndex < grid; colIndex++) {
          const dy = (grid / 2 - 0.5 - rowIndex) * stepKm;
          const dx = (colIndex - grid / 2 + 0.5) * stepKm;
          points.push({
            row: rowIndex, col: colIndex,
            latitude: centerLat + dy / 111.32,
            longitude: centerLng + dx / (111.32 * Math.cos(centerLat * Math.PI / 180))
          });
        }
      }
      const queue = [...points];
      async function geogridWorker() {
        while (queue.length) {
          const point = queue.shift();
          try {
            const places = await placesSearch(keyword, "places.id", {
              pageSize: 20,
              locationBias: { circle: { center: { latitude: point.latitude, longitude: point.longitude }, radius: Math.max(500, stepKm * 1000) } }
            });
            const ids = places.map((place) => place.id);
            const index = ids.indexOf(target.placeId);
            point.rank = index >= 0 ? index + 1 : null;
            point.topIds = ids.slice(0, 10);
          } catch (error) {
            point.rank = null;
            point.topIds = [];
            point.error = error.message;
          }
        }
      }
      await Promise.all(Array.from({ length: 6 }, geogridWorker));
      points.sort((a, b) => a.row - b.row || a.col - b.col);
      const competitorIds = [...new Set(points.flatMap((point) => point.topIds.slice(0, 10)))].slice(0, 140);
      const competitors = {};
      const detailQueue = [...competitorIds];
      async function detailWorker() {
        while (detailQueue.length) {
          const id = detailQueue.shift();
          if (placeNameCache.has(id)) { competitors[id] = placeNameCache.get(id); continue; }
          try {
            const response = await fetch("https://places.googleapis.com/v1/places/" + encodeURIComponent(id), {
              headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "id,displayName,formattedAddress,rating,userRatingCount" }
            });
            const data = await response.json().catch(() => ({}));
            const name = data.displayName?.text || "Empresa";
            const info = { name, rating: data.rating ?? null, reviews: data.userRatingCount ?? null };
            placeNameCache.set(id, info);
            competitors[id] = info;
          } catch {
            competitors[id] = { name: "Empresa", rating: null, reviews: null };
          }
        }
      }
      await Promise.all(Array.from({ length: 6 }, detailWorker));
      for (const point of points) {
        point.top = point.topIds.slice(0, 10).map((id, index) => ({ rank: index + 1, name: competitors[id]?.name || "Empresa", rating: competitors[id]?.rating ?? null, reviews: competitors[id]?.reviews ?? null, isTarget: id === target.placeId }));
        delete point.topIds;
      }
      const competitorMap = new Map();
      for (const point of points) {
        for (const item of point.top.slice(0, 3)) {
          const entry = competitorMap.get(item.name) || { name: item.name, isTarget: item.isTarget, rating: item.rating ?? null, reviews: item.reviews ?? null, top3: 0, first: 0, rankSum: 0 };
          entry.top3++;
          if (item.rank === 1) entry.first++;
          entry.rankSum += item.rank;
          competitorMap.set(item.name, entry);
        }
      }
      const competitorList = [...competitorMap.values()]
        .map((entry) => ({ ...entry, average: +(entry.rankSum / entry.top3).toFixed(1), rankSum: undefined }))
        .sort((a, b) => b.top3 - a.top3 || b.first - a.first || a.average - b.average)
        .slice(0, 15);
      const ranked = points.filter((point) => point.rank);
      return res.status(200).json({
        keyword, grid, radiusKm, title: target.title, centerLabel, mapQuota,
        warning: target.isServiceArea ? "Empresa de área de atendimento sem endereço público: a Places API do Google não retorna esse tipo de ficha nos resultados, então a posição dela neste mapa não é confiável. Os concorrentes mostrados são reais." : null,
        center: { latitude: centerLat, longitude: centerLng },
        competitors: competitorList,
        points,
        summary: {
          top3: points.filter((point) => point.rank && point.rank <= 3).length,
          ranked: ranked.length,
          total: points.length,
          average: ranked.length ? +(ranked.reduce((sum, point) => sum + point.rank, 0) / ranked.length).toFixed(1) : null
        },
        generatedAt: new Date().toISOString()
      });
    }
    if (req.body?.action === "audit") {
      const wantedId = String(req.body?.locationName || "").split("/locations/")[1] || "";
      const candidates = locations.filter((item) => item.name === req.body?.locationName || (wantedId && item.name.endsWith("/locations/" + wantedId)));
      if (!candidates.length) return res.status(404).json({ message: "Empresa não encontrada nas contas conectadas." });
      let location = candidates[0], reviews = [], posts = [], media = [], lastError = null;
      for (const candidate of candidates) {
        try {
          [reviews, posts, media] = await Promise.all([
            listGoogleReviews(candidate.accessToken, candidate, false, 0),
            listGoogleLocalPosts(candidate.accessToken, candidate.name).catch(() => []),
            listGoogleMedia(candidate.accessToken, candidate.name).catch(() => [])
          ]);
          location = candidate; lastError = null; break;
        } catch (error) { lastError = error; }
      }
      if (lastError) return res.status(502).json({ message: "Não foi possível ler a ficha no Google agora. Se a conta venceu, reconecte e tente de novo." });
      const stars = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
      const rated = reviews.filter((r) => stars[r.starRating]);
      const rating = rated.length ? rated.reduce((sum, r) => sum + stars[r.starRating], 0) / rated.length : null;
      const answered = reviews.filter((r) => r.hasReply).length;
      const lastReviewDays = daysSince(reviews[0]?.createTime);
      const byDateDesc = (a, b) => String(b.createTime || "").localeCompare(String(a.createTime || ""));
      const livePosts = posts.filter((post) => post.state === "LIVE").sort(byDateDesc);
      const scheduledPosts = posts.filter((post) => post.state === "SCHEDULED");
      reviews.sort((a, b) => String(b.createTime || "").localeCompare(String(a.createTime || "")));
      media.sort(byDateDesc);
      const postDate = (post) => [post?.scheduledTime, post?.createTime].filter(Boolean).sort().pop();
      livePosts.sort((a, b) => String(postDate(b) || "").localeCompare(String(postDate(a) || "")));
      const lastPostDays = daysSince(postDate(livePosts[0]));
      const lastMediaDays = daysSince(media[0]?.createTime);
      const items = [];
      const add = (pillar, label, points, max, detail, fix) => items.push({ pillar, label, points: Math.round(points), max, detail, fix: points >= max ? "" : fix });
      add("Cadastro", "Categoria principal", location.categories?.primaryCategory ? 8 : 0, 8, location.categories?.primaryCategory?.displayName || "Não informada", "Definir a categoria principal mais específica do serviço.");
      const extraCats = location.categories?.additionalCategories?.length || 0;
      add("Cadastro", "Categorias adicionais", extraCats >= 2 ? 6 : extraCats === 1 ? 3 : 0, 6, extraCats + " adicional(is)", "Adicionar categorias adicionais dos serviços reais.");
      add("Cadastro", "Telefone", location.phone ? 5 : 0, 5, location.phone || "Não informado", "Informar telefone ou WhatsApp na ficha.");
      add("Cadastro", "Site", location.websiteUri ? 6 : 0, 6, location.websiteUri || "Não informado", "Ligar o site ou página da empresa na ficha.");
      add("Cadastro", "Horários", location.regularHours?.periods?.length ? 5 : 0, 5, location.regularHours?.periods?.length ? "Horários preenchidos" : "Não informados", "Preencher os horários de funcionamento.");
      const desc = String(location.description || "");
      add("Cadastro", "Descrição", desc.length >= 250 ? 5 : desc.length ? 2 : 0, 5, desc.length + " caracteres", "Escrever descrição com serviços, cidade e diferenciais.");
      add("Cadastro", "Endereço ou área", location.address || location.serviceArea ? 5 : 0, 5, location.address ? "Endereço público" : location.serviceArea ? "Área de atendimento" : "Não informado", "Confirmar endereço ou área de atendimento.");
      // Atributos e verificação entram na pontuação quando o Google responde;
      // se a leitura falhar, o item fica fora em vez de punir a ficha.
      try {
        const profile = await getGoogleLocationProfileDetails(location.accessToken, location.name, ["attributes", "verification", "fields"]);
        const attrs = profile.attributes || {};
        if (attrs.availableCount > 0) {
          const filled = attrs.configuredCount || 0;
          add("Cadastro", "Atributos da ficha", filled >= 6 ? 5 : filled >= 3 ? 3 : filled >= 1 ? 2 : 0, 5,
            filled + " de " + attrs.availableCount + " atributos preenchidos",
            "Preencher atributos da categoria na aba Cadastro: acessibilidade, pagamento, estacionamento e serviços.");
        }
        const verified = profile.verification?.hasVoiceOfMerchant ?? profile.fields?.metadata?.hasVoiceOfMerchant;
        if (verified !== null && verified !== undefined) {
          add("Cadastro", "Verificação da ficha", verified ? 5 : 0, 5,
            verified ? "Verificada e sob controle da empresa" : "Sem verificação ativa",
            "Concluir a verificação na aba Cadastro para ter controle total da ficha.");
        }
      } catch {}
      add("Reputação", "Nota média", rating >= 4.7 ? 12 : rating >= 4.5 ? 10 : rating >= 4 ? 7 : rating >= 3.5 ? 4 : rating ? 2 : 0, 12, rating ? rating.toFixed(2).replace(".", ",") : "Sem avaliações", "Pedir avaliação a cliente satisfeito e cuidar das negativas.");
      let competitorReviews = null;
      const keyword = String(req.body?.keyword || "").trim().slice(0, 120);
      if (keyword && process.env.PLACES_API_KEY && !location.latlng?.latitude) {
        try {
          const query = [location.title, location.address?.locality].filter(Boolean).join(" ");
          const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.PLACES_API_KEY,
              "X-Goog-FieldMask": "places.id,places.location" },
            body: JSON.stringify({ textQuery: query, pageSize: 1, languageCode: "pt-BR", regionCode: "BR" })
          });
          const data = await response.json().catch(() => ({}));
          const found = data.places?.[0];
          if (found?.location) { location.latlng = found.location; if (!location.placeId) location.placeId = found.id; }
        } catch {}
      }
      if (keyword && process.env.PLACES_API_KEY && location.latlng?.latitude) {
        try {
          const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.PLACES_API_KEY,
              "X-Goog-FieldMask": "places.id,places.displayName,places.rating,places.userRatingCount" },
            body: JSON.stringify({ textQuery: keyword, pageSize: 20, languageCode: "pt-BR", regionCode: "BR",
              locationBias: { circle: { center: { latitude: location.latlng.latitude, longitude: location.latlng.longitude }, radius: 3000 } } })
          });
          const data = await response.json().catch(() => ({}));
          const rivals = (data.places || []).filter((place) => place.id !== location.placeId && place.userRatingCount !== undefined);
          const top3 = rivals.slice(0, 3);
          if (top3.length) {
            const counts = top3.map((place) => place.userRatingCount).sort((a, b) => a - b);
            const chart = [...rivals, { id: location.placeId, displayName: { text: location.title }, rating, userRatingCount: reviews.length }]
              .map((place) => ({ name: place.displayName?.text || "Empresa", rating: place.rating ?? null, reviews: place.userRatingCount || 0, isTarget: place.id === location.placeId }))
              .sort((a, b) => b.reviews - a.reviews);
            competitorReviews = { keyword, medianTop3: counts[Math.floor(counts.length / 2)],
              average: Math.round(chart.reduce((sum, item) => sum + item.reviews, 0) / chart.length),
              position: chart.findIndex((item) => item.isTarget) + 1, total: chart.length,
              top3: chart.slice(0, 15) };
          }
        } catch {}
      }
      if (competitorReviews?.medianTop3) {
        const ratio = reviews.length / competitorReviews.medianTop3;
        const missing = Math.max(0, competitorReviews.medianTop3 - reviews.length);
        add("Reputação", "Quantidade de avaliações x concorrentes",
          ratio >= 1 ? 10 : ratio >= 0.75 ? 8 : ratio >= 0.5 ? 6 : ratio >= 0.25 ? 4 : reviews.length ? 2 : 0, 10,
          reviews.length + " avaliações · mediana do top 3 para \"" + keyword + "\": " + competitorReviews.medianTop3,
          missing ? "Faltam " + missing + " avaliações para alcançar a mediana do top 3. Criar rotina de pedido no atendimento." : "");
      } else {
        add("Reputação", "Quantidade de avaliações", reviews.length >= 100 ? 10 : reviews.length >= 50 ? 8 : reviews.length >= 20 ? 5 : reviews.length >= 1 ? 2 : 0, 10,
          reviews.length + " avaliações (sem palavra-chave para comparar)", "Informar a palavra-chave principal para comparar com os concorrentes.");
      }
      add("Reputação", "Avaliação recente", lastReviewDays !== null && lastReviewDays <= 30 ? 6 : lastReviewDays !== null && lastReviewDays <= 90 ? 3 : 0, 6, lastReviewDays === null ? "Nenhuma" : "Última há " + lastReviewDays + " dia(s)", "Voltar a receber avaliações com frequência.");
      const rate = reviews.length ? answered / reviews.length : 0;
      add("Reputação", "Respostas às avaliações", rate >= 0.9 ? 7 : rate >= 0.5 ? 4 : rate > 0 ? 2 : 0, 7, answered + " de " + reviews.length + " respondidas", "Responder as avaliações recentes e manter a rotina.");
      add("Conteúdo", "Postagem recente", lastPostDays !== null && lastPostDays <= 7 ? 12 : lastPostDays !== null && lastPostDays <= 30 ? 8 : livePosts.length ? 3 : 0, 12, lastPostDays === null ? "Nenhuma" : "Última há " + lastPostDays + " dia(s)", "Publicar atualização com foto real toda semana.");
      add("Conteúdo", "Galeria", media.length >= 50 ? 8 : media.length >= 20 ? 6 : media.length >= 10 ? 4 : media.length ? 2 : 0, 8, media.length + " mídias", "Subir fotos reais variadas do trabalho e do local.");
      add("Conteúdo", "Foto recente na galeria", lastMediaDays !== null && lastMediaDays <= 30 ? 5 : lastMediaDays !== null && lastMediaDays <= 90 ? 2 : 0, 5, lastMediaDays === null ? "Nenhuma" : "Última há " + lastMediaDays + " dia(s)", "Renovar a galeria com foto real recente.");
      const total = items.reduce((sum, item) => sum + item.points, 0);
      const max = items.reduce((sum, item) => sum + item.max, 0);
      const score = Math.round(total / max * 100);
      return res.status(200).json({ title: location.title, score, band: score >= 90 ? "Excelente" : score >= 80 ? "Bom" : score >= 55 ? "Atenção" : "Crítico", items,
        competitorReviews, facts: { rating: rating ? +rating.toFixed(2) : null, reviews: reviews.length, answered, postsLive: livePosts.length, scheduled: scheduledPosts.length, media: media.length },
        generatedAt: new Date().toISOString() });
    }
    if (req.body?.action === "health") {
      const rows = await buildHealth(locations, cutoffTime);
      const hiddenMap = await getHiddenLocations(ownerId);
      rows.forEach((row) => { row.hidden = Boolean(hiddenMap[row.name]); });
      const movement = { reviews: [0,0,0], posts: [0,0,0], media: [0,0,0] };
      for (const row of rows) for (const key of Object.keys(movement)) row.movement[key].forEach((n, i) => movement[key][i] += n);
      const summary = {
        locations: rows.length,
        postsLive: rows.reduce((sum, row) => sum + row.postsLive, 0),
        media: rows.reduce((sum, row) => sum + row.mediaCount, 0),
        pendingReviews: rows.reduce((sum, row) => sum + row.pendingReviews, 0),
        scheduled: rows.reduce((sum, row) => sum + row.scheduledCount, 0),
        inactive: {
          posts: rows.filter((row) => (row.lastPostDays ?? 999) > 7).length,
          media: rows.filter((row) => (row.lastMediaDays ?? 999) > 7).length,
          reviews: rows.filter((row) => (row.lastReviewDays ?? 999) > 7).length
        }
      };
      const value = { rows, locationsCount: locations.length, movement, summary, managerSetup, generatedAt: new Date().toISOString() };
      if (!isManager) healthCache = { at: Date.now(), value };
      return res.status(200).json(value);
    }
    const reportMode = req.body?.action === 'report';
    const reportRows = [];
    const pending = [];
    const scheduled = [];
    const recentPhotos = [];
    const locationsCount = locations.length;
    const health = perAccount.map(({ account, locations: count, error }) => ({
      label: account.label,
      status: error ? "error" : "connected",
      ...(error ? { message: error } : {
        locations: count,
        activeLocations: locations.filter((location) => location.accountKey === account.id).length
      }),
      connectedDays: Math.floor((Date.now() - new Date(account.createdAt).getTime()) / 86400000)
    }));
    const hiddenMap = await getHiddenLocations(ownerId);
    const queue = locations.filter((location) => !hiddenMap[location.name]);
    async function worker() {
      while (queue.length) {
        const location = queue.shift();
        const token = location.accessToken;
        try {
          const reviews = await listGoogleReviews(token, location, !reportMode, reportMode ? 0 : 2);
          if (reportMode) reportRows.push({ title: location.title, reviews });
          for (const review of reviews) { if (new Date(review.createTime).getTime() >= cutoffTime(location.name)) pending.push({ ...review, accountKey: location.accountKey }); }
        } catch {}
        try {
          const folder = String(location.name).match(/locations\/([^/]+)$/)?.[1];
          if (folder) {
            const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
            const photos = await listPhotos(folder);
            for (const photo of photos) {
              if (new Date(photo.createdAt).getTime() >= weekAgo) recentPhotos.push({ ...photo, kind: "photo", businessName: unitLabel(location), locationName: location.name });
            }
            const videos = await listVideos(folder).catch(() => []);
            for (const video of videos) {
              if (new Date(video.createdAt).getTime() >= weekAgo) recentPhotos.push({ ...video, kind: "video", businessName: unitLabel(location), locationName: location.name });
            }
          }
        } catch {}
        try {
          const posts = await listGoogleLocalPosts(token, location.name);
          for (const post of posts) {
            if (post.state === "SCHEDULED") scheduled.push({ ...post, businessName: location.title });
            if (reportMode) { const row = reportRows.find(r => r.title === location.title); if (row) { row.postsLive = (row.postsLive||0) + (post.state==='LIVE'?1:0); row.postsScheduled = (row.postsScheduled||0) + (post.state==='SCHEDULED'?1:0); } }
          }
        } catch {}
      }
    }
    await Promise.all(Array.from({ length: 10 }, worker));
    pending.sort((a, b) => String(b.createTime).localeCompare(String(a.createTime)));
    scheduled.sort((a, b) => String(a.scheduledTime).localeCompare(String(b.scheduledTime)));
    if (reportMode) {
      const days = Number(req.body?.days) || 90;
      const since = Date.now() - days*86400000;
      const rows = reportRows.map(r => {
        const recent = r.reviews.filter(x => new Date(x.createTime).getTime() >= since);
        const starMap={ONE:1,TWO:2,THREE:3,FOUR:4,FIVE:5}; const stars = recent.map(x => starMap[x.starRating]||Number(x.starRating)||0).filter(Boolean);
        return { title: r.title, reviews: recent.length, average: stars.length ? +(stars.reduce((a,b)=>a+b,0)/stars.length).toFixed(2) : null,
          answered: recent.filter(x=>x.hasReply).length, pending: recent.filter(x=>!x.hasReply).length,
          postsLive: r.postsLive||0, postsScheduled: r.postsScheduled||0 };
      }).sort((a,b)=>b.reviews-a.reviews);
      return res.status(200).json({ days, locationsCount, rows, generatedAt: new Date().toISOString() });
    }
    const overviewValue = {
      locationsCount,
      pendingCount: pending.length,
      pendingRecent: pending.slice(0, 30),
      scheduled: scheduled.slice(0, 30),
      recentPhotos: recentPhotos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20),
      recentUploads: (() => {
        const groups = new Map();
        for (const item of recentPhotos) {
          const day = String(item.createdAt || "").slice(0, 10);
          const key = item.locationName + "|" + day;
          if (!groups.has(key)) groups.set(key, { businessName: item.businessName, locationName: item.locationName, day, count: 0, latestAt: item.createdAt });
          const group = groups.get(key);
          group.count++;
          if (String(item.createdAt) > String(group.latestAt)) group.latestAt = item.createdAt;
        }
        return [...groups.values()].sort((a, b) => String(b.latestAt).localeCompare(String(a.latestAt)));
      })(),
      health,
      managerSetup,
      generatedAt: new Date().toISOString()
    };
    if (!isManager) overviewCache = { at: Date.now(), value: overviewValue };
    return res.status(200).json(overviewValue);
  } catch (error) {
    return res.status(500).json({ message: error.message || "Erro ao montar a caixa de entrada." });
  }
}
