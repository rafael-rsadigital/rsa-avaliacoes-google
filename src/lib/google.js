import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { resolveGoogleLocationName } from "./resolve-google-location.js";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_API = "https://mybusiness.googleapis.com/v4";
const BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
const ACCOUNT_API = "https://mybusinessaccountmanagement.googleapis.com/v1";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error("Configuração ausente no servidor: " + name);
  return value;
}

function encryptionKey() {
  const key = Buffer.from(required("TOKEN_ENCRYPTION_KEY"), "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY precisa ser uma chave base64 de 32 bytes.");
  return key;
}

export function encryptSecret(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptSecret(value) {
  const [ivPart, tagPart, dataPart] = String(value || "").split(".");
  if (!ivPart || !tagPart || !dataPart) throw new Error("Token armazenado em formato inválido.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

export function signState(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", required("OAUTH_STATE_SECRET")).update(body).digest("base64url");
  return body + "." + signature;
}

export function verifyState(state) {
  const [body, signature] = String(state || "").split(".");
  if (!body || !signature) throw new Error("Estado OAuth inválido.");
  const expected = createHmac("sha256", required("OAUTH_STATE_SECRET")).update(body).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("Assinatura do estado OAuth inválida.");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (!payload.exp || payload.exp < Date.now()) throw new Error("A autorização expirou. Inicie a conexão novamente.");
  return payload;
}

export function photoLinkCode(folder) {
  return createHmac("sha256", required("OAUTH_STATE_SECRET")).update("photo-link:" + folder).digest("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6);
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a || "").trim());
  const right = Buffer.from(String(b || "").trim());
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

async function supabaseRequest(path, options = {}) {
  const base = required("SUPABASE_URL").replace(/\/$/, "");
  const key = required("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(base + "/rest/v1/" + path, {
    ...options,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    cache: "no-store"
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const detail = [data?.message, data?.hint, data?.details].filter(Boolean).join(" — ");
    throw new Error(detail || data?.error_description || "Falha ao acessar o armazenamento seguro.");
  }
  return data;
}

export async function listGoogleOAuthAccounts() {
  const rows = await supabaseRequest(
    "google_oauth_accounts?select=id,label,created_at,updated_at&order=created_at.asc",
    { method: "GET" }
  );
  return (rows || []).map((row) => ({
    id: row.id,
    label: row.label,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
}

export async function saveRefreshToken(refreshToken, accountKey = "primary", label = "Conta Google principal") {
  const encrypted = encryptSecret(refreshToken);
  await supabaseRequest("google_oauth_accounts?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: accountKey,
      label,
      encrypted_refresh_token: encrypted,
      updated_at: new Date().toISOString()
    })
  });
}

async function loadRefreshToken(accountKey) {
  const rows = await supabaseRequest(
    "google_oauth_accounts?id=eq." + encodeURIComponent(accountKey) + "&select=encrypted_refresh_token",
    { method: "GET" }
  );
  if (rows?.length) return decryptSecret(rows[0].encrypted_refresh_token);

  // Compatibilidade e recuperação: mantém leitura da tabela antiga para a conta principal.
  if (accountKey === "primary") {
    const legacyRows = await supabaseRequest(
      "google_oauth_tokens?id=eq.primary&select=encrypted_refresh_token",
      { method: "GET" }
    );
    if (legacyRows?.length) return decryptSecret(legacyRows[0].encrypted_refresh_token);
  }
  throw new Error("Conta Google não encontrada. Use list_google_accounts para consultar as contas conectadas.");
}

async function resolveGoogleAccountKey(accountKey) {
  if (accountKey) {
    const accounts = await listGoogleOAuthAccounts();
    if (!accounts.some((account) => account.id === accountKey)) {
      throw new Error("Conta Google não encontrada. Use list_google_accounts para consultar as contas conectadas.");
    }
    return accountKey;
  }

  const accounts = await listGoogleOAuthAccounts();
  if (!accounts.length) throw new Error("Nenhuma conta Google conectada. Abra /api/google/connect para autorizar.");
  if (accounts.some((account) => account.id === "primary")) return "primary";
  if (accounts.length === 1) return accounts[0].id;
  throw new Error("Há várias contas Google conectadas. Informe o accountKey retornado por list_google_accounts.");
}

export async function exchangeGoogleCode(code, redirectUri, account = {}) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: required("GOOGLE_CLIENT_ID"),
      client_secret: required("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("Autorização Google recusada: " + (data.error || "erro") + (data.error_description ? " - " + data.error_description : "") + " (HTTP " + response.status + ")");
  if (!data.refresh_token) throw new Error("O Google não retornou refresh token. Revogue o acesso anterior do app RSA Digital e tente conectar novamente com consentimento.");
  await saveRefreshToken(
    data.refresh_token,
    account.accountKey || "primary",
    account.label || "Conta Google principal"
  );
}

export async function getGoogleAccessToken(accountKey) {
  const resolvedKey = await resolveGoogleAccountKey(accountKey);
  const refreshToken = await loadRefreshToken(resolvedKey);
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: required("GOOGLE_CLIENT_ID"),
      client_secret: required("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("Renovação da autorização Google recusada: " + (data.error || "erro") + (data.error_description ? " - " + data.error_description : "") + " (HTTP " + response.status + ")");
  return data.access_token;
}

function googleError(data, status) {
  const detail = data.error?.details?.map(item => item.reason || item["@type"] || item.message).filter(Boolean).join(", ");
  const message = data.error?.message || data.message || "Erro na API Google.";
  return new Error(message + " (HTTP " + status + (detail ? "; " + detail : "") + ")");
}

async function googleGet(url, token) {
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(data, response.status);
  return data;
}

async function googlePost(url, token, body, method = "POST") {
  const response = await fetch(url, {
    method,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(data, response.status);
  return data;
}

export async function listGoogleLocations(token) {
  const accounts = [];
  let accountPageToken = "";
  do {
    const url = new URL(ACCOUNT_API + "/accounts");
    if (accountPageToken) url.searchParams.set("pageToken", accountPageToken);
    const page = await googleGet(url, token);
    accounts.push(...(page.accounts || []));
    accountPageToken = page.nextPageToken || "";
  } while (accountPageToken);

  const locations = [];
  const accountErrors = [];
  for (const account of accounts) {
    if (!account.name) continue;
    try {
      let pageToken = "";
      do {
        const url = new URL(BUSINESS_INFO_API + "/" + account.name + "/locations");
        url.searchParams.set("readMask", "name,title,storefrontAddress,websiteUri,metadata,latlng,categories,phoneNumbers,regularHours,profile,serviceArea");
        url.searchParams.set("pageSize", "100");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const page = await googleGet(url, token);
        for (const location of page.locations || []) {
          locations.push({
            name: account.name + "/" + location.name,
            locationId: location.name,
            accountName: account.name,
            title: location.title || "Empresa sem nome",
            address: location.storefrontAddress || null,
            websiteUri: location.websiteUri || null,
            placeId: location.metadata?.placeId || null,
            isServiceArea: !location.storefrontAddress,
            latlng: location.latlng || null,
            categories: location.categories || null,
            phone: location.phoneNumbers?.primaryPhone || null,
            regularHours: location.regularHours || null,
            description: location.profile?.description || "",
            serviceArea: location.serviceArea || null
          });
        }
        pageToken = page.nextPageToken || "";
      } while (pageToken);
    } catch (error) {
      accountErrors.push(account.name + ": " + error.message);
    }
  }

  if (!locations.length) {
    // Fallback usado pela central web: lista todas as fichas acessíveis sem
    // depender da consulta por conta comercial, que o Google pode recusar.
    let pageToken = "";
    do {
      const url = new URL(BUSINESS_INFO_API + "/accounts/-/locations");
      url.searchParams.set("readMask", "name,title,storefrontAddress,websiteUri,metadata,latlng,categories,phoneNumbers,regularHours,profile,serviceArea");
      url.searchParams.set("pageSize", "100");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const page = await googleGet(url, token);
      for (const location of page.locations || []) {
        locations.push({
          name: location.name,
          locationId: location.name,
          accountName: null,
          title: location.title || "Empresa sem nome",
          address: location.storefrontAddress || null,
          websiteUri: location.websiteUri || null,
          placeId: location.metadata?.placeId || null,
            isServiceArea: !location.storefrontAddress,
          latlng: location.latlng || null
        });
      }
      pageToken = page.nextPageToken || "";
    } while (pageToken);
  }

  if (!locations.length && accountErrors.length) {
    throw new Error("Nenhuma ficha retornada. Erros por conta: " + accountErrors.join(" | "));
  }
  const seen = new Set();
  return locations.filter((location) => {
    const key = String(location.locationId || location.name).match(/(locations\/[^/]+)$/)?.[1] || location.name;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Lista as fichas de todas as contas Google salvas sem duplicar: a mesma
// ficha pode ser acessível por mais de uma conta conectada (ex.: conta
// antiga e conta atual do mesmo gestor). Prefere a conta rotulada
// "Rafael Principal", depois as contas atualizadas mais recentemente.
// Contas com refresh token inválido são ignoradas e reportadas em errors.
let locationsCache = { at: 0, value: null };
export async function listLocationsAcrossAccounts(forceRefresh = false, options = {}) {
  const scope = options.accountScope || null;
  if (!scope && !forceRefresh && locationsCache.value && Date.now() - locationsCache.at < 5 * 60 * 1000) {
    return locationsCache.value;
  }
  const accounts = await listGoogleOAuthAccounts();
  let results;
  if (scope) {
    // Escopo de gestor: a identificação acompanha a conta entre reconexões.
    // Para cada identificação, tenta da conexão mais recente para a mais
    // antiga e usa só a primeira válida. Conexão antiga vencida não aparece
    // nem gera alerta quando uma conexão da mesma identificação responde.
    const keys = new Set(scope.accountKeys || []);
    const labels = new Set(scope.accountLabels || []);
    const groups = new Map();
    for (const account of accounts.filter((a) => keys.has(a.id) || labels.has(a.label))) {
      const groupKey = account.label || account.id;
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(account);
    }
    results = await Promise.all([...groups.values()].map(async (group) => {
      const orderedGroup = [...group].sort((a, b) =>
        String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
      let lastError = null;
      for (const account of orderedGroup) {
        try {
          const token = await getGoogleAccessToken(account.id);
          const accountLocations = await listGoogleLocations(token);
          return { account, token, accountLocations };
        } catch (error) {
          lastError = error;
        }
      }
      return { account: orderedGroup[0], error: lastError?.message || "Conta precisa reconectar.", accountLocations: [] };
    }));
    results.sort((a, b) =>
      String(b.account.updatedAt || b.account.createdAt || "").localeCompare(String(a.account.updatedAt || a.account.createdAt || "")));
  } else {
    const preference = (account) =>
      account.label === "Rafael Principal" ? 0 : account.id === "primary" ? 2 : 1;
    const ordered = [...accounts].sort((a, b) =>
      preference(a) - preference(b) ||
      String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))
    );
    results = await Promise.all(ordered.map(async (account) => {
      try {
        const token = await getGoogleAccessToken(account.id);
        const accountLocations = await listGoogleLocations(token);
        return { account, token, accountLocations };
      } catch (error) {
        return { account, error: error.message, accountLocations: [] };
      }
    }));
  }
  const seen = new Map();
  const errors = [];
  const perAccount = [];
  for (const { account, token, accountLocations, error } of results) {
    if (error) {
      errors.push({ account, message: error });
      perAccount.push({ account, locations: 0, error });
      continue;
    }
    perAccount.push({ account, locations: accountLocations.length });
    for (const location of accountLocations) {
      const key = String(location.locationId || location.name).match(/(locations\/[^/]+)$/)?.[1] || location.name;
      if (!seen.has(key)) {
        seen.set(key, { ...location, accountKey: account.id, accountLabel: account.label, accessToken: token });
      }
    }
  }
  const value = { locations: [...seen.values()], errors, perAccount };
  if (!scope) locationsCache = { at: Date.now(), value };
  return value;
}

export async function listGoogleReviews(token, location, pendingOnly = true, maxPages = 0) {
  const locationName = await resolveGoogleLocationName(token, location.name);
  const all = [];
  let pageToken = "";
  let pages = 0;
  do {
    const url = new URL(GOOGLE_API + "/" + locationName + "/reviews");
    url.searchParams.set("pageSize", "50");
    url.searchParams.set("orderBy", "updateTime desc");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const page = await googleGet(url, token);
    for (const review of page.reviews || []) {
      if (pendingOnly && review.reviewReply?.comment) continue;
      all.push({
        name: review.name,
        locationName,
        businessName: location.title,
        reviewer: review.reviewer?.displayName || "Cliente do Google",
        reviewerPhotoUrl: review.reviewer?.profilePhotoUrl || null,
        reviewerIsAnonymous: Boolean(review.reviewer?.isAnonymous),
        starRating: review.starRating || null,
        comment: review.comment || "",
        createTime: review.createTime || null,
        updateTime: review.updateTime || null,
        hasReply: Boolean(review.reviewReply?.comment),
        replyComment: review.reviewReply?.comment || "",
        replyUpdateTime: review.reviewReply?.updateTime || null
      });
    }
    pageToken = page.nextPageToken || "";
    if (maxPages && ++pages >= maxPages) break;
  } while (pageToken);
  return all;
}

export async function publishGoogleReply(token, reviewName, comment) {
  const current = await googleGet(GOOGLE_API + "/" + reviewName, token);
  if (current.reviewReply?.comment) {
    return { reviewName, status: "skipped_already_answered", message: "A avaliação já possui resposta." };
  }
  await googlePost(GOOGLE_API + "/" + reviewName + "/reply", token, { comment }, "PUT");
  return { reviewName, status: "published" };
}

export async function listGoogleMedia(token, locationName, maxPages = 0) {
  const media = [];
  let pageToken = "";
  let pages = 0;
  do {
    const url = new URL(GOOGLE_API + "/" + locationName + "/media");
    url.searchParams.set("pageSize", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const page = await googleGet(url, token);
    for (const item of page.mediaItems || []) {
      media.push({
        name: item.name || null,
        mediaFormat: item.mediaFormat || null,
        category: item.locationAssociation?.category || null,
        googleUrl: item.googleUrl || null,
        thumbnailUrl: item.thumbnailUrl || null,
        sourceUrl: item.sourceUrl || null,
        createTime: item.createTime || null,
        description: item.description || "",
        customer: Boolean(item.attribution),
        attribution: item.attribution ? {
          profileName: item.attribution.profileName || null,
          profilePhotoUrl: item.attribution.profilePhotoUrl || null
        } : null
      });
    }
    pageToken = page.nextPageToken || "";
    if (maxPages && ++pages >= maxPages) break;
  } while (pageToken);
  return media;
}

function parsePostDate(value, label) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) throw new Error(label + " deve estar no formato AAAA-MM-DD.");
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const check = new Date(Date.UTC(date.year, date.month - 1, date.day));
  if (check.getUTCFullYear() !== date.year || check.getUTCMonth() !== date.month - 1 || check.getUTCDate() !== date.day) {
    throw new Error(label + " não é uma data válida.");
  }
  return date;
}

export function buildGoogleLocalPost({ summary, sourceUrl, callToAction, scheduledTime, topicType, eventTitle, eventStartDate, eventEndDate, offerCouponCode, offerRedeemOnlineUrl, offerTermsConditions }) {
  const type = topicType || "STANDARD";
  if (!["STANDARD", "EVENT", "OFFER"].includes(type)) throw new Error("Tipo de postagem inválido. Use STANDARD, EVENT ou OFFER.");
  const post = {
    languageCode: "pt-BR",
    summary,
    topicType: type
  };
  if (sourceUrl) post.media = [{ mediaFormat: "PHOTO", sourceUrl }];
  if (scheduledTime) post.scheduledTime = scheduledTime;
  if (type === "STANDARD") {
    if (callToAction) post.callToAction = callToAction;
    return post;
  }
  const title = typeof eventTitle === "string" ? eventTitle.trim() : "";
  if (!title || title.length > 58) throw new Error("Postagem de evento ou oferta precisa de título com até 58 caracteres.");
  const startDate = parsePostDate(eventStartDate, "A data de início");
  const schedule = { startDate, startTime: { hours: 0, minutes: 0 } };
  if (eventEndDate) {
    const endDate = parsePostDate(eventEndDate, "A data de término");
    if (Date.UTC(endDate.year, endDate.month - 1, endDate.day) < Date.UTC(startDate.year, startDate.month - 1, startDate.day)) {
      throw new Error("A data de término não pode ser anterior à data de início.");
    }
    schedule.endDate = endDate;
    schedule.endTime = { hours: 23, minutes: 59 };
  }
  post.event = { title, schedule };
  if (type === "EVENT") {
    if (callToAction) post.callToAction = callToAction;
    return post;
  }
  if (callToAction) throw new Error("Postagem de oferta não aceita botão comum. Use offerRedeemOnlineUrl como link de resgate.");
  const offer = {};
  if (offerCouponCode) offer.couponCode = String(offerCouponCode).trim();
  if (offerRedeemOnlineUrl) offer.redeemOnlineUrl = String(offerRedeemOnlineUrl).trim();
  if (offerTermsConditions) offer.termsConditions = String(offerTermsConditions).trim();
  if (!offer.couponCode && !offer.redeemOnlineUrl && !offer.termsConditions) {
    throw new Error("Postagem de oferta precisa de cupom, link de resgate ou termos.");
  }
  post.offer = offer;
  return post;
}

export async function createGoogleLocalPost(token, locationName, options) {
  const post = buildGoogleLocalPost(options);
  return googlePost(GOOGLE_API + "/" + locationName + "/localPosts", token, post);
}

export async function listGoogleLocalPosts(token, locationName) {
  const url = new URL(GOOGLE_API + "/" + locationName + "/localPosts");
  url.searchParams.set("pageSize", "50");
  const page = await googleGet(url, token);
  return (page.localPosts || []).map((post) => ({
    name: post.name || null,
    state: post.state || null,
    summary: post.summary || "",
    createTime: post.createTime || null,
    updateTime: post.updateTime || null,
    scheduledTime: post.scheduledTime || null,
    topicType: post.topicType || null,
    event: post.event || null,
    offer: post.offer || null,
    callToAction: post.callToAction || null,
    searchUrl: post.searchUrl || null,
    media: (post.media || []).map((m) => ({
      mediaFormat: m.mediaFormat || null,
      googleUrl: m.googleUrl || null,
      thumbnailUrl: m.thumbnailUrl || null,
      sourceUrl: m.sourceUrl || null
    }))
  }));
}

function locationIdFromName(locationName) {
  const match = String(locationName || "").match(/(locations\/[^/]+)$/);
  if (!match) throw new Error("Ficha Google inválida.");
  return match[1];
}

export async function getGoogleLocationServices(token, locationName) {
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("readMask", "name,title,categories,serviceItems");
  const location = await googleGet(url, token);
  return {
    name: location.name || null,
    title: location.title || null,
    categories: location.categories || null,
    serviceItems: location.serviceItems || []
  };
}

async function patchGoogleLocation(token, locationName, updateMask, body) {
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("updateMask", updateMask);
  const response = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(data, response.status);
  return data;
}

export async function updateGoogleLocationServices(token, locationName, serviceItems) {
  const data = await patchGoogleLocation(token, locationName, "serviceItems", { serviceItems });
  return {
    name: data.name || null,
    title: data.title || null,
    serviceItems: data.serviceItems || []
  };
}

// --- Horário de funcionamento, categorias e prévia de serviços ---
// Toda gravação passa por prévia: sem confirm:true nada é gravado, só
// retorna o antes/depois. A trava de ator (dono/gestor/cliente) fica em
// quem chama (MCP e Central), antes de chegar aqui.

const WEEK_DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

function normalizeTimeOfDay(value, field) {
  if (!value || typeof value !== "object") throw new Error("Informe " + field + " com hours e minutes.");
  const hours = Number(value.hours);
  const minutes = value.minutes == null ? 0 : Number(value.minutes);
  if (!Number.isInteger(hours) || hours < 0 || hours > 23) throw new Error(field + ": hours deve ser inteiro de 0 a 23.");
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 59) throw new Error(field + ": minutes deve ser inteiro de 0 a 59.");
  return { hours, minutes };
}

export function normalizeRegularHours(input) {
  const periods = Array.isArray(input) ? input : input?.periods;
  if (!Array.isArray(periods)) throw new Error("Informe regularHours.periods com os períodos de funcionamento.");
  if (periods.length > 28) throw new Error("Muitos períodos de horário (máximo 28).");
  return {
    periods: periods.map((period, index) => {
      const openDay = String(period?.openDay || "").toUpperCase();
      const closeDay = String(period?.closeDay || openDay).toUpperCase();
      if (!WEEK_DAYS.includes(openDay) || !WEEK_DAYS.includes(closeDay)) {
        throw new Error("Período " + (index + 1) + ": openDay/closeDay devem ser MONDAY a SUNDAY.");
      }
      return {
        openDay,
        openTime: normalizeTimeOfDay(period.openTime, "Período " + (index + 1) + " openTime"),
        closeDay,
        closeTime: normalizeTimeOfDay(period.closeTime, "Período " + (index + 1) + " closeTime")
      };
    })
  };
}

export async function getGoogleLocationHours(token, locationName) {
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("readMask", "name,title,regularHours,specialHours");
  const location = await googleGet(url, token);
  return {
    name: location.name || null,
    title: location.title || null,
    regularHours: location.regularHours || { periods: [] },
    specialHours: location.specialHours || null
  };
}

export async function previewOrUpdateGoogleLocationHours(token, locationName, regularHours, confirm) {
  const after = normalizeRegularHours(regularHours);
  const current = await getGoogleLocationHours(token, locationName);
  if (confirm !== true) {
    return {
      preview: true, written: false, name: current.name, title: current.title,
      before: current.regularHours, after,
      specialHours: current.specialHours,
      warning: "Nada foi gravado. Confira o antes/depois e repita com confirm:true para gravar. Horários especiais (feriados) não são alterados.",
      nextStep: "Chame de novo com os mesmos regularHours e confirm:true somente depois da aprovação."
    };
  }
  await patchGoogleLocation(token, locationName, "regularHours", { regularHours: after });
  const reread = await getGoogleLocationHours(token, locationName);
  return { preview: false, written: true, ...reread, before: current.regularHours };
}

export async function searchGoogleCategories(token, query) {
  const term = String(query || "").trim().slice(0, 80);
  if (term.length < 2) throw new Error("Informe ao menos duas letras da categoria.");
  const url = new URL(BUSINESS_INFO_API + "/categories");
  url.searchParams.set("regionCode", "BR");
  url.searchParams.set("languageCode", "pt-BR");
  url.searchParams.set("filter", "displayName=" + term);
  url.searchParams.set("pageSize", "50");
  url.searchParams.set("view", "BASIC");
  const data = await googleGet(url, token);
  return (data.categories || []).map(item => ({
    name: item.name || (item.categoryId ? "categories/" + item.categoryId : ""),
    displayName: item.displayName || item.name || item.categoryId || ""
  })).filter(item => item.name);
}

function normalizeCategoryName(value, field) {
  const name = String(value?.name || value || "").trim();
  if (!/^categories\/[A-Za-z0-9:_-]+$/.test(name)) {
    throw new Error(field + " inválida. Use um nome retornado pela busca de categorias, ex.: categories/gcid:lawyer.");
  }
  return name;
}

export async function previewOrUpdateGoogleLocationCategories(token, locationName, input, confirm) {
  const primaryCategory = normalizeCategoryName(input?.primaryCategory, "Categoria principal");
  const current = await getGoogleLocationServices(token, locationName);
  const currentPrimary = current.categories?.primaryCategory || null;
  const currentAdditional = current.categories?.additionalCategories || [];
  const additionalInput = input?.additionalCategories == null
    ? currentAdditional.map(item => item.name).filter(Boolean)
    : input.additionalCategories;
  if (!Array.isArray(additionalInput)) throw new Error("additionalCategories deve ser uma lista de categorias.");
  const additionalCategories = [...new Set(additionalInput.map((item, index) =>
    normalizeCategoryName(item, "Categoria adicional " + (index + 1))))]
    .filter(name => name !== primaryCategory);
  if (additionalCategories.length > 9) throw new Error("No máximo 9 categorias adicionais.");
  const after = {
    primaryCategory: { name: primaryCategory },
    additionalCategories: additionalCategories.map(name => ({ name }))
  };
  const structuredCount = (current.serviceItems || []).filter(item => item.structuredServiceItem).length;
  const primaryChanges = (currentPrimary?.name || "") !== primaryCategory;
  const warning = primaryChanges
    ? "Trocar a categoria principal pode disparar nova revisão da ficha pelo Google e afetar serviços estruturados" +
      (structuredCount ? " (" + structuredCount + " serviço(s) estruturado(s) hoje; eles não são apagados por esta gravação, mas podem deixar de fazer sentido na nova categoria)" : "") +
      ". Não empilhe com outra edição pendente de revisão."
    : "A categoria principal não muda; só as adicionais são ajustadas. Serviços não são apagados por esta gravação.";
  if (confirm !== true) {
    return {
      preview: true, written: false, name: current.name, title: current.title,
      before: { primaryCategory: currentPrimary, additionalCategories: currentAdditional },
      after, warning,
      nextStep: "Chame de novo com as mesmas categorias e confirm:true somente depois da aprovação."
    };
  }
  await patchGoogleLocation(token, locationName, "categories", { categories: after });
  const reread = await getGoogleLocationServices(token, locationName);
  return {
    preview: false, written: true, name: reread.name, title: reread.title,
    before: { primaryCategory: currentPrimary, additionalCategories: currentAdditional },
    categories: reread.categories, warning
  };
}

export function serviceItemLabel(item) {
  return item?.freeFormServiceItem?.label?.displayName
    || item?.structuredServiceItem?.serviceTypeId
    || "(serviço sem nome)";
}

function serviceItemKey(item) {
  if (item?.structuredServiceItem?.serviceTypeId) return "structured:" + item.structuredServiceItem.serviceTypeId;
  const free = item?.freeFormServiceItem || {};
  return "free:" + String(free.category || "") + ":" +
    String(free.label?.displayName || "").trim().toLowerCase();
}

export function diffServiceItems(currentItems, nextItems) {
  const current = Array.isArray(currentItems) ? currentItems : [];
  const next = Array.isArray(nextItems) ? nextItems : [];
  const nextKeys = new Set(next.map(serviceItemKey));
  const currentKeys = new Set(current.map(serviceItemKey));
  return {
    added: next.filter(item => !currentKeys.has(serviceItemKey(item))).map(serviceItemLabel),
    removed: current.filter(item => !nextKeys.has(serviceItemKey(item))).map(serviceItemLabel),
    kept: next.filter(item => currentKeys.has(serviceItemKey(item))).map(serviceItemLabel)
  };
}

export async function previewOrUpdateGoogleLocationServices(token, locationName, serviceItems, confirm) {
  if (!Array.isArray(serviceItems)) throw new Error("Informe a lista completa de serviços.");
  const current = await getGoogleLocationServices(token, locationName);
  const diff = diffServiceItems(current.serviceItems, serviceItems);
  const structuredRemoved = (current.serviceItems || [])
    .filter(item => item.structuredServiceItem && diff.removed.includes(serviceItemLabel(item))).length;
  const warning = "A gravação substitui a lista inteira e só aceita serviços livres: serviço estruturado que permanecer volta como texto livre." +
    (structuredRemoved ? " " + structuredRemoved + " serviço(s) estruturado(s) saem da lista nesta troca." : "");
  if (confirm !== true) {
    return {
      preview: true, written: false, name: current.name, title: current.title,
      categories: current.categories,
      beforeCount: (current.serviceItems || []).length,
      afterCount: serviceItems.length,
      added: diff.added, removed: diff.removed, kept: diff.kept,
      warning,
      nextStep: "Mostre o que sai, entra e permanece. Chame de novo com a lista final exata e confirm:true somente depois da aprovação."
    };
  }
  const saved = await updateGoogleLocationServices(token, locationName, serviceItems);
  return {
    preview: false, written: true, ...saved,
    added: diff.added, removed: diff.removed, kept: diff.kept, warning
  };
}

// Inclusão assistida de serviços: quem usa informa só os serviços novos.
// O servidor lê a lista atual, mantém todos os itens exatamente como o
// Google devolveu (inclusive estruturados), acrescenta os novos sem
// duplicar e grava a lista inteira montada, porque a API do Google só
// aceita a lista completa de volta. Sem confirm:true, só prévia do que entra.
function normalizeNewServicePrice(price) {
  if (price == null || price === "") return null;
  if (typeof price === "number" || typeof price === "string") {
    const value = Number(String(price).replace(",", "."));
    if (!Number.isFinite(value) || value < 0) throw new Error("Preço do serviço inválido.");
    const units = Math.floor(value);
    return { currencyCode: "BRL", units: String(units), nanos: Math.round((value - units) * 1e9) };
  }
  if (typeof price === "object") {
    return {
      currencyCode: String(price.currencyCode || "BRL"),
      units: String(price.units ?? "0"),
      nanos: Number(price.nanos || 0)
    };
  }
  throw new Error("Preço do serviço inválido.");
}

function normalizeNewServiceItem(item, primaryCategoryName, index) {
  if (item?.structuredServiceItem?.serviceTypeId) {
    return { structuredServiceItem: { serviceTypeId: String(item.structuredServiceItem.serviceTypeId) } };
  }
  const free = item?.freeFormServiceItem || {};
  const name = String(item?.name || item?.displayName || free.label?.displayName || "").trim();
  if (!name) throw new Error("Serviço novo " + (index + 1) + ": informe o nome.");
  if (name.length > 140) throw new Error("Serviço novo " + (index + 1) + ": nome com mais de 140 caracteres.");
  const description = String(item?.description || free.label?.description || "").trim();
  if (description.length > 1000) throw new Error("Serviço novo " + (index + 1) + ": descrição com mais de 1000 caracteres.");
  const category = String(item?.category || free.category || primaryCategoryName || "").trim();
  if (!category) throw new Error("Serviço novo " + (index + 1) + ": a ficha não tem categoria principal para vincular o serviço; informe category.");
  const label = { displayName: name, languageCode: "pt-BR" };
  if (description) label.description = description;
  const serviceItem = { freeFormServiceItem: { category, label } };
  const price = normalizeNewServicePrice(item?.price);
  if (price) serviceItem.price = price;
  return serviceItem;
}

export async function previewOrAddGoogleLocationServices(token, locationName, newServices, confirm) {
  if (!Array.isArray(newServices) || !newServices.length) {
    throw new Error("Informe ao menos um serviço novo para adicionar.");
  }
  if (newServices.length > 50) throw new Error("No máximo 50 serviços novos por vez.");
  const current = await getGoogleLocationServices(token, locationName);
  const currentItems = current.serviceItems || [];
  const primaryCategoryName = current.categories?.primaryCategory?.name || "";
  const existingKeys = new Set(currentItems.map(serviceItemKey));
  const existingFreeNames = new Set(currentItems
    .filter(item => item.freeFormServiceItem?.label?.displayName)
    .map(item => item.freeFormServiceItem.label.displayName.trim().toLowerCase()));
  const toAdd = [];
  const alreadyPresent = [];
  newServices.forEach((raw, index) => {
    const item = normalizeNewServiceItem(raw, primaryCategoryName, index);
    const key = serviceItemKey(item);
    const freeName = item.freeFormServiceItem?.label?.displayName?.trim().toLowerCase();
    if (existingKeys.has(key) || (freeName && existingFreeNames.has(freeName))) {
      alreadyPresent.push(serviceItemLabel(item));
      return;
    }
    existingKeys.add(key);
    if (freeName) existingFreeNames.add(freeName);
    toAdd.push(item);
  });
  const warning = "Nenhum serviço atual sai: os atuais, inclusive estruturados, vão de volta exatamente como o Google devolveu. " +
    "Por baixo, a gravação envia a lista inteira ao Google, porque a API não aceita adicionar um serviço solto.";
  const base = {
    name: current.name, title: current.title, categories: current.categories,
    beforeCount: currentItems.length,
    afterCount: currentItems.length + toAdd.length,
    added: toAdd.map(serviceItemLabel),
    alreadyPresent,
    keptCount: currentItems.length,
    warning
  };
  if (confirm !== true) {
    return {
      preview: true, written: false, ...base,
      nextStep: toAdd.length
        ? "Mostre o que entra e a contagem antes/depois. Chame de novo com os mesmos serviços novos e confirm:true somente depois da aprovação."
        : "Todos os serviços informados já estão na ficha. Nada para gravar."
    };
  }
  if (!toAdd.length) {
    return { preview: false, written: false, ...base, serviceItems: currentItems };
  }
  await updateGoogleLocationServices(token, locationName, [...currentItems, ...toAdd]);
  const reread = await getGoogleLocationServices(token, locationName);
  return {
    preview: false, written: true, ...base,
    name: reread.name, title: reread.title,
    afterCount: (reread.serviceItems || []).length,
    serviceItems: reread.serviceItems || []
  };
}

const SESSION_COOKIE = "rsa_session";
const SESSION_DAYS = 30;

export function createSessionCookie() {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const value = signState({ scope: "central", exp });
  return SESSION_COOKIE + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + SESSION_DAYS * 24 * 60 * 60;
}

export function clearSessionCookie() {
  return SESSION_COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

export function hasValidSession(req) {
  const cookie = String(req.headers.cookie || "");
  const match = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(SESSION_COOKIE + "="));
  if (!match) return false;
  try {
    const payload = verifyState(match.slice(SESSION_COOKIE.length + 1));
    return payload.scope === "central";
  } catch {
    return false;
  }
}
