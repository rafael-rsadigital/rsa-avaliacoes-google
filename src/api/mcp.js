import {
  getGoogleAccessToken,
  listGoogleOAuthAccounts,
  listGoogleLocations,
  listLocationsAcrossAccounts,
  listGoogleReviews,
  listGoogleMedia,
  createGoogleLocalPost,
  listGoogleLocalPosts,
  getGoogleLocationServices,
  previewOrUpdateGoogleLocationServices,
  previewOrAddGoogleLocationServices,
  getGoogleLocationHours,
  previewOrUpdateGoogleLocationHours,
  searchGoogleCategories,
  previewOrUpdateGoogleLocationCategories,
  publishGoogleReply,
  safeEqual
} from "../lib/google.js";
import { listPhotos, listVideos } from "../lib/photos.js";
import {
  getGoogleLocationProfileDetails,
  previewOrUpdateGoogleLocationAttributes,
  previewOrManageGooglePlaceActionLink,
  previewOrUpdateGoogleLocationFields,
  previewOrManageGoogleLocationAdmin,
  previewOrManageGoogleLocationVerification,
  previewOrReviewGoogleLocationUpdates,
  previewOrManageGoogleContent,
  PLACE_ACTION_TYPES
} from "../lib/profile.js";
import { findManagerKey, createManagerKey } from "../lib/managerKeys.js";
import { resolveGoogleLocationName } from "../lib/resolve-google-location.js";
import { buildPerformanceReport } from "../lib/report.js";
import {
  getProposal,
  getProposalTemplates,
  listProposals,
  saveProposal,
  signProposalUpload
} from "../lib/proposals.js";
import { getVoiceProfiles, getHiddenLocations } from "../lib/voice.js";

const SERVER = { name: "rsa-digital-avaliacoes", version: "1.4.0" };

const MEDIA_CATEGORIES = ["ADDITIONAL", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "TEAMS"];

// Same public-URL guard used by the Central gallery upload in src/api/media.js.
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

const TOOLS = [
  {
    name: "list_google_accounts",
    description: "Lista as contas Google autorizadas na RSA Digital. Retorna accountKey e label; use o accountKey para consultar as fichas de uma conta específica.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "list_locations",
    description: "Lista as fichas acessíveis por todas as contas Google conectadas. Cada ficha inclui accountKey e accountLabel; use esses campos para consultar avaliações e publicar respostas na conta correta. Opcionalmente filtre por accountKey.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Opcional: identificador retornado por list_google_accounts. Sem este campo, lista fichas de todas as contas conectadas." }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "list_unanswered_reviews",
    description: "Consulta avaliações sem resposta em todas as contas Google conectadas ou em uma conta específica. Retorna accountKey junto de cada avaliação; preserve esse identificador ao solicitar a publicação das respostas. Cada avaliação traz reviewer (nome), reviewerPhotoUrl (foto de quem avaliou, quando houver) e reviewerIsAnonymous.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Opcional: identificador retornado por list_google_accounts. Sem este campo, consulta todas as contas." },
        locationName: { type: "string", description: "Opcional: recurso completo da ficha retornado por list_locations." },
        maxResults: { type: "integer", minimum: 1, maximum: 300, default: 200 },
        includeAnswered: { type: "boolean", description: "Opcional: quando true, inclui avaliações já respondidas, da mais recente para a mais antiga. Útil para consultar a última avaliação de uma ficha." }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "list_location_media",
    description: "Lista as fotos e vídeos já publicados na galeria de uma ficha do Perfil da Empresa, com URLs para visualização. Use para escolher uma foto existente da ficha para uma postagem.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        source: { type: "string", enum: ["all", "customer", "merchant"], default: "all", description: "customer só fotos e vídeos postados por clientes, merchant só os da empresa." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "upload_location_media",
    description: "ENVIA uma foto ou vídeo (mediaFormat VIDEO, até 30 segundos, no máximo 75 MB, ao menos 720p) para a galeria de uma ficha do Perfil da Empresa a partir de uma URL pública HTTPS, na categoria informada. Só chame depois que o usuário aprovar explicitamente a foto, a ficha e a categoria. Não é idempotente: chamar de novo com a mesma URL duplica a foto na galeria, então confira list_location_media antes de repetir após qualquer erro ou timeout.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        sourceUrl: { type: "string", description: "URL pública HTTPS da foto ou do vídeo, acessível pelo Google no momento do envio." },
        mediaFormat: { type: "string", enum: ["PHOTO", "VIDEO"], default: "PHOTO", description: "PHOTO para foto, VIDEO para vídeo de até 30 segundos e no máximo 75 MB." },
        category: { type: "string", enum: MEDIA_CATEGORIES, default: "ADDITIONAL", description: "Categoria da foto na galeria. EXTERIOR para fachada e rua, INTERIOR para dentro da loja, ADDITIONAL para o restante." }
      },
      required: ["accountKey", "locationName", "sourceUrl"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "list_client_photos",
    description: "Lista as fotos e vídeos (kind video, até 30 segundos e 75 MB) enviados pelo cliente pelo link de upload para uma ficha, ainda disponíveis no sistema (14 dias), com nome do arquivo e URL pública para usar em postagens.",
    inputSchema: {
      type: "object",
      properties: {
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." }
      },
      required: ["locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "create_local_post",
    description: "PUBLICA ou agenda uma postagem no Perfil da Empresa de uma ficha. Só chame depois que o usuário aprovar explicitamente o texto, a foto e o botão. Para agendar, informe scheduledTime em ISO 8601 no futuro. topicType OFFER cria postagem de promoção destacada e exige eventTitle, eventStartDate e cupom, link de resgate ou termos; oferta não aceita callToAction. EVENT exige eventTitle e eventStartDate.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        summary: { type: "string", minLength: 1, maxLength: 1500, description: "Texto da postagem." },
        sourceUrl: { type: "string", description: "Opcional: URL pública HTTPS da foto, por exemplo googleUrl de list_location_media." },
        callToAction: {
          type: "object",
          properties: {
            actionType: { type: "string", enum: ["BOOK", "ORDER", "SHOP", "LEARN_MORE", "SIGN_UP", "CALL"] },
            url: { type: "string", description: "URL HTTPS do botão, exceto para CALL." }
          },
          required: ["actionType"],
          additionalProperties: false
        },
        scheduledTime: { type: "string", description: "Opcional: data e horário futuros em ISO 8601 para agendar a postagem." },
        topicType: { type: "string", enum: ["STANDARD", "EVENT", "OFFER"], description: "Opcional: tipo da postagem. Padrão STANDARD. OFFER é promoção destacada com validade." },
        eventTitle: { type: "string", maxLength: 58, description: "Obrigatório em EVENT e OFFER: título com até 58 caracteres." },
        eventStartDate: { type: "string", description: "Obrigatório em EVENT e OFFER: data de início AAAA-MM-DD." },
        eventEndDate: { type: "string", description: "Opcional em EVENT e OFFER: data de término AAAA-MM-DD." },
        offerCouponCode: { type: "string", maxLength: 58, description: "Opcional em OFFER: código do cupom." },
        offerRedeemOnlineUrl: { type: "string", description: "Opcional em OFFER: link HTTPS de resgate da oferta." },
        offerTermsConditions: { type: "string", description: "Opcional em OFFER: termos e condições da oferta." }
      },
      required: ["accountKey", "locationName", "summary"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "list_local_posts",
    description: "Lista as postagens recentes de uma ficha do Perfil da Empresa, com estado e link de busca, para conferir se uma postagem entrou no ar.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "list_location_services",
    description: "Lista categorias e serviços atuais de uma ficha do Perfil da Empresa. Use antes de alterar serviços para preservar os existentes.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "update_location_services",
    description: "SUBSTITUI a lista completa de serviços de uma ficha do Perfil da Empresa, com prévia obrigatória: sem confirm:true, nada é gravado e retorna o que sai, o que entra e o que permanece. Mostre a prévia, e só repita com confirm:true depois que o usuário aprovar a lista final exata, incluindo os serviços atuais que devem permanecer. Cada item é um serviço livre com freeFormServiceItem.category e freeFormServiceItem.label.displayName, com description e price opcionais.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        serviceItems: {
          type: "array",
          items: {
            type: "object",
            properties: {
              freeFormServiceItem: {
                type: "object",
                properties: {
                  category: { type: "string", description: "Categoria principal da ficha, por exemplo categories/gcid:lawyer." },
                  label: {
                    type: "object",
                    properties: {
                      displayName: { type: "string" },
                      description: { type: "string" },
                      languageCode: { type: "string" }
                    },
                    required: ["displayName"],
                    additionalProperties: false
                  }
                },
                required: ["category", "label"],
                additionalProperties: false
              },
              price: {
                type: "object",
                properties: {
                  currencyCode: { type: "string" },
                  units: { type: "string" },
                  nanos: { type: "integer" }
                },
                additionalProperties: false
              }
            },
            required: ["freeFormServiceItem"],
            additionalProperties: false
          }
        },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia do que sai, entra e permanece, sem gravar. Com true, substitui a lista inteira." }
      },
      required: ["accountKey", "locationName", "serviceItems"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "add_location_services",
    description: "ADICIONA serviços novos a uma ficha do Perfil da Empresa sem tocar nos atuais: informe só os serviços novos, o servidor lê a lista atual, mantém todos os itens exatamente como o Google devolveu (inclusive estruturados), acrescenta os novos sem duplicar e grava a lista inteira montada, porque a API do Google não aceita adicionar um serviço solto. Prévia obrigatória: sem confirm:true, nada é gravado e retorna só o que entra, o que já existe e a contagem antes/depois. Mostre a prévia e só repita com confirm:true depois da aprovação. Para remover ou trocar serviços, use update_location_services.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        services: {
          type: "array",
          description: "Somente os serviços novos a adicionar.",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Nome do serviço, ex.: Troca de óleo." },
              description: { type: "string", description: "Opcional: descrição do serviço." },
              price: { type: "number", description: "Opcional: preço em reais, ex.: 149.9." },
              category: { type: "string", description: "Opcional: categoria do serviço livre. Sem informar, usa a categoria principal da ficha." }
            },
            required: ["name"],
            additionalProperties: false
          }
        },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia do que entra, sem gravar. Com true, adiciona os serviços novos mantendo todos os atuais." }
      },
      required: ["accountKey", "locationName", "services"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "get_location_hours",
    description: "Lê o horário de funcionamento atual de uma ficha do Perfil da Empresa (regularHours e specialHours de feriados/exceções). Use antes de alterar o horário. Somente leitura.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "update_location_hours",
    description: "ALTERA o horário regular de funcionamento de uma ficha, com prévia obrigatória: sem confirm:true, nada é gravado e retorna o antes/depois. Mostre a prévia e só repita com confirm:true depois da aprovação. Não altera horários especiais de feriados. Dia fechado é simplesmente não ter período naquele dia; pausa no almoço são dois períodos no mesmo dia; virar a noite usa closeDay no dia seguinte.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        regularHours: {
          type: "object",
          properties: {
            periods: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  openDay: { type: "string", enum: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] },
                  openTime: { type: "object", properties: { hours: { type: "integer", minimum: 0, maximum: 23 }, minutes: { type: "integer", minimum: 0, maximum: 59 } }, required: ["hours"], additionalProperties: false },
                  closeDay: { type: "string", enum: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"], description: "Opcional: padrão é o mesmo openDay." },
                  closeTime: { type: "object", properties: { hours: { type: "integer", minimum: 0, maximum: 23 }, minutes: { type: "integer", minimum: 0, maximum: 59 } }, required: ["hours"], additionalProperties: false }
                },
                required: ["openDay", "openTime", "closeTime"],
                additionalProperties: false
              }
            }
          },
          required: ["periods"],
          additionalProperties: false
        },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava o novo horário." }
      },
      required: ["accountKey", "locationName", "regularHours"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "search_categories",
    description: "Busca categorias oficiais do Google pelo nome, em português, para usar em update_location_categories. Retorna name (categories/gcid:...) e displayName. Somente leitura.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        query: { type: "string", description: "Trecho do nome da categoria, ex.: oficina, advocacia, lavanderia." }
      },
      required: ["accountKey", "query"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "update_location_categories",
    description: "ALTERA categoria principal e adicionais de uma ficha, com prévia obrigatória: sem confirm:true, nada é gravado e retorna o antes/depois com o aviso de impacto. Use nomes retornados por search_categories. Sem additionalCategories, mantém as adicionais atuais. Trocar a principal pode disparar nova revisão da ficha e afetar serviços estruturados; mostre a prévia e só repita com confirm:true depois da aprovação.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        primaryCategory: { type: "string", description: "Categoria principal oficial, ex.: categories/gcid:lawyer, retornada por search_categories." },
        additionalCategories: {
          type: "array", maxItems: 9,
          items: { type: "string" },
          description: "Opcional: lista completa das categorias adicionais oficiais. Sem este campo, mantém as atuais. Lista vazia remove todas as adicionais."
        },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava as categorias." }
      },
      required: ["accountKey", "locationName", "primaryCategory"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "get_location_profile_details",
    description: "Lê o cadastro completo de uma ficha numa chamada só: campos (descrição, telefone, site, endereço, área, abertura, horários especiais), atributos disponíveis para a categoria com o valor atual, botões de ação (agendar, reservar, pedir, comprar), administradores, status e opções de verificação e edições do Google aguardando revisão. Somente leitura. Use sections para pedir só uma parte.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        sections: { type: "array", items: { type: "string", enum: ["fields", "attributes", "placeActions", "admins", "verification", "googleUpdates"] }, description: "Opcional: partes desejadas. Sem este campo, retorna todas." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "update_location_attributes",
    description: "ALTERA atributos da ficha (acessibilidade, estacionamento, pagamento, Wi-Fi, agendamento e outros da categoria), com prévia obrigatória: sem confirm:true, nada é gravado. Use nomes e valores retornados por get_location_profile_details. Valor simples em value: true/false, texto de opção, lista de opções ou link HTTPS.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        attributes: { type: "array", minItems: 1, maxItems: 100, items: { type: "object" }, description: "Atributos a alterar: name (attributes/...), value simples ou values/uriValues/repeatedEnumValue no formato do Google." },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName", "attributes"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "manage_place_action_links",
    description: "Cria, altera ou apaga botão de ação da ficha no Google (agendar, reservar mesa, pedir comida, comprar online), com prévia obrigatória: sem confirm:true, nada é gravado. action create usa placeActionType e uri; update e delete usam o name retornado por get_location_profile_details.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        action: { type: "string", enum: ["create", "update", "delete"], default: "create" },
        name: { type: "string", description: "Botão existente, para update e delete." },
        placeActionType: { type: "string", enum: PLACE_ACTION_TYPES },
        uri: { type: "string", description: "Link HTTPS para onde o botão leva." },
        isPreferred: { type: "boolean", description: "Botão preferido do tipo na ficha." },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "update_location_fields",
    description: "ALTERA campos do cadastro da ficha com prévia obrigatória: descrição, telefone, site, endereço, área de atendimento, data de abertura, horários especiais de feriado e temporariamente fechado (status CLOSED_TEMPORARILY, reabre com OPEN). Sem confirm:true, nada é gravado. Só os campos informados em fields mudam.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        fields: { type: "object", description: "Campos a alterar: description, primaryPhone, additionalPhones, websiteUri, storefrontAddress, serviceArea, openingDate (AAAA-MM-DD), status, specialHours." },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName", "fields"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "manage_location_admins",
    description: "Convida ou remove administrador da ficha no Google, com prévia obrigatória: sem confirm:true, nada é enviado. action invite usa emailAddress e role MANAGER ou OWNER, e a pessoa precisa aceitar no e-mail. action remove usa o name retornado por get_location_profile_details.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        action: { type: "string", enum: ["invite", "remove"], default: "invite" },
        name: { type: "string", description: "Administrador existente, para remove." },
        emailAddress: { type: "string" },
        adminName: { type: "string" },
        role: { type: "string", enum: ["MANAGER", "OWNER"], default: "MANAGER" },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "manage_location_verification",
    description: "Inicia ou conclui a verificação da ficha no Google, com prévia obrigatória: sem confirm:true, nada é iniciado. action start usa method retornado nas opções de get_location_profile_details e pode enviar código à empresa. action complete usa verificationId e o pin recebido pela empresa.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        action: { type: "string", enum: ["start", "complete"], default: "start" },
        method: { type: "string", enum: ["ADDRESS", "EMAIL", "PHONE_CALL", "SMS", "AUTO"] },
        phoneNumber: { type: "string" },
        emailAddress: { type: "string" },
        verificationId: { type: "string" },
        pin: { type: "string", description: "Código recebido pela empresa, só para complete." },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "review_google_updates",
    description: "Revisa edições que o Google ou um usuário sugeriu na ficha: decision accept grava os valores sugeridos, reject mantém os da empresa. Com prévia obrigatória: sem confirm:true, nada é gravado e retorna o que muda campo a campo. fields opcional limita a campos específicos do diffMask.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        decision: { type: "string", enum: ["accept", "reject"] },
        fields: { type: "array", items: { type: "string" }, description: "Opcional: campos do diffMask a revisar. Sem este campo, revisa todos." },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName", "decision"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "manage_location_content",
    description: "Apaga ou corrige conteúdo já publicado na ficha, com prévia obrigatória: sem confirm:true, nada é apagado. kind reply_edit e reply_delete usam reviewName; post_delete usa postName; media_delete e media_category usam mediaName e category. Nomes completos retornados pelas leituras.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        kind: { type: "string", enum: ["reply_edit", "reply_delete", "post_delete", "media_delete", "media_category"] },
        reviewName: { type: "string" },
        comment: { type: "string", description: "Texto novo da resposta, para reply_edit." },
        postName: { type: "string" },
        mediaName: { type: "string" },
        category: { type: "string", enum: MEDIA_CATEGORIES },
        confirm: { type: "boolean", description: "Sem true, retorna só a prévia antes/depois, sem gravar. Com true, grava." }
      },
      required: ["accountKey", "locationName", "kind"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: "get_performance_report",
    description: "Lê o relatório de desempenho de uma ficha no Perfil da Empresa: visualizações, interações, comparação com o mesmo período do ano anterior (ou período anterior, se não houver dado do ano passado), palavras-chave mensais e resumo de avaliações. Somente leitura.",
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Identificador retornado por list_google_accounts." },
        locationName: { type: "string", description: "Recurso completo da ficha retornado por list_locations." },
        startDate: { type: "string", description: "Data inicial AAAA-MM-DD. Se omitida, usa os últimos 30 dias terminando ontem." },
        endDate: { type: "string", description: "Data final AAAA-MM-DD. Se omitida, usa ontem." }
      },
      required: ["accountKey", "locationName"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: "get_voice_profiles",
    description: "Lê o tom de voz personalizado de resposta a avaliações salvo na Central, por empresa (locationName, título, preset e detalhes). Consulte ANTES de redigir qualquer resposta a avaliação: singular/plural, masculino/feminino e detalhes como terminar com Deus abençoe estão aqui. Empresa sem perfil usa o padrão simples e natural.",
    inputSchema: { type: "object", properties: { locationName: { type: "string", description: "Opcional: ficha específica. Sem este campo, retorna todos os perfis salvos." } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "list_proposals",
    description: "Lista as propostas comerciais salvas na Central, com id, empresa, status, validade, visualizações e datas. Somente leitura; use get_proposal para abrir o conteúdo completo antes de editar.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "get_proposal",
    description: "Lê uma proposta comercial completa pelo id retornado por list_proposals, incluindo todo o conteúdo editável. Somente leitura.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Identificador da proposta retornado por list_proposals ou save_proposal." }
      },
      required: ["id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "get_proposal_templates",
    description: "Lê o modelo reutilizável das propostas: textos padrão, planos, pagamento, FAQ, depoimentos selecionados e biblioteca de vídeos. Use como base ao criar uma proposta nova. Somente leitura.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "save_proposal",
    description: "CRIA ou ATUALIZA uma proposta comercial na Central. Sem id, cria um rascunho novo. Com id, SUBSTITUI o conteúdo inteiro da proposta existente: leia antes com get_proposal e preserve os campos que não devem mudar. Não gera link do cliente nem envia nada; o link continua sendo copiado na Central. O conteúdo aceita os mesmos campos do editor: companyName, segment, city, contactName, coverImageUrl, validUntil, insightTitle, insightText, opportunitiesText, websiteTitle, websiteText, competitors (name, rating, reviewCount, note, imageUrl), testimonials, testimonialSummary, videos, aboutTitle, aboutText, aboutPhotoUrl, plans (name, price, period, description, featuresText, recommended), paymentText, paymentOptionsText, faq, closingTitle, closingText, whatsapp e linkDays.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Opcional: id da proposta existente. Omita para criar uma nova." },
        status: { type: "string", enum: ["draft", "sent", "viewed", "accepted", "archived"], description: "Opcional: status da proposta. Novas propostas nascem como draft." },
        content: { type: "object", description: "Conteúdo completo da proposta, nos campos do editor. companyName é obrigatório.", additionalProperties: true }
      },
      required: ["content"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  },
  {
    name: "sign_proposal_upload",
    description: "Gera uma URL assinada para enviar uma imagem ou vídeo de proposta ao armazenamento público do sistema e retorna a URL pública final. Use para capa, print de concorrente, foto do Rafael ou depoimento em vídeo, e depois grave a publicUrl no conteúdo com save_proposal. A URL assinada é de uso único e expira; envie o arquivo com PUT para uploadUrl.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["cover", "competitor", "about", "video"] },
        extension: { type: "string", description: "Extensão do arquivo: jpg, jpeg, png ou webp para imagem; mp4, mov ou webm para vídeo." },
        fileName: { type: "string", description: "Nome base do arquivo, sem extensão." },
        proposalId: { type: "string", description: "Opcional: id da proposta dona do arquivo. Sem ele, vai para a biblioteca." }
      },
      required: ["kind", "extension"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  },
  {
    name: "publish_replies",
    description: "PUBLICA respostas no Google. Só chame depois que o usuário aprovar explicitamente o lote e o conteúdo exato. Cada item contém reviewName, comment e accountKey retornado pela consulta. Se accountKey for omitido, usa a conta principal (ou a única conta conectada). Revalida cada avaliação antes de publicar e pula as que já receberam resposta. Máximo de 25 respostas por chamada.",
    inputSchema: {
      type: "object",
      properties: {
        replies: {
          type: "array",
          minItems: 1,
          maxItems: 25,
          items: {
            type: "object",
            properties: {
              reviewName: { type: "string", description: "Identificador completo da avaliação retornado pelo Google." },
              comment: { type: "string", minLength: 1, maxLength: 4096 },
              accountKey: { type: "string", description: "Identificador da conta Google retornado junto da avaliação. Necessário para selecionar a conta correta quando houver mais de uma." }
            },
            required: ["reviewName", "comment"],
            additionalProperties: false
          }
        }
      },
      required: ["replies"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  }
];

function json(res, status, body) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function toolResult(value, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], isError };
}

let currentScope = null;
// Gestor (src/lib/managers.js, contrato novo): import dinamico para a chave
// antiga sem managerId nem carregar o modulo e para o MCP nao cair se o
// arquivo ainda nao tiver entrado. Chave COM managerId e gestor nao
// localizado recusa (fail-closed), nunca volta ao filtro so por conta.
let managersModulePromise = null;
async function loadManagersModule() {
  if (!managersModulePromise) {
    managersModulePromise = import("../lib/managers.js").catch(() => null);
  }
  const mod = await managersModulePromise;
  if (!mod) managersModulePromise = null;
  return mod;
}
// activeLocationIds pode guardar "123", "locations/123" ou o recurso
// completo "accounts/.../locations/123"; compara sempre o id pelado.
function locationIdOf(value) {
  const match = String(value || "").match(/locations\/([^/]+)/);
  return match ? match[1] : String(value || "").trim();
}
async function isLocationActive(value) {
  const manager = currentScope?.manager;
  if (!manager) return true;
  const id = locationIdOf(value);
  if (!id) return false;
  const activeIds = Array.isArray(manager.activeLocationIds) ? manager.activeLocationIds : [];
  if (activeIds.some((activeId) => locationIdOf(activeId) === id)) return true;
  const check = currentScope.managerFns?.isLocationActiveForManager;
  if (typeof check === "function") {
    for (const form of [id, "locations/" + id, String(value)]) {
      try { if (await check(manager, form)) return true; } catch { /* tenta o proximo formato */ }
    }
  }
  return false;
}
async function assertLocationActive(value) {
  // Recusa generica: nao revela nome nem se a ficha existe em outra conta.
  if (!(await isLocationActive(value))) throw new Error("Ficha não disponível nesta chave.");
}
async function filterActiveLocations(locations) {
  if (!currentScope?.manager) return locations;
  const flags = await Promise.all(locations.map((location) => isLocationActive(location.locationId || location.name)));
  return locations.filter((_, index) => flags[index]);
}
const WRITE_TOOLS = new Set(["upload_location_media", "create_local_post", "update_location_services", "add_location_services", "update_location_hours", "update_location_categories", "update_location_attributes", "manage_place_action_links", "update_location_fields", "manage_location_admins", "manage_location_verification", "review_google_updates", "manage_location_content", "publish_replies", "save_proposal", "sign_proposal_upload", "create_manager_key"]);
async function logWriteActivity(tool, args, result) {
  try {
    const manager = currentScope?.manager;
    const logActivity = currentScope?.managerFns?.logActivity;
    if (!manager || typeof logActivity !== "function" || !WRITE_TOOLS.has(tool) || result?.isError) return;
    // Prévia sem confirm:true não gravou nada: não vira atividade.
    try {
      const parsedPreview = JSON.parse(result.content?.[0]?.text || "{}");
      if (parsedPreview.preview === true || parsedPreview.written === false) return;
    } catch { /* segue o registro normal */ }
    let locationIds = args.locationName ? [locationIdOf(args.locationName)] : [];
    if (tool === "publish_replies") {
      const parsed = JSON.parse(result.content?.[0]?.text || "{}");
      if (!parsed.published) return;
      locationIds = [...new Set((parsed.results || []).filter((item) => item.status === "published").map((item) => locationIdOf(item.reviewName)).filter(Boolean))];
    }
    const at = new Date().toISOString();
    await logActivity({
      managerId: currentScope.managerId,
      managerKeyId: currentScope.id || null,
      tool,
      action: tool,
      locationId: locationIds[0] || null,
      locationIds,
      accountKey: args.accountKey || null,
      at,
      createdAt: at
    });
  } catch { /* registro de atividade nunca derruba a escrita ja feita */ }
}
// Reconectar uma conta cria uma conexão nova com a mesma identificação e a
// antiga pode estar vencida. Para chave de gestor, que acompanha a conta pela
// identificação, vale só a conexão mais recente de cada identificação.
function latestAccountPerLabel(accounts) {
  const byLabel = new Map();
  for (const account of accounts) {
    const current = byLabel.get(account.label);
    const stamp = String(account.updatedAt || account.createdAt || "");
    if (!current || stamp > String(current.updatedAt || current.createdAt || "")) byLabel.set(account.label, account);
  }
  return [...byLabel.values()];
}
async function selectedAccounts(accountKey) {
  let accounts = await listGoogleOAuthAccounts();
  if (currentScope) accounts = accounts.filter(a => currentScope.accountKeys.includes(a.id) || (currentScope.accountLabels || []).includes(a.label));
  if (!accounts.length) throw new Error("Nenhuma conta Google conectada. Abra /api/google/connect para autorizar.");
  if (!accountKey) return currentScope ? latestAccountPerLabel(accounts) : accounts;
  const selected = accounts.filter((account) => account.id === accountKey);
  if (!selected.length) throw new Error("Conta Google não encontrada. Use list_google_accounts para consultar os identificadores.");
  return selected;
}

async function callTool(name, args) {
  if (currentScope?.manager && args.locationName) await assertLocationActive(args.locationName);
  if (currentScope && args.accountKey) {
    const all = await listGoogleOAuthAccounts();
    const allowed = all.filter(a => currentScope.accountKeys.includes(a.id) || (currentScope.accountLabels || []).includes(a.label)).map(a => a.id);
    if (!allowed.includes(args.accountKey)) throw new Error("Esta chave não tem acesso a essa conta.");
  }
  if (currentScope && /(^|_)proposals?(_|$)/.test(name)) throw new Error("Propostas não estão liberadas nesta chave de gestor.");
  if (name === "create_manager_key") {
    if (currentScope) throw new Error("Somente a chave principal cria chaves de gestor.");
    const accounts = await listGoogleOAuthAccounts();
    const wanted = Array.isArray(args.accountKeys) ? args.accountKeys : [];
    const accountKeys = accounts.filter(a => wanted.includes(a.id) || wanted.includes(a.label)).map(a => a.id);
    if (!accountKeys.length) throw new Error("Conta não encontrada.");
    const rawKey = await createManagerKey({ label: String(args.label || "Gestor").slice(0,80), accountKeys, accountLabels: accounts.filter(a => accountKeys.includes(a.id)).map(a => a.label), maxLocations: Math.min(Math.max(Number(args.maxLocations) || 7, 1), 200), managerId: args.managerId ? String(args.managerId).slice(0, 80) : undefined });
    return toolResult({ key: rawKey, accountKeys, maxLocations: args.maxLocations || 7, managerId: args.managerId || null });
  }
  if (name === "list_google_accounts") {
    let accounts = await listGoogleOAuthAccounts();
    if (currentScope) accounts = latestAccountPerLabel(accounts.filter(a => currentScope.accountKeys.includes(a.id) || (currentScope.accountLabels || []).includes(a.label)));
    return toolResult({
      count: accounts.length,
      accounts: accounts.map((account) => ({
        accountKey: account.id,
        label: account.label,
        connectedAt: account.createdAt
      }))
    });
  }

  if (name === "list_locations") {
    const hiddenMap = await getHiddenLocations();
    if (!args.accountKey && !currentScope) {
      const { locations, perAccount } = await listLocationsAcrossAccounts();
      return toolResult({
        count: locations.length,
        accountsChecked: perAccount.length,
        locations: locations.map(({ accessToken, ...location }) => ({ ...location, hidden: Boolean(hiddenMap[location.name]) }))
      });
    }
    const accounts = await selectedAccounts(args.accountKey);
    const locations = [];
    const failures = [];
    let accountsChecked = 0;
    const workedLabels = new Set();
    for (const account of accounts) {
      try {
        const token = await getGoogleAccessToken(account.id);
        const accountLocations = await listGoogleLocations(token);
        accountsChecked += 1;
        workedLabels.add(account.label);
        locations.push(...accountLocations.map((location) => ({
          ...location,
          accountKey: account.id,
          accountLabel: account.label
        })));
      } catch (error) {
        failures.push({ account, error });
      }
    }
    // Conexão vencida só derruba a listagem se nenhuma conexão da mesma
    // identificação tiver funcionado.
    const fatal = failures.find(({ account }) => !workedLabels.has(account.label));
    if (fatal && !locations.length) throw fatal.error;
    const visible = await filterActiveLocations(locations);
    return toolResult({ count: visible.length, accountsChecked, locations: visible.map((location) => ({ ...location, hidden: Boolean(hiddenMap[location.name]) })) });
  }

  if (name === "list_unanswered_reviews") {
    const accounts = await selectedAccounts(args.accountKey);
    const maxResults = Math.min(Math.max(Number(args.maxResults) || 200, 1), 300);
    const reviews = [];
    let locationsChecked = 0;

    for (const account of accounts) {
      if (reviews.length >= maxResults) break;
      const token = await getGoogleAccessToken(account.id);
      const locations = await filterActiveLocations(await listGoogleLocations(token));
      const target = args.locationName
        ? locations.filter((location) => location.name === args.locationName)
        : locations;
      if (args.locationName && !target.length) continue;
      locationsChecked += target.length;

      for (const location of target) {
        if (reviews.length >= maxResults) break;
        const pending = await listGoogleReviews(token, location, args.includeAnswered !== true);
        reviews.push(...pending.slice(0, maxResults - reviews.length).map((review) => ({
          ...review,
          accountKey: account.id,
          accountLabel: account.label
        })));
      }
    }

    if (args.locationName && !locationsChecked) {
      throw new Error("A ficha informada não foi encontrada nas contas selecionadas. Atualize list_locations e preserve o accountKey.");
    }
    return toolResult({
      count: reviews.length,
      accountsChecked: accounts.length,
      locationsChecked,
      truncated: reviews.length >= maxResults,
      reviews
    });
  }

  if (name === "list_location_media") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    const media = await listGoogleMedia(token, args.locationName);
    const source = ["customer", "merchant"].includes(args.source) ? args.source : "all";
    const filtered = source === "all" ? media : media.filter((item) => source === "customer" ? item.customer : !item.customer);
    return toolResult({ count: filtered.length, total: media.length, customerCount: media.filter((item) => item.customer).length, media: filtered });
  }

  if (name === "upload_location_media") {
    const category = args.category || "ADDITIONAL";
    const mediaFormat = args.mediaFormat || "PHOTO";
    if (!["PHOTO", "VIDEO"].includes(mediaFormat)) throw new Error("Formato de mídia inválido.");
    if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(args.locationName || "") && !/^locations\/[^/]+$/.test(args.locationName || "")) {
      throw new Error("Ficha Google inválida.");
    }
    if (!validPublicImageUrl(args.sourceUrl || "")) {
      throw new Error("Informe um link público HTTPS válido para a imagem.");
    }
    if (!MEDIA_CATEGORIES.includes(category)) {
      throw new Error("Categoria de foto inválida.");
    }
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    const resolvedLocationName = await resolveGoogleLocationName(token, args.locationName);
    const response = await fetch("https://mybusiness.googleapis.com/v4/" + resolvedLocationName + "/media", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        mediaFormat,
        locationAssociation: { category },
        sourceUrl: args.sourceUrl
      }),
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error?.message || data.message || "O Google não conseguiu adicionar a foto à galeria.");
    }
    return toolResult({
      success: true,
      message: mediaFormat === "VIDEO" ? "Vídeo enviado ao Perfil da Empresa." : "Foto enviada ao Perfil da Empresa.",
      media: {
        name: data.name || null,
        mediaFormat: data.mediaFormat || null,
        category: data.locationAssociation?.category || category,
        googleUrl: data.googleUrl || null,
        thumbnailUrl: data.thumbnailUrl || null,
        sourceUrl: data.sourceUrl || args.sourceUrl,
        createTime: data.createTime || null
      }
    });
  }

  if (name === "list_client_photos") {
    const folder = String(args.locationName || "").match(/locations\/([^/]+)$/)?.[1];
    if (!folder) throw new Error("Ficha inválida.");
    const photos = (await listPhotos(folder)).map((item) => ({ ...item, kind: "photo" }));
    const videos = (await listVideos(folder).catch(() => [])).map((item) => ({ ...item, kind: "video" }));
    const all = [...photos, ...videos].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return toolResult({ count: all.length, photos: all });
  }

  if (name === "create_local_post") {
    const accounts = await selectedAccounts(args.accountKey);
    const summary = typeof args.summary === "string" ? args.summary.trim() : "";
    if (!summary || summary.length > 1500) throw new Error("O texto da postagem deve ter entre 1 e 1.500 caracteres.");
    if (args.scheduledTime) {
      const parsed = new Date(args.scheduledTime);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        throw new Error("A data e o horário do agendamento precisam estar no futuro.");
      }
    }
    const token = await getGoogleAccessToken(accounts[0].id);
    const post = await createGoogleLocalPost(token, args.locationName, {
      summary,
      sourceUrl: args.sourceUrl || null,
      callToAction: args.callToAction || null,
      scheduledTime: args.scheduledTime || null,
      topicType: args.topicType || null,
      eventTitle: args.eventTitle || null,
      eventStartDate: args.eventStartDate || null,
      eventEndDate: args.eventEndDate || null,
      offerCouponCode: args.offerCouponCode || null,
      offerRedeemOnlineUrl: args.offerRedeemOnlineUrl || null,
      offerTermsConditions: args.offerTermsConditions || null
    });
    return toolResult({
      status: args.scheduledTime ? "scheduled" : "published",
      name: post.name || null,
      state: post.state || null,
      topicType: post.topicType || null,
      event: post.event || null,
      offer: post.offer || null,
      searchUrl: post.searchUrl || null,
      scheduledTime: post.scheduledTime || null
    });
  }

  if (name === "list_local_posts") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    const posts = await listGoogleLocalPosts(token, args.locationName);
    return toolResult({ count: posts.length, posts });
  }

  if (name === "list_location_services") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await getGoogleLocationServices(token, args.locationName));
  }

  if (name === "update_location_services") {
    if (!Array.isArray(args.serviceItems)) throw new Error("Informe a lista completa de serviços.");
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrUpdateGoogleLocationServices(token, args.locationName, args.serviceItems, args.confirm === true));
  }

  if (name === "add_location_services") {
    if (!Array.isArray(args.services) || !args.services.length) throw new Error("Informe ao menos um serviço novo para adicionar.");
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrAddGoogleLocationServices(token, args.locationName, args.services, args.confirm === true));
  }

  if (name === "get_location_hours") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await getGoogleLocationHours(token, args.locationName));
  }

  if (name === "update_location_hours") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrUpdateGoogleLocationHours(token, args.locationName, args.regularHours, args.confirm === true));
  }

  if (name === "search_categories") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    const categories = await searchGoogleCategories(token, args.query);
    return toolResult({ count: categories.length, categories });
  }

  if (name === "update_location_categories") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrUpdateGoogleLocationCategories(token, args.locationName, {
      primaryCategory: args.primaryCategory,
      additionalCategories: args.additionalCategories
    }, args.confirm === true));
  }

  if (name === "get_location_profile_details") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await getGoogleLocationProfileDetails(token, args.locationName, args.sections));
  }

  if (name === "update_location_attributes") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrUpdateGoogleLocationAttributes(token, args.locationName, args.attributes, args.confirm === true));
  }

  if (name === "manage_place_action_links") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrManageGooglePlaceActionLink(token, args.locationName, args, args.confirm === true));
  }

  if (name === "update_location_fields") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrUpdateGoogleLocationFields(token, args.locationName, args.fields, args.confirm === true));
  }

  if (name === "manage_location_admins") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrManageGoogleLocationAdmin(token, args.locationName, args, args.confirm === true));
  }

  if (name === "manage_location_verification") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrManageGoogleLocationVerification(token, args.locationName, args, args.confirm === true));
  }

  if (name === "review_google_updates") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrReviewGoogleLocationUpdates(token, args.locationName, args, args.confirm === true));
  }

  if (name === "manage_location_content") {
    const accounts = await selectedAccounts(args.accountKey);
    const token = await getGoogleAccessToken(accounts[0].id);
    return toolResult(await previewOrManageGoogleContent(token, args.locationName, args, args.confirm === true));
  }

  if (name === "get_performance_report") {
    const accounts = await selectedAccounts(args.accountKey);
    const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - 29);
    const iso = (date) => date.toISOString().slice(0, 10);
    return toolResult(await buildPerformanceReport({
      accountKey: accounts[0].id,
      locationName: args.locationName,
      locationId: args.locationName,
      startDate: args.startDate || iso(start),
      endDate: args.endDate || iso(end)
    }));
  }

  if (name === "list_proposals") {
    const proposals = await listProposals();
    return toolResult({
      count: proposals.length,
      proposals: proposals.map((record) => ({
        id: record.id,
        companyName: record.content.companyName,
        segment: record.content.segment,
        city: record.content.city,
        status: record.status,
        validUntil: record.content.validUntil || null,
        views: record.views,
        lastViewedAt: record.lastViewedAt,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      }))
    });
  }

  if (name === "get_voice_profiles") {
    const profiles = await getVoiceProfiles();
    if (args.locationName) return toolResult({ locationName: args.locationName, profile: profiles[args.locationName] || null });
    if (!currentScope?.manager) return toolResult({ profiles });
    const entries = await Promise.all(Object.entries(profiles).map(async ([locationName, profile]) => [locationName, profile, await isLocationActive(locationName)]));
    return toolResult({ profiles: Object.fromEntries(entries.filter(([, , active]) => active).map(([locationName, profile]) => [locationName, profile])) });
  }

  if (name === "get_proposal") {
    return toolResult(await getProposal(args.id));
  }

  if (name === "get_proposal_templates") {
    return toolResult(await getProposalTemplates());
  }

  if (name === "save_proposal") {
    if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
      throw new Error("Informe o conteúdo completo da proposta.");
    }
    const record = await saveProposal({
      id: args.id || undefined,
      status: args.status || undefined,
      content: args.content
    });
    return toolResult({
      saved: true,
      created: !args.id,
      id: record.id,
      companyName: record.content.companyName,
      status: record.status,
      updatedAt: record.updatedAt
    });
  }

  if (name === "sign_proposal_upload") {
    return toolResult(await signProposalUpload({
      kind: args.kind,
      extension: args.extension,
      fileName: args.fileName || args.kind,
      proposalId: args.proposalId || undefined
    }));
  }

  if (name === "publish_replies") {
    if (!Array.isArray(args.replies) || args.replies.length < 1 || args.replies.length > 25) {
      throw new Error("Envie de 1 a 25 respostas por lote.");
    }
    const results = [];
    const allowedAccountKeys = currentScope ? new Set((await listGoogleOAuthAccounts()).filter(a => (currentScope.accountKeys || []).includes(a.id) || (currentScope.accountLabels || []).includes(a.label)).map(a => a.id)) : null;
    for (const item of args.replies) {
      if (!/^accounts\/[^/]+\/locations\/[^/]+\/reviews\/[^/]+$/.test(item.reviewName || "")) {
        results.push({ reviewName: item.reviewName || null, status: "error", message: "Identificador de avaliação inválido." });
        continue;
      }
      const comment = typeof item.comment === "string" ? item.comment.trim() : "";
      if (!comment || comment.length > 4096) {
        results.push({ reviewName: item.reviewName, status: "error", message: "Resposta vazia ou maior que 4096 caracteres." });
        continue;
      }
      try {
        await assertLocationActive(item.reviewName);
        if (allowedAccountKeys && !allowedAccountKeys.has(item.accountKey)) throw new Error("Esta chave não tem acesso a essa conta.");
        const token = await getGoogleAccessToken(item.accountKey || undefined);
        results.push({
          ...(await publishGoogleReply(token, item.reviewName, comment)),
          accountKey: item.accountKey || null
        });
      } catch (error) {
        results.push({
          reviewName: item.reviewName,
          accountKey: item.accountKey || null,
          status: "error",
          message: error.message
        });
      }
    }
    return toolResult({
      total: results.length,
      published: results.filter((result) => result.status === "published").length,
      skipped: results.filter((result) => result.status === "skipped_already_answered").length,
      failed: results.filter((result) => result.status === "error").length,
      results
    });
  }

  throw new Error("Ferramenta desconhecida: " + name);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return json(res, 200, { name: SERVER.name, status: "online", endpoint: "/api/mcp", protocol: "MCP Streamable HTTP" });
  if (req.method !== "POST") return res.status(405).send("Método não permitido.");

  const expected = process.env.MCP_API_KEY;
  const authorization = req.headers.authorization || "";
  const supplied = authorization.replace(/^Bearer\s+/i, "");
  currentScope = null;
  const isMainKey = Boolean(expected && safeEqual(supplied, expected));
  if (!isMainKey) {
    const managerKey = supplied ? await findManagerKey(supplied) : null;
    if (managerKey?.managerId) {
      const mod = await loadManagersModule();
      let manager = null;
      try { manager = mod?.findManagerById ? await mod.findManagerById(managerKey.managerId) : null; } catch { manager = null; }
      if (!manager) return json(res, 403, { error: "Acesso de gestor não localizado. Fale com a RSA Digital." });
      if (manager.status === "suspended") return json(res, 403, { error: "Acesso suspenso. Fale com a RSA Digital para regularizar." });
      if (manager.status === "closed") return json(res, 403, { error: "Acesso encerrado. Fale com a RSA Digital." });
      if (manager.mcpKeyId && managerKey.id && String(manager.mcpKeyId) !== String(managerKey.id)) return json(res, 403, { error: "Chave de gestor substituída. Use a chave atual ou fale com a RSA Digital." });
      currentScope = { ...managerKey, manager, managerFns: { isLocationActiveForManager: mod?.isLocationActiveForManager, logActivity: mod?.logActivity } };
    } else if (managerKey) {
      // Chave antiga sem managerId: comportamento atual, so filtro por conta.
      currentScope = managerKey;
    }
  }
  if (!isMainKey && !currentScope) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="RSA Digital MCP"');
    return json(res, 401, { error: "Não autorizado." });
  }

  const message = req.body;
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return json(res, 400, rpcError(message?.id ?? null, -32600, "Requisição JSON-RPC inválida."));
  }
  if (message.method.startsWith("notifications/")) return res.status(202).end();

  if (message.method === "initialize") {
    return json(res, 200, {
      jsonrpc: "2.0",
      id: message.id,
      result: {
        protocolVersion: message.params?.protocolVersion || "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: SERVER
      }
    });
  }
  if (message.method === "ping") return json(res, 200, { jsonrpc: "2.0", id: message.id, result: {} });
  if (message.method === "tools/list") {
    return json(res, 200, { jsonrpc: "2.0", id: message.id, result: { tools: TOOLS } });
  }
  if (message.method === "tools/call") {
    try {
      const result = await callTool(message.params?.name, message.params?.arguments || {});
      await logWriteActivity(message.params?.name, message.params?.arguments || {}, result);
      return json(res, 200, { jsonrpc: "2.0", id: message.id, result });
    } catch (error) {
      return json(res, 200, { jsonrpc: "2.0", id: message.id, result: toolResult({ error: error.message }, true) });
    }
  }
  return json(res, 200, rpcError(message.id ?? null, -32601, "Método não encontrado."));
}
