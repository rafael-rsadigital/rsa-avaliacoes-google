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
        description: item.description || ""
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

export async function updateGoogleLocationServices(token, locationName, serviceItems) {
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("updateMask", "serviceItems");
  const response = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ serviceItems }),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(data, response.status);
  return {
    name: data.name || null,
    title: data.title || null,
    serviceItems: data.serviceItems || []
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
