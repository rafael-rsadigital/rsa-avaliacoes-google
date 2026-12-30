import { randomBytes, randomUUID } from "node:crypto";
import {
  listGoogleReviews,
  listLocationsAcrossAccounts,
  signState,
  verifyState
} from "./google.js";

const DATA_BUCKET = "propostas-rsa-dados";
const MEDIA_BUCKET = "propostas-rsa-midia";
const TEMPLATES_PATH = "modelos/padrao.json";
const PROPOSAL_STATUSES = new Set(["draft", "sent", "viewed", "accepted", "archived"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm"]);

function supabaseBase() {
  return String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
}

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function storageRequest(path, options = {}) {
  if (!supabaseBase() || !serviceKey()) {
    throw httpError(500, "Armazenamento das propostas não configurado no servidor.");
  }
  const response = await fetch(supabaseBase() + "/storage/v1/" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + serviceKey(),
      apikey: serviceKey(),
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    cache: "no-store"
  });
  const text = await response.text();
  let data = {};
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text }; }
  }
  if (!response.ok) {
    const error = httpError(response.status, data.message || data.error || "Erro no armazenamento das propostas (" + response.status + ").");
    error.storageData = data;
    throw error;
  }
  return data;
}

let bucketsReady = null;
async function ensureBucket(id, config) {
  try {
    await storageRequest("bucket/" + id, { method: "GET" });
    // Garante limites e visibilidade mesmo se o bucket tiver sido criado
    // numa tentativa anterior incompleta.
    await storageRequest("bucket/" + id, {
      method: "PUT",
      body: JSON.stringify(config)
    }).catch(() => {});
  } catch (error) {
    if (error.status !== 400 && error.status !== 404) throw error;
    await storageRequest("bucket", {
      method: "POST",
      body: JSON.stringify({ id, name: id, ...config })
    });
  }
}

export async function ensureProposalBuckets() {
  if (!bucketsReady) {
    bucketsReady = (async () => {
      await ensureBucket(DATA_BUCKET, {
        public: false,
        file_size_limit: 2097152,
        allowed_mime_types: ["application/json"]
      });
      await ensureBucket(MEDIA_BUCKET, {
        public: true,
        file_size_limit: 52428800,
        allowed_mime_types: [
          "image/jpeg", "image/png", "image/webp",
          "video/mp4", "video/quicktime", "video/webm"
        ]
      });
    })().catch(error => {
      bucketsReady = null;
      throw error;
    });
  }
  return bucketsReady;
}

function encodePath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function readJson(path) {
  try {
    return await storageRequest("object/" + DATA_BUCKET + "/" + encodePath(path), { method: "GET" });
  } catch (error) {
    if (error.status === 400 || error.status === 404) return null;
    throw error;
  }
}

async function writeJson(path, value) {
  await ensureProposalBuckets();
  return storageRequest("object/" + DATA_BUCKET + "/" + encodePath(path), {
    method: "POST",
    headers: { "x-upsert": "true" },
    body: JSON.stringify(value)
  });
}

async function deleteJson(path) {
  await ensureProposalBuckets();
  return storageRequest("object/" + DATA_BUCKET, {
    method: "DELETE",
    body: JSON.stringify({ prefixes: [path] })
  });
}

export function cleanProposalText(value, max = 500) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

function cleanUrl(value) {
  const text = cleanProposalText(value, 2000);
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function cleanNumber(value, min, max, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function cleanInteger(value, min, max, fallback = 0) {
  return Math.round(cleanNumber(value, min, max, fallback));
}

function cleanDate(value) {
  const text = cleanProposalText(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const date = new Date(text + "T12:00:00Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? "" : text;
}

function asArray(value, max) {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

function sanitizeCompetitor(item = {}) {
  return {
    name: cleanProposalText(item.name, 160),
    rating: cleanNumber(item.rating, 0, 5, 0),
    reviewCount: cleanInteger(item.reviewCount, 0, 1000000, 0),
    note: cleanProposalText(item.note, 1200),
    hasPhotos: item.hasPhotos === undefined ? undefined : Boolean(item.hasPhotos),
    photoCount: cleanInteger(item.photoCount, 0, 1000000, 0),
    hasWhatsapp: item.hasWhatsapp === undefined ? undefined : Boolean(item.hasWhatsapp),
    hasWebsite: item.hasWebsite === undefined ? undefined : Boolean(item.hasWebsite),
    imageUrl: cleanUrl(item.imageUrl)
  };
}

function sanitizeTestimonial(item = {}) {
  return {
    name: cleanProposalText(item.name, 160),
    rating: cleanInteger(item.rating, 1, 5, 5),
    text: cleanProposalText(item.text, 3000),
    date: cleanProposalText(item.date, 40),
    photoUrl: cleanUrl(item.photoUrl)
  };
}

function sanitizeVideo(item = {}) {
  return {
    id: /^[A-Za-z0-9_-]{1,80}$/.test(item.id || "") ? item.id : randomUUID(),
    name: cleanProposalText(item.name, 160),
    caption: cleanProposalText(item.caption, 600),
    url: cleanUrl(item.url),
    posterUrl: cleanUrl(item.posterUrl)
  };
}

function sanitizePlan(item = {}) {
  return {
    name: cleanProposalText(item.name, 180),
    price: cleanProposalText(item.price, 80),
    period: cleanProposalText(item.period, 80),
    description: cleanProposalText(item.description, 1200),
    featuresText: cleanProposalText(item.featuresText, 3000),
    recommended: Boolean(item.recommended)
  };
}

function sanitizeFaq(item = {}) {
  return {
    question: cleanProposalText(item.question, 300),
    answer: cleanProposalText(item.answer, 2000)
  };
}

export function defaultTemplates() {
  return {
    linkDays: 30,
    whatsapp: "5512988052097",
    insightTitle: "O que eu vi no seu perfil do Google",
    insightText: "Analisei como a sua empresa aparece para quem procura pelo seu serviço no Google. Abaixo estão os pontos que mais podem virar oportunidade de contato, orçamento e venda.",
    opportunitiesText: "Fortalecer as informações que ajudam o cliente a decidir com confiança\nDestacar serviços, diferenciais e provas reais do trabalho\nTransformar buscas locais em ligações, rotas e conversas no WhatsApp",
    websiteTitle: "Por que um site muda o jogo",
    websiteText: "O Perfil da Empresa capta quem já está procurando no Google e precisa decidir rápido. O site complementa esse trabalho: é um espaço próprio da sua empresa, com páginas para cada serviço e cidade atendida, conteúdo que ajuda a aparecer em novas buscas e uma apresentação mais completa para quem vem do Instagram, de indicação ou de anúncio.\n\nNa prática, a ficha no Google ajuda você a ser encontrado. O site ajuda você a ser escolhido, porque mostra especialidade, experiência, depoimentos e caminhos claros para pedir orçamento. Juntos, eles reduzem a dependência de um único canal e diferenciam a sua empresa de concorrentes que têm apenas uma ficha incompleta ou apenas rede social.",
    aboutTitle: "Prazer, eu sou Rafael Assis",
    aboutText: "Sou formado em Administração de Empresas e atuei por nove anos no segmento bancário, no atendimento direto a pequenas e médias empresas. Nesse período, acompanhei de perto a história e os desafios de muitos negócios.\n\nSou casado com uma empreendedora do segmento de estética, por isso continuo vivenciando esses desafios no dia a dia. Na RSA Digital Consultoria, uno essa experiência ao trabalho digital para ajudar empresas a serem encontradas e escolhidas nas buscas do Google e nas respostas de ferramentas de Inteligência Artificial.",
    aboutPhotoUrl: "",
    plans: [
      {
        name: "Gestão do Perfil da Empresa no Google",
        price: "",
        period: "por mês",
        description: "Para a sua empresa aparecer melhor nas buscas locais e transformar visualizações em contatos.",
        featuresText: "Otimização completa da ficha no Google\nServiços, descrição, horários e informações comerciais\nPostagens e fotos com estratégia local\nAcompanhamento e respostas às avaliações\nRelatório de desempenho",
        recommended: false
      },
      {
        name: "Site profissional",
        price: "",
        period: "implantação",
        description: "Um site rápido e profissional para apresentar serviços, diferenciais e facilitar o pedido de orçamento.",
        featuresText: "Páginas dos principais serviços\nEstrutura pensada para buscas locais\nBotões de WhatsApp e chamada para orçamento\nDepoimentos, fotos reais e áreas atendidas\nConfiguração inicial de SEO",
        recommended: false
      },
      {
        name: "Google + Site",
        price: "",
        period: "condição completa",
        description: "A combinação recomendada para ser encontrado no Google e convencer o cliente no site.",
        featuresText: "Gestão do Perfil da Empresa no Google\nSite profissional integrado à ficha\nEstratégia local para serviços e cidades atendidas\nConteúdo, fotos e avaliações trabalhando juntos\nAcompanhamento e relatório de desempenho",
        recommended: true
      }
    ],
    paymentText: "As condições são combinadas na contratação, de acordo com o plano escolhido e o escopo aprovado. Antes de começar, você recebe o valor, o prazo e o que está incluído, sem surpresa.",
    paymentOptionsText: "Pix\nCartão de crédito\nCondições de entrada e saldo conforme o plano",
    faq: [
      {
        question: "Em quanto tempo começamos a ver movimento?",
        answer: "A organização da ficha e do site começa logo após a aprovação e o envio das informações básicas. Os resultados de busca e contato evoluem com a consistência das otimizações, das avaliações e do conteúdo. Eu acompanho os indicadores e mostro a evolução nos relatórios."
      },
      {
        question: "O que você precisa da minha empresa para começar?",
        answer: "Acesso à ficha do Google, informações dos serviços, fotos reais, horários, área de atendimento e os principais diferenciais. Eu organizo o restante e peço apenas o que realmente depende de você."
      },
      {
        question: "A ficha e o site ficam no meu nome?",
        answer: "Sim. A proposta é construir ativos da sua empresa. Os acessos principais devem ficar com você, e eu trabalho como gestor autorizado durante o período contratado."
      },
      {
        question: "Preciso postar no Instagram para isso funcionar?",
        answer: "Não necessariamente. O foco aqui é a busca no Google e o site. Se você já produz conteúdo no Instagram, podemos aproveitar os temas e materiais para fortalecer também a presença no Google."
      },
      {
        question: "Como damos o próximo passo?",
        answer: "Você escolhe o plano, confirmamos escopo, valor e prazo, e eu envio as orientações de acesso e materiais. Depois disso, começo a implantação e acompanho você em cada etapa."
      }
    ],
    closingTitle: "Vamos colocar a sua empresa para ser encontrada e escolhida?",
    closingText: "Se fizer sentido para você, me chame no WhatsApp e diga qual plano quer seguir. Eu confirmo os próximos passos e já organizamos o início.",
    testimonials: [],
    testimonialSummary: { rating: 0, total: 0 },
    videoLibrary: []
  };
}

export function sanitizeTemplates(input = {}) {
  const defaults = defaultTemplates();
  const source = input && typeof input === "object" ? input : {};
  return {
    linkDays: cleanInteger(source.linkDays, 1, 365, defaults.linkDays),
    whatsapp: cleanProposalText(source.whatsapp, 20).replace(/\D/g, "").slice(0, 15) || defaults.whatsapp,
    insightTitle: cleanProposalText(source.insightTitle, 180) || defaults.insightTitle,
    insightText: source.insightText === undefined ? defaults.insightText : cleanProposalText(source.insightText, 5000),
    opportunitiesText: source.opportunitiesText === undefined ? defaults.opportunitiesText : cleanProposalText(source.opportunitiesText, 5000),
    websiteTitle: cleanProposalText(source.websiteTitle, 180) || defaults.websiteTitle,
    websiteText: source.websiteText === undefined ? defaults.websiteText : cleanProposalText(source.websiteText, 8000),
    aboutTitle: cleanProposalText(source.aboutTitle, 180) || defaults.aboutTitle,
    aboutText: source.aboutText === undefined ? defaults.aboutText : cleanProposalText(source.aboutText, 5000),
    aboutPhotoUrl: cleanUrl(source.aboutPhotoUrl),
    plans: (source.plans === undefined ? defaults.plans : asArray(source.plans, 8).map(sanitizePlan).filter(plan => plan.name)),
    paymentText: source.paymentText === undefined ? defaults.paymentText : cleanProposalText(source.paymentText, 3000),
    paymentOptionsText: source.paymentOptionsText === undefined ? defaults.paymentOptionsText : cleanProposalText(source.paymentOptionsText, 2000),
    faq: (source.faq === undefined ? defaults.faq : asArray(source.faq, 20).map(sanitizeFaq).filter(item => item.question && item.answer)),
    closingTitle: cleanProposalText(source.closingTitle, 220) || defaults.closingTitle,
    closingText: source.closingText === undefined ? defaults.closingText : cleanProposalText(source.closingText, 3000),
    testimonials: asArray(source.testimonials, 30).map(sanitizeTestimonial).filter(item => item.name && item.text),
    testimonialSummary: {
      rating: cleanNumber(source.testimonialSummary?.rating, 0, 5, 0),
      total: cleanInteger(source.testimonialSummary?.total, 0, 1000000, 0)
    },
    videoLibrary: asArray(source.videoLibrary, 50).map(sanitizeVideo).filter(item => item.url)
  };
}


function sanitizeAnalysisReport(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.items)) return null;
  const rival = (item) => ({
    name: cleanProposalText(item?.name, 160),
    rating: item?.rating === null || item?.rating === undefined ? null : cleanNumber(item.rating, 0, 5, 0),
    reviews: cleanInteger(item?.reviews, 0, 1000000, 0),
    isTarget: Boolean(item?.isTarget)
  });
  return {
    score: cleanInteger(input.score, 0, 100, 0),
    band: cleanProposalText(input.band, 40),
    facts: {
      rating: input.facts?.rating ? cleanNumber(input.facts.rating, 0, 5, 0) : null,
      reviews: cleanInteger(input.facts?.reviews, 0, 1000000, 0)
    },
    items: asArray(input.items, 30).map(item => ({
      pillar: cleanProposalText(item?.pillar, 60),
      label: cleanProposalText(item?.label, 120),
      points: cleanInteger(item?.points, 0, 100, 0),
      max: cleanInteger(item?.max, 1, 100, 1),
      detail: cleanProposalText(item?.detail, 300),
      fix: cleanProposalText(item?.fix, 300)
    })).filter(item => item.label),
    competitorReviews: input.competitorReviews ? {
      keyword: cleanProposalText(input.competitorReviews.keyword, 120),
      average: cleanInteger(input.competitorReviews.average, 0, 1000000, 0),
      position: cleanInteger(input.competitorReviews.position, 0, 1000, 0),
      total: cleanInteger(input.competitorReviews.total, 0, 1000, 0),
      top3: asArray(input.competitorReviews.top3, 15).map(rival).filter(item => item.name)
    } : null
  };
}

export function sanitizeProposalContent(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  const { videoLibrary, ...templates } = sanitizeTemplates(source);
  return {
    companyName: cleanProposalText(source.companyName, 180),
    segment: cleanProposalText(source.segment, 160),
    city: cleanProposalText(source.city, 160),
    contactName: cleanProposalText(source.contactName, 160),
    coverImageUrl: cleanUrl(source.coverImageUrl),
    validUntil: cleanDate(source.validUntil),
    competitors: asArray(source.competitors, 12).map(sanitizeCompetitor)
      .filter(item => item.name || item.note || item.imageUrl),
    videos: asArray(source.videos, 20).map(sanitizeVideo).filter(item => item.url),
    analysisReport: sanitizeAnalysisReport(source.analysisReport),
    ...templates
  };
}

function cleanRecord(record) {
  if (!record || typeof record !== "object") return null;
  const id = cleanProposalText(record.id, 80);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return {
    id,
    status: PROPOSAL_STATUSES.has(record.status) ? record.status : "draft",
    views: cleanInteger(record.views, 0, 1000000000, 0),
    lastViewedAt: cleanProposalText(record.lastViewedAt, 40) || null,
    createdAt: cleanProposalText(record.createdAt, 40) || new Date().toISOString(),
    updatedAt: cleanProposalText(record.updatedAt, 40) || new Date().toISOString(),
    linkVersion: cleanInteger(record.linkVersion, 1, 1000000, 1),
    shortCode: /^[A-Za-z0-9]{8}$/.test(record.shortCode || "") ? record.shortCode : "",
    linkExpiresAt: cleanProposalText(record.linkExpiresAt, 40) || null,
    content: sanitizeProposalContent(record.content || {})
  };
}

function proposalPath(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id || "")) throw httpError(400, "Proposta inválida.");
  return "propostas/" + id + ".json";
}

export async function getProposalTemplates() {
  const stored = await readJson(TEMPLATES_PATH);
  return sanitizeTemplates(stored || defaultTemplates());
}

export async function saveProposalTemplates(input) {
  const templates = sanitizeTemplates(input);
  await writeJson(TEMPLATES_PATH, templates);
  return templates;
}

export async function listProposals() {
  const entries = await storageRequest("object/list/" + DATA_BUCKET, {
    method: "POST",
    body: JSON.stringify({
      prefix: "propostas",
      limit: 1000,
      sortBy: { column: "updated_at", order: "desc" }
    })
  });
  const files = (entries || []).filter(entry => entry.id && String(entry.name).endsWith(".json"));
  const records = await Promise.all(files.map(async entry => {
    const id = String(entry.name).replace(/\.json$/, "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return cleanRecord(await readJson("propostas/" + entry.name));
  }));
  return records.filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function getProposal(id) {
  const record = cleanRecord(await readJson(proposalPath(id)));
  if (!record) throw httpError(404, "Proposta não encontrada.");
  return record;
}

export async function saveProposal(body = {}) {
  const content = sanitizeProposalContent(body.content || {});
  if (!content.companyName) throw httpError(400, "Informe o nome da empresa da proposta.");
  const now = new Date().toISOString();
  let record;
  if (body.id) {
    record = await getProposal(body.id);
    record.content = content;
    record.updatedAt = now;
    if (PROPOSAL_STATUSES.has(body.status)) record.status = body.status;
  } else {
    record = {
      id: randomUUID(),
      status: PROPOSAL_STATUSES.has(body.status) ? body.status : "draft",
      views: 0,
      lastViewedAt: null,
      createdAt: now,
      updatedAt: now,
      linkVersion: 1,
      shortCode: "",
      linkExpiresAt: null,
      content
    };
  }
  await writeJson(proposalPath(record.id), record);
  return record;
}

export async function duplicateProposal(id) {
  const original = await getProposal(id);
  const now = new Date().toISOString();
  const copy = {
    ...original,
    id: randomUUID(),
    status: "draft",
    views: 0,
    lastViewedAt: null,
    createdAt: now,
    updatedAt: now,
    linkVersion: 1,
    shortCode: "",
    linkExpiresAt: null,
    content: {
      ...original.content,
      companyName: cleanProposalText(original.content.companyName + " (cópia)", 180)
    }
  };
  await writeJson(proposalPath(copy.id), copy);
  return copy;
}

export async function deleteProposal(id) {
  await getProposal(id);
  await deleteJson(proposalPath(id));
  return { deleted: true, id };
}

export async function revokeProposalLink(id) {
  const record = await getProposal(id);
  record.linkVersion += 1;
  record.shortCode = "";
  record.linkExpiresAt = null;
  record.updatedAt = new Date().toISOString();
  await writeJson(proposalPath(record.id), record);
  return record;
}

function generateShortCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

export async function createProposalLink(record) {
  const days = cleanInteger(record.content?.linkDays, 1, 365, 30);
  const exp = Date.now() + days * 24 * 60 * 60 * 1000;
  if (!record.shortCode) {
    const existing = new Set((await listProposals()).map(item => item.shortCode).filter(Boolean));
    do { record.shortCode = generateShortCode(); } while (existing.has(record.shortCode));
  }
  record.linkExpiresAt = new Date(exp).toISOString();
  record.updatedAt = new Date().toISOString();
  await writeJson(proposalPath(record.id), record);
  return {
    sharePath: "/p/" + record.shortCode,
    shortCode: record.shortCode,
    shareExpiresAt: record.linkExpiresAt,
    shareValidDays: days
  };
}

async function publicProposalResult(record, exp, countView) {
  if (countView) {
    record.views += 1;
    record.lastViewedAt = new Date().toISOString();
    if (record.status === "draft" || record.status === "sent") record.status = "viewed";
    await writeJson(proposalPath(record.id), record).catch(() => {});
  }
  return {
    proposal: {
      id: record.id,
      status: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      content: record.content
    },
    shareExpiresAt: exp ? new Date(exp).toISOString() : null
  };
}

export async function getPublicProposalByCode(code, { countView = true } = {}) {
  const cleanCode = cleanProposalText(code, 16);
  if (!/^[A-Za-z0-9]{8}$/.test(cleanCode)) {
    throw httpError(401, "Este link de proposta é inválido ou expirou.");
  }
  let record = null;
  const indexed = await readJson("propostas-codigos/" + cleanCode + ".json").catch(() => null);
  if (indexed?.id) record = await getProposal(indexed.id).catch(() => null);
  if (!record || record.shortCode !== cleanCode) {
    record = (await listProposals()).find(item => item.shortCode === cleanCode);
    if (record) writeJson("propostas-codigos/" + cleanCode + ".json", { id: record.id }).catch(() => {});
  }
  if (!record) {
    throw httpError(401, "Este link de proposta é inválido ou foi revogado. Peça um novo link à RSA Digital.");
  }
  const exp = record.linkExpiresAt ? Date.parse(record.linkExpiresAt) : NaN;
  if (!Number.isFinite(exp) || exp <= Date.now()) {
    throw httpError(401, "Este link de proposta expirou. Peça um novo link à RSA Digital.");
  }
  return publicProposalResult(record, exp, countView);
}

export async function getPublicProposal(token, { countView = true } = {}) {
  let payload;
  try {
    payload = verifyState(token);
  } catch {
    throw httpError(401, "Este link de proposta é inválido ou expirou.");
  }
  if (payload.scope !== "proposal" || !payload.proposalId) {
    throw httpError(401, "Este link de proposta é inválido ou expirou.");
  }
  const record = await getProposal(payload.proposalId).catch(error => {
    if (error.status === 404) throw httpError(401, "Este link de proposta é inválido ou foi revogado.");
    throw error;
  });
  if (Number(payload.linkVersion) !== record.linkVersion) {
    throw httpError(401, "Este link de proposta foi revogado. Peça um novo link à RSA Digital.");
  }
  return publicProposalResult(record, payload.exp, countView);
}

function slugify(value, fallback) {
  const slug = String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || fallback;
}

export async function signProposalUpload(body = {}) {
  const kind = ["cover", "competitor", "about", "video"].includes(body.kind) ? body.kind : "";
  const extension = cleanProposalText(body.extension, 10).toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!kind || !extension) throw httpError(400, "Tipo de arquivo inválido.");
  if (kind === "video" && !VIDEO_EXTENSIONS.has(extension)) {
    throw httpError(400, "Envie o depoimento em MP4, MOV ou WebM.");
  }
  if (kind !== "video" && !IMAGE_EXTENSIONS.has(extension)) {
    throw httpError(400, "Envie uma imagem JPG, PNG ou WebP.");
  }
  const owner = /^[0-9a-f-]{36}$/i.test(body.proposalId || "") ? body.proposalId : "biblioteca";
  const fileName = slugify(body.fileName, kind) + "-" + Date.now() + "-" + randomUUID().slice(0, 8) + "." + extension;
  const path = "propostas/" + owner + "/" + kind + "/" + fileName;
  await ensureProposalBuckets();
  const data = await storageRequest(
    "object/upload/sign/" + MEDIA_BUCKET + "/" + encodePath(path),
    { method: "POST", body: "{}" }
  );
  return {
    uploadUrl: supabaseBase() + "/storage/v1" + data.url,
    publicUrl: supabaseBase() + "/storage/v1/object/public/" + MEDIA_BUCKET + "/" + encodePath(path),
    path
  };
}

export function cleanGoogleReviewText(value) {
  return cleanProposalText(value, 3000)
    .replace(/\s*\(Translated by Google\)[\s\S]*$/i, "")
    .replace(/\s*\(Traduzido pelo Google\)[\s\S]*$/i, "")
    .trim();
}

const STAR_VALUES = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export async function getRsaGoogleTestimonials() {
  const { locations } = await listLocationsAcrossAccounts();
  const normalize = value => String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const location = locations.find(item => normalize(item.title).includes("rsa digital"))
    || locations.find(item => normalize(item.title).includes("rafael"));
  if (!location) {
    throw httpError(404, "Não encontrei a ficha Rafael - RSA Digital entre as contas conectadas.");
  }
  const reviews = await listGoogleReviews(location.accessToken, location, false);
  const ratings = reviews.map(review => STAR_VALUES[review.starRating] || 0).filter(Boolean);
  const average = ratings.length
    ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 10) / 10
    : 0;
  return {
    businessName: location.title,
    summary: { rating: average, total: reviews.length },
    testimonials: reviews
      .map(review => ({
        name: cleanProposalText(review.reviewer, 160),
        rating: STAR_VALUES[review.starRating] || 5,
        text: cleanGoogleReviewText(review.comment),
        date: cleanProposalText(review.createTime, 40),
        photoUrl: cleanUrl(review.reviewerPhotoUrl)
      }))
      .filter(item => item.name && item.text)
  };
}
