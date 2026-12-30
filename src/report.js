(() => {
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const number = (value) => value == null ? "—" : Number(value).toLocaleString("pt-BR");
  const date = (value) => value ? new Date(value + "T12:00:00").toLocaleDateString("pt-BR") : "—";
  const delta = (item, comparisonType) => {
    if (!item || item.changePercent == null) return '<span class="rsa-report-delta is-neutral">sem comparação</span>';
    const value = item.changePercent;
    const sign = value > 0 ? "+" : "";
    const cls = value > 0 ? "is-up" : value < 0 ? "is-down" : "is-neutral";
    const arrow = value > 0 ? "▲" : value < 0 ? "▼" : "●";
    return `<span class="rsa-report-delta ${cls}">${arrow} ${sign}${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% vs. ${comparisonType === "year-over-year" ? "mesmo período do ano anterior" : "período anterior"}</span>`;
  };
  const card = (label, item, note, comparisonType) => `
    <article class="rsa-report-card">
      <span>${esc(label)}</span>
      <strong>${number(item?.value)}</strong>
      ${delta(item, comparisonType)}
      ${note ? `<small>${esc(note)}</small>` : ""}
    </article>`;

  function render(container, report, options = {}) {
    const business = report.business || {};
    const period = report.period || {};
    const summary = report.summary || {};
    const breakdown = report.breakdown || {};
    const daily = report.daily || [];
    const keywords = report.keywords || {};
    const reviews = report.reviews || {};
    const maxDaily = Math.max(1, ...daily.map((item) => Number(item.impressions || 0)));
    const labelEvery = Math.max(1, Math.ceil(daily.length / 10));
    const keywordItems = (keywords.items || []).slice(0, 20);
    const maxKeyword = Math.max(1, ...keywordItems.map((item) => Number(item.value ?? item.threshold ?? 0)));
    const generated = report.generatedAt
      ? new Date(report.generatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
      : "";
    document.title = `Relatório ${business.title || "empresa"} ${date(period.startDate)} a ${date(period.endDate)}`;

    container.innerHTML = `
      <article class="rsa-report ${options.dark ? "rsa-report--dark" : ""}">
        <header class="rsa-report-head">
          <div>
            <div class="rsa-report-kicker">RSA Digital Consultoria</div>
            <h1>Desempenho no Google</h1>
            <h2>${esc(business.title || "Empresa")}</h2>
            ${business.address ? `<p>${esc(business.address)}</p>` : ""}
            ${business.websiteUri ? `<p>${esc(business.websiteUri)}</p>` : ""}
          </div>
          <div class="rsa-report-period">
            <span>Período analisado</span>
            <strong>${date(period.startDate)} a ${date(period.endDate)}</strong>
            <small>${number(period.days)} dias · ${period.comparisonType === "year-over-year"
              ? `comparado ao mesmo período do ano anterior (${date(period.comparisonStartDate || period.previousStartDate)} a ${date(period.comparisonEndDate || period.previousEndDate)})`
              : `sem dados do ano anterior, comparado ao período anterior (${date(period.comparisonStartDate || period.previousStartDate)} a ${date(period.comparisonEndDate || period.previousEndDate)})`}</small>
            ${generated ? `<small>Gerado em ${esc(generated)}</small>` : ""}
          </div>
        </header>

        ${(report.warnings || []).length ? `<div class="rsa-report-warning"><strong>Relatório parcial.</strong> ${(report.warnings || []).map(esc).join(" ")}</div>` : ""}

        <section>
          <h3>Resumo do período</h3>
          <div class="rsa-report-grid">
            ${card("Visualizações na Pesquisa e no Maps", summary.impressions, "", period.comparisonType)}
            ${card("Interações totais", summary.interactions, "Site, ligações, rotas e mensagens", period.comparisonType)}
            ${card("Cliques no site", summary.websiteClicks, "", period.comparisonType)}
            ${card("Cliques para ligar", summary.calls, "", period.comparisonType)}
            ${card("Solicitações de rota", summary.directions, "", period.comparisonType)}
            ${card("Cliques em mensagens", summary.messages, "", period.comparisonType)}
            ${summary.extra?.bookings ? card("Reservas pelo Google", summary.extra.bookings, "", period.comparisonType) : ""}
            ${summary.extra?.foodOrders ? card("Pedidos de comida", summary.extra.foodOrders, "", period.comparisonType) : ""}
            ${summary.extra?.foodMenuClicks ? card("Cliques no cardápio", summary.extra.foodMenuClicks, "", period.comparisonType) : ""}
          </div>
        </section>

        <section class="rsa-report-two">
          <div class="rsa-report-box">
            <h3>Onde a empresa foi vista</h3>
            <dl class="rsa-report-list">
              <div><dt>Pesquisa do Google</dt><dd>${number(breakdown.search)}</dd></div>
              <div><dt>Google Maps</dt><dd>${number(breakdown.maps)}</dd></div>
              <div><dt>Celular</dt><dd>${number(breakdown.mobile)}</dd></div>
              <div><dt>Computador</dt><dd>${number(breakdown.desktop)}</dd></div>
            </dl>
          </div>
          <div class="rsa-report-box">
            <h3>Avaliações no período</h3>
            ${reviews.error ? `<p class="rsa-report-note">Resumo indisponível: ${esc(reviews.error)}</p>` : `
              <dl class="rsa-report-list">
                <div><dt>Novas avaliações</dt><dd>${number(reviews.count)}</dd></div>
                <div><dt>Nota média do período</dt><dd>${reviews.average == null ? "—" : Number(reviews.average).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + " ★"}</dd></div>
                <div><dt>Respondidas</dt><dd>${number(reviews.answered)}</dd></div>
                <div><dt>Sem resposta</dt><dd>${number(reviews.pending)}</dd></div>
                <div><dt>Total histórico na ficha</dt><dd>${number(reviews.total)}</dd></div>
              </dl>`}
          </div>
        </section>

        <section>
          <h3>Visualizações por dia</h3>
          ${daily.length ? `<div class="rsa-report-chart" role="img" aria-label="Gráfico de visualizações diárias no período">
            ${daily.map((item, index) => `
              <div class="rsa-report-bar-wrap" title="${date(item.date)}: ${number(item.impressions)} visualizações e ${number(item.interactions)} interações">
                <div class="rsa-report-bar" style="height:${Math.max(2, Number(item.impressions || 0) / maxDaily * 100)}%"></div>
                <span>${index % labelEvery === 0 || index === daily.length - 1 ? esc(item.date.slice(8, 10) + "/" + item.date.slice(5, 7)) : ""}</span>
              </div>`).join("")}
          </div>` : `<p class="rsa-report-note">O gráfico diário ficou indisponível porque parte das métricas de visualização não retornou.</p>`}
        </section>

        <section>
          <h3>Termos que encontraram a empresa</h3>
          <p class="rsa-report-note">O Google agrupa as palavras-chave por mês, não por dia. Esta lista considera ${esc(keywords.startMonth || "")} a ${esc(keywords.endMonth || "")}. Quando o volume é baixo, o Google mostra apenas um limiar, indicado como “menos de”.</p>
          ${keywords.error ? `<p class="rsa-report-note">Palavras-chave indisponíveis: ${esc(keywords.error)}</p>` :
            keywordItems.length ? `<div class="rsa-report-keywords">
              ${keywordItems.map((item) => `
                <div class="rsa-report-keyword">
                  <span>${esc(item.keyword)}</span>
                  <div><i style="width:${Math.max(2, Number(item.value ?? item.threshold ?? 0) / maxKeyword * 100)}%"></i></div>
                  <strong>${item.value != null ? number(item.value) : item.threshold != null ? "menos de " + number(item.threshold) : "—"}</strong>
                </div>`).join("")}
            </div>
            ${keywords.total > keywordItems.length ? `<p class="rsa-report-note">Mostrando os ${keywordItems.length} termos principais de ${number(keywords.total)} retornados pelo Google.</p>` : ""}` :
            `<p class="rsa-report-note">O Google não retornou termos para os meses do período.</p>`}
        </section>

        <footer class="rsa-report-foot">
          Fonte: APIs oficiais do Perfil da Empresa no Google. Os dados de desempenho podem levar alguns dias para consolidar, por isso os dias mais recentes podem mudar em uma nova consulta. Relatório preparado pela RSA Digital Consultoria.
        </footer>
      </article>`;
  }

  window.RSAReport = { render };
})();
