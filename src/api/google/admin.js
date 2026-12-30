import { randomUUID } from "node:crypto";
import { createManagerKey, setManagerKeysActive } from "../../lib/managerKeys.js";
import { randomBytes } from "node:crypto";
import { getActor, accountBelongsToActor, actorAccountScope, actorLocationRefusal } from "../../lib/auth.js";
import { getManagers, saveManagers, publicManager, hashToken, activateLocation, deactivateLocation, managerQuota, managerBilling, managerMapQuota, monthKey, logActivity, getActivities, locationIdOf, findManagerById, isLocationActiveForManager } from "../../lib/managers.js";
import {
  listGoogleOAuthAccounts,
  getGoogleAccessToken,
  listGoogleLocations,
  listLocationsAcrossAccounts,
  getGoogleLocationHours,
  getGoogleLocationServices,
  previewOrUpdateGoogleLocationHours,
  previewOrUpdateGoogleLocationCategories,
  previewOrUpdateGoogleLocationServices,
  previewOrAddGoogleLocationServices,
  searchGoogleCategories,
  listGoogleMedia,
  listGoogleLocalPosts,
  hasValidSession,
  safeEqual,
  signState,
  verifyState
} from "../../lib/google.js";
import {
  getGoogleLocationProfileDetails,
  previewOrUpdateGoogleLocationAttributes,
  previewOrManageGooglePlaceActionLink,
  previewOrUpdateGoogleLocationFields,
  previewOrManageGoogleLocationAdmin,
  previewOrManageGoogleLocationVerification,
  previewOrReviewGoogleLocationUpdates,
  previewOrManageGoogleContent,
  listProfileEvents,
  previewOrUpdateNotificationSetting,
  getNotificationSetting
} from "../../lib/profile.js";
import {
  buildPerformanceReport,
  cleanReportText,
  fetchPerformanceMetrics,
  fetchSearchKeywords,
  normalizeLocationId,
  validReportDate
} from "../../lib/report.js";
import {
  createProposalLink,
  deleteProposal,
  duplicateProposal,
  getProposal,
  getProposalTemplates,
  getPublicProposal,
  getPublicProposalByCode,
  getRsaGoogleTestimonials,
  listProposals,
  resolveActor,
  revokeProposalLink,
  saveProposal,
  saveProposalTemplates,
  signProposalUpload
} from "../../lib/proposals.js";

const BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";

function clean(value, max = 500) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
}

async function listAccounts() {
  const accounts = await listGoogleOAuthAccounts();
  return Promise.all(accounts.map(async account => {
    try {
      const token = await getGoogleAccessToken(account.id);
      const [locations, googleAccounts] = await Promise.all([
        listGoogleLocations(token),
        (async () => {
          const collected = [];
          let pageToken = "";
          do {
            const url = new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
            if (pageToken) url.searchParams.set("pageToken", pageToken);
            const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error?.message || "Não foi possível listar as contas comerciais.");
            collected.push(...(data.accounts || []));
            pageToken = data.nextPageToken || "";
          } while (pageToken);
          return collected;
        })()
      ]);
      return {
        id: account.id, label: account.label, createdAt: account.createdAt, updatedAt: account.updatedAt,
        status: "connected", locationCount: locations.length,
        googleAccounts: googleAccounts.map(item => ({
          name: item.name, accountName: item.accountName || "", type: item.type || "", role: item.role || ""
        })),
        locations: locations.map(location => ({
          name: location.name, locationId: location.locationId, accountName: location.accountName,
          title: location.title, address: location.address, websiteUri: location.websiteUri
        }))
      };
    } catch (error) {
      return {
        id: account.id, label: account.label, createdAt: account.createdAt, updatedAt: account.updatedAt,
        status: "error", locationCount: 0, googleAccounts: [], locations: [],
        message: error.message || "Não foi possível consultar esta conta."
      };
    }
  }));
}

async function auditLocation(body) {
  const accountKey = clean(body.accountKey, 100);
  const locationId = clean(body.locationId, 100);
  if (!accountKey || !/^locations\/[A-Za-z0-9_-]+$/.test(locationId)) {
    return { status: 400, data: { message: "Conta ou identificador da ficha inválido." } };
  }
  const token = await getGoogleAccessToken(accountKey);
  const url = new URL(BUSINESS_INFO_API + "/" + locationId);
  url.searchParams.set("readMask", [
    "name", "title", "phoneNumbers", "categories", "storefrontAddress",
    "websiteUri", "regularHours", "profile", "serviceArea", "openInfo", "serviceItems"
  ].join(","));
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { status: response.status, data: { message: data.error?.message || "O Google não conseguiu retornar os dados desta ficha." } };
  return { status: 200, data: { location: data } };
}

async function performance(body) {
  const accountKey = clean(body.accountKey, 100);
  const locationId = normalizeLocationId(body.locationId || body.locationName);
  const startDate = body.startDate;
  const endDate = body.endDate;
  if (!accountKey || !locationId || !validReportDate(startDate) || !validReportDate(endDate) || startDate > endDate) {
    return { status: 400, data: { message: "Conta, ficha ou período inválido." } };
  }
  const token = await getGoogleAccessToken(accountKey);
  const metrics = await fetchPerformanceMetrics(token, locationId, startDate, endDate);
  return { status: 200, data: { locationId, startDate, endDate, metrics } };
}

async function searchKeywords(body) {
  const accountKey = clean(body.accountKey, 100);
  const locationId = normalizeLocationId(body.locationId || body.locationName);
  const startDate = body.startDate;
  const endDate = body.endDate;
  if (!accountKey || !locationId || !validReportDate(startDate) || !validReportDate(endDate) || startDate > endDate) {
    return { status: 400, data: { message: "Conta, ficha ou período inválido para palavras-chave." } };
  }
  const token = await getGoogleAccessToken(accountKey);
  const result = await fetchSearchKeywords(token, locationId, startDate, endDate);
  return { status: 200, data: { startMonth: result.startMonth, endMonth: result.endMonth, keywords: result.keywords, ...(result.error ? { error: result.error } : {}) } };
}

const REPORT_LINK_DAYS = 30;
function reportInput(body) {
  return {
    accountKey: clean(body.accountKey, 100),
    locationName: clean(body.locationName, 300),
    locationId: normalizeLocationId(body.locationId || body.locationName),
    title: cleanReportText(body.title, 160),
    address: body.address || "",
    websiteUri: cleanReportText(body.websiteUri, 300),
    startDate: body.startDate,
    endDate: body.endDate
  };
}
// Link curto do relatório, no mesmo padrão dos códigos de proposta
// (propostas-codigos/<codigo>.json) e dos links de fotos: o payload assinado
// fica gravado no Supabase (bucket privado links-fotos) e o cliente recebe
// só /r/<codigo>. O dono fica no registro para recusar a abertura pública
// se o gestor estiver suspenso. Links antigos com token longo continuam
// valendo até vencer.
const REPORT_CODE_BUCKET = "links-fotos";
const REPORT_CODE_PREFIX = "relatorios-codigos/";

function reportCodeStorage(path, options = {}) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!base || !key) throw new Error("Armazenamento não configurado no servidor.");
  return fetch(base + "/storage/v1/object/" + REPORT_CODE_BUCKET + "/" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + key,
      apikey: key,
      ...(options.headers || {})
    },
    cache: "no-store"
  });
}

function generateReportCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

async function createReportShortCode(record) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateReportCode();
    // Sem x-upsert: se o código já existir, a gravação falha e tentamos outro.
    const response = await reportCodeStorage(REPORT_CODE_PREFIX + code + ".json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record)
    });
    if (response.ok) return code;
    if (response.status !== 400 && response.status !== 409) {
      throw new Error("Não foi possível gravar o código do relatório (" + response.status + ").");
    }
  }
  throw new Error("Não foi possível gerar um código curto para o relatório.");
}

async function readReportShortCode(code) {
  const response = await reportCodeStorage(REPORT_CODE_PREFIX + code + ".json", { method: "GET" });
  if (!response.ok) return null;
  return response.json().catch(() => null);
}

async function performanceReport(body, actor) {
  const input = reportInput(body);
  const report = await buildPerformanceReport(input);
  const exp = Date.now() + REPORT_LINK_DAYS * 24 * 60 * 60 * 1000;
  const ownerId = actor?.type === "manager" ? actor.manager.id : null;
  const token = signState({
    scope: "performance-report",
    accountKey: input.accountKey,
    locationName: input.locationName,
    locationId: input.locationId,
    title: report.business.title,
    address: report.business.address,
    websiteUri: report.business.websiteUri,
    startDate: input.startDate,
    endDate: input.endDate,
    ownerId,
    exp
  });
  let sharePath = "/relatorio.html?token=" + encodeURIComponent(token);
  try {
    const code = await createReportShortCode({
      token,
      ownerId,
      exp,
      createdAt: new Date().toISOString()
    });
    sharePath = "/r/" + code;
  } catch {
    // Se o armazenamento falhar, o link longo continua funcionando em vez
    // de o relatório não ser gerado.
  }
  return {
    status: 200,
    data: {
      report,
      sharePath,
      shareExpiresAt: new Date(exp).toISOString(),
      shareValidDays: REPORT_LINK_DAYS
    }
  };
}
async function publicPerformanceReport(body) {
  let token = typeof body.token === "string" ? body.token : "";
  const code = clean(body.code, 16);
  if (code) {
    if (!/^[A-Za-z0-9]{8}$/.test(code)) {
      return { status: 401, data: { message: "Este link de relatório é inválido ou expirou." } };
    }
    const record = await readReportShortCode(code).catch(() => null);
    if (!record || typeof record.token !== "string" || !record.token) {
      return { status: 401, data: { message: "Este link de relatório é inválido ou expirou. Peça um novo link a quem enviou o relatório." } };
    }
    if (!Number.isFinite(Number(record.exp)) || Number(record.exp) <= Date.now()) {
      return { status: 401, data: { message: "Este link de relatório expirou. Peça um novo link a quem enviou o relatório." } };
    }
    if (record.ownerId) {
      // Gestor suspenso/encerrado (ou impossível de verificar): relatório
      // indisponível com mensagem neutra, como proposta e link de fotos.
      const manager = await findManagerById(record.ownerId).catch(() => null);
      if (!manager || manager.status !== "active") {
        return { status: 401, data: { message: "Este relatório não está disponível no momento." } };
      }
    }
    token = record.token;
  }
  let payload;
  try {
    payload = verifyState(token);
  } catch {
    return { status: 401, data: { message: "Este link de relatório é inválido ou expirou." } };
  }
  if (payload.scope !== "performance-report") {
    return { status: 401, data: { message: "Este link de relatório é inválido ou expirou." } };
  }
  const report = await buildPerformanceReport(reportInput(payload));
  return { status: 200, data: { report, shareExpiresAt: new Date(payload.exp).toISOString() } };
}

async function categories(body) {
  const accountKey = clean(body.accountKey, 100);
  const query = clean(body.query, 80);
  if (!accountKey || query.length < 2) return { status: 400, data: { message: "Selecione uma conta e informe ao menos duas letras da categoria." } };
  const token = await getGoogleAccessToken(accountKey);
  return { status: 200, data: { categories: await searchGoogleCategories(token, query) } };
}

// Cadastro da ficha na Central: horário, categorias e serviços, sempre com
// prévia. Sem confirm:true nada é gravado. A trava de ator já rodou antes
// do switch (gestor só em ficha ativa dele).
async function locationProfile(body, actor) {
  const accountKey = clean(body.accountKey, 100);
  const locationName = clean(body.locationName || body.locationId, 300);
  if (!accountKey || !/locations\/[A-Za-z0-9_-]+$/.test(locationName)) {
    return { status: 400, data: { message: "Conta ou ficha inválida." } };
  }
  const token = await getGoogleAccessToken(accountKey);
  let data;
  if (body.action === "location-hours") {
    data = await getGoogleLocationHours(token, locationName);
  } else if (body.action === "location-services") {
    data = await getGoogleLocationServices(token, locationName);
  } else if (body.action === "location-hours-update") {
    data = await previewOrUpdateGoogleLocationHours(token, locationName, body.regularHours, body.confirm === true);
  } else if (body.action === "location-categories-update") {
    data = await previewOrUpdateGoogleLocationCategories(token, locationName, {
      primaryCategory: body.primaryCategory,
      additionalCategories: body.additionalCategories
    }, body.confirm === true);
  } else if (body.action === "location-services-update") {
    data = await previewOrUpdateGoogleLocationServices(token, locationName, body.serviceItems, body.confirm === true);
  } else if (body.action === "location-services-add") {
    data = await previewOrAddGoogleLocationServices(token, locationName, body.services, body.confirm === true);
  } else if (body.action === "location-profile") {
    data = await getGoogleLocationProfileDetails(token, locationName, body.sections);
  } else if (body.action === "location-attributes-update") {
    data = await previewOrUpdateGoogleLocationAttributes(token, locationName, body.attributes, body.confirm === true);
  } else if (body.action === "location-place-actions") {
    data = await previewOrManageGooglePlaceActionLink(token, locationName, body, body.confirm === true);
  } else if (body.action === "location-fields-update") {
    data = await previewOrUpdateGoogleLocationFields(token, locationName, body.fields, body.confirm === true);
  } else if (body.action === "location-admins") {
    data = await previewOrManageGoogleLocationAdmin(token, locationName, body, body.confirm === true);
  } else if (body.action === "location-verification") {
    data = await previewOrManageGoogleLocationVerification(token, locationName, body, body.confirm === true);
  } else if (body.action === "location-google-updates") {
    data = await previewOrReviewGoogleLocationUpdates(token, locationName, body, body.confirm === true);
  } else if (body.action === "location-content-manage") {
    data = await previewOrManageGoogleContent(token, locationName, body, body.confirm === true);
  } else if (body.action === "location-posts-list") {
    const posts = await listGoogleLocalPosts(token, locationName);
    data = { count: posts.length, posts: posts.slice(0, 20) };
  } else if (body.action === "location-media-list") {
    const media = await listGoogleMedia(token, locationName);
    const source = ["customer", "merchant"].includes(body.source) ? body.source : "all";
    const filtered = source === "all" ? media : media.filter((item) => source === "customer" ? item.customer : !item.customer);
    data = { count: filtered.length, total: media.length, customerCount: media.filter((item) => item.customer).length, media: filtered };
  } else {
    return { status: 400, data: { message: "Ação de cadastro inválida." } };
  }
  if (actor?.type === "manager" && data.written === true) {
    await logActivity({
      managerId: actor.manager.id, action: body.action,
      locationId: locationIdOf(locationName), origin: "central"
    }).catch(() => {});
  }
  return { status: 200, data };
}


async function searchGoogleLocations(body) {
  const query = clean(body.query, 200);
  if (query.length < 3) return { status: 400, data: { message: "Informe o nome da empresa e a cidade para buscar a ficha." } };
  let accountKey = clean(body.accountKey, 100);
  let token = "";
  if (accountKey) {
    token = await getGoogleAccessToken(accountKey);
  } else {
    const accounts = (await listGoogleOAuthAccounts())
      .filter(account => account.id !== "primary")
      .sort((a, b) => String(b.connectedAt || "").localeCompare(String(a.connectedAt || "")));
    let lastError = null;
    for (const account of accounts) {
      try {
        token = await getGoogleAccessToken(account.id);
        accountKey = account.id;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!token) throw lastError || new Error("Nenhuma conta Google conectada para fazer a busca.");
  }
  const response = await fetch(BUSINESS_INFO_API + "/googleLocations:search", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query, pageSize: 10 }),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { status: response.status, data: { message: data.error?.message || "O Google não conseguiu buscar a ficha agora." } };
  const results = (data.googleLocations || []).map(item => {
    const location = item.location || {};
    const address = location.storefrontAddress || {};
    return {
      name: item.name || "",
      title: location.title || "",
      address: [...(address.addressLines || []), address.locality, address.administrativeArea, address.postalCode].filter(Boolean).join(", "),
      phone: location.phoneNumbers?.primaryPhone || "",
      website: location.websiteUri || "",
      category: location.categories?.primaryCategory?.displayName || "",
      requestAdminRightsUri: item.requestAdminRightsUri || ""
    };
  });
  return { status: 200, data: { results } };
}

async function createLocation(body) {
  const accountKey = clean(body.accountKey, 100);
  const parent = clean(body.parentAccountName, 150);
  const title = clean(body.title, 100);
  const categoryName = clean(body.categoryName, 180);
  const street = clean(body.street, 200);
  const city = clean(body.city, 100);
  const state = clean(body.state, 80);
  const postalCode = clean(body.postalCode, 20);
  const phone = clean(body.phone, 40);
  const website = clean(body.website, 300);
  const description = clean(body.description, 750);
  const businessType = body.businessType === "CUSTOMER_LOCATION_ONLY" ? "CUSTOMER_LOCATION_ONLY" : body.businessType === "CUSTOMER_AND_BUSINESS_LOCATION" ? "CUSTOMER_AND_BUSINESS_LOCATION" : "STORE_FRONT";
  const serviceAreaPlaceIds = Array.isArray(body.serviceAreaPlaceIds) ? body.serviceAreaPlaceIds.map(value => clean(value, 300)).filter(value => /^[A-Za-z0-9_-]{5,300}$/.test(value)).slice(0, 20) : [];
  const mode = body.mode === "create" ? "create" : "validate";
  const requestId = /^[0-9a-f-]{36}$/i.test(body.requestId || "") ? body.requestId : randomUUID();

  if (!accountKey || !/^accounts\/[A-Za-z0-9_-]+$/.test(parent)) return { status: 400, data: { message: "Selecione a conta Google responsável pela nova ficha." } };
  const serviceOnly = businessType === "CUSTOMER_LOCATION_ONLY";
  const hasServiceArea = businessType !== "STORE_FRONT";
  if (title.length < 2 || !/^categories\/[A-Za-z0-9:_-]+$/.test(categoryName) || (!serviceOnly && (!street || !city || !state || !postalCode)) || (hasServiceArea && !serviceAreaPlaceIds.length)) {
    return { status: 400, data: { message: serviceOnly ? "Informe nome, categoria oficial e ao menos um Place ID válido da área atendida." : hasServiceArea ? "Preencha o endereço comercial e ao menos um Place ID da área atendida." : "Preencha nome, categoria oficial do Google e endereço completo." } };
  }
  if (phone && phone.length < 8) return { status: 400, data: { message: "Confira o telefone informado." } };
  if (website) {
    try { if (new URL(website).protocol !== "https:") throw new Error(); }
    catch { return { status: 400, data: { message: "O site deve ser uma URL HTTPS válida." } }; }
  }

  const token = await getGoogleAccessToken(accountKey);
  const availableAccounts = [];
  let accountPageToken = "";
  do {
    const accountsUrl = new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
    if (accountPageToken) accountsUrl.searchParams.set("pageToken", accountPageToken);
    const accountsResponse = await fetch(accountsUrl, {
      headers: { Authorization: "Bearer " + token }, cache: "no-store"
    });
    const accountsData = await accountsResponse.json().catch(() => ({}));
    if (!accountsResponse.ok) return { status: accountsResponse.status, data: { message: accountsData.error?.message || "Não foi possível validar a conta comercial." } };
    availableAccounts.push(...(accountsData.accounts || []));
    accountPageToken = accountsData.nextPageToken || "";
  } while (accountPageToken);
  if (!availableAccounts.some(account => account.name === parent)) {
    return { status: 403, data: { message: "A conta comercial selecionada não pertence à autorização escolhida." } };
  }

  const location = {
    languageCode: "pt-BR",
    title,
    categories: { primaryCategory: { name: categoryName } }
  };
  if (!serviceOnly) {
    location.storefrontAddress = {
      regionCode: "BR", languageCode: "pt-BR", addressLines: [street],
      locality: city, administrativeArea: state, postalCode
    };
  }
  if (hasServiceArea) {
    location.serviceArea = {
      businessType,
      regionCode: "BR",
      places: { placeInfos: serviceAreaPlaceIds.map(placeId => ({ placeId })) }
    };
  }
  if (phone) location.phoneNumbers = { primaryPhone: phone };
  if (website) location.websiteUri = website;
  if (description) location.profile = { description };

  const url = new URL(BUSINESS_INFO_API + "/" + parent + "/locations");
  url.searchParams.set("requestId", requestId);
  if (mode === "validate") url.searchParams.set("validateOnly", "true");
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(location),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { status: response.status, data: { message: data.error?.message || "O Google recusou os dados da nova ficha.", details: data.error?.details || [] } };
  let inviteMessage = "";
  const rsaRole = body.rsaRole === "OWNER" ? "OWNER" : body.rsaRole === "MANAGER" ? "MANAGER" : "";
  if (mode === "create" && rsaRole) {
    try {
      const inviteResponse = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/" + parent + "/admins", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ adminName: "RSA Digital Consultoria", emailAddress: "atendimento.rsadigital@gmail.com", role: rsaRole }),
        cache: "no-store"
      });
      inviteMessage = inviteResponse.ok
        ? " Convite enviado para a RSA Digital como " + (rsaRole === "OWNER" ? "proprietária" : "gerente") + "."
        : " A ficha foi criada, mas o convite para a RSA Digital não foi enviado automaticamente.";
    } catch { inviteMessage = " A ficha foi criada, mas o convite para a RSA Digital não foi enviado automaticamente."; }
  }
  return {
    status: 200,
    data: {
      validated: mode === "validate", created: mode === "create", requestId, location: data,
      message: mode === "validate"
        ? "Os dados passaram pela validação da API. Revise e confirme para enviar a criação."
        : "A solicitação de criação foi enviada ao Google. A ficha ainda pode precisar de verificação antes de aparecer publicamente." + inviteMessage
    }
  };
}

// Alertas em tempo real registrados pelo Pub/Sub. Gestor só vê evento de
// ficha ativa dele; dono vê todos.
async function profileEvents(actor) {
  const events = await listProfileEvents();
  const visible = actor?.type === "manager"
    ? events.filter((event) => event.locationId && isLocationActiveForManager(actor.manager, event.locationId))
    : events;
  return { status: 200, data: { count: visible.length, events: visible.slice(-100).reverse() } };
}

// Configuração de notificação é por conta comercial do Google e só do dono:
// é o tópico do projeto dele que recebe os eventos de todas as fichas.
async function notificationSetting(body, actor, hasAdminKey) {
  if (actor?.type !== "owner" && !hasAdminKey) return { status: 403, data: { message: "Sem acesso." } };
  const accountKey = clean(body.accountKey, 100);
  if (!accountKey) return { status: 400, data: { message: "Selecione a conta Google conectada." } };
  const token = await getGoogleAccessToken(accountKey);
  const response = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
    headers: { Authorization: "Bearer " + token }, cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { status: response.status, data: { message: data.error?.message || "Não foi possível listar as contas comerciais." } };
  const accounts = data.accounts || [];
  if (body.mode === "update") {
    const results = [];
    for (const account of accounts) {
      results.push({ account: account.name, ...(await previewOrUpdateNotificationSetting(token, account.name, body, body.confirm === true)) });
    }
    return { status: 200, data: { results } };
  }
  const results = [];
  for (const account of accounts) {
    results.push({ account: account.name, accountName: account.accountName || "", setting: await getNotificationSetting(token, account.name) });
  }
  return { status: 200, data: { results } };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Método não permitido." });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const key = typeof body.key === "string" ? body.key : "";
  const hasAdminKey = Boolean(process.env.GOOGLE_CONNECT_SECRET && safeEqual(key, process.env.GOOGLE_CONNECT_SECRET));
  const sessionActions = new Set([
    "performance", "search-keywords", "performance-report",
    "proposal-list", "proposal-get", "proposal-save", "proposal-duplicate",
    "proposal-delete", "proposal-link", "proposal-revoke",
    "proposal-templates-get", "proposal-templates-save",
    "proposal-upload-sign", "proposal-google-testimonials", "claim-search",
    "accounts", "categories", "create-location", "invite-link", "create-manager-key",
    "managers-list", "manager-create", "manager-update", "manager-status", "manager-extra-slot",
    "manager-activities", "manager-link-account", "manager-me", "manager-activate", "manager-deactivate",
    "manager-available", "manager-buy-extra", "manager-new-key", "manager-activate-all",
    "location-hours", "location-hours-update", "location-services",
    "location-categories-update", "location-services-update", "location-services-add",
    "location-profile", "location-attributes-update", "location-place-actions",
    "location-fields-update", "location-admins", "location-verification",
    "location-google-updates", "location-content-manage", "location-media-list", "location-posts-list",
    "profile-events", "notification-setting"
  ]);
  const publicActions = new Set(["performance-report-public", "proposal-public"]);
  const actor = hasAdminKey ? { type: "owner" } : await getActor(req);
  if (!publicActions.has(body.action) && !hasAdminKey && !(sessionActions.has(body.action) && (hasValidSession(req) || actor))) {
    const message = String(body.action || "").startsWith("proposal-")
      ? "Entre na Central para acessar as propostas."
      : sessionActions.has(body.action)
        ? "Entre na Central para continuar."
        : "Chave de configuração inválida.";
    return res.status(401).json({ message });
  }
  try {
    let result;
    if (actor?.type === "manager") {
      if (["create-location", "invite-link", "create-manager-key"].includes(body.action)) {
        return res.status(403).json({ message: "Sem acesso." });
      }
      // Ativar/desativar é justamente o passo que muda a ficha de estado:
      // não pode passar pela trava de ficha ativa. A conferência de que a
      // ficha pertence a uma conta do gestor acontece no próprio caso.
      if (!["manager-activate", "manager-deactivate"].includes(body.action) &&
          (body.accountKey || body.locationId || body.locationName)) {
        const refusal = await actorLocationRefusal(actor, { accountKey: body.accountKey, locationName: body.locationName || body.locationId });
        if (refusal) return res.status(403).json({ message: refusal });
      }
    }
    switch (body.action) {
      case "accounts": {
        let accounts = (await listAccounts()).filter((a) => accountBelongsToActor(actor, a));
        if (actor?.type === "manager") {
          // Uma linha por identificação: conexão válida mais recente vence;
          // antiga vencida some quando outra da mesma identificação responde.
          const byLabel = new Map();
          for (const account of accounts) {
            const current = byLabel.get(account.label);
            const stamp = String(account.updatedAt || account.createdAt || "");
            const currentStamp = String(current?.updatedAt || current?.createdAt || "");
            if (!current ||
                (account.status === "connected" && current.status !== "connected") ||
                (account.status === current.status && stamp > currentStamp)) {
              byLabel.set(account.label, account);
            }
          }
          accounts = [...byLabel.values()];
        }
        result = { status: 200, data: { accounts } };
        break;
      }
      case "audit":
        result = await auditLocation(body);
        break;
      case "performance":
        result = await performance(body);
        break;
      case "search-keywords":
        result = await searchKeywords(body);
        break;
      case "performance-report":
        result = await performanceReport(body, actor);
        break;
      case "performance-report-public":
        result = await publicPerformanceReport(body);
        break;
      case "proposal-list":
        result = { status: 200, data: { proposals: await listProposals(actor) } };
        break;
      case "proposal-get":
        result = { status: 200, data: { proposal: await getProposal(body.id, actor) } };
        break;
      case "proposal-save":
        result = { status: 200, data: { proposal: await saveProposal(body, actor) } };
        break;
      case "proposal-duplicate":
        result = { status: 200, data: { proposal: await duplicateProposal(body.id, actor) } };
        break;
      case "proposal-delete":
        result = { status: 200, data: await deleteProposal(body.id, actor) };
        break;
      case "proposal-link": {
        const proposal = await getProposal(body.id, actor);
        result = { status: 200, data: await createProposalLink(proposal, actor) };
        break;
      }
      case "proposal-revoke":
        result = { status: 200, data: { proposal: await revokeProposalLink(body.id, actor) } };
        break;
      case "proposal-templates-get":
        result = {
          status: 200,
          data: {
            templates: await getProposalTemplates(actor),
            // O editor usa isto só para esconder o que é exclusivo do Rafael.
            actor: actor.type === "manager"
              ? { type: "manager", name: actor.manager.name, company: actor.manager.company }
              : { type: "owner" }
          }
        };
        break;
      case "proposal-templates-save":
        result = { status: 200, data: { templates: await saveProposalTemplates(body.templates || {}, actor) } };
        break;
      case "proposal-upload-sign":
        result = { status: 200, data: await signProposalUpload(body, actor) };
        break;
      case "proposal-google-testimonials":
        result = { status: 200, data: await getRsaGoogleTestimonials(actor) };
        break;
      case "proposal-public":
        result = {
          status: 200,
          data: body.code
            ? await getPublicProposalByCode(body.code, { actor })
            : await getPublicProposal(body.token, { actor })
        };
        break;
      case "categories":
        result = await categories(body);
        break;
      case "location-hours":
      case "location-hours-update":
      case "location-services":
      case "location-categories-update":
      case "location-services-update":
      case "location-services-add":
      case "location-profile":
      case "location-attributes-update":
      case "location-place-actions":
      case "location-fields-update":
      case "location-admins":
      case "location-verification":
      case "location-google-updates":
      case "location-content-manage":
      case "location-media-list":
      case "location-posts-list":
        result = await locationProfile(body, actor);
        break;
      case "profile-events":
        result = await profileEvents(actor);
        break;
      case "notification-setting":
        result = await notificationSetting(body, actor, hasAdminKey);
        break;
      case "claim-search":
        result = await searchGoogleLocations(body);
        break;
      case "invite-link": {
        const label = clean(body.label, 80) || "Cliente RSA Digital";
        const invite = signState({ scope: "client-invite", label, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
        result = { status: 200, data: { url: "https://rsa-avaliacoes-google.vercel.app/api/google/connect?invite=" + encodeURIComponent(invite) } };
        break;
      }
      case "create-manager-key": {
        const accounts = await listGoogleOAuthAccounts();
        const wanted = Array.isArray(body.accountKeys) ? body.accountKeys : [];
        const accountKeys = accounts.filter(a => wanted.includes(a.id) || wanted.includes(a.label)).map(a => a.id);
        if (!accountKeys.length) { result = { status: 400, data: { message: "Conta não encontrada." } }; break; }
        const rawKey = await createManagerKey({ label: clean(body.label, 80) || "Gestor", accountKeys, maxLocations: Math.min(Math.max(Number(body.maxLocations) || 7, 1), 200) });
        result = { status: 200, data: { key: rawKey, accountKeys } };
        break;
      }
      case "create-location":
        result = await createLocation(body);
        break;

      case "managers-list": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        result = { status: 200, data: { managers: (await getManagers()).map(publicManager) } };
        break;
      }
      case "manager-create": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const email = clean(body.email, 160).toLowerCase();
        if (!email || managers.some((m) => String(m.email).toLowerCase() === email)) { result = { status: 400, data: { message: "E-mail inválido ou já cadastrado." } }; break; }
        const inviteToken = randomBytes(32).toString("base64url");
        const manager = {
          id: randomBytes(9).toString("hex"), name: clean(body.name, 120), company: clean(body.company, 120),
          email, status: "pending", maxLocations: Math.min(Math.max(Number(body.maxLocations) || 10, 1), 500),
          extraSlots: [], accountKeys: [], accountLabels: [], activeLocationIds: [], monthUsage: {},
          mapUsage: {}, mapMonthlyLimit: Math.min(Math.max(Number(body.mapMonthlyLimit ?? 25) || 0, 0), 10000),
          mapPackagePrice: 14.9, freePartner: body.freePartner === true,
          inviteHash: hashToken(inviteToken), inviteExp: Date.now() + 7 * 24 * 60 * 60 * 1000,
          sessionVersion: 1, createdAt: new Date().toISOString()
        };
        managers.push(manager);
        await saveManagers(managers);
        await logActivity({ managerId: manager.id, action: "manager-created", origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager), inviteUrl: "https://sistema.rsadigitalconsultoria.com.br/?convite=" + inviteToken } };
        break;
      }
      case "manager-update": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === body.managerId);
        if (!manager) { result = { status: 404, data: { message: "Gestor não encontrado." } }; break; }
        if (body.maxLocations != null) manager.maxLocations = Math.min(Math.max(Number(body.maxLocations) || 1, 1), 500);
        if (body.name != null) manager.name = clean(body.name, 120);
        if (body.company != null) manager.company = clean(body.company, 120);
        if (body.mapMonthlyLimit != null) manager.mapMonthlyLimit = Math.min(Math.max(Number(body.mapMonthlyLimit) || 0, 0), 10000);
        if (body.mapPackagePrice != null) manager.mapPackagePrice = Math.min(Math.max(Number(body.mapPackagePrice) || 0, 0), 10000);
        if (body.freePartner != null) manager.freePartner = body.freePartner === true;
        await saveManagers(managers);
        result = { status: 200, data: { manager: publicManager(manager) } };
        break;
      }
      case "manager-status": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === body.managerId);
        if (!manager) { result = { status: 404, data: { message: "Gestor não encontrado." } }; break; }
        const status = ["active", "suspended", "closed"].includes(body.status) ? body.status : null;
        if (!status) { result = { status: 400, data: { message: "Estado inválido." } }; break; }
        manager.status = status;
        manager.sessionVersion = (manager.sessionVersion || 1) + 1;
        await saveManagers(managers);
        await setManagerKeysActive(manager.id, status === "active");
        await logActivity({ managerId: manager.id, action: "manager-" + status, origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager) } };
        break;
      }
      case "manager-extra-slot": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === body.managerId);
        if (!manager) { result = { status: 404, data: { message: "Gestor não encontrado." } }; break; }
        manager.extraSlots = manager.extraSlots || [];
        manager.extraSlots.push({ id: randomBytes(6).toString("hex"), month: clean(body.month, 7) || monthKey(), qty: Math.min(Math.max(Number(body.qty) || 1, 1), 100), recurring: body.recurring === true, paid: body.paid !== false, note: clean(body.note, 200), createdAt: new Date().toISOString() });
        await saveManagers(managers);
        await logActivity({ managerId: manager.id, action: "extra-slot-added", origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager) } };
        break;
      }
      case "manager-link-account": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === body.managerId);
        if (!manager) { result = { status: 404, data: { message: "Gestor não encontrado." } }; break; }
        const accounts = await listGoogleOAuthAccounts();
        const wanted = Array.isArray(body.accountKeys) ? body.accountKeys : [body.accountKey];
        const found = accounts.filter((a) => wanted.includes(a.id) || wanted.includes(a.label));
        if (!found.length) { result = { status: 400, data: { message: "Conta não encontrada." } }; break; }
        manager.accountKeys = [...new Set([...(manager.accountKeys || []), ...found.map((a) => a.id)])];
        manager.accountLabels = [...new Set([...(manager.accountLabels || []), ...found.map((a) => a.label)])];
        await saveManagers(managers);
        await logActivity({ managerId: manager.id, action: "account-linked", origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager) } };
        break;
      }
      case "manager-activities": {
        if (actor?.type !== "owner" && !hasAdminKey) { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        result = { status: 200, data: { activities: (await getActivities(body.managerId || null)).slice(-200).reverse() } };
        break;
      }
      case "manager-me": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        result = { status: 200, data: { manager: publicManager(actor.manager) } };
        break;
      }
      case "manager-available": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const { locations, perAccount } = await listLocationsAcrossAccounts(false, {
          accountScope: actorAccountScope(actor)
        });
        const active = new Set((actor.manager.activeLocationIds || []).map(locationIdOf).filter(Boolean));
        const available = locations.map((location) => ({
          locationId: locationIdOf(location.name), name: location.name, title: location.title,
          address: location.address || null, accountKey: location.accountKey,
          accountLabel: location.accountLabel, active: active.has(locationIdOf(location.name))
        }));
        for (const { account, error } of perAccount) {
          if (error) available.push({ accountKey: account.id, accountLabel: account.label, error: "Conta precisa reconectar." });
        }
        result = { status: 200, data: { available, quota: managerQuota(actor.manager), mapQuota: managerMapQuota(actor.manager), billing: managerBilling(actor.manager) } };
        break;
      }
      case "manager-activate":
      case "manager-deactivate": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === actor.manager.id);
        const locationId = locationIdOf(body.locationId || body.locationName || "");
        if (!locationId) { result = { status: 400, data: { message: "Ficha inválida." } }; break; }
        if (body.action === "manager-activate") {
          // so ativa ficha que a conexao valida dele enxerga
          const { locations } = await listLocationsAcrossAccounts(false, {
            accountScope: actorAccountScope(actor)
          });
          const seen = locations.some((l) => locationIdOf(l.name) === locationId);
          if (!seen) { result = { status: 404, data: { message: "Ficha não encontrada ou sem acesso." } }; break; }
          const outcome = activateLocation(manager, locationId);
          if (!outcome.ok) { result = { status: 409, data: { message: outcome.message, quota: managerQuota(manager) } }; break; }
          await saveManagers(managers);
          await logActivity({ managerId: manager.id, action: "location-activated", locationId, origin: "central" });
        } else {
          const outcome = deactivateLocation(manager, locationId);
          await saveManagers(managers);
          await logActivity({ managerId: manager.id, action: "location-deactivated", locationId, refunded: outcome.refunded, origin: "central" });
        }
        result = { status: 200, data: { manager: publicManager(manager) } };
        break;
      }
      case "manager-activate-all": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === actor.manager.id);
        const { locations } = await listLocationsAcrossAccounts(false, {
          accountScope: actorAccountScope(actor)
        });
        let activated = 0, skipped = 0;
        const seen = new Set();
        for (const location of locations) {
          const locationId = locationIdOf(location.name);
          if (!locationId || seen.has(locationId)) continue;
          seen.add(locationId);
          const outcome = activateLocation(manager, locationId);
          if (outcome.ok && !outcome.already) activated++;
          else if (!outcome.ok) skipped++;
        }
        await saveManagers(managers);
        await logActivity({ managerId: manager.id, action: "locations-activated-all", activated, skipped, origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager), activated, skipped,
          message: activated + " ficha(s) ativada(s)." + (skipped ? " " + skipped + " ficou(aram) de fora pelo limite do plano neste mês." : "") + " Atualize a Central para elas aparecerem em Negócios, Avaliações e Fotos." } };
        break;
      }
      case "manager-buy-extra": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const managers = await getManagers();
        const manager = managers.find((m) => m.id === actor.manager.id);
        const qty = Math.min(Math.max(Number(body.qty) || 1, 1), 20);
        manager.extraSlots = manager.extraSlots || [];
        manager.extraSlots.push({ id: randomBytes(6).toString("hex"), month: monthKey(), qty, recurring: false, paid: false, note: "Vaga adicional solicitada pelo gestor, aguardando cobrança.", createdAt: new Date().toISOString() });
        await saveManagers(managers);
        await logActivity({ managerId: manager.id, action: "extra-slot-bought", qty, origin: "central" });
        result = { status: 200, data: { manager: publicManager(manager), message: "Vaga adicional liberada para este mês e registrada para cobrança." } };
        break;
      }
      case "manager-new-key": {
        if (actor?.type !== "manager") { result = { status: 403, data: { message: "Sem acesso." } }; break; }
        const rawKey = await createManagerKey({ label: actor.manager.company || actor.manager.name || "Gestor", accountKeys: actor.manager.accountKeys || [], accountLabels: actor.manager.accountLabels || [], maxLocations: actor.manager.maxLocations, managerId: actor.manager.id });
        await logActivity({ managerId: actor.manager.id, action: "mcp-key-created", origin: "central" });
        result = { status: 200, data: { key: rawKey } };
        break;
      }
      default:
        return res.status(400).json({ message: "Ação administrativa inválida." });
    }
    return res.status(result.status).json(result.data);
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.message || "Erro ao executar a operação administrativa." });
  }
}
