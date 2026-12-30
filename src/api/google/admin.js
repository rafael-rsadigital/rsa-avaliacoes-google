import { randomUUID } from "node:crypto";
import { createManagerKey } from "../../lib/managerKeys.js";
import {
  listGoogleOAuthAccounts,
  getGoogleAccessToken,
  listGoogleLocations,
  safeEqual,
  hasValidSession,
  signState,
  verifyState
} from "../../lib/google.js";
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
async function performanceReport(body) {
  const input = reportInput(body);
  const report = await buildPerformanceReport(input);
  const exp = Date.now() + REPORT_LINK_DAYS * 24 * 60 * 60 * 1000;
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
    exp
  });
  return {
    status: 200,
    data: {
      report,
      sharePath: "/relatorio.html?token=" + encodeURIComponent(token),
      shareExpiresAt: new Date(exp).toISOString(),
      shareValidDays: REPORT_LINK_DAYS
    }
  };
}
async function publicPerformanceReport(body) {
  let payload;
  try {
    payload = verifyState(body.token);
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
  const url = new URL(BUSINESS_INFO_API + "/categories");
  url.searchParams.set("regionCode", "BR");
  url.searchParams.set("languageCode", "pt-BR");
  url.searchParams.set("filter", "displayName=" + query);
  url.searchParams.set("pageSize", "50");
  url.searchParams.set("view", "BASIC");
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { status: response.status, data: { message: data.error?.message || "Não foi possível consultar as categorias do Google." } };
  return {
    status: 200,
    data: {
      categories: (data.categories || []).map(item => ({
        name: item.name || (item.categoryId ? "categories/" + item.categoryId : ""),
        displayName: item.displayName || item.name || item.categoryId || ""
      })).filter(item => item.name)
    }
  };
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
    "accounts", "categories", "create-location", "invite-link", "create-manager-key"
  ]);
  const publicActions = new Set(["performance-report-public", "proposal-public"]);
  if (!publicActions.has(body.action) && !hasAdminKey && !(sessionActions.has(body.action) && hasValidSession(req))) {
    const message = String(body.action || "").startsWith("proposal-")
      ? "Entre na Central para acessar as propostas."
      : sessionActions.has(body.action)
        ? "Entre na Central para continuar."
        : "Chave de configuração inválida.";
    return res.status(401).json({ message });
  }
  try {
    let result;
    switch (body.action) {
      case "accounts":
        result = { status: 200, data: { accounts: await listAccounts() } };
        break;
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
        result = await performanceReport(body);
        break;
      case "performance-report-public":
        result = await publicPerformanceReport(body);
        break;
      case "proposal-list":
        result = { status: 200, data: { proposals: await listProposals() } };
        break;
      case "proposal-get":
        result = { status: 200, data: { proposal: await getProposal(body.id) } };
        break;
      case "proposal-save":
        result = { status: 200, data: { proposal: await saveProposal(body) } };
        break;
      case "proposal-duplicate":
        result = { status: 200, data: { proposal: await duplicateProposal(body.id) } };
        break;
      case "proposal-delete":
        result = { status: 200, data: await deleteProposal(body.id) };
        break;
      case "proposal-link": {
        const proposal = await getProposal(body.id);
        result = { status: 200, data: await createProposalLink(proposal) };
        break;
      }
      case "proposal-revoke":
        result = { status: 200, data: { proposal: await revokeProposalLink(body.id) } };
        break;
      case "proposal-templates-get":
        result = { status: 200, data: { templates: await getProposalTemplates() } };
        break;
      case "proposal-templates-save":
        result = { status: 200, data: { templates: await saveProposalTemplates(body.templates || {}) } };
        break;
      case "proposal-upload-sign":
        result = { status: 200, data: await signProposalUpload(body) };
        break;
      case "proposal-google-testimonials":
        result = { status: 200, data: await getRsaGoogleTestimonials() };
        break;
      case "proposal-public":
        result = {
          status: 200,
          data: body.code
            ? await getPublicProposalByCode(body.code, { countView: !hasValidSession(req) })
            : await getPublicProposal(body.token, { countView: !hasValidSession(req) })
        };
        break;
      case "categories":
        result = await categories(body);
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
      default:
        return res.status(400).json({ message: "Ação administrativa inválida." });
    }
    return res.status(result.status).json(result.data);
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.message || "Erro ao executar a operação administrativa." });
  }
}
