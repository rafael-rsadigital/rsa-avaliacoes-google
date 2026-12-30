import { getGoogleAccessToken, listGoogleReviews } from "./google.js";

const PERFORMANCE_API = "https://businessprofileperformance.googleapis.com/v1";
const BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
export const REPORT_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "WEBSITE_CLICKS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "MESSAGING_CLICKS",
  // Só aparecem no relatório quando a ficha tem o recurso: reservas pelo
  // Google, pedidos de comida e cliques no cardápio. Não entram no total
  // de interações.
  "BUSINESS_BOOKINGS",
  "BUSINESS_FOOD_ORDERS",
  "BUSINESS_FOOD_MENU_CLICKS"
];
const IMPRESSION_METRICS = REPORT_METRICS.slice(0, 4);
const ACTION_METRICS = ["WEBSITE_CLICKS", "CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "MESSAGING_CLICKS"];
const EXTRA_METRICS = [
  ["bookings", "BUSINESS_BOOKINGS"],
  ["foodOrders", "BUSINESS_FOOD_ORDERS"],
  ["foodMenuClicks", "BUSINESS_FOOD_MENU_CLICKS"]
];
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

export function cleanReportText(value, max = 300) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max)
    : "";
}

export function validReportDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateToIso(date) {
  return date.toISOString().slice(0, 10);
}
function addDays(iso, days) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return dateToIso(date);
}
function subtractYear(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  // 29/02 não existe no ano anterior: usa 28/02.
  const safeDay = month === 2 && day === 29 ? 28 : day;
  return [year - 1, String(month).padStart(2, "0"), String(safeDay).padStart(2, "0")].join("-");
}
function hasRealData(metrics) {
  if (metrics.some((metric) => metric.error && !EXTRA_METRICS.some(([, name]) => name === metric.metric))) return false;
  return metrics.some((metric) => metric.values.some((item) => Number(item.value || 0) > 0));
}
function daysBetween(startDate, endDate) {
  return Math.round((Date.parse(endDate + "T00:00:00Z") - Date.parse(startDate + "T00:00:00Z")) / 86400000) + 1;
}
function setDateParams(url, prefix, value) {
  const [year, month, day] = value.split("-").map(Number);
  url.searchParams.set(prefix + ".year", String(year));
  url.searchParams.set(prefix + ".month", String(month));
  url.searchParams.set(prefix + ".day", String(day));
}
export function normalizeLocationId(value) {
  const match = String(value || "").match(/(locations\/[A-Za-z0-9_-]+)$/);
  return match ? match[1] : "";
}
function formatAddress(address) {
  if (!address) return "";
  if (typeof address === "string") return cleanReportText(address, 400);
  return [
    ...(Array.isArray(address.addressLines) ? address.addressLines : []),
    address.locality,
    address.administrativeArea,
    address.postalCode
  ].filter(Boolean).join(", ").slice(0, 400);
}

function friendlyGoogleError(message, fallback) {
  const text = String(message || "");
  if (/has not been used|is disabled|SERVICE_DISABLED|ainda não está habilitada/i.test(text)) {
    return "A Business Profile Performance API ainda não está habilitada no projeto Google da RSA.";
  }
  if (/quota|rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(text)) {
    return "A cota da API de desempenho do Google foi atingida neste momento.";
  }
  if (/permission|PERMISSION_DENIED|forbidden/i.test(text)) {
    return "O Google não autorizou a leitura de desempenho desta ficha.";
  }
  return fallback;
}

export async function fetchPerformanceMetrics(token, locationId, startDate, endDate) {
  return Promise.all(REPORT_METRICS.map(async (metric) => {
    const url = new URL(PERFORMANCE_API + "/" + locationId + ":getDailyMetricsTimeSeries");
    url.searchParams.set("dailyMetric", metric);
    setDateParams(url, "dailyRange.start_date", startDate);
    setDateParams(url, "dailyRange.end_date", endDate);
    try {
      const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return { metric, values: [], error: friendlyGoogleError(data.error?.message, "Métrica indisponível (" + response.status + ").") };
      }
      return {
        metric,
        values: (data.timeSeries?.datedValues || []).map((item) => ({
          date: item.date ? [item.date.year, String(item.date.month).padStart(2, "0"), String(item.date.day).padStart(2, "0")].join("-") : null,
          value: Number(item.value || 0)
        })).filter((item) => item.date)
      };
    } catch (error) {
      return { metric, values: [], error: friendlyGoogleError(error.message, "Métrica indisponível.") };
    }
  }));
}

export async function fetchSearchKeywords(token, locationId, startDate, endDate) {
  const [startYear, startMonth] = startDate.split("-").map(Number);
  const [endYear, endMonth] = endDate.split("-").map(Number);
  const url = new URL(PERFORMANCE_API + "/" + locationId + "/searchkeywords/impressions/monthly");
  url.searchParams.set("monthly_range.start_month.year", String(startYear));
  url.searchParams.set("monthly_range.start_month.month", String(startMonth));
  url.searchParams.set("monthly_range.end_month.year", String(endYear));
  url.searchParams.set("monthly_range.end_month.month", String(endMonth));
  url.searchParams.set("pageSize", "100");
  const keywords = [];
  let pageToken = "";
  try {
    do {
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(friendlyGoogleError(data.error?.message, "Não foi possível consultar palavras-chave (" + response.status + ")."));
      (data.searchKeywordsCounts || []).forEach((item) => {
        const insight = item.insightsValue || {};
        keywords.push({
          keyword: cleanReportText(item.searchKeyword, 200),
          value: insight.value != null ? Number(insight.value) : null,
          threshold: insight.threshold != null ? Number(insight.threshold) : null
        });
      });
      pageToken = data.nextPageToken || "";
    } while (pageToken);
    keywords.sort((a, b) => (b.value ?? b.threshold ?? 0) - (a.value ?? a.threshold ?? 0));
    return {
      startMonth: startYear + "-" + String(startMonth).padStart(2, "0"),
      endMonth: endYear + "-" + String(endMonth).padStart(2, "0"),
      keywords: keywords.filter((item) => item.keyword),
      error: null
    };
  } catch (error) {
    return {
      startMonth: startYear + "-" + String(startMonth).padStart(2, "0"),
      endMonth: endYear + "-" + String(endMonth).padStart(2, "0"),
      keywords: [],
      error: friendlyGoogleError(error.message, "Palavras-chave indisponíveis.")
    };
  }
}

function metricMap(metrics) {
  return Object.fromEntries(metrics.map((metric) => [metric.metric, metric]));
}
function sumMetric(map, names) {
  if (names.some((name) => !map[name] || map[name].error)) return null;
  return names.reduce((sum, name) => sum + map[name].values.reduce((total, item) => total + Number(item.value || 0), 0), 0);
}
function comparison(value, previous) {
  if (value == null || previous == null) return { value, previous, changePercent: null };
  return {
    value,
    previous,
    changePercent: previous === 0 ? (value === 0 ? 0 : null) : Math.round(((value - previous) / previous) * 1000) / 10
  };
}
function localDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
}

async function fetchBusiness(token, locationId, supplied) {
  const fallback = {
    title: cleanReportText(supplied.title, 160) || "Empresa",
    address: formatAddress(supplied.address),
    websiteUri: cleanReportText(supplied.websiteUri, 300)
  };
  try {
    const url = new URL(BUSINESS_INFO_API + "/" + locationId);
    url.searchParams.set("readMask", "name,title,storefrontAddress,websiteUri");
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return fallback;
    return {
      title: cleanReportText(data.title, 160) || fallback.title,
      address: formatAddress(data.storefrontAddress) || fallback.address,
      websiteUri: cleanReportText(data.websiteUri, 300) || fallback.websiteUri
    };
  } catch {
    return fallback;
  }
}

async function buildReport(input) {
  const accountKey = cleanReportText(input.accountKey, 100);
  const locationName = cleanReportText(input.locationName, 300);
  const locationId = normalizeLocationId(input.locationId || locationName);
  const startDate = input.startDate;
  const endDate = input.endDate;
  if (!accountKey || !locationId || !validReportDate(startDate) || !validReportDate(endDate) || startDate > endDate) {
    const error = new Error("Empresa ou período inválido para o relatório.");
    error.status = 400;
    throw error;
  }
  const days = daysBetween(startDate, endDate);
  if (days > 366) {
    const error = new Error("O período do relatório pode ter no máximo 366 dias.");
    error.status = 400;
    throw error;
  }
  if (endDate > addDays(dateToIso(new Date()), 1)) {
    const error = new Error("A data final não pode estar no futuro.");
    error.status = 400;
    throw error;
  }
  const yearAgoStartDate = subtractYear(startDate);
  const yearAgoEndDate = subtractYear(endDate);
  const token = await getGoogleAccessToken(accountKey);

  const [business, currentMetrics, yearAgoMetrics, keywordResult, reviewsResult] = await Promise.all([
    fetchBusiness(token, locationId, input),
    fetchPerformanceMetrics(token, locationId, startDate, endDate),
    fetchPerformanceMetrics(token, locationId, yearAgoStartDate, yearAgoEndDate),
    fetchSearchKeywords(token, locationId, startDate, endDate),
    (async () => {
      try {
        const reviews = await listGoogleReviews(token, { name: locationName || locationId, title: input.title || "" }, false);
        return { reviews, error: null };
      } catch (error) {
        return { reviews: [], error: error.message || "Avaliações indisponíveis." };
      }
    })()
  ]);

  // Comparação preferida: mesmo período do ano anterior. Ficha nova ou sem
  // dado naquele período (vazio, zerado ou erro) cai para o período
  // imediatamente anterior, com o mesmo número de dias.
  let comparisonType = "year-over-year";
  let comparisonStartDate = yearAgoStartDate;
  let comparisonEndDate = yearAgoEndDate;
  let previousMetrics = yearAgoMetrics;
  if (!hasRealData(yearAgoMetrics)) {
    comparisonType = "previous-period";
    comparisonEndDate = addDays(startDate, -1);
    comparisonStartDate = addDays(comparisonEndDate, -(days - 1));
    previousMetrics = await fetchPerformanceMetrics(token, locationId, comparisonStartDate, comparisonEndDate);
  }
  const current = metricMap(currentMetrics);
  const previous = metricMap(previousMetrics);
  const warnings = [];
  const failedCurrent = currentMetrics.filter((metric) => metric.error);
  const failedPrevious = previousMetrics.filter((metric) => metric.error);
  if (failedCurrent.length) {
    warnings.push(failedCurrent.length + " de " + currentMetrics.length + " métricas não retornaram no período. Os totais afetados aparecem como indisponíveis, sem estimativa.");
  }
  if (failedPrevious.length) {
    warnings.push("A comparação ficou parcial porque " + failedPrevious.length + " métrica(s) do período de comparação não retornaram.");
  }
  if (keywordResult.error) warnings.push("Palavras-chave indisponíveis neste momento: " + keywordResult.error);
  if (reviewsResult.error) warnings.push("Resumo de avaliações indisponível neste momento: " + reviewsResult.error);

  const impressions = sumMetric(current, IMPRESSION_METRICS);
  const previousImpressions = sumMetric(previous, IMPRESSION_METRICS);
  const interactions = sumMetric(current, ACTION_METRICS);
  const previousInteractions = sumMetric(previous, ACTION_METRICS);

  const dailyMap = new Map();
  for (let offset = 0; offset < days; offset += 1) {
    dailyMap.set(addDays(startDate, offset), { date: addDays(startDate, offset), impressions: 0, interactions: 0 });
  }
  IMPRESSION_METRICS.forEach((name) => (current[name]?.values || []).forEach((item) => {
    if (dailyMap.has(item.date)) dailyMap.get(item.date).impressions += Number(item.value || 0);
  }));
  ACTION_METRICS.forEach((name) => (current[name]?.values || []).forEach((item) => {
    if (dailyMap.has(item.date)) dailyMap.get(item.date).interactions += Number(item.value || 0);
  }));

  const starMap = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
  const periodReviews = reviewsResult.reviews.filter((review) => {
    const date = localDate(review.createTime);
    return date >= startDate && date <= endDate;
  });
  const stars = periodReviews.map((review) => starMap[review.starRating] || Number(review.starRating) || 0).filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    business,
    period: {
      startDate, endDate, days, comparisonType, comparisonStartDate, comparisonEndDate,
      previousStartDate: comparisonStartDate, previousEndDate: comparisonEndDate
    },
    summary: {
      impressions: comparison(impressions, previousImpressions),
      interactions: comparison(interactions, previousInteractions),
      websiteClicks: comparison(sumMetric(current, ["WEBSITE_CLICKS"]), sumMetric(previous, ["WEBSITE_CLICKS"])),
      calls: comparison(sumMetric(current, ["CALL_CLICKS"]), sumMetric(previous, ["CALL_CLICKS"])),
      directions: comparison(sumMetric(current, ["BUSINESS_DIRECTION_REQUESTS"]), sumMetric(previous, ["BUSINESS_DIRECTION_REQUESTS"])),
      messages: comparison(sumMetric(current, ["MESSAGING_CLICKS"]), sumMetric(previous, ["MESSAGING_CLICKS"])),
      extra: Object.fromEntries(EXTRA_METRICS
        .map(([key, metric]) => [key, comparison(sumMetric(current, [metric]), sumMetric(previous, [metric]))])
        .filter(([, value]) => (value.value || 0) > 0 || (value.previous || 0) > 0))
    },
    breakdown: {
      search: sumMetric(current, ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"]),
      maps: sumMetric(current, ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"]),
      mobile: sumMetric(current, ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"]),
      desktop: sumMetric(current, ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS"])
    },
    daily: impressions == null ? [] : [...dailyMap.values()],
    keywords: {
      startMonth: keywordResult.startMonth,
      endMonth: keywordResult.endMonth,
      items: keywordResult.keywords.slice(0, 30),
      total: keywordResult.keywords.length,
      error: keywordResult.error
    },
    reviews: {
      count: reviewsResult.error ? null : periodReviews.length,
      average: reviewsResult.error || !stars.length ? null : Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 100) / 100,
      answered: reviewsResult.error ? null : periodReviews.filter((review) => review.hasReply).length,
      pending: reviewsResult.error ? null : periodReviews.filter((review) => !review.hasReply).length,
      total: reviewsResult.error ? null : reviewsResult.reviews.length,
      error: reviewsResult.error
    },
    warnings
  };
}

export async function buildPerformanceReport(input) {
  const key = ["yoy-v3", input.accountKey, normalizeLocationId(input.locationId || input.locationName), input.startDate, input.endDate].join("|");
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.report;
  const report = await buildReport(input);
  cache.set(key, { at: Date.now(), report });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return report;
}
