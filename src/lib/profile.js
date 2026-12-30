// Perfil da Empresa além do básico: atributos, botões de ação, campos do
// cadastro, administradores, verificação, edições do Google, apagar/editar
// conteúdo e eventos em tempo real (Pub/Sub).
//
// Regra da casa: toda gravação passa por prévia. Sem confirm:true nada é
// gravado, só retorna o antes/depois. A trava de ator (dono/gestor/cliente)
// fica em quem chama (MCP e Central), antes de chegar aqui.

const GOOGLE_API = "https://mybusiness.googleapis.com/v4";
const BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
const ACCOUNT_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const PLACE_ACTIONS_API = "https://mybusinessplaceactions.googleapis.com/v1";
const VERIFICATIONS_API = "https://mybusinessverifications.googleapis.com/v1";
const NOTIFICATIONS_API = "https://mybusinessnotifications.googleapis.com/v1";

function locationIdFromName(locationName) {
  const match = String(locationName || "").match(/(locations\/[^/]+)$/);
  if (!match) throw new Error("Ficha Google inválida.");
  return match[1];
}

async function googleRequest(url, token, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {})
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    let message = data.error?.message || data.message || ("Erro na API Google (" + response.status + ").");
    const disabled = /has not been used|is disabled|SERVICE_DISABLED/i.test(message) ? /apis\/api\/([a-z]+\.googleapis\.com)/i.exec(message) : null;
    if (disabled) {
      const names = {
        "mybusinessplaceactions.googleapis.com": "Botões de ação (Place Actions)",
        "mybusinessverifications.googleapis.com": "Verificação (Verifications)",
        "mybusinessnotifications.googleapis.com": "Alertas em tempo real (Notifications)"
      };
      message = "A API de " + (names[disabled[1]] || disabled[1]) +
        " ainda não está habilitada no projeto Google da RSA. Habilite no Google Cloud e tente de novo em alguns minutos.";
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

function previewResult(base, warning) {
  return {
    preview: true, written: false, ...base,
    warning: warning || "Nada foi gravado. Confira o antes/depois e repita com confirm:true somente depois da aprovação.",
    nextStep: "Mostre a prévia, aprove o estado final exato e chame de novo com confirm:true."
  };
}

// ---------------------------------------------------------------- campos

const FIELD_READ_MASK = [
  "name", "title", "phoneNumbers", "websiteUri", "storefrontAddress",
  "serviceArea", "profile", "openInfo", "regularHours", "specialHours",
  "moreHours", "categories", "metadata"
].join(",");

export async function getGoogleLocationFields(token, locationName) {
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("readMask", FIELD_READ_MASK);
  return googleRequest(url, token);
}

function cleanText(value, max) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";
}

function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function normalizeDate(value, field) {
  if (value == null || value === "") return null;
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match) throw new Error(field + " deve estar no formato AAAA-MM-DD.");
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }
  const year = Number(value.year), month = Number(value.month), day = Number(value.day);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) throw new Error(field + " inválida.");
  return { year, month, day };
}

function normalizeSpecialHours(input) {
  const periods = Array.isArray(input) ? input : input?.specialHourPeriods;
  if (!Array.isArray(periods)) throw new Error("Informe specialHours como lista de períodos de feriado.");
  if (periods.length > 100) throw new Error("Muitos períodos especiais (máximo 100).");
  return {
    specialHourPeriods: periods.map((period, index) => {
      const startDate = normalizeDate(period?.startDate, "Período especial " + (index + 1) + " startDate");
      const endDate = normalizeDate(period?.endDate || period?.startDate, "Período especial " + (index + 1) + " endDate");
      if (!startDate || !endDate) throw new Error("Período especial " + (index + 1) + ": informe startDate.");
      const item = { startDate, endDate };
      if (period.closed === true) {
        item.closed = true;
      } else {
        const open = period.openTime || {}, close = period.closeTime || {};
        item.openTime = { hours: Number(open.hours) || 0, minutes: Number(open.minutes) || 0 };
        item.closeTime = { hours: Number(close.hours) || 0, minutes: Number(close.minutes) || 0 };
        if (item.openTime.hours > 23 || item.closeTime.hours > 23) {
          throw new Error("Período especial " + (index + 1) + ": hours deve ser de 0 a 23.");
        }
      }
      return item;
    })
  };
}

// fields aceita só o que foi informado; cada chave vira um item do
// updateMask. Nada além do informado é tocado.
export function buildLocationFieldsPatch(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    throw new Error("Informe fields com os campos do cadastro que vão mudar.");
  }
  const body = {};
  const mask = [];
  if (fields.description !== undefined) {
    const description = cleanText(fields.description, 750);
    body.profile = { description };
    mask.push("profile.description");
  }
  if (fields.primaryPhone !== undefined || fields.additionalPhones !== undefined) {
    const primaryPhone = cleanText(fields.primaryPhone, 40);
    const additionalPhones = Array.isArray(fields.additionalPhones)
      ? fields.additionalPhones.map((p) => cleanText(p, 40)).filter(Boolean).slice(0, 2)
      : [];
    if (fields.primaryPhone !== undefined && !primaryPhone) throw new Error("Telefone principal vazio. Para remover, informe a lista completa de telefones.");
    body.phoneNumbers = {};
    if (primaryPhone) body.phoneNumbers.primaryPhone = primaryPhone;
    if (additionalPhones.length) body.phoneNumbers.additionalPhones = additionalPhones;
    mask.push("phoneNumbers");
  }
  if (fields.websiteUri !== undefined) {
    const websiteUri = cleanText(fields.websiteUri, 300);
    if (websiteUri && !validHttpsUrl(websiteUri)) throw new Error("Site deve ser um link HTTPS válido, ou vazio para remover.");
    body.websiteUri = websiteUri;
    mask.push("websiteUri");
  }
  if (fields.storefrontAddress !== undefined) {
    const a = fields.storefrontAddress || {};
    body.storefrontAddress = {
      regionCode: cleanText(a.regionCode, 2).toUpperCase() || "BR",
      languageCode: cleanText(a.languageCode, 10) || "pt-BR",
      postalCode: cleanText(a.postalCode, 20),
      administrativeArea: cleanText(a.administrativeArea, 60),
      locality: cleanText(a.locality, 80),
      sublocality: cleanText(a.sublocality, 80),
      addressLines: (Array.isArray(a.addressLines) ? a.addressLines : [a.addressLine])
        .map((line) => cleanText(line, 120)).filter(Boolean).slice(0, 5)
    };
    if (!body.storefrontAddress.addressLines.length || !body.storefrontAddress.locality) {
      throw new Error("Endereço precisa de rua/número e cidade.");
    }
    mask.push("storefrontAddress");
  }
  if (fields.serviceArea !== undefined) {
    const places = fields.serviceArea?.places?.placeInfos || fields.serviceArea?.placeInfos || fields.serviceArea?.places || [];
    const placeInfos = (Array.isArray(places) ? places : []).map((place) => ({
      placeId: cleanText(place?.placeId || place, 200),
      placeName: cleanText(place?.placeName, 160)
    })).filter((place) => place.placeId).slice(0, 20);
    if (!placeInfos.length) throw new Error("Área de atendimento precisa de ao menos um placeId de cidade/região.");
    body.serviceArea = { businessType: fields.serviceArea?.businessType === "CUSTOMER_AND_BUSINESS_LOCATION"
      ? "CUSTOMER_AND_BUSINESS_LOCATION" : "CUSTOMER_LOCATION_ONLY", places: { placeInfos } };
    mask.push("serviceArea");
  }
  if (fields.openingDate !== undefined || fields.status !== undefined) {
    body.openInfo = {};
    if (fields.status !== undefined) {
      const status = String(fields.status || "").toUpperCase();
      if (!["OPEN", "CLOSED_TEMPORARILY"].includes(status)) {
        throw new Error("status deve ser OPEN ou CLOSED_TEMPORARILY. Fechamento permanente não é feito por aqui.");
      }
      body.openInfo.status = status;
      mask.push("openInfo.status");
    }
    if (fields.openingDate !== undefined) {
      body.openInfo.openingDate = normalizeDate(fields.openingDate, "Data de abertura");
      mask.push("openInfo.openingDate");
    }
  }
  if (fields.specialHours !== undefined) {
    body.specialHours = normalizeSpecialHours(fields.specialHours);
    mask.push("specialHours");
  }
  if (!mask.length) throw new Error("Nenhum campo reconhecido para alterar.");
  return { body, mask };
}

export async function previewOrUpdateGoogleLocationFields(token, locationName, fields, confirm) {
  const { body, mask } = buildLocationFieldsPatch(fields);
  const current = await getGoogleLocationFields(token, locationName);
  const before = {};
  for (const path of mask) {
    const top = path.split(".")[0];
    before[top] = current[top] ?? null;
  }
  if (confirm !== true) {
    return previewResult({ name: current.name, title: current.title, updateMask: mask, before, after: body },
      "Nada foi gravado. Alterar endereço, telefone ou site pode disparar nova revisão da ficha pelo Google.");
  }
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("updateMask", mask.join(","));
  await googleRequest(url, token, { method: "PATCH", body });
  const reread = await getGoogleLocationFields(token, locationName);
  return { preview: false, written: true, name: reread.name, title: reread.title, updateMask: mask, before, fields: reread };
}

// ------------------------------------------------------------- atributos

export async function getGoogleLocationAttributes(token, locationName) {
  const locationId = locationIdFromName(locationName);
  const availableUrl = new URL(BUSINESS_INFO_API + "/attributes");
  availableUrl.searchParams.set("parent", locationId);
  availableUrl.searchParams.set("regionCode", "BR");
  availableUrl.searchParams.set("languageCode", "pt-BR");
  availableUrl.searchParams.set("pageSize", "200");
  const [available, current] = await Promise.all([
    (async () => {
      try {
        return await googleRequest(availableUrl, token);
      } catch (firstError) {
        // Algumas fichas recusam a lista por parent; a categoria principal
        // devolve os mesmos atributos disponíveis.
        try {
          const fields = await getGoogleLocationFields(token, locationName);
          const category = fields.categories?.primaryCategory?.name || "";
          if (!category) throw firstError;
          const byCategory = new URL(BUSINESS_INFO_API + "/attributes");
          byCategory.searchParams.set("categoryName", category.replace(/^categories\//, ""));
          byCategory.searchParams.set("regionCode", "BR");
          byCategory.searchParams.set("languageCode", "pt-BR");
          byCategory.searchParams.set("pageSize", "200");
          return await googleRequest(byCategory, token);
        } catch {
          return { attributeMetadata: [], error: firstError.message };
        }
      }
    })(),
    googleRequest(BUSINESS_INFO_API + "/" + locationId + "/attributes", token)
      .catch((error) => ({ attributes: [], error: error.message }))
  ]);
  const currentByName = new Map((current.attributes || []).map((item) => [item.name, item]));
  const attributes = (available.attributeMetadata || []).map((meta) => ({
    name: meta.parent || meta.name || "",
    displayName: meta.displayName || meta.parent || "",
    groupDisplayName: meta.groupDisplayName || "",
    valueType: meta.valueType || "",
    repeatable: Boolean(meta.repeatable),
    valueMetadata: (meta.valueMetadata || []).map((value) => ({
      displayName: value.displayName || "",
      value: value.value ?? null
    })),
    current: currentByName.get(meta.parent || meta.name) || null
  })).filter((item) => item.name);
  return {
    attributes,
    configured: current.attributes || [],
    configuredCount: (current.attributes || []).length,
    availableCount: attributes.length,
    ...(available.error ? { availableError: available.error } : {}),
    ...(current.error ? { currentError: current.error } : {})
  };
}

function normalizeAttribute(item, index) {
  const name = cleanText(item?.name, 200);
  if (!/^attributes\/[A-Za-z0-9_:-]+$/.test(name)) {
    throw new Error("Atributo " + (index + 1) + " inválido. Use o nome retornado na leitura de atributos.");
  }
  const attribute = { name };
  if (item.valueType) attribute.valueType = String(item.valueType).toUpperCase();
  if (Array.isArray(item.values)) attribute.values = item.values;
  if (Array.isArray(item.uriValues)) {
    attribute.uriValues = item.uriValues.map((uri) => {
      const value = cleanText(uri, 500);
      if (value && !validHttpsUrl(value)) throw new Error("Atributo " + name + ": link deve ser HTTPS válido.");
      return value;
    }).filter(Boolean);
  }
  if (item.repeatedEnumValue && typeof item.repeatedEnumValue === "object") {
    attribute.repeatedEnumValue = {
      setValues: Array.isArray(item.repeatedEnumValue.setValues) ? item.repeatedEnumValue.setValues.map(String) : [],
      unsetValues: Array.isArray(item.repeatedEnumValue.unsetValues) ? item.repeatedEnumValue.unsetValues.map(String) : []
    };
  }
  // Valor simples vindo da tela: true/false, texto ou lista de opções.
  if (item.value !== undefined && !attribute.values && !attribute.uriValues && !attribute.repeatedEnumValue) {
    if (typeof item.value === "boolean") attribute.values = [item.value];
    else if (Array.isArray(item.value)) attribute.repeatedEnumValue = { setValues: item.value.map(String), unsetValues: [] };
    else if (typeof item.value === "string" && validHttpsUrl(item.value)) attribute.uriValues = [item.value];
    else if (typeof item.value === "string" && item.value) attribute.values = [item.value];
  }
  return attribute;
}

export async function previewOrUpdateGoogleLocationAttributes(token, locationName, attributes, confirm) {
  if (!Array.isArray(attributes) || !attributes.length) throw new Error("Informe ao menos um atributo para alterar.");
  if (attributes.length > 100) throw new Error("No máximo 100 atributos por vez.");
  const after = attributes.map(normalizeAttribute);
  const current = await getGoogleLocationAttributes(token, locationName);
  const before = after.map((item) => current.configured.find((c) => c.name === item.name) || { name: item.name, current: null });
  if (confirm !== true) return previewResult({ before, after, configuredCount: current.configuredCount });
  const locationId = locationIdFromName(locationName);
  const url = new URL(BUSINESS_INFO_API + "/" + locationId + "/attributes");
  url.searchParams.set("attributeMask", after.map((item) => item.name).join(","));
  await googleRequest(url, token, {
    method: "PATCH",
    body: { name: locationId + "/attributes", attributes: after }
  });
  const reread = await getGoogleLocationAttributes(token, locationName);
  return { preview: false, written: true, before, after, configuredCount: reread.configuredCount, configured: reread.configured };
}

// --------------------------------------------------------- botões de ação

export const PLACE_ACTION_TYPES = [
  "APPOINTMENT", "ONLINE_APPOINTMENT", "DINING_RESERVATION", "FOOD_ORDERING",
  "FOOD_DELIVERY", "FOOD_TAKEOUT", "SHOP_ONLINE", "SOLOPRENEUR_APPOINTMENT"
];

export async function listGooglePlaceActionLinks(token, locationName) {
  const locationId = locationIdFromName(locationName);
  const [links, types] = await Promise.all([
    googleRequest(PLACE_ACTIONS_API + "/" + locationId + "/placeActionLinks", token)
      .catch((error) => ({ placeActionLinks: [], error: error.message })),
    (async () => {
      const url = new URL(PLACE_ACTIONS_API + "/placeActionTypeMetadata");
      url.searchParams.set("parent", locationId);
      url.searchParams.set("languageCode", "pt-BR");
      url.searchParams.set("regionCode", "BR");
      const data = await googleRequest(url, token).catch(() => null);
      return (data?.placeActionTypeMetadata || []).map((item) => ({
        placeActionType: item.placeActionType,
        displayName: item.displayName || item.placeActionType
      })).filter((item) => item.placeActionType);
    })()
  ]);
  return {
    links: links.placeActionLinks || [],
    ...(links.error ? { error: links.error } : {}),
    types: types.length ? types : PLACE_ACTION_TYPES.map((placeActionType) => ({ placeActionType, displayName: placeActionType }))
  };
}

export async function previewOrManageGooglePlaceActionLink(token, locationName, input, confirm) {
  const action = String(input?.action || "create").toLowerCase();
  const locationId = locationIdFromName(locationName);
  const current = await listGooglePlaceActionLinks(token, locationName);
  if (action === "create") {
    const placeActionType = String(input.placeActionType || "").toUpperCase();
    const uri = cleanText(input.uri, 500);
    if (!PLACE_ACTION_TYPES.includes(placeActionType)) throw new Error("Tipo de botão inválido. Use um dos tipos retornados na leitura.");
    if (!validHttpsUrl(uri)) throw new Error("O botão precisa de um link HTTPS válido.");
    const link = { placeActionType, uri, isPreferred: input.isPreferred === true };
    if (confirm !== true) return previewResult({ action, before: current.links, after: link });
    const created = await googleRequest(PLACE_ACTIONS_API + "/" + locationId + "/placeActionLinks", token, { method: "POST", body: link });
    return { preview: false, written: true, action, link: created };
  }
  const name = cleanText(input.name, 300);
  if (!/^locations\/[^/]+\/placeActionLinks\/[^/]+$/.test(name)) {
    throw new Error("Informe o name do botão retornado na leitura.");
  }
  const existing = current.links.find((link) => link.name === name) || null;
  if (action === "delete") {
    if (confirm !== true) return previewResult({ action, before: existing, after: null },
      "Nada foi apagado. Apagar o botão tira o atalho da ficha no Google.");
    await googleRequest(PLACE_ACTIONS_API + "/" + name, token, { method: "DELETE" });
    return { preview: false, written: true, action, deleted: name, before: existing };
  }
  if (action === "update") {
    const patch = { name };
    const mask = [];
    if (input.uri !== undefined) {
      const uri = cleanText(input.uri, 500);
      if (!validHttpsUrl(uri)) throw new Error("O botão precisa de um link HTTPS válido.");
      patch.uri = uri; mask.push("uri");
    }
    if (input.isPreferred !== undefined) { patch.isPreferred = input.isPreferred === true; mask.push("isPreferred"); }
    if (input.placeActionType !== undefined) {
      const placeActionType = String(input.placeActionType || "").toUpperCase();
      if (!PLACE_ACTION_TYPES.includes(placeActionType)) throw new Error("Tipo de botão inválido.");
      patch.placeActionType = placeActionType; mask.push("placeActionType");
    }
    if (!mask.length) throw new Error("Informe o que muda no botão: uri, isPreferred ou placeActionType.");
    if (confirm !== true) return previewResult({ action, before: existing, after: patch });
    const url = new URL(PLACE_ACTIONS_API + "/" + name);
    url.searchParams.set("updateMask", mask.join(","));
    const updated = await googleRequest(url, token, { method: "PATCH", body: patch });
    return { preview: false, written: true, action, link: updated, before: existing };
  }
  throw new Error("Ação de botão inválida. Use create, update ou delete.");
}

// ---------------------------------------------------------- administradores

export async function listGoogleLocationAdmins(token, locationName) {
  const locationId = locationIdFromName(locationName);
  const data = await googleRequest(ACCOUNT_API + "/" + locationId + "/admins", token)
    .catch((error) => ({ admins: [], error: error.message }));
  return {
    admins: (data.admins || []).map((admin) => ({
      name: admin.name || null,
      adminName: admin.adminName || "",
      role: admin.role || "",
      pendingInvitation: Boolean(admin.pendingInvitation)
    })),
    ...(data.error ? { error: data.error } : {})
  };
}

export async function previewOrManageGoogleLocationAdmin(token, locationName, input, confirm) {
  const action = String(input?.action || "invite").toLowerCase();
  const locationId = locationIdFromName(locationName);
  const current = await listGoogleLocationAdmins(token, locationName);
  if (action === "invite") {
    const emailAddress = cleanText(input.emailAddress || input.email, 160).toLowerCase();
    const role = String(input.role || "MANAGER").toUpperCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAddress)) throw new Error("Informe o e-mail Google de quem vai receber o convite.");
    if (!["MANAGER", "OWNER"].includes(role)) throw new Error("Papel deve ser MANAGER (gerente) ou OWNER (proprietário).");
    const invite = { adminName: cleanText(input.adminName || input.name, 120) || emailAddress, emailAddress, role };
    if (confirm !== true) {
      return previewResult({ action, before: current.admins, after: invite },
        "Nada foi enviado. O convite só vale depois que a pessoa aceitar no e-mail dela.");
    }
    const created = await googleRequest(ACCOUNT_API + "/" + locationId + "/admins", token, { method: "POST", body: invite });
    return { preview: false, written: true, action, admin: created, message: "Convite enviado. A pessoa precisa aceitar no e-mail para entrar." };
  }
  if (action === "remove") {
    const name = cleanText(input.name, 300);
    if (!/^locations\/[^/]+\/admins\/[^/]+$/.test(name)) throw new Error("Informe o name do administrador retornado na leitura.");
    const existing = current.admins.find((admin) => admin.name === name) || null;
    if (confirm !== true) {
      return previewResult({ action, before: existing, after: null },
        "Nada foi removido. Remover tira o acesso dessa pessoa à ficha no Google.");
    }
    await googleRequest(ACCOUNT_API + "/" + name, token, { method: "DELETE" });
    return { preview: false, written: true, action, removed: name, before: existing };
  }
  throw new Error("Ação de administrador inválida. Use invite ou remove.");
}

// -------------------------------------------------------------- verificação

export async function getGoogleLocationVerification(token, locationName) {
  const locationId = locationIdFromName(locationName);
  const [state, options, history] = await Promise.all([
    googleRequest(VERIFICATIONS_API + "/" + locationId + "/VoiceOfMerchantState", token)
      .catch((error) => ({ error: error.message })),
    googleRequest(VERIFICATIONS_API + "/" + locationId + ":fetchVerificationOptions", token, {
      method: "POST", body: { languageCode: "pt-BR" }
    }).catch((error) => ({ options: [], error: error.message })),
    googleRequest(VERIFICATIONS_API + "/" + locationId + "/verifications", token)
      .catch((error) => ({ verifications: [], error: error.message }))
  ]);
  return {
    hasVoiceOfMerchant: state.error ? null : Boolean(state.hasVoiceOfMerchant),
    state: state.error ? null : state,
    ...(state.error ? { stateError: state.error } : {}),
    options: options.options || [],
    ...(options.error ? { optionsError: options.error } : {}),
    verifications: history.verifications || [],
    ...(history.error ? { historyError: history.error } : {})
  };
}

export async function previewOrManageGoogleLocationVerification(token, locationName, input, confirm) {
  const action = String(input?.action || "start").toLowerCase();
  const locationId = locationIdFromName(locationName);
  if (action === "start") {
    const method = String(input.method || "").toUpperCase();
    if (!["ADDRESS", "EMAIL", "PHONE_CALL", "SMS", "AUTO"].includes(method)) {
      throw new Error("Método de verificação inválido. Use um método retornado nas opções da ficha.");
    }
    const body = { method, languageCode: "pt-BR" };
    if (input.phoneNumber) body.phoneNumber = cleanText(input.phoneNumber, 40);
    if (input.emailAddress) body.emailAddress = cleanText(input.emailAddress, 160);
    if (input.address) body.address = input.address;
    if (confirm !== true) {
      return previewResult({ action, after: { method, phoneNumber: body.phoneNumber || null, emailAddress: body.emailAddress || null } },
        "Nada foi iniciado. Iniciar a verificação pode enviar código por telefone, SMS, e-mail ou carta para a empresa.");
    }
    const result = await googleRequest(VERIFICATIONS_API + "/" + locationId + ":verify", token, { method: "POST", body });
    return { preview: false, written: true, action, verification: result.verification || result };
  }
  if (action === "complete") {
    const verificationId = cleanText(input.verificationId, 200).replace(/^.*\/verifications\//, "");
    const pin = cleanText(input.pin, 20);
    if (!verificationId || !pin) throw new Error("Informe verificationId e o código recebido pela empresa.");
    if (confirm !== true) return previewResult({ action, after: { verificationId } },
      "Nada foi concluído. Confira o código com a empresa antes de confirmar.");
    const result = await googleRequest(
      VERIFICATIONS_API + "/" + locationId + "/verifications/" + verificationId + ":complete",
      token, { method: "POST", body: { pin } });
    return { preview: false, written: true, action, verification: result.verification || result };
  }
  throw new Error("Ação de verificação inválida. Use start ou complete.");
}

// -------------------------------------------------------- edições do Google

function pickMaskedFields(source, maskPaths) {
  const body = {};
  for (const path of maskPaths) {
    const top = path.split(".")[0];
    if (source && source[top] !== undefined) body[top] = source[top];
  }
  return body;
}

export async function getGoogleLocationUpdates(token, locationName) {
  const locationId = locationIdFromName(locationName);
  const [current, updated] = await Promise.all([
    getGoogleLocationFields(token, locationName).catch((error) => ({ error: error.message })),
    (async () => {
      const url = new URL(BUSINESS_INFO_API + "/" + locationId + ":getGoogleUpdated");
      url.searchParams.set("readMask", FIELD_READ_MASK);
      return googleRequest(url, token).catch((error) => ({ error: error.message }));
    })()
  ]);
  const diffMask = String(updated.diffMask || "").split(",").map((item) => item.trim()).filter(Boolean);
  return {
    hasUpdates: diffMask.length > 0,
    diffMask,
    merchant: current.error ? null : pickMaskedFields(current, diffMask),
    google: updated.location ? pickMaskedFields(updated.location, diffMask) : null,
    ...(updated.error ? { error: updated.error } : {}),
    ...(current.error ? { currentError: current.error } : {})
  };
}

export async function previewOrReviewGoogleLocationUpdates(token, locationName, input, confirm) {
  const decision = String(input?.decision || "").toLowerCase();
  if (!["accept", "reject"].includes(decision)) throw new Error("Decisão inválida. Use accept para aceitar a edição do Google ou reject para manter os dados da empresa.");
  const updates = await getGoogleLocationUpdates(token, locationName);
  if (!updates.hasUpdates) {
    return { preview: false, written: false, hasUpdates: false, message: "Nenhuma edição do Google aguardando revisão nesta ficha." };
  }
  const wanted = Array.isArray(input.fields) && input.fields.length
    ? updates.diffMask.filter((path) => input.fields.includes(path) || input.fields.includes(path.split(".")[0]))
    : updates.diffMask;
  if (!wanted.length) throw new Error("Nenhum campo informado está entre as edições aguardando revisão.");
  const source = decision === "accept" ? updates.google : updates.merchant;
  const body = pickMaskedFields(source, wanted);
  if (confirm !== true) {
    return previewResult({
      decision, fields: wanted, merchant: updates.merchant, google: updates.google, after: body
    }, decision === "accept"
      ? "Nada foi aceito. Aceitar grava na ficha os valores que o Google ou um usuário sugeriu."
      : "Nada foi recusado. Recusar regrava os valores atuais da empresa sobre a sugestão.");
  }
  const url = new URL(BUSINESS_INFO_API + "/" + locationIdFromName(locationName));
  url.searchParams.set("updateMask", wanted.join(","));
  await googleRequest(url, token, { method: "PATCH", body });
  const reread = await getGoogleLocationUpdates(token, locationName).catch(() => null);
  return { preview: false, written: true, decision, fields: wanted, remainingUpdates: reread?.diffMask || [] };
}

// ------------------------------------------------------- apagar e editar

export async function previewOrManageGoogleContent(token, locationName, input, confirm) {
  const kind = String(input?.kind || "").toLowerCase();
  if (kind === "reply_edit" || kind === "reply_delete") {
    const reviewName = cleanText(input.reviewName, 500);
    if (!/^accounts\/[^/]+\/locations\/[^/]+\/reviews\/[^/]+$/.test(reviewName)) {
      throw new Error("Informe o reviewName completo retornado na leitura de avaliações.");
    }
    const current = await googleRequest(GOOGLE_API + "/" + reviewName, token).catch(() => null);
    const before = current?.reviewReply?.comment || null;
    if (kind === "reply_delete") {
      if (confirm !== true) return previewResult({ kind, before, after: null },
        "Nada foi apagado. Apagar a resposta deixa a avaliação sem resposta no Google.");
      await googleRequest(GOOGLE_API + "/" + reviewName + "/reply", token, { method: "DELETE" });
      return { preview: false, written: true, kind, before, after: null };
    }
    const comment = cleanText(input.comment, 4096);
    if (!comment) throw new Error("Informe o texto novo da resposta.");
    if (confirm !== true) return previewResult({ kind, before, after: comment });
    await googleRequest(GOOGLE_API + "/" + reviewName + "/reply", token, { method: "PUT", body: { comment } });
    return { preview: false, written: true, kind, before, after: comment };
  }
  if (kind === "post_delete") {
    const postName = cleanText(input.postName || input.name, 500);
    if (!/^accounts\/[^/]+\/locations\/[^/]+\/localPosts\/[^/]+$/.test(postName)) {
      throw new Error("Informe o name completo da postagem retornado na leitura.");
    }
    const current = await googleRequest(GOOGLE_API + "/" + postName, token).catch(() => null);
    const before = current ? { name: current.name, state: current.state, summary: current.summary || "" } : { name: postName };
    if (confirm !== true) return previewResult({ kind, before, after: null },
      "Nada foi apagado. Apagar a postagem tira a atualização da ficha no Google.");
    await googleRequest(GOOGLE_API + "/" + postName, token, { method: "DELETE" });
    return { preview: false, written: true, kind, before, after: null };
  }
  if (kind === "media_delete" || kind === "media_category") {
    const mediaName = cleanText(input.mediaName || input.name, 500);
    if (!/^accounts\/[^/]+\/locations\/[^/]+\/media\/[^/]+$/.test(mediaName)) {
      throw new Error("Informe o name completo da mídia retornado na leitura da galeria.");
    }
    const current = await googleRequest(GOOGLE_API + "/" + mediaName, token).catch(() => null);
    const before = current ? {
      name: current.name, category: current.locationAssociation?.category || null,
      googleUrl: current.googleUrl || null, customer: Boolean(current.attribution)
    } : { name: mediaName };
    if (kind === "media_delete") {
      if (confirm !== true) return previewResult({ kind, before, after: null },
        "Nada foi apagado. Apagar a foto tira a mídia da galeria da ficha no Google.");
      await googleRequest(GOOGLE_API + "/" + mediaName, token, { method: "DELETE" });
      return { preview: false, written: true, kind, before, after: null };
    }
    const category = String(input.category || "").toUpperCase();
    const categories = ["ADDITIONAL", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "TEAMS"];
    if (!categories.includes(category)) throw new Error("Categoria de foto inválida.");
    if (confirm !== true) return previewResult({ kind, before, after: { ...before, category } });
    const url = new URL(GOOGLE_API + "/" + mediaName);
    url.searchParams.set("updateMask", "locationAssociation.category");
    await googleRequest(url, token, { method: "PATCH", body: { locationAssociation: { category } } });
    return { preview: false, written: true, kind, before, after: { ...before, category } };
  }
  throw new Error("Tipo de conteúdo inválido. Use reply_edit, reply_delete, post_delete, media_delete ou media_category.");
}

// ------------------------------------------------------------- detalhes

export async function getGoogleLocationProfileDetails(token, locationName, sections) {
  const wanted = Array.isArray(sections) && sections.length
    ? sections
    : ["fields", "attributes", "placeActions", "admins", "verification", "googleUpdates"];
  const loaders = {
    fields: () => getGoogleLocationFields(token, locationName),
    attributes: () => getGoogleLocationAttributes(token, locationName),
    placeActions: () => listGooglePlaceActionLinks(token, locationName),
    admins: () => listGoogleLocationAdmins(token, locationName),
    verification: () => getGoogleLocationVerification(token, locationName),
    googleUpdates: () => getGoogleLocationUpdates(token, locationName)
  };
  const entries = await Promise.all(wanted.filter((section) => loaders[section]).map(async (section) => {
    try { return [section, await loaders[section]()]; }
    catch (error) { return [section, { error: error.message || "Não foi possível ler esta parte da ficha." }]; }
  }));
  return Object.fromEntries(entries);
}

// ------------------------------------------------- eventos em tempo real

const EVENTS_BUCKET = "links-fotos";
const EVENTS_PATH = "profile-events.json";
export const NOTIFICATION_TYPES = [
  "GOOGLE_UPDATE", "NEW_REVIEW", "UPDATED_REVIEW", "NEW_CUSTOMER_MEDIA",
  "DUPLICATE_LOCATION", "VOICE_OF_MERCHANT_UPDATED"
];

function eventsStorage(path, options = {}) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!base || !key) throw new Error("Armazenamento não configurado no servidor.");
  return fetch(base + "/storage/v1/object/" + EVENTS_BUCKET + "/" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + key,
      apikey: key,
      ...(options.headers || {})
    },
    cache: "no-store"
  });
}

export async function listProfileEvents() {
  const response = await eventsStorage(EVENTS_PATH, { method: "GET" }).catch(() => null);
  if (!response || !response.ok) return [];
  const data = await response.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

export async function recordProfileEvent(event) {
  const events = await listProfileEvents();
  events.push(event);
  const kept = events.slice(-500);
  const response = await eventsStorage(EVENTS_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(kept)
  });
  if (!response.ok) throw new Error("Não foi possível registrar o evento (" + response.status + ").");
  return event;
}

// Mensagem do Pub/Sub push: { message: { data: base64, messageId }, subscription }.
// O dado decodificado traz notificationType, locationName e, conforme o
// tipo, reviewName. Sem WhatsApp nem e-mail nesta etapa: só registra.
export function parsePubSubEvent(body) {
  const encoded = body?.message?.data;
  if (typeof encoded !== "string" || !encoded) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch { return null; }
  const locationName = String(payload.locationName || payload.location_name || "");
  const match = locationName.match(/locations\/([^/]+)/);
  return {
    id: String(body.message.messageId || payload.messageId || Date.now()),
    type: String(payload.notificationType || payload.notification_type || "UNKNOWN"),
    locationName,
    locationId: match ? match[1] : "",
    reviewName: String(payload.reviewName || payload.review_name || ""),
    receivedAt: new Date().toISOString()
  };
}

export async function getNotificationSetting(token, googleAccountName) {
  const name = String(googleAccountName || "").replace(/\/$/, "") + "/notificationSetting";
  return googleRequest(NOTIFICATIONS_API + "/" + name, token)
    .catch((error) => ({ name, pubsubTopic: "", notificationTypes: [], error: error.message }));
}

export async function previewOrUpdateNotificationSetting(token, googleAccountName, input, confirm) {
  const account = String(googleAccountName || "").replace(/\/$/, "");
  if (!/^accounts\/[^/]+$/.test(account)) throw new Error("Conta comercial do Google inválida.");
  const name = account + "/notificationSetting";
  const before = await getNotificationSetting(token, account);
  const pubsubTopic = cleanText(input?.pubsubTopic ?? process.env.PUBSUB_TOPIC ?? "", 300);
  const types = Array.isArray(input?.notificationTypes) && input.notificationTypes.length
    ? input.notificationTypes.map((type) => String(type).toUpperCase()).filter((type) => NOTIFICATION_TYPES.includes(type))
    : NOTIFICATION_TYPES;
  if (pubsubTopic && !/^projects\/[^/]+\/topics\/[^/]+$/.test(pubsubTopic)) {
    throw new Error("Tópico do Pub/Sub deve estar no formato projects/PROJETO/topics/TOPICO.");
  }
  const after = { name, pubsubTopic, notificationTypes: pubsubTopic ? types : [] };
  if (confirm !== true) {
    return previewResult({ before, after },
      pubsubTopic
        ? "Nada foi ligado. O tópico precisa estar no projeto do app OAuth e liberar publicação para mybusiness-api-pubsub@system.gserviceaccount.com."
        : "Nada foi desligado. Sem tópico, os alertas em tempo real ficam parados.");
  }
  const url = new URL(NOTIFICATIONS_API + "/" + name);
  url.searchParams.set("updateMask", "pubsubTopic,notificationTypes");
  const saved = await googleRequest(url, token, { method: "PATCH", body: after });
  return { preview: false, written: true, before, after: saved };
}
