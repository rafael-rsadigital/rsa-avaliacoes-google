/* Navegação modular: não substitui nem altera os fluxos atuais de avaliações/publicações. */
(() => {
  const wrap = document.querySelector(".wrap");
  const header = wrap?.querySelector(":scope > .top");
  const main = wrap?.querySelector(":scope > main");
  const footer = wrap?.querySelector(":scope > .foot");
  if (!wrap || !header || !main || wrap.dataset.navigationReady === "true") return;
  wrap.dataset.navigationReady = "true";

  let adminAccessKey = "";

  const sidebar = document.createElement("aside");
  sidebar.className = "app-sidebar";
  sidebar.innerHTML = `
    <div class="app-sidebar-brand">
      <div class="app-sidebar-mark">RSA</div>
      <div><div class="app-sidebar-title">RSA DIGITAL</div><div class="app-sidebar-subtitle">Central Google</div></div>
    </div>
    <nav class="app-nav" aria-label="Menu principal">
      <div class="app-nav-label">Gestão</div>
      <button class="app-nav-link active" type="button" data-view="overview"><span class="app-nav-icon">⌂</span>Visão geral</button>
      <button class="app-nav-link" type="button" data-view="health"><span class="app-nav-icon">♥</span>Negócios</button>
      <button class="app-nav-link" type="button" data-view="reviews"><span class="app-nav-icon">☆</span>Avaliações<span class="app-nav-meta">Ativo</span></button>
      <a class="app-nav-link" href="/fotos.html" style="text-decoration:none"><span class="app-nav-icon">▧</span>Fotos e vídeos</a>
      <button class="app-nav-link" type="button" data-view="publications"><span class="app-nav-icon">▧</span>Publicações<span class="app-nav-meta">Ativo</span></button>
      <div class="app-nav-label">Inteligência</div>
      <button class="app-nav-link" type="button" data-view="prospecting"><span class="app-nav-icon">◎</span>Prospecção</button>
      <button class="app-nav-link" type="button" data-view="reports"><span class="app-nav-icon">▥</span>Relatórios</button>
      <button class="app-nav-link" type="button" data-view="proposals"><span class="app-nav-icon">▤</span>Propostas</button>
      <div class="app-nav-label">Configuração</div>
      <button class="app-nav-link" type="button" data-view="claim"><span class="app-nav-icon">⚑</span>Reivindicar acesso</button>
      <button class="app-nav-link" type="button" data-view="create"><span class="app-nav-icon">＋</span>Criar empresa</button>
      <button class="app-nav-link" type="button" data-view="accounts"><span class="app-nav-icon">⚙</span>Contas Google</button>
    </nav>
    <div class="app-sidebar-foot">Ferramentas oficiais do Google<br>Ambiente RSA Digital</div>`;
  const content = document.createElement("div");
  content.className = "app-content";
  const menuToggle = document.createElement("button");
  menuToggle.className = "nav-menu-toggle";
  menuToggle.type = "button";
  menuToggle.setAttribute("aria-label", "Abrir menu");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.innerHTML = "☰";
  const backdrop = document.createElement("div");
  backdrop.className = "nav-menu-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  wrap.insertBefore(sidebar, header);
  document.body.appendChild(backdrop);
  wrap.appendChild(content);
  header.insertBefore(menuToggle, header.firstChild);

  function closeMenu() {
    sidebar.classList.remove("is-open");
    backdrop.classList.remove("is-visible");
    document.body.classList.remove("nav-menu-lock");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Abrir menu");
    menuToggle.innerHTML = "☰";
  }
  function openMenu() {
    sidebar.classList.add("is-open");
    backdrop.classList.add("is-visible");
    document.body.classList.add("nav-menu-lock");
    menuToggle.setAttribute("aria-expanded", "true");
    menuToggle.setAttribute("aria-label", "Fechar menu");
    menuToggle.innerHTML = "×";
  }
  menuToggle.addEventListener("click", () => sidebar.classList.contains("is-open") ? closeMenu() : openMenu());
  backdrop.addEventListener("click", closeMenu);
  document.addEventListener("keydown", event => { if (event.key === "Escape") closeMenu(); });
  [header, main, footer].filter(Boolean).forEach(node => content.appendChild(node));

  const title = main.querySelector("h1");
  const intro = main.querySelector(".intro");
  if (title) title.textContent = "Central de gestão Google";
  if (intro) intro.textContent = "Gerencie as fichas, avaliações e publicações das empresas conectadas à RSA Digital.";

  const panel = main.querySelector(".panel");
  const appBox = document.getElementById("appBox");
  const reviewsSection = document.getElementById("reviewsSection");
  const publicationsSection = document.getElementById("publicationsSection");
  const dashboard = document.createElement("section");
  dashboard.className = "nav-dashboard";
  dashboard.innerHTML = `
    <div class="nav-dashboard-grid">
      <article class="nav-dashboard-card"><h3>Envios dos clientes</h3><p id="navCompanySummary">Fotos e vídeos recebidos nos últimos 7 dias.</p><div id="navRecentPhotos"></div><button class="btn secondary" type="button" data-go="health">Negócios</button></article>
      <article class="nav-dashboard-card"><h3>Avaliações pendentes</h3><p id="navPendingSummary">Carregando pendências de todas as fichas.</p><div id="navPendingList"></div><button class="btn secondary" type="button" data-go="reviews">Abrir avaliações</button></article>
      <article class="nav-dashboard-card"><h3>Postagens agendadas</h3><p id="navScheduledSummary">Carregando a fila de postagens.</p><div id="navScheduledList"></div><button class="btn secondary" type="button" data-go="publications">Abrir publicações</button></article>
      <article class="nav-dashboard-card"><h3>Saúde do sistema</h3><p id="navHealthSummary">Verificando contas e conexões.</p><div id="navHealthList"></div><button class="btn secondary" type="button" data-go="accounts">Gerenciar contas</button></article>
    </div>`;
  const placeholder = document.createElement("section");
  placeholder.className = "nav-placeholder nav-section-hidden";
  placeholder.setAttribute("aria-live", "polite");
  if (panel) {
    const tabs = panel.querySelector(".nav-tabs");
    if (tabs) tabs.classList.add("nav-section-hidden");
    panel.insertBefore(dashboard, appBox || panel.firstChild);
    panel.insertBefore(placeholder, appBox || panel.firstChild);
  }

  const descriptions = {

    reports: {
      kicker: "Módulo em desenvolvimento",
      title: "Relatórios de desempenho",
      text: "Este módulo reunirá os indicadores fornecidos pelas APIs oficiais do Google. A disponibilidade de cada métrica será validada antes de exibi-la, sem estimativas apresentadas como dados reais.",
      items: ["Visualizações e interações do perfil", "Cliques no site, ligações e rotas, quando disponíveis", "Comparativo entre períodos e histórico de publicações"]
    },
    audit: {
      kicker: "Módulo em desenvolvimento",
      title: "Auditoria e otimização",
      text: "A auditoria analisará os dados efetivamente retornados pelo Google e organizará recomendações de melhoria, sem alterar a ficha automaticamente.",
      items: ["Categorias, informações e serviços cadastrados", "Campos ausentes ou incompletos", "Sugestões de otimização e plano de ação"]
    },
    create: {
      kicker: "Módulo em desenvolvimento",
      title: "Criar uma nova empresa",
      text: "O cadastro será um fluxo separado da gestão das fichas existentes. A criação pela API não garante verificação nem publicação imediata no Google; esses estados serão apresentados separadamente.",
      items: ["Escolher a conta Google que será proprietária", "Preencher nome, categoria, endereço ou área de atendimento", "Criar a ficha e acompanhar as etapas posteriores de verificação"]
    },
    accounts: {
      kicker: "Acesso e autorizações",
      title: "Contas Google",
      text: "Consulte as contas autorizadas e as fichas acessíveis por cada uma. A consulta usa a chave administrativa no servidor; tokens de acesso e atualização nunca são enviados ao navegador.",
      items: ["Visualizar contas conectadas e seus rótulos", "Conferir quantas fichas cada conta consegue acessar", "Adicionar novas contas pelo fluxo OAuth seguro"]
    }
  };


  let overviewLoaded = false;
  async function loadOverview() {
    if (overviewLoaded) return;
    overviewLoaded = true;
    try {
      const res = await fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cutoffs: reviewCutoffs() }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Não foi possível carregar a caixa de entrada.");
      const fmt = value => value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      const stars = { FIVE: 5, FOUR: 4, THREE: 3, TWO: 2, ONE: 1 };
      const pendingSummary = document.getElementById("navPendingSummary");
      const pendingList = document.getElementById("navPendingList");
      if (pendingSummary) pendingSummary.textContent = data.managerSetup?.needsActivation
        ? data.managerSetup.message
        : data.pendingCount + " avaliação(ões) sem resposta em " + data.locationsCount + " ficha(s). Mais recentes:";
      if (pendingList) pendingList.innerHTML = (data.pendingRecent || []).slice(0, 8).map(r =>
        '<p style="margin:8px 0"><strong>' + (r.businessName || "") + '</strong> · ' + (stars[r.starRating] || "") + '★ · ' + fmt(r.createTime) + '<br>' +
        (r.reviewerPhotoUrl ? '<img src="' + r.reviewerPhotoUrl + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" style="width:22px;height:22px;border-radius:50%;object-fit:cover;vertical-align:-6px;margin-right:6px">' : '') +
        '<span>' + (r.reviewer || "") + '</span></p>').join("") || "<p>Nenhuma pendência.</p>";
      const scheduledSummary = document.getElementById("navScheduledSummary");
      const scheduledList = document.getElementById("navScheduledList");
      if (scheduledSummary) scheduledSummary.textContent = (data.scheduled || []).length + " postagem(ns) agendada(s). Próximas:";
      if (scheduledList) scheduledList.innerHTML = (data.scheduled || []).slice(0, 8).map(p =>
        '<p style="margin:8px 0"><strong>' + (p.businessName || "") + '</strong> · ' + fmt(p.scheduledTime) + '<br><span>' + String(p.summary || "").slice(0, 90) + '</span></p>').join("") || "<p>Nenhuma postagem agendada.</p>";
      const healthSummary = document.getElementById("navHealthSummary");
      const healthList = document.getElementById("navHealthList");
      const errors = (data.health || []).filter(h => h.status !== "connected");
      if (healthSummary) healthSummary.textContent = errors.length
        ? "Atenção: " + errors.length + " conta(s) com problema."
        : data.managerSetup?.needsActivation
          ? "Conta conectada. Falta ativar as fichas em Meu plano e fichas."
          : "Contas conectadas e respondendo.";
      if (healthList) healthList.innerHTML = (data.health || []).map(h =>
        '<p style="margin:8px 0"><strong>' + (h.label || "") + '</strong><br><span>' + (h.status === "connected"
          ? h.locations + " ficha(s) na conta" + (h.activeLocations != null ? ", " + h.activeLocations + " ativa(s) no plano" : "") + ", conectada há " + h.connectedDays + " dia(s)."
          : (h.message || "Erro de conexão.")) + '</span></p>').join("");
      const recentBox = document.getElementById("navRecentPhotos");
      if (recentBox) {
        const uploads = data.recentUploads || [];
        recentBox.innerHTML = uploads.length
          ? uploads.map(u => {
              const day = new Date(u.day + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
              return '<p style="margin:8px 0"><a href="/fotos.html?location=' + encodeURIComponent(u.locationName || "") + '"><strong>' + (u.businessName || "") + '</strong></a> · ' + day + ' · ' + u.count + (u.count === 1 ? " arquivo" : " arquivos") + '</p>';
            }).join("")
          : "<p>Nenhum envio nos últimos 7 dias.</p>";
      }
      const badge = sidebar.querySelector('[data-view="reviews"] .app-nav-meta');
      if (badge) badge.textContent = data.pendingCount ? String(data.pendingCount) : "Ativo";
    } catch (error) {
      overviewLoaded = false;
      const el = document.getElementById("navPendingSummary");
      if (el) el.textContent = error.message;
    }
  }
  function updateCompanySummary() {
    const summary = document.getElementById("navCompanySummary");
    if (!summary) return;
    const count = typeof locations !== "undefined" && Array.isArray(locations) ? locations.length : 0;
    summary.textContent = "Fotos e vídeos recebidos nos últimos 7 dias, agrupados por empresa.";
  }

  function formatAddress(address) {
    if (!address) return "Endereço não informado pelo Google";
    if (typeof address === "string") return address;
    return [
      ...(address.addressLines || []),
      address.locality,
      address.administrativeArea,
      address.postalCode
    ].filter(Boolean).join(", ") || "Endereço não informado pelo Google";
  }



  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    return new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-leaflet]')) {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        css.dataset.leaflet = "1";
        document.head.appendChild(css);
      }
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = () => resolve(window.L);
      script.onerror = () => reject(new Error("Não foi possível carregar o mapa."));
      document.head.appendChild(script);
    });
  }



  function printWithTitle(title) {
    const original = document.title;
    document.title = title;
    window.print();
    setTimeout(() => { document.title = original; }, 500);
  }
  function geogridSidebarHtml(data) {
    const items = (data.competitors || []).map((item, index) =>
      '<div class="geogrid-competitor' + (item.isTarget ? ' is-target' : '') + '">' +
      '<span class="geogrid-competitor-rank">' + (index + 1) + '</span>' +
      '<div><strong>' + item.name + '</strong><small>Top 3 em ' + item.top3 + ' ponto(s) · 1º em ' + item.first + ' · média ' + item.average + (item.reviews !== null && item.reviews !== undefined ? ' · ' + String(item.rating).replace('.', ',') + '★ (' + item.reviews + ' avaliações)' : '') + '</small></div></div>').join("");
    return '<aside class="geogrid-sidebar"><h3>Quem aparece no top 3</h3>' + (items || '<p class="cutoff-msg">Nenhum concorrente resolvido.</p>') + '</aside>';
  }

  async function renderGeogridMap(el, data, onMapClick) {
    const L = await loadLeaflet();
    const center = data.points[Math.floor(data.points.length / 2)];
    const map = L.map(el, { scrollWheelZoom: false }).setView([center.latitude, center.longitude], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(map);
    const bounds = [];
    for (const point of data.points) {
      const kind = !point.rank ? "bad" : point.rank <= 3 ? "ok" : point.rank <= 10 ? "warn" : "bad";
      const icon = L.divIcon({
        className: "geogrid-divicon",
        html: '<div class="geogrid-pin is-' + kind + '">' + (point.rank || "—") + '</div>',
        iconSize: [44, 44],
        iconAnchor: [22, 22]
      });
      const topList = (point.top || []).map((item) =>
        item.rank + "º " + (item.isTarget ? "<strong>" + item.name + "</strong>" : item.name)).join("<br>");
      L.marker([point.latitude, point.longitude], { icon })
        .addTo(map)
        .bindPopup("<strong>" + (point.rank ? "Posição " + point.rank : "Fora do top 20") + "</strong> para " + data.keyword +
          (topList ? "<br><br>" + topList : ""));
      bounds.push([point.latitude, point.longitude]);
    }
    map.fitBounds(bounds, { padding: [36, 36] });
    if (onMapClick) map.on("click", (event) => onMapClick(event.latlng));
    setTimeout(() => map.invalidateSize(), 60);
  }

  function reviewCutoffs() {
    try { return JSON.parse(localStorage.getItem("rsa:reviewCutoffs") || "{}"); } catch { return {}; }
  }
  function setReviewCutoff(locationName, date) {
    const cutoffs = reviewCutoffs();
    if (date) cutoffs[locationName] = date; else delete cutoffs[locationName];
    localStorage.setItem("rsa:reviewCutoffs", JSON.stringify(cutoffs));
  }

  function selectLocationByName(name) {
    const select = document.getElementById("locationSelect");
    if (!select || !name) return;
    const list = typeof locations !== "undefined" && Array.isArray(locations) ? locations : [];
    const index = list.findIndex(loc => loc.name === name);
    if (index >= 0) {
      select.value = String(index);
      select.dispatchEvent(new Event("change"));
    }
  }


  function renderCompany(row) {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "health-panel";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "health-action";
    back.textContent = "← Voltar para Negócios";
    back.addEventListener("click", () => renderHealth());
    section.append(back);

    const header = document.createElement("div");
    header.className = "company-header";
    const avatar = document.createElement("div");
    avatar.className = "company-avatar";
    avatar.textContent = (row.title || "?").trim().charAt(0).toUpperCase();
    const copy = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = row.title;
    const sub = document.createElement("p");
    const statusLabel = row.status === "ok" ? "Em dia" : row.status === "warn" ? "Em atenção" : "Com gap";
    sub.innerHTML = '<span class="health-chip is-' + row.status + '">' + statusLabel + '</span> <span class="company-account">' + (row.accountLabel || "") + '</span>';
    copy.append(title, sub);
    header.append(avatar, copy);
    section.append(header);

    const tabs = document.createElement("div");
    tabs.className = "company-tabs";
    const content = document.createElement("div");
    const daysLabel = days => days === null || days === undefined ? "nunca" : days === 0 ? "hoje" : days === 1 ? "1 dia" : days + " dias";

    function showOverview() {
      content.innerHTML =
        '<div class="dash-section-title">Saúde da ficha</div><div class="dash-grid">' +
        '<article class="dash-card"><strong>' + daysLabel(row.lastPostDays) + '</strong><span>Sem postagem</span><small>' + (row.nextPostAt ? "Próxima em " + new Date(row.nextPostAt).toLocaleDateString("pt-BR") : "Sem próxima agendada") + '</small></article>' +
        '<article class="dash-card"><strong>' + daysLabel(row.lastMediaDays) + '</strong><span>Sem mídia na galeria</span><small>' + row.mediaCount + ' mídias no total</small></article>' +
        '<article class="dash-card"><strong>' + daysLabel(row.lastReviewDays) + '</strong><span>Sem avaliação nova</span><small>' + row.pendingReviews + ' sem resposta</small></article>' +
        '<article class="dash-card"><strong>' + row.postsLive + '</strong><span>Postagens publicadas</span><small>' + row.scheduledCount + ' agendadas</small></article></div>' +
        '<div class="dash-section-title">Desempenho · últimos 30 dias</div><div class="company-performance">Carregando desempenho...</div>' +
        '<div class="dash-section-title">Corte de backlog de avaliações</div>' +
        '<div class="cutoff-box"><p>Avaliações sem resposta anteriores a esta data não contam como pendência. Use para backlog antigo que não vale cutucar.</p>' +
        '<input type="date" class="cutoff-date" value="' + (reviewCutoffs()[row.name] || "") + '">' +
        '<button type="button" class="btn primary cutoff-save">Salvar corte</button>' +
        '<button type="button" class="btn secondary cutoff-clear">Limpar</button>' +
        '<span class="cutoff-msg"></span></div>';
      const cutoffDate = content.querySelector(".cutoff-date");
      const cutoffMsg = content.querySelector(".cutoff-msg");
      content.querySelector(".cutoff-save").addEventListener("click", () => {
        setReviewCutoff(row.name, cutoffDate.value);
        cutoffMsg.textContent = cutoffDate.value ? "Corte salvo. Atualize Negócios para recalcular." : "Informe uma data.";
      });
      content.querySelector(".cutoff-clear").addEventListener("click", () => {
        setReviewCutoff(row.name, "");
        cutoffDate.value = "";
        cutoffMsg.textContent = "Corte removido.";
      });
      // Edições do Google aguardando revisão e alertas em tempo real da
      // ficha. Só aparecem quando há algo; aceitar/recusar passa por prévia.
      const updatesBox = document.createElement("div");
      content.append(updatesBox);
      const adminCall = async (action, extra = {}) => {
        const response = await fetch("/api/google/admin", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, accountKey: row.accountKey, locationName: row.name, ...extra })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível concluir.");
        return data;
      };
      const escHtml = value => String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      const shortValue = value => {
        const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
        return text.length > 140 ? text.slice(0, 140) + "..." : text;
      };
      adminCall("location-profile", { sections: ["googleUpdates"] }).then(details => {
        const updates = details.googleUpdates || {};
        if (!updates.hasUpdates) return;
        const fields = updates.diffMask || [];
        const box = document.createElement("div");
        box.innerHTML = '<div class="dash-section-title">Edições do Google para revisar</div>' +
          '<div class="cutoff-box"><p>O Google ou um usuário sugeriu mudanças nesta ficha. Aceitar grava os valores sugeridos; recusar mantém os da empresa.</p>' +
          '<ul style="margin:8px 0;padding-left:18px">' + fields.map(field =>
            '<li><strong>' + escHtml(field) + '</strong><br>Empresa: ' + escHtml(shortValue(field.split(".").reduce((acc, key) => acc?.[key], updates.merchant))) +
            '<br>Sugerido: ' + escHtml(shortValue(field.split(".").reduce((acc, key) => acc?.[key], updates.google))) + '</li>').join("") + '</ul>' +
          '<button type="button" class="btn secondary upd-accept">Ver prévia para aceitar</button>' +
          '<button type="button" class="btn secondary upd-reject">Ver prévia para recusar</button>' +
          '<button type="button" class="btn primary upd-confirm" disabled>Confirmar</button>' +
          '<span class="cutoff-msg upd-msg"></span></div>';
        updatesBox.append(box);
        const msg = box.querySelector(".upd-msg");
        const confirmBtn = box.querySelector(".upd-confirm");
        const wireDecision = (selector, decision, label) => {
          box.querySelector(selector).addEventListener("click", async () => {
            try {
              const preview = await adminCall("location-google-updates", { decision, confirm: false });
              msg.textContent = "Prévia para " + label + ": " + (preview.changes || []).map(c => c.field).join(", ") + ". Nada gravado ainda.";
              confirmBtn.disabled = false;
              confirmBtn.onclick = async () => {
                try {
                  await adminCall("location-google-updates", { decision, confirm: true });
                  msg.textContent = decision === "accept" ? "Edições aceitas e gravadas." : "Edições recusadas; valores da empresa mantidos.";
                  confirmBtn.disabled = true;
                } catch (error) { msg.textContent = error.message; }
              };
            } catch (error) { msg.textContent = error.message; }
          });
        };
        wireDecision(".upd-accept", "accept", "aceitar");
        wireDecision(".upd-reject", "reject", "recusar");
      }).catch(() => {});
      adminCall("profile-events").then(data => {
        const locationId = String(row.name || "").split("/locations/")[1] || "";
        const events = (data.events || []).filter(event => event.locationId === locationId).slice(0, 8);
        if (!events.length) return;
        const labels = { NEW_REVIEW: "Avaliação nova", UPDATED_REVIEW: "Avaliação atualizada",
          GOOGLE_UPDATE: "Edição do Google", NEW_CUSTOMER_MEDIA: "Foto ou vídeo de cliente",
          DUPLICATE_LOCATION: "Ficha duplicada detectada", VOICE_OF_MERCHANT_UPDATED: "Verificação atualizada" };
        const box = document.createElement("div");
        box.innerHTML = '<div class="dash-section-title">Alertas em tempo real</div><div class="cutoff-box">' +
          events.map(event => '<p style="margin:6px 0"><strong>' + escHtml(labels[event.type] || event.type) + '</strong> · ' +
            escHtml(new Date(event.receivedAt).toLocaleString("pt-BR")) + '</p>').join("") + '</div>';
        updatesBox.append(box);
      }).catch(() => {});

      fetch("/api/google/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "performance-report", accountKey: row.accountKey, locationName: row.name, locationId: row.name, title: row.title,
          startDate: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
          endDate: new Date().toISOString().slice(0, 10) })
      }).then(r => r.json()).then(data => {
        const box = content.querySelector(".company-performance");
        if (!box) return;
        const report = data.report || data;
        const summary = report.summary || {};
        const fmt = (item) => {
          if (!item || item.value === null || item.value === undefined) return "—";
          const change = item.changePercent;
          const suffix = change === null || change === undefined ? "" :
            ' <small style="color:' + (change >= 0 ? "#15803d" : "#dc2626") + ';font-size:12px">' +
            (change >= 0 ? "▲ " : "▼ ") + Math.abs(change).toLocaleString("pt-BR") + '%</small>';
          return Number(item.value).toLocaleString("pt-BR") + suffix;
        };
        if (!summary.impressions && !summary.interactions) { box.textContent = "Desempenho disponível na aba Relatórios."; return; }
        const breakdown = report.breakdown || {};
        const keywords = (report.keywords?.items || []).slice(0, 5);
        box.innerHTML = '<div class="dash-grid">' +
          '<article class="dash-card"><strong>' + fmt(summary.impressions) + '</strong><span>Visualizações</span></article>' +
          '<article class="dash-card"><strong>' + fmt(summary.interactions) + '</strong><span>Interações</span></article>' +
          '<article class="dash-card"><strong>' + fmt(summary.websiteClicks) + '</strong><span>Cliques no site</span></article>' +
          '<article class="dash-card"><strong>' + fmt(summary.calls) + '</strong><span>Ligações</span></article>' +
          '<article class="dash-card"><strong>' + fmt(summary.directions) + '</strong><span>Rotas</span></article>' +
          '<article class="dash-card"><strong>' + fmt(summary.messages) + '</strong><span>Mensagens</span></article></div>' +
          '<p class="cutoff-msg">' + (report.period?.comparisonType === "year-over-year" ? "Comparado ao mesmo período do ano anterior. " : "Sem dados do ano anterior: comparado ao período anterior. ") + 'Busca: ' + (breakdown.search?.toLocaleString("pt-BR") ?? "—") +
          ' · Maps: ' + (breakdown.maps?.toLocaleString("pt-BR") ?? "—") +
          ' · Celular: ' + (breakdown.mobile?.toLocaleString("pt-BR") ?? "—") +
          ' · Computador: ' + (breakdown.desktop?.toLocaleString("pt-BR") ?? "—") + '.</p>' +
          (keywords.length ? '<p class="cutoff-msg">Buscas que trouxeram a ficha: ' +
            keywords.map(k => k.keyword + (k.value !== null && k.value !== undefined ? " (" + k.value + ")" : "")).join(" · ") + '</p>' : '');
      }).catch(() => {
        const box = content.querySelector(".company-performance");
        if (box) box.textContent = "Não foi possível carregar o desempenho agora.";
      });
    }
    function showAction(label, text, action) {
      content.innerHTML = "";
      const card = document.createElement("div");
      card.className = "nav-placeholder-card";
      const h = document.createElement("h2"); h.textContent = label;
      const p = document.createElement("p"); p.textContent = text;
      const button = document.createElement("button");
      button.type = "button"; button.className = "btn primary"; button.textContent = "Abrir " + label.toLowerCase();
      button.style.marginTop = "14px";
      button.addEventListener("click", action);
      card.append(h, p, button);
      content.append(card);
    }

    function showGeogrid() {
      let prospect = null;
      let manualCenter = null;
      content.innerHTML =
        '<div class="cutoff-box"><p>Mapa de posicionamento por palavra-chave. O centro nasce no endereço da empresa; informe outra cidade ou clique no mapa para mover o centro. Clique num pino para ver quem está em 1º, 2º e 3º naquele ponto.</p>' +
        '<input type="text" class="geogrid-keyword companies-search" placeholder="Palavra-chave, ex.: oficina mecânica">' +
        '<select class="geogrid-radius companies-search"><option value="1">Raio 1 km</option><option value="2">Raio 2 km</option><option value="3" selected>Raio 3 km</option><option value="5">Raio 5 km</option><option value="10">Raio 10 km</option></select>' +
        '<select class="geogrid-size companies-search"><option value="3">Grade 3x3</option><option value="5" selected>Grade 5x5</option><option value="7">Grade 7x7</option><option value="9">Grade 9x9</option></select>' +
        '<input type="text" class="geogrid-center companies-search" placeholder="Centro opcional: cidade ou bairro, ex.: Taubaté SP">' +
        '<button type="button" class="btn primary geogrid-run">Gerar mapa</button>' +
        '<span class="cutoff-msg geogrid-msg"></span>' +
        '</div>' +
        '<div class="geogrid-result"></div>';
      const keyword = content.querySelector(".geogrid-keyword");
      const radius = content.querySelector(".geogrid-radius");
      const size = content.querySelector(".geogrid-size");
      const centerInput = content.querySelector(".geogrid-center");
      const run = content.querySelector(".geogrid-run");
      const msg = content.querySelector(".geogrid-msg");
      const result = content.querySelector(".geogrid-result");
      async function generate() {
        if (!keyword.value.trim()) { msg.textContent = "Informe a palavra-chave."; return; }
        run.disabled = true;
        msg.textContent = "Consultando a grade no Google...";
        result.innerHTML = "";
        try {
          const response = await fetch("/api/overview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "geogrid", locationName: row.name,
              keyword: keyword.value.trim(), radiusKm: Number(radius.value), grid: Number(size.value),
              center: manualCenter, centerQuery: manualCenter ? "" : centerInput.value.trim()
            })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.message || "Não foi possível gerar o mapa.");
          msg.textContent = "";
          result.innerHTML =
            '<div class="dash-strip"><div><small>Empresa</small><strong style="font-size:16px">' + data.title + '</strong></div>' +
            '<div><small>Palavra-chave</small><strong style="font-size:16px">' + data.keyword + '</strong></div>' +
            '<div><small>Top 3</small><strong>' + data.summary.top3 + '/' + data.summary.total + '</strong></div>' +
            '<div><small>Aparece</small><strong>' + data.summary.ranked + '/' + data.summary.total + '</strong></div>' +
            '<div><small>Posição média</small><strong>' + (data.summary.average ?? "—") + '</strong></div></div>' +
            '<div class="geogrid-layout"><div class="geogrid-leaflet"></div>' + geogridSidebarHtml(data) + '</div>' +
            (data.warning ? '<p class="cutoff-msg" style="color:#b45309;font-weight:600">' + data.warning + '</p>' : '') +
            '<p class="cutoff-msg">Centro: ' + data.centerLabel + '. Clique num pino para ver o top 10 daquele ponto. Clique no mapa para mover o centro e gerar de novo. Posição aproximada pela Places API do Google.</p>';
          await renderGeogridMap(result.querySelector(".geogrid-leaflet"), data, async (latlng) => {
            manualCenter = { latitude: latlng.lat, longitude: latlng.lng, label: "Ponto escolhido no mapa" };
            centerInput.value = "";
            await generate();
          });
        } catch (error) {
          msg.textContent = error.message;
        } finally {
          run.disabled = false;
        }
      }
      run.addEventListener("click", () => { manualCenter = null; generate(); });
    }
    function showAudit() {
      content.innerHTML = '<div class="cutoff-box"><p>Palavra-chave principal para comparar avaliações com quem aparece no mapa. Sem ela, a quantidade usa critério fixo.</p>' +
        '<input type="text" class="audit-keyword companies-search" placeholder="Ex.: sondagem de solo">' +
        '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="audit-map"> Incluir mapa de posicionamento (3 km, grade 5x5)</label>' +
        '<button type="button" class="btn primary audit-run">Analisar</button></div><div class="audit-result"></div>';
      const auditResult = content.querySelector(".audit-result");
      content.querySelector(".audit-run").addEventListener("click", () => runAudit(content.querySelector(".audit-keyword").value.trim(), auditResult, content.querySelector(".audit-map").checked));
      runAudit("", auditResult);
      function runAudit(keyword, auditResult, includeMap) {
      auditResult.innerHTML = '<div class="nav-placeholder-card"><h2>Análise da ficha</h2><p>Calculando pontuação com cadastro, reputação e conteúdo...</p></div>';
      fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "audit", locationName: row.name, keyword }) })
        .then(r => r.json()).then(data => {
          if (!data.items) { auditResult.innerHTML = '<div class="nav-placeholder-card"><p>' + (data.message || "Não foi possível analisar.") + '</p></div>'; return; }
          const pillars = [...new Set(data.items.map(i => i.pillar))];
          const fixes = data.items.filter(i => i.fix).sort((a, b) => (b.max - b.points) - (a.max - a.points));
          auditResult.innerHTML =
            '<div style="text-align:center;margin:10px 0"><svg width="260" height="150" viewBox="0 0 260 150">' +
            '<path d="M30 130 A100 100 0 0 1 86 44" fill="none" stroke="#ef4444" stroke-width="22"/>' +
            '<path d="M92 41 A100 100 0 0 1 168 41" fill="none" stroke="#f59e0b" stroke-width="22"/>' +
            '<path d="M174 44 A100 100 0 0 1 230 130" fill="none" stroke="#22c55e" stroke-width="22"/>' +
            '<line x1="130" y1="130" x2="' + (130 + 82 * Math.cos(Math.PI * (1 - data.score / 100))) + '" y2="' + (130 - 82 * Math.sin(Math.PI * (1 - data.score / 100))) + '" stroke="#111827" stroke-width="4"/>' +
            '<circle cx="130" cy="130" r="8" fill="#111827"/></svg>' +
            '<div style="font-size:34px;font-weight:800;margin-top:-28px">' + data.score + '</div>' +
            '<div class="cutoff-msg">Pontuação da ficha · ' + data.band + '</div></div>' +
            '<div class="dash-strip">' +
            '<div><small>Faixa</small><strong style="font-size:16px">' + data.band + '</strong></div>' +
            '<div><small>Nota e avaliações</small><strong style="font-size:16px">' + (data.facts.rating ? String(data.facts.rating).replace('.', ',') + '★ · ' + data.facts.reviews : 'Sem avaliações') + '</strong></div>' +
            '<div><small>Postagens / galeria</small><strong style="font-size:16px">' + data.facts.postsLive + ' / ' + data.facts.media + '</strong></div></div>' +
            pillars.map(pillar => '<div class="dash-section-title">' + pillar + '</div>' +
              data.items.filter(i => i.pillar === pillar).map(i =>
                '<div style="margin:12px 0"><strong>' + i.label + '</strong> · ' + i.points + '/' + i.max + ' · ' + i.detail +
                '<div style="height:12px;border-radius:8px;background:linear-gradient(90deg,#fecaca 0 40%,#fde68a 40% 70%,#bbf7d0 70% 100%);position:relative;margin:6px 0">' +
                '<span style="position:absolute;left:calc(' + Math.round(i.points / i.max * 100) + '% - 2px);top:-3px;width:4px;height:18px;background:#111827;border-radius:2px"></span></div>' +
                '<small class="cutoff-msg">Fraco · Razoável · Bom</small>' +
                (i.fix ? '<br><span class="cutoff-msg">Corrigir: ' + i.fix + '</span>' : '') + '</div>').join("")).join("") +
            (fixes.length ? '<div class="dash-section-title">Corrigir primeiro</div>' + fixes.slice(0, 5).map(i => '<p style="margin:8px 0">• <strong>' + i.label + '</strong>: ' + i.fix + '</p>').join("") : '') +
            (data.competitorReviews ? '<div class="dash-section-title">Concorrentes para "' + data.competitorReviews.keyword + '"</div>' +
              '<p class="cutoff-msg">Média do segmento: ' + data.competitorReviews.average + ' avaliações · ' + row.title + ' está na posição ' + data.competitorReviews.position + ' de ' + data.competitorReviews.total + ' em quantidade de avaliações.</p>' +
              data.competitorReviews.top3.map((rival, index) => {
                const maxReviews = Math.max(...data.competitorReviews.top3.map(r => r.reviews), 1);
                return '<div style="display:flex;align-items:center;gap:8px;margin:6px 0"><span style="flex:0 0 190px;font-size:13px;' + (rival.isTarget ? 'font-weight:800' : '') + '">' + (index + 1) + 'º ' + rival.name + '</span>' +
                '<span style="flex:1;height:16px;background:#e5e7eb;border-radius:4px;overflow:hidden"><span style="display:block;height:100%;width:' + Math.round(rival.reviews / maxReviews * 100) + '%;background:' + (rival.isTarget ? '#dc2626' : '#2563eb') + '"></span></span>' +
                '<strong style="flex:0 0 90px;font-size:13px">' + rival.reviews + (rival.rating !== null ? ' · ' + String(rival.rating).replace('.', ',') + '★' : '') + '</strong></div>';
              }).join("") : '') +
'<div class="audit-map-result"></div>' +
            '<button type="button" class="btn primary audit-print" style="margin-top:14px">Imprimir ou salvar em PDF</button>' +
            (keyword && !data.competitorReviews ? '<p class="cutoff-msg" style="color:#b45309;font-weight:600">Não foi possível montar o comparativo de concorrentes para \"' + keyword + '\". Empresa de área de atendimento sem endereço público pode não aparecer na busca da Places API.</p>' : '') +
            '<p class="cutoff-msg">Faixas: até 54 Crítico · 55 a 79 Atenção · 80 a 89 Bom · 90 a 100 Excelente. Pontuação interna da RSA Digital, calculada dos dados da ficha. Não é nota do Google.</p>';
          const auditPrint = auditResult.querySelector(".audit-print");
        if (auditPrint) auditPrint.addEventListener("click", () => printWithTitle("Análise do Perfil no Google - " + row.title + " - RSA Digital Consultoria"));
        if (includeMap && keyword) {
          const mapBox = auditResult.querySelector(".audit-map-result");
          mapBox.innerHTML = '<p class="cutoff-msg">Gerando mapa de posicionamento...</p>';
          fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "geogrid", locationName: row.name, keyword, radiusKm: 3, grid: 5 }) })
            .then(r => r.json()).then(map => {
              if (!map.points) { mapBox.innerHTML = '<p class="cutoff-msg">Mapa não gerado: ' + (map.message || "sem dados") + '</p>'; return; }
              const size = Math.round(Math.sqrt(map.points.length));
              mapBox.innerHTML = '<div class="dash-section-title">Mapa de posicionamento para "' + keyword + '"</div>' +
                '<p class="cutoff-msg">Top 3 em ' + map.summary.top3 + ' de ' + map.summary.total + ' pontos · aparece em ' + map.summary.ranked + ' · posição média ' + (map.summary.average ?? "—") + '. Grade 5x5, raio de 3 km, centro no endereço da empresa.</p>' +
                '<div class="geogrid-layout"><div class="geogrid-leaflet"></div>' + geogridSidebarHtml(map) + '</div>';
              renderGeogridMap(mapBox.querySelector(".geogrid-leaflet"), map, null);
            }).catch(() => { mapBox.innerHTML = '<p class="cutoff-msg">Mapa não gerado agora.</p>'; });
        }
      }).catch(() => { auditResult.innerHTML = '<div class="nav-placeholder-card"><p>Não foi possível analisar agora.</p></div>'; });
      }
    }
    function showProfile() {
      const esc = value => String(value ?? "").replace(/[&<>\"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;", "'": "&#39;" }[ch]));
      const DAYS = [["MONDAY", "Segunda", "Seg"], ["TUESDAY", "Terça", "Ter"], ["WEDNESDAY", "Quarta", "Qua"], ["THURSDAY", "Quinta", "Qui"], ["FRIDAY", "Sexta", "Sex"], ["SATURDAY", "Sábado", "Sáb"], ["SUNDAY", "Domingo", "Dom"]];
      const fmtTime = t => String(t?.hours ?? 0).padStart(2, "0") + ":" + String(t?.minutes ?? 0).padStart(2, "0");
      const parseTime = value => { const [h, m] = String(value || "").split(":").map(Number); return { hours: h || 0, minutes: m || 0 }; };
      async function adminCall(action, extra = {}) {
        const response = await fetch("/api/google/admin", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, accountKey: row.accountKey, locationName: row.name, ...extra })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível concluir.");
        return data;
      }
      const sectionHtml = (title, summary, inner, open) =>
        '<details class="prof-section"' + (open ? " open" : "") + '><summary class="prof-section-head">' +
        '<span class="prof-section-title">' + title + '</span>' +
        (summary ? '<span class="prof-section-summary">' + esc(summary) + '</span>' : '') +
        '</summary><div class="prof-section-body">' + inner + '</div></details>';
      const footerHtml = (key, label) =>
        '<div class="prof-footer"><button type="button" class="btn secondary prof-' + key + '-preview">Ver prévia</button>' +
        '<button type="button" class="btn primary prof-' + key + '-confirm" disabled>' + label + '</button></div>' +
        '<div class="prof-msg prof-' + key + '-msg" role="status"></div>';
      const fieldHtml = (label, control, wide) =>
        '<label class="prof-field' + (wide ? " prof-field-wide" : "") + '"><span>' + label + '</span>' + control + '</label>';
      const wire = (previewSel, confirmSel, msgSel, build, describe) => {
        const previewBtn = content.querySelector(previewSel);
        const confirmBtn = content.querySelector(confirmSel);
        const msg = content.querySelector(msgSel);
        if (!previewBtn || !confirmBtn || !msg) return;
        const section = previewBtn.closest(".prof-section");
        if (section) section.addEventListener("input", () => {
          if (!confirmBtn.disabled) {
            confirmBtn.disabled = true;
            msg.textContent = "Você mexeu nos campos depois da prévia. Veja a prévia de novo antes de gravar.";
          }
        });
        previewBtn.addEventListener("click", async () => {
          previewBtn.disabled = true;
          try {
            const payload = build();
            const data = await adminCall(payload.action, { ...payload.body, confirm: false });
            msg.textContent = describe(data) + " Nada gravado ainda.";
            confirmBtn.disabled = false;
            confirmBtn.onclick = async () => {
              confirmBtn.disabled = true;
              try {
                await adminCall(payload.action, { ...payload.body, confirm: true });
                msg.textContent = "Gravado no Google. Reabra a aba Cadastro para conferir o estado atual.";
              } catch (error) { msg.textContent = error.message; }
            };
          } catch (error) { msg.textContent = error.message; }
          previewBtn.disabled = false;
        });
      };
      content.innerHTML = '<div class="nav-placeholder-card"><h2>Cadastro da ficha</h2><p>Carregando horário, categorias e serviços...</p></div>';
      Promise.all([adminCall("location-hours"), adminCall("location-services")]).then(([hoursData, servicesData]) => {
        // ---- Horário: estado por dia, com pausa e virada de noite editáveis ----
        const periods = hoursData.regularHours?.periods || [];
        const hoursState = {};
        DAYS.forEach(([day]) => { hoursState[day] = []; });
        periods.forEach(p => {
          if (hoursState[p.openDay]) hoursState[p.openDay].push({
            open: fmtTime(p.openTime), close: fmtTime(p.closeTime),
            nextDay: Boolean(p.closeDay && p.closeDay !== p.openDay)
          });
        });
        DAYS.forEach(([day]) => hoursState[day].sort((a, b) => a.open.localeCompare(b.open)));
        const dayConfig = day => hoursState[day].map(p => p.open + "–" + p.close + (p.nextDay ? " (+1 dia)" : "")).join(", ");
        const hoursSummary = () => {
          const parts = [];
          const weekdays = DAYS.slice(0, 5).map(([d]) => d);
          if (weekdays.every(d => dayConfig(d)) && new Set(weekdays.map(dayConfig)).size === 1) {
            parts.push("Seg a Sex " + dayConfig("MONDAY"));
          } else {
            weekdays.forEach((d, i) => { if (dayConfig(d)) parts.push(DAYS[i][2] + " " + dayConfig(d)); });
          }
          [["SATURDAY", "Sáb"], ["SUNDAY", "Dom"]].forEach(([d, label]) => {
            if (dayConfig(d)) parts.push(label + " " + dayConfig(d));
          });
          return parts.length ? parts.join(" · ") : "Sem horário cadastrado";
        };
        const special = hoursData.specialHours?.specialHourPeriods || [];
        const fmtDate = d => d ? String(d.day).padStart(2, "0") + "/" + String(d.month).padStart(2, "0") + "/" + d.year : "";
        const specialHtml =
          '<div class="prof-subsection"><h4>Horários especiais de feriado</h4>' +
          '<p class="prof-hint">Hoje: ' + (special.length
            ? esc(special.map(p => fmtDate(p.startDate) + (p.closed ? " fechado" : " " + fmtTime(p.openTime) + " às " + fmtTime(p.closeTime))).join(" · "))
            : "nenhum cadastrado") + '.</p>' +
          '<div class="prof-grid2">' +
          fieldHtml("Adicionar feriado", '<input type="date" class="prof-f-special-date">') +
          fieldHtml("Neste dia", '<select class="prof-f-special-closed"><option value="closed" selected>Fechado</option><option value="open">Abre em horário especial</option></select>') +
          fieldHtml("Se abrir, das", '<input type="time" class="prof-f-special-from" value="09:00">') +
          fieldHtml("Até", '<input type="time" class="prof-f-special-to" value="13:00">') +
          '</div>' + footerHtml("special", "Gravar feriado") + '</div>';
        const hoursHtml =
          '<div class="prof-shortcuts">' +
          '<button type="button" class="btn secondary" data-shortcut="weekdays">Aplicar a segunda–sexta</button>' +
          '<button type="button" class="btn secondary" data-shortcut="all">Aplicar a todos os dias</button>' +
          '<button type="button" class="btn secondary" data-shortcut="weekend-closed">Fim de semana fechado</button>' +
          '<button type="button" class="btn secondary" data-shortcut="lunch">Adicionar pausa no almoço</button>' +
          '</div>' +
          '<p class="prof-hint">Os atalhos usam o primeiro dia aberto como modelo. Pausa no almoço divide o dia em dois períodos, das 12:00 às 13:00.</p>' +
          '<div class="prof-hours-grid"></div>' +
          footerHtml("hours", "Gravar horário") + specialHtml;

        // ---- Categorias ----
        const primary0 = servicesData.categories?.primaryCategory || {};
        let primaryCat = { name: primary0.name || "", displayName: primary0.displayName || primary0.name || "" };
        let additionalCats = (servicesData.categories?.additionalCategories || [])
          .map(c => ({ name: c.name || "", displayName: c.displayName || c.name || "" })).filter(c => c.name);
        const catSummary = () => (primaryCat.displayName || "Sem categoria principal") +
          (additionalCats.length ? " · +" + additionalCats.length + " adicional(is)" : "");
        const categoriesHtml =
          '<div class="prof-alert">Trocar a categoria principal pode disparar nova revisão da ficha pelo Google e afetar os serviços estruturados. Confira antes de gravar.</div>' +
          '<div class="prof-primary-cat"><span>Categoria principal atual</span><strong class="prof-cat-primary-name">' +
          esc(primaryCat.displayName || "não informada") + '</strong>' +
          '<small class="prof-cat-primary-code">' + esc(primaryCat.name) + '</small></div>' +
          '<div class="prof-field"><span>Categorias adicionais</span><div class="prof-chips prof-cat-additional-list"></div></div>' +
          '<div class="prof-search-row">' +
          fieldHtml("Buscar categoria oficial", '<input type="text" class="prof-cat-search" placeholder="Ex.: oficina, clínica, salão">') +
          '<button type="button" class="btn secondary prof-cat-find">Buscar</button></div>' +
          '<div class="prof-cat-results"></div>' +
          '<p class="prof-hint">Nos resultados, escolha se a categoria entra como principal ou como adicional.</p>' +
          footerHtml("cat", "Gravar categorias");

        // ---- Serviços ----
        const serviceItems = servicesData.serviceItems || [];
        const serviceName = item => item.freeFormServiceItem?.label?.displayName ||
          item.structuredServiceItem?.serviceTypeId || "(serviço sem nome)";
        const servicesHtml =
          '<p class="prof-hint">Adicione um serviço novo abaixo: os atuais, inclusive estruturados, são mantidos exatamente como estão. Nada sai da lista.</p>' +
          (serviceItems.length
            ? '<div class="prof-services-grid">' + serviceItems.map(item =>
                '<span class="prof-service-item">' + esc(serviceName(item)) + '</span>').join("") + '</div>'
            : '<p class="prof-hint">Nenhum serviço cadastrado ainda.</p>') +
          '<div class="prof-grid2">' +
          fieldHtml("Nome do serviço novo", '<input type="text" class="prof-service-name" placeholder="Ex.: Troca de óleo">', true) +
          fieldHtml("Descrição (opcional)", '<textarea class="prof-service-desc" rows="2" placeholder="Descreva o serviço em uma ou duas frases"></textarea>') +
          fieldHtml("Preço em reais (opcional)", '<input type="text" inputmode="decimal" class="prof-service-price" placeholder="Ex.: 149,90">') +
          '</div>' + footerHtml("services", "Adicionar serviço");

        content.innerHTML =
          sectionHtml("Horário de funcionamento", hoursSummary(), hoursHtml, true) +
          sectionHtml("Categorias", catSummary(), categoriesHtml, false) +
          sectionHtml("Serviços", serviceItems.length + " serviço(s)", servicesHtml, false) +
          '<div class="prof-extra"><p class="prof-hint">Carregando dados, atributos, botões de ação, administradores e verificação...</p></div>';

        // ---- Grade de horários ----
        const hoursGrid = content.querySelector(".prof-hours-grid");
        const renderHours = () => {
          hoursGrid.innerHTML = DAYS.map(([day, label]) => {
            const dayPeriods = hoursState[day];
            const open = dayPeriods.length > 0;
            return '<div class="prof-day' + (open ? "" : " is-closed") + '" data-day="' + day + '">' +
              '<div class="prof-day-head"><strong>' + label + '</strong>' +
              '<label class="prof-switch"><input type="checkbox" class="prof-day-open"' + (open ? " checked" : "") + '> ' +
              (open ? "Aberto" : "Fechado") + '</label>' +
              '<select class="prof-copy" aria-label="Copiar ' + label + ' para">' +
              '<option value="">Copiar este dia para…</option>' +
              '<option value="weekdays">Segunda a sexta</option>' +
              '<option value="weekend">Fim de semana</option>' +
              '<option value="all">Todos os dias</option></select></div>' +
              (open
                ? '<div class="prof-periods">' + dayPeriods.map((p, i) =>
                    '<div class="prof-period" data-index="' + i + '">' +
                    '<label><span>Abre</span><input type="time" class="prof-from" value="' + p.open + '"></label>' +
                    '<span class="prof-period-sep">às</span>' +
                    '<label><span>Fecha</span><input type="time" class="prof-to" value="' + p.close + '"></label>' +
                    '<label class="prof-next"><input type="checkbox" class="prof-nextday"' + (p.nextDay ? " checked" : "") + '> dia seguinte</label>' +
                    (dayPeriods.length > 1
                      ? '<button type="button" class="prof-period-remove" aria-label="Remover período">×</button>' : '') +
                    '</div>').join("") + '</div>' +
                  '<button type="button" class="btn secondary prof-add-period">+ Adicionar período (pausa)</button>'
                : '<p class="prof-hint">Fechado neste dia.</p>') +
              '</div>';
          }).join("");
        };
        renderHours();
        const clonePeriods = list => list.map(p => ({ ...p }));
        const firstOpenDay = () => DAYS.map(([d]) => d).find(d => hoursState[d].length);
        const invalidateHours = () => {
          const btn = content.querySelector(".prof-hours-confirm");
          if (btn && !btn.disabled) {
            btn.disabled = true;
            content.querySelector(".prof-hours-msg").textContent =
              "Você mexeu nos horários depois da prévia. Veja a prévia de novo antes de gravar.";
          }
        };
        hoursGrid.addEventListener("change", event => {
          const dayEl = event.target.closest(".prof-day");
          if (!dayEl) return;
          const day = dayEl.dataset.day;
          if (event.target.classList.contains("prof-day-open")) {
            hoursState[day] = event.target.checked ? [{ open: "09:00", close: "18:00", nextDay: false }] : [];
            renderHours(); invalidateHours(); return;
          }
          if (event.target.classList.contains("prof-copy")) {
            const target = event.target.value;
            if (!target) return;
            const targets = target === "weekdays" ? DAYS.slice(0, 5).map(([d]) => d)
              : target === "weekend" ? ["SATURDAY", "SUNDAY"] : DAYS.map(([d]) => d);
            targets.forEach(d => { if (d !== day) hoursState[d] = clonePeriods(hoursState[day]); });
            renderHours(); invalidateHours(); return;
          }
          const periodEl = event.target.closest(".prof-period");
          if (periodEl) {
            const p = hoursState[day][Number(periodEl.dataset.index)];
            if (!p) return;
            if (event.target.classList.contains("prof-from")) p.open = event.target.value || "09:00";
            if (event.target.classList.contains("prof-to")) p.close = event.target.value || "18:00";
            if (event.target.classList.contains("prof-nextday")) p.nextDay = event.target.checked;
          }
        });
        hoursGrid.addEventListener("click", event => {
          const dayEl = event.target.closest(".prof-day");
          if (!dayEl) return;
          const day = dayEl.dataset.day;
          if (event.target.classList.contains("prof-add-period")) {
            const last = hoursState[day][hoursState[day].length - 1];
            hoursState[day].push(last
              ? { open: last.close, close: "18:00", nextDay: false }
              : { open: "09:00", close: "18:00", nextDay: false });
            renderHours(); invalidateHours();
          }
          if (event.target.classList.contains("prof-period-remove")) {
            const i = Number(event.target.closest(".prof-period").dataset.index);
            hoursState[day].splice(i, 1);
            renderHours(); invalidateHours();
          }
        });
        content.querySelectorAll("[data-shortcut]").forEach(btn => {
          btn.addEventListener("click", () => {
            const kind = btn.dataset.shortcut;
            const msg = content.querySelector(".prof-hours-msg");
            if (kind === "weekend-closed") {
              hoursState.SATURDAY = []; hoursState.SUNDAY = [];
            } else if (kind === "lunch") {
              let changed = 0;
              DAYS.forEach(([day]) => {
                const list = hoursState[day];
                if (list.length === 1 && !list[0].nextDay && list[0].open < "12:00" && list[0].close > "13:00") {
                  hoursState[day] = [
                    { open: list[0].open, close: "12:00", nextDay: false },
                    { open: "13:00", close: list[0].close, nextDay: false }
                  ];
                  changed++;
                }
              });
              if (!changed) {
                msg.textContent = "Nenhum dia aberto com um período só atravessando o almoço para dividir.";
                return;
              }
            } else {
              const source = firstOpenDay();
              if (!source) { msg.textContent = "Abra pelo menos um dia para usar como modelo."; return; }
              const targets = kind === "weekdays" ? DAYS.slice(0, 5).map(([d]) => d) : DAYS.map(([d]) => d);
              targets.forEach(d => { hoursState[d] = clonePeriods(hoursState[source]); });
            }
            renderHours(); invalidateHours();
            msg.textContent = "Grade ajustada. Confira os dias e veja a prévia antes de gravar.";
          });
        });
        wire(".prof-hours-preview", ".prof-hours-confirm", ".prof-hours-msg", () => ({
          action: "location-hours-update",
          body: { regularHours: { periods: DAYS.flatMap(([day], dayIndex) =>
            hoursState[day].map(p => ({
              openDay: day, openTime: parseTime(p.open),
              closeDay: p.nextDay ? DAYS[(dayIndex + 1) % 7][0] : day,
              closeTime: parseTime(p.close)
            }))) } }
        }), data => "Prévia: " + (data.before?.periods?.length || 0) + " período(s) hoje → " +
          (data.after?.periods?.length || 0) + " período(s) novos. " + hoursSummary() + ".");
        wire(".prof-special-preview", ".prof-special-confirm", ".prof-special-msg", () => {
          const dateValue = content.querySelector(".prof-f-special-date").value;
          if (!dateValue) throw new Error("Escolha a data do feriado.");
          const [year, month, day] = dateValue.split("-").map(Number);
          const period = { startDate: { year, month, day }, endDate: { year, month, day } };
          if (content.querySelector(".prof-f-special-closed").value === "closed") period.closed = true;
          else {
            period.openTime = parseTime(content.querySelector(".prof-f-special-from").value);
            period.closeTime = parseTime(content.querySelector(".prof-f-special-to").value);
          }
          return { action: "location-fields-update", body: { fields: { specialHours: [...special, period] } } };
        }, () => "Prévia: o feriado entra junto dos horários especiais que já existem, sem apagar nenhum.");

        // ---- Categorias: chips removíveis e busca clicável ----
        const renderAdditionalCats = () => {
          const box = content.querySelector(".prof-cat-additional-list");
          box.innerHTML = additionalCats.length
            ? additionalCats.map((c, i) =>
                '<span class="prof-chip-item">' + esc(c.displayName) +
                '<button type="button" class="prof-chip-remove" data-index="' + i +
                '" aria-label="Remover ' + esc(c.displayName) + '">×</button></span>').join("")
            : '<span class="prof-hint">Nenhuma adicional. Busque abaixo para adicionar.</span>';
          box.querySelectorAll(".prof-chip-remove").forEach(btn =>
            btn.addEventListener("click", () => {
              additionalCats.splice(Number(btn.dataset.index), 1);
              renderAdditionalCats();
              content.querySelector(".prof-cat-confirm").disabled = true;
            }));
        };
        renderAdditionalCats();
        content.querySelector(".prof-cat-find").addEventListener("click", async () => {
          const box = content.querySelector(".prof-cat-results");
          box.innerHTML = '<p class="prof-hint">Buscando...</p>';
          try {
            const data = await adminCall("categories", { query: content.querySelector(".prof-cat-search").value.trim() });
            const cats = (data.categories || []).slice(0, 12);
            if (!cats.length) { box.innerHTML = '<p class="prof-hint">Nenhuma categoria encontrada.</p>'; return; }
            box.innerHTML = cats.map((cat, i) =>
              '<div class="prof-list-row"><div class="prof-list-main"><strong>' + esc(cat.displayName) + '</strong>' +
              '<small>' + esc(cat.name) + '</small></div>' +
              '<div class="prof-list-actions">' +
              '<button type="button" class="btn secondary prof-cat-set-primary" data-index="' + i + '">Principal</button>' +
              '<button type="button" class="btn secondary prof-cat-add" data-index="' + i + '">+ Adicional</button>' +
              '</div></div>').join("");
            box.querySelectorAll(".prof-cat-set-primary").forEach(btn =>
              btn.addEventListener("click", () => {
                const cat = cats[Number(btn.dataset.index)];
                primaryCat = { name: cat.name, displayName: cat.displayName };
                content.querySelector(".prof-cat-primary-name").textContent = cat.displayName;
                content.querySelector(".prof-cat-primary-code").textContent = cat.name;
                content.querySelector(".prof-cat-confirm").disabled = true;
                content.querySelector(".prof-cat-msg").textContent =
                  "Principal trocada na tela para " + cat.displayName + ". Veja a prévia antes de gravar.";
              }));
            box.querySelectorAll(".prof-cat-add").forEach(btn =>
              btn.addEventListener("click", () => {
                const cat = cats[Number(btn.dataset.index)];
                if (cat.name === primaryCat.name) {
                  content.querySelector(".prof-cat-msg").textContent = "Essa já é a categoria principal.";
                  return;
                }
                if (!additionalCats.some(c => c.name === cat.name)) {
                  additionalCats.push({ name: cat.name, displayName: cat.displayName });
                  renderAdditionalCats();
                  content.querySelector(".prof-cat-confirm").disabled = true;
                }
              }));
          } catch (error) { box.innerHTML = '<p class="prof-hint">' + esc(error.message) + '</p>'; }
        });
        wire(".prof-cat-preview", ".prof-cat-confirm", ".prof-cat-msg", () => {
          if (!primaryCat.name) throw new Error("Escolha a categoria principal na busca.");
          return {
            action: "location-categories-update",
            body: { primaryCategory: primaryCat.name, additionalCategories: additionalCats.map(c => c.name) }
          };
        }, data => "Prévia: principal " + (data.before?.primaryCategory?.displayName || data.before?.primaryCategory?.name || "—") +
          " → " + (primaryCat.displayName || data.after.primaryCategory.name) + ", " +
          data.after.additionalCategories.length + " adicional(is). " + (data.warning || ""));

        wire(".prof-services-preview", ".prof-services-confirm", ".prof-services-msg", () => {
          const name = content.querySelector(".prof-service-name").value.trim();
          if (!name) throw new Error("Informe o nome do serviço novo.");
          const description = content.querySelector(".prof-service-desc").value.trim();
          const priceText = content.querySelector(".prof-service-price").value.trim();
          const service = { name };
          if (description) service.description = description;
          if (priceText) {
            const price = Number(priceText.replace(/\./g, "").replace(",", "."));
            if (!Number.isFinite(price) || price < 0) throw new Error("Preço inválido. Use só números, ex.: 149,90.");
            service.price = price;
          }
          return { action: "location-services-add", body: { services: [service] } };
        }, data => data.added.length
          ? "Prévia: entra [" + data.added.join(", ") + "] · a ficha vai de " + data.beforeCount +
            " para " + data.afterCount + " serviço(s), sem tirar nenhum atual."
          : "Esse serviço já está na ficha. Nada para adicionar.");

        // ---- Restante do cadastro: dados, atributos, botões, administradores, verificação ----
        const extraBox = content.querySelector(".prof-extra");
        adminCall("location-profile").then(details => {
          const f = details.fields || {};
          const addr = f.storefrontAddress || {};
          const opening = f.openInfo?.openingDate;
          const openingValue = opening ? opening.year + "-" + String(opening.month).padStart(2, "0") + "-" + String(opening.day).padStart(2, "0") : "";
          const placeInfos = f.serviceArea?.places?.placeInfos || [];
          const fieldsSummary = [addr.locality, addr.administrativeArea].filter(Boolean).join("/") ||
            f.phoneNumbers?.primaryPhone || "Dados da ficha";
          const fieldsHtml =
            '<div class="prof-alert">Alterar endereço, telefone ou site pode disparar nova revisão da ficha pelo Google. Só o campo que você mexer é enviado.</div>' +
            '<div class="prof-grid2">' +
            fieldHtml("Descrição da empresa", '<textarea class="prof-f-description" rows="4" maxlength="750">' + esc(f.profile?.description || "") + '</textarea>', true) +
            fieldHtml("Telefone principal", '<input type="text" class="prof-f-phone" value="' + esc(f.phoneNumbers?.primaryPhone || "") + '">') +
            fieldHtml("Telefones adicionais, separados por vírgula", '<input type="text" class="prof-f-phones" value="' + esc((f.phoneNumbers?.additionalPhones || []).join(", ")) + '">') +
            fieldHtml("Site", '<input type="text" class="prof-f-website" value="' + esc(f.websiteUri || "") + '" placeholder="https://...">', true) +
            '</div>' +
            '<div class="prof-subsection"><h4>Endereço</h4><div class="prof-grid2">' +
            fieldHtml("Endereço", '<input type="text" class="prof-f-address" value="' + esc((addr.addressLines || []).join(", ")) + '">', true) +
            fieldHtml("Bairro", '<input type="text" class="prof-f-neighborhood" value="' + esc(addr.sublocality || "") + '">') +
            '</div><div class="prof-grid3">' +
            fieldHtml("Cidade", '<input type="text" class="prof-f-city" value="' + esc(addr.locality || "") + '">') +
            fieldHtml("UF", '<input type="text" class="prof-f-state" value="' + esc(addr.administrativeArea || "") + '" maxlength="2">') +
            fieldHtml("CEP", '<input type="text" class="prof-f-zip" value="' + esc(addr.postalCode || "") + '">') +
            '</div></div>' +
            '<div class="prof-grid2">' +
            fieldHtml("Área de atendimento, um código de lugar do Google por linha" +
              (placeInfos.length ? " (hoje: " + placeInfos.map(p => p.placeName).join(" · ") + ")" : ""),
              '<textarea class="prof-f-area" rows="3">' + esc(placeInfos.map(p => p.placeId).join("\n")) + '</textarea>', true) +
            fieldHtml("Data de abertura", '<input type="date" class="prof-f-opening" value="' + openingValue + '">') +
            fieldHtml("Situação", '<select class="prof-f-status">' +
              '<option value="OPEN"' + (f.openInfo?.status !== "CLOSED_TEMPORARILY" ? " selected" : "") + '>Aberta</option>' +
              '<option value="CLOSED_TEMPORARILY"' + (f.openInfo?.status === "CLOSED_TEMPORARILY" ? " selected" : "") + '>Temporariamente fechada</option></select>') +
            '</div>' + footerHtml("fields", "Gravar dados");

          const attrs = details.attributes || {};
          const attrControl = attr => {
            const current = attr.current || null;
            if (attr.valueType === "REPEATED_ENUM") {
              const chosen = new Set(current?.repeatedEnumValue?.setValues || []);
              return '<div class="prof-attr-block"><span class="prof-attr-label">' + esc(attr.displayName) + '</span>' +
                '<div class="prof-chips">' + (attr.valueMetadata || []).map(option =>
                  '<label class="prof-chip"><input type="checkbox" class="prof-attr-enum" data-name="' + esc(attr.name) +
                  '" value="' + esc(option.value) + '"' + (chosen.has(option.value) ? " checked" : "") + '><span>' +
                  esc(option.displayName) + '</span></label>').join("") + '</div></div>';
            }
            let control;
            if (attr.valueType === "BOOL") {
              const value = current?.values?.[0];
              control = '<select class="prof-attr" data-name="' + esc(attr.name) + '" data-type="BOOL" data-current="' +
                (value === undefined ? "" : String(value)) + '">' +
                '<option value=""' + (value === undefined ? " selected" : "") + '>Não informado</option>' +
                '<option value="true"' + (value === true ? " selected" : "") + '>Sim</option>' +
                '<option value="false"' + (value === false ? " selected" : "") + '>Não</option></select>';
            } else if (attr.valueType === "URL") {
              const value = current?.uriValues?.[0]?.uri || "";
              control = '<input type="text" class="prof-attr" data-name="' + esc(attr.name) +
                '" data-type="URL" data-current="' + esc(value) + '" value="' + esc(value) + '" placeholder="https://...">';
            } else {
              const value = current?.values?.[0] ?? "";
              control = '<select class="prof-attr" data-name="' + esc(attr.name) +
                '" data-type="ENUM" data-current="' + esc(value) + '"><option value="">Não informado</option>' +
                (attr.valueMetadata || []).map(option =>
                  '<option value="' + esc(option.value) + '"' + (String(option.value) === String(value) ? " selected" : "") + '>' +
                  esc(option.displayName) + '</option>').join("") + '</select>';
            }
            return '<div class="prof-attr-row"><span class="prof-attr-label">' + esc(attr.displayName) + '</span>' +
              '<span class="prof-attr-control">' + control + '</span></div>';
          };
          const attrGroups = [...new Set((attrs.attributes || []).map(a => a.groupDisplayName || "Outros"))];
          const attributesHtml = attrs.availableError && !(attrs.attributes || []).length
            ? '<p class="prof-hint">Não foi possível listar os atributos desta categoria agora: ' + esc(attrs.availableError) + '</p>'
            : '<p class="prof-hint">Só o que você mexer é enviado.</p>' +
              attrGroups.map(group => '<div class="prof-subsection"><h4>' + esc(group) + '</h4>' +
                (attrs.attributes || []).filter(a => (a.groupDisplayName || "Outros") === group).map(attrControl).join("") +
                '</div>').join("") +
              footerHtml("attrs", "Gravar atributos");

          const place = details.placeActions || {};
          const placeLabels = { APPOINTMENT: "Agendar", ONLINE_APPOINTMENT: "Agendar online", DINING_RESERVATION: "Reservar mesa",
            FOOD_ORDERING: "Pedir comida", FOOD_DELIVERY: "Delivery", FOOD_TAKEOUT: "Retirar no local",
            SHOP_ONLINE: "Comprar online", SOLOPRENEUR_APPOINTMENT: "Agendar (autônomo)" };
          const placeHtml = place.error
            ? '<p class="prof-hint">' + esc(place.error) + '</p>'
            : '<p class="prof-hint">Botões que aparecem na ficha levando para agendamento, reserva, pedido ou compra.</p>' +
              ((place.links || []).length
                ? place.links.map(link =>
                    '<div class="prof-list-row"><div class="prof-list-main"><strong>' +
                    esc(placeLabels[link.placeActionType] || link.placeActionType) + '</strong><small>' + esc(link.uri) + '</small></div>' +
                    '<div class="prof-list-actions"><button type="button" class="btn secondary prof-place-delete" data-name="' +
                    esc(link.name) + '">Apagar</button></div></div>').join("")
                : '<p class="prof-hint">Nenhum botão de ação ainda.</p>') +
              '<div class="prof-grid2">' +
              fieldHtml("Tipo de botão", '<select class="prof-place-type">' +
                (place.types || []).map(t => '<option value="' + esc(t.placeActionType) + '">' +
                  esc(placeLabels[t.placeActionType] || t.displayName) + '</option>').join("") + '</select>') +
              fieldHtml("Link do botão", '<input type="text" class="prof-place-uri" placeholder="https://...">') +
              '</div>' + footerHtml("place", "Adicionar botão");

          const admins = details.admins || {};
          const adminsHtml = admins.error
            ? '<p class="prof-hint">' + esc(admins.error) + '</p>'
            : '<p class="prof-hint">Quem tem acesso à ficha no Google. Convite só vale depois que a pessoa aceita no e-mail dela.</p>' +
              ((admins.admins || []).length
                ? admins.admins.map(admin =>
                    '<div class="prof-list-row"><div class="prof-list-main"><strong>' +
                    esc(admin.adminName || ("Conta " + String(admin.name || "").split("/").pop().slice(-6))) + '</strong><small>' +
                    (admin.role === "OWNER" ? "Proprietário" : admin.role === "MANAGER" ? "Gerente" : esc(admin.role)) +
                    (admin.pendingInvitation ? " · convite pendente" : "") + '</small></div>' +
                    '<div class="prof-list-actions"><button type="button" class="btn secondary prof-admin-remove" data-name="' +
                    esc(admin.name) + '">Remover</button></div></div>').join("")
                : '<p class="prof-hint">Nenhum administrador listado.</p>') +
              '<div class="prof-grid2">' +
              fieldHtml("E-mail para convidar", '<input type="email" class="prof-admin-email" placeholder="nome@empresa.com.br">') +
              fieldHtml("Papel", '<select class="prof-admin-role"><option value="MANAGER">Gerente</option><option value="OWNER">Proprietário</option></select>') +
              '</div>' + footerHtml("admin", "Enviar convite");

          const ver = details.verification || {};
          const methodLabels = { ADDRESS: "Cartão postal no endereço", EMAIL: "E-mail", PHONE_CALL: "Ligação", SMS: "SMS", AUTO: "Automática" };
          const verSummary = ver.hasVoiceOfMerchant === true ? "Verificada"
            : ver.hasVoiceOfMerchant === false ? "Sem verificação ativa" : "Status não confirmado";
          const verificationHtml =
            '<div class="prof-status ' + (ver.hasVoiceOfMerchant === true ? "is-ok" : "is-warn") + '">' +
            (ver.hasVoiceOfMerchant === true
              ? "Ficha verificada e sob controle da empresa."
              : ver.hasVoiceOfMerchant === false
                ? "Ficha sem verificação ativa. Escolha um método abaixo para iniciar."
                : "Não foi possível confirmar a verificação agora.") + '</div>' +
            (ver.stateError ? '<p class="prof-hint">' + esc(ver.stateError) + '</p>' : '') +
            ((ver.options || []).length
              ? '<div class="prof-grid2">' + fieldHtml("Método de verificação",
                  '<select class="prof-ver-method">' +
                  ver.options.map(option => '<option value="' + esc(option.method) + '">' +
                    esc(methodLabels[option.method] || option.method) + '</option>').join("") + '</select>') +
                '</div>' + footerHtml("ver", "Iniciar verificação")
              : '') +
            ((ver.verifications || []).length
              ? '<p class="prof-hint">Verificações já iniciadas: ' +
                esc(ver.verifications.map(v => (methodLabels[v.method] || v.method) + " · " + (v.state || "")).join(" · ")) + '</p>' +
                '<div class="prof-grid2">' + fieldHtml("Código recebido pela empresa",
                  '<input type="text" class="prof-ver-pin" inputmode="numeric">') + '</div>' +
                footerHtml("verpin", "Concluir com o código")
              : '');

          extraBox.innerHTML =
            sectionHtml("Dados da ficha", fieldsSummary, fieldsHtml, false) +
            sectionHtml("Atributos da ficha",
              (attrs.configuredCount || 0) + " de " + (attrs.availableCount || 0) + " preenchidos", attributesHtml, false) +
            sectionHtml("Botões de ação",
              place.error ? "Indisponível no projeto" : (place.links || []).length + " botão(ões)", placeHtml, false) +
            sectionHtml("Administradores",
              admins.error ? "Indisponível agora" : (admins.admins || []).length + " administrador(es)", adminsHtml, false) +
            sectionHtml("Verificação", verSummary, verificationHtml, false);

          wire(".prof-fields-preview", ".prof-fields-confirm", ".prof-fields-msg", () => {
            const fields = {};
            const changed = (key, value, current) => { if (String(value ?? "") !== String(current ?? "")) fields[key] = value; };
            changed("description", content.querySelector(".prof-f-description").value.trim(), f.profile?.description || "");
            changed("primaryPhone", content.querySelector(".prof-f-phone").value.trim(), f.phoneNumbers?.primaryPhone || "");
            const phones = content.querySelector(".prof-f-phones").value.split(",").map(s => s.trim()).filter(Boolean);
            if (phones.join("|") !== (f.phoneNumbers?.additionalPhones || []).join("|")) fields.additionalPhones = phones;
            changed("websiteUri", content.querySelector(".prof-f-website").value.trim(), f.websiteUri || "");
            const address = {
              addressLines: [content.querySelector(".prof-f-address").value.trim()].filter(Boolean),
              sublocality: content.querySelector(".prof-f-neighborhood").value.trim(),
              locality: content.querySelector(".prof-f-city").value.trim(),
              administrativeArea: content.querySelector(".prof-f-state").value.trim().toUpperCase(),
              postalCode: content.querySelector(".prof-f-zip").value.trim()
            };
            if (JSON.stringify(address) !== JSON.stringify({
              addressLines: addr.addressLines || [], sublocality: addr.sublocality || "",
              locality: addr.locality || "", administrativeArea: addr.administrativeArea || "", postalCode: addr.postalCode || ""
            })) fields.storefrontAddress = address;
            const areaIds = content.querySelector(".prof-f-area").value.split("\n").map(s => s.trim()).filter(Boolean);
            if (areaIds.join("|") !== placeInfos.map(p => p.placeId).join("|")) {
              fields.serviceArea = { placeIds: areaIds, businessType: f.serviceArea?.businessType || "CUSTOMER_AND_BUSINESS_LOCATION" };
            }
            changed("openingDate", content.querySelector(".prof-f-opening").value, openingValue);
            changed("status", content.querySelector(".prof-f-status").value, f.openInfo?.status || "OPEN");
            if (!Object.keys(fields).length) throw new Error("Nada mudou nos dados da ficha.");
            return { action: "location-fields-update", body: { fields } };
          }, data => "Prévia: grava " + (data.updateMask || []).join(", ") + ". " + (data.warning || ""));

          wire(".prof-attrs-preview", ".prof-attrs-confirm", ".prof-attrs-msg", () => {
            const changedAttrs = [];
            content.querySelectorAll(".prof-attr").forEach(control => {
              if (String(control.value) === String(control.dataset.current ?? "")) return;
              if (control.value === "") return;
              changedAttrs.push({ name: control.dataset.name,
                value: control.dataset.type === "BOOL" ? control.value === "true" : control.value.trim() });
            });
            const enumGroups = {};
            content.querySelectorAll(".prof-attr-enum").forEach(box => {
              enumGroups[box.dataset.name] = enumGroups[box.dataset.name] || [];
              if (box.checked) enumGroups[box.dataset.name].push(box.value);
            });
            Object.entries(enumGroups).forEach(([name, values]) => {
              const current = (attrs.attributes || []).find(a => a.name === name)?.current?.repeatedEnumValue?.setValues || [];
              if (values.slice().sort().join("|") !== current.slice().sort().join("|")) {
                changedAttrs.push({ name, value: values });
              }
            });
            if (!changedAttrs.length) throw new Error("Nenhum atributo mudou.");
            return { action: "location-attributes-update", body: { attributes: changedAttrs } };
          }, data => "Prévia: " + data.changes.map(c => c.name.replace("attributes/", "")).join(", ") + ".");

          wire(".prof-place-preview", ".prof-place-confirm", ".prof-place-msg", () => {
            const uri = content.querySelector(".prof-place-uri").value.trim();
            if (!uri) throw new Error("Informe o link do botão.");
            return { action: "location-place-actions", body: { action: "create",
              placeActionType: content.querySelector(".prof-place-type").value, uri } };
          }, data => "Prévia: botão " + (placeLabels[data.placeActionType] || data.placeActionType) + " para " + data.uri + ".");
          content.querySelectorAll(".prof-place-delete").forEach(btn => {
            btn.addEventListener("click", async () => {
              try {
                const preview = await adminCall("location-place-actions", { action: "delete", name: btn.dataset.name, confirm: false });
                if (!confirm("Apagar o botão " + (placeLabels[preview.placeActionType] || preview.placeActionType) + " (" + preview.uri + ")?")) return;
                await adminCall("location-place-actions", { action: "delete", name: btn.dataset.name, confirm: true });
                btn.closest(".prof-list-row").remove();
              } catch (error) { alert(error.message); }
            });
          });

          wire(".prof-admin-preview", ".prof-admin-confirm", ".prof-admin-msg", () => {
            const emailAddress = content.querySelector(".prof-admin-email").value.trim();
            if (!emailAddress) throw new Error("Informe o e-mail para convidar.");
            return { action: "location-admins", body: { action: "invite", emailAddress,
              role: content.querySelector(".prof-admin-role").value } };
          }, data => "Prévia: convite de " + (data.role === "OWNER" ? "proprietário" : "gerente") + " para " + data.emailAddress + ". " + (data.warning || ""));
          content.querySelectorAll(".prof-admin-remove").forEach(btn => {
            btn.addEventListener("click", async () => {
              try {
                const preview = await adminCall("location-admins", { action: "remove", name: btn.dataset.name, confirm: false });
                if (!confirm("Remover este administrador (" + (preview.role || "") + ") da ficha?")) return;
                await adminCall("location-admins", { action: "remove", name: btn.dataset.name, confirm: true });
                btn.closest(".prof-list-row").remove();
              } catch (error) { alert(error.message); }
            });
          });

          wire(".prof-ver-preview", ".prof-ver-confirm", ".prof-ver-msg", () => ({
            action: "location-verification",
            body: { action: "start", method: content.querySelector(".prof-ver-method").value }
          }), data => "Prévia: iniciar verificação por " + (methodLabels[data.method] || data.method) + ". " + (data.warning || ""));
          wire(".prof-verpin-preview", ".prof-verpin-confirm", ".prof-verpin-msg", () => {
            const pin = content.querySelector(".prof-ver-pin").value.trim();
            if (!pin) throw new Error("Informe o código recebido pela empresa.");
            const pending = (ver.verifications || []).find(v => !/COMPLETED|FAILED/i.test(v.state || "")) || (ver.verifications || [])[0];
            return { action: "location-verification", body: { action: "complete", verificationId: pending?.name || "", pin } };
          }, () => "Prévia: concluir a verificação com o código informado.");
        }).catch(error => {
          extraBox.innerHTML = '<p class="prof-hint">Não foi possível carregar o restante do cadastro agora: ' + esc(error.message) + '</p>';
        });

      }).catch(error => {
        content.innerHTML = '<div class="nav-placeholder-card"><h2>Cadastro da ficha</h2><p>' + esc(error.message) + '</p></div>';
      });
    }
    const tabDefs = [
      ["Visão Geral", showOverview],
      ["Cadastro", showProfile],
      ["Avaliações", () => showAction("Avaliações", row.pendingReviews + " avaliação(ões) sem resposta nesta ficha.", () => { selectLocationByName(row.name); setView("reviews"); })],
      ["Postagens", () => showAction("Postagens", row.scheduledCount + " postagem(ns) agendada(s). Última há " + daysLabel(row.lastPostDays) + ".", () => { selectLocationByName(row.name); setView("publications"); })],
      ["Galeria", () => showAction("Galeria", row.mediaCount + " mídias na galeria. Última há " + daysLabel(row.lastMediaDays) + ".", () => { location.href = "/fotos.html?location=" + encodeURIComponent(row.name || ""); })],
      ["Posicionamento", showGeogrid],
      ["Análise", showAudit],
      ["Relatório", () => showAction("Relatório", "Desempenho completo com link para o cliente e PDF.", () => setView("reports"))]
    ];
    tabDefs.forEach(([label, fn], index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "company-tab" + (index === 0 ? " active" : "");
      tab.textContent = label;
      tab.addEventListener("click", () => {
        tabs.querySelectorAll(".company-tab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        fn();
      });
      tabs.append(tab);
    });
    section.append(tabs, content);
    placeholder.append(section);
    showOverview();
  }

  function renderHealth() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "health-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Todas as fichas em um só lugar";
    const title = document.createElement("h2");
    title.textContent = "Negócios";
    const intro = document.createElement("p");
    intro.textContent = "Clique em uma empresa para abrir o panorama dela. Vermelho é gap, amarelo é atenção, verde está em dia.";
    copy.append(kicker, title, intro);
    heading.append(copy);
    section.append(heading);

    const controls = document.createElement("div");
    controls.className = "health-controls";
    const filter = document.createElement("select");
    filter.className = "companies-search";
    filter.innerHTML = '<option value="all">Todas as fichas</option><option value="bad">Só com gap</option><option value="warn">Gap e atenção</option><option value="nopost">Sem próxima postagem</option><option value="hidden">Fichas ocultas</option>';
    const search = document.createElement("input");
    search.type = "search";
    search.className = "companies-search";
    search.placeholder = "Buscar empresa...";
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "btn primary";
    refresh.textContent = "Atualizar agora";
    controls.append(filter, search, refresh);
    section.append(controls);

    const movementBox = document.createElement("div");
    movementBox.className = "dash-movement";
    section.append(movementBox);
    const summary = document.createElement("div");
    summary.className = "health-summary";
    section.append(summary);
    const message = document.createElement("div");
    message.className = "accounts-message";
    message.setAttribute("aria-live", "polite");
    section.append(message);
    const tableWrap = document.createElement("div");
    tableWrap.className = "health-table-wrap";
    section.append(tableWrap);
    placeholder.append(section);

    let rows = [];
    function daysLabel(days) {
      if (days === null || days === undefined) return "nunca";
      if (days === 0) return "hoje";
      if (days === 1) return "1 dia";
      return days + " dias";
    }
    function draw() {
      const term = search.value.trim().toLowerCase();
      const visible = rows.filter(row => {
        if (filter.value === "hidden") return row.hidden && (!term || row.title.toLowerCase().includes(term));
        if (row.hidden) return false;
        if (term && !row.title.toLowerCase().includes(term)) return false;
        if (filter.value === "bad") return row.status === "bad";
        if (filter.value === "warn") return row.status !== "ok";
        if (filter.value === "nopost") return !row.nextPostAt;
        return true;
      });
      const counts = { ok: 0, warn: 0, bad: 0 };
      rows.filter(row => !row.hidden).forEach(row => counts[row.status]++);
      summary.innerHTML = "";
      [["ok", counts.ok + " em dia"], ["warn", counts.warn + " em atenção"], ["bad", counts.bad + " com gap"]].forEach(([kind, label]) => {
        const chip = document.createElement("span");
        chip.className = "health-chip is-" + kind;
        chip.textContent = label;
        summary.append(chip);
      });
      const table = document.createElement("table");
      table.className = "health-table";
      table.innerHTML = "<thead><tr><th>Empresa</th><th>Sem postagem</th><th>Próxima</th><th>Sem galeria</th><th>Sem avaliação</th><th>Sem resposta</th><th>Ações</th></tr></thead>";
      const body = document.createElement("tbody");
      visible.forEach(row => {
        const tr = document.createElement("tr");
        const name = document.createElement("td");
        const dot = document.createElement("span");
        dot.className = "health-dot is-" + row.status;
        const nameButton = document.createElement("button");
        nameButton.type = "button";
        nameButton.className = "company-open";
        nameButton.textContent = row.label || row.title;
        nameButton.addEventListener("click", () => renderCompany(row));
        name.append(dot, nameButton);
        tr.append(name);
        [daysLabel(row.lastPostDays),
         row.nextPostAt ? new Date(row.nextPostAt).toLocaleDateString("pt-BR") : "—",
         daysLabel(row.lastMediaDays) + " (" + row.mediaCount + ")",
         daysLabel(row.lastReviewDays),
         row.pendingReviews ? String(row.pendingReviews) : "0"
        ].forEach(value => {
          const td = document.createElement("td");
          td.textContent = value;
          tr.append(td);
        });
        const actions = document.createElement("td");
        actions.className = "health-actions";
        const goReviews = document.createElement("button");
        goReviews.type = "button"; goReviews.className = "health-action"; goReviews.textContent = "Avaliações";
        goReviews.addEventListener("click", () => { selectLocationByName(row.name); setView("reviews"); });
        const goPosts = document.createElement("button");
        goPosts.type = "button"; goPosts.className = "health-action"; goPosts.textContent = "Postagens";
        goPosts.addEventListener("click", () => { selectLocationByName(row.name); setView("publications"); });
        const goPhotos = document.createElement("a");
        goPhotos.className = "health-action"; goPhotos.textContent = "Fotos";
        goPhotos.href = "/fotos.html?location=" + encodeURIComponent(row.name || "");
        const goHide = document.createElement("button");
        goHide.type = "button"; goHide.className = "health-action"; goHide.textContent = row.hidden ? "Mostrar" : "Ocultar";
        goHide.addEventListener("click", async () => {
          goHide.disabled = true;
          try {
            await fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "hidden-save", locationName: row.name, title: row.title, hidden: !row.hidden }) });
            row.hidden = !row.hidden; draw();
          } catch { goHide.disabled = false; }
        });
        actions.append(goReviews, goPosts, goPhotos, goHide);
        tr.append(actions);
        body.append(tr);
      });
      table.append(body);
      tableWrap.innerHTML = "";
      tableWrap.append(table);
      if (!visible.length) {
        const empty = document.createElement("div");
        empty.className = "companies-empty";
        empty.textContent = window.__managerSetup?.needsActivation
          ? window.__managerSetup.message
          : "Nenhuma ficha neste filtro.";
        tableWrap.append(empty);
      }
    }
    async function load(force) {
      refresh.disabled = true;
      message.className = "accounts-message";
      message.textContent = force ? "Consultando todas as fichas no Google, pode levar um minuto..." : "Carregando a saúde das fichas...";
      try {
        const response = await fetch("/api/overview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "health", refresh: Boolean(force), cutoffs: reviewCutoffs() })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar a saúde das fichas.");
        rows = data.rows || [];
        window.__healthRows = rows;
        window.__managerSetup = data.managerSetup || null;
        if (data.movement && data.summary) {
          const card = (label, values) => '<article class="dash-card"><strong>' + values[0] + '</strong><span>' + label + ' hoje</span><small>Semana: ' + values[1] + ' · Mês: ' + values[2] + '</small></article>';
          movementBox.innerHTML =
            '<div class="dash-section-title">Movimento do período</div><div class="dash-grid">' +
            card("Avaliações", data.movement.reviews) + card("Postagens", data.movement.posts) + card("Mídias", data.movement.media) +
            '<article class="dash-card"><strong>' + data.summary.scheduled + '</strong><span>Postagens agendadas</span><small>Na fila das fichas</small></article></div>' +
            '<div class="dash-section-title">Resumo da operação</div><div class="dash-strip">' +
            '<div><small>Total de fichas</small><strong>' + data.summary.locations + '</strong></div>' +
            '<div><small>Postagens publicadas</small><strong>' + data.summary.postsLive + '</strong></div>' +
            '<div><small>Mídias na galeria</small><strong>' + data.summary.media + '</strong></div>' +
            '<div><small>Sem resposta</small><strong class="is-alert">' + data.summary.pendingReviews + '</strong></div>' +
            '<div><small>Sem postagem há +7d</small><strong class="is-alert">' + data.summary.inactive.posts + '</strong></div>' +
            '<div><small>Sem galeria há +7d</small><strong class="is-alert">' + data.summary.inactive.media + '</strong></div></div>';
        }
        message.className = data.managerSetup?.needsActivation ? "accounts-message" : "accounts-message is-success";
        message.textContent = data.managerSetup?.needsActivation
          ? data.managerSetup.message
          : rows.length + " fichas conferidas" + (data.cached ? " (resultado recente, use Atualizar agora para consultar de novo)." : ".");
        draw();
      } catch (error) {
        message.className = "accounts-message is-error";
        message.textContent = error.message;
      } finally {
        refresh.disabled = false;
      }
    }
    filter.addEventListener("change", draw);
    search.addEventListener("input", draw);
    refresh.addEventListener("click", () => load(true));
    load(false);
  }


  function renderProspecting() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "health-panel";
    section.innerHTML =
      '<div class="companies-heading"><div><div class="nav-placeholder-kicker">Inteligência</div>' +
      '<h2>Prospecção</h2><p>Mapa de posicionamento de qualquer empresa com ficha no Google, mesmo fora da sua base. Busque a empresa, escolha o resultado certo e gere o mapa.</p></div></div>' +
      '<div class="cutoff-box">' +
      '<input type="text" class="geogrid-prospect companies-search" placeholder="Nome da empresa + cidade, ex.: Padaria Sol Guarujá">' +
      '<button type="button" class="btn secondary geogrid-prospect-search">Buscar empresa</button>' +
      '<span class="cutoff-msg geogrid-msg"></span>' +
      '<div class="geogrid-prospect-results" style="flex:1 1 100%"></div>' +
      '<input type="text" class="geogrid-keyword companies-search" placeholder="Palavra-chave, ex.: padaria">' +
      '<select class="geogrid-radius companies-search"><option value="1">Raio 1 km</option><option value="2">Raio 2 km</option><option value="3" selected>Raio 3 km</option><option value="5">Raio 5 km</option><option value="10">Raio 10 km</option></select>' +
      '<select class="geogrid-size companies-search"><option value="3">Grade 3x3</option><option value="5" selected>Grade 5x5</option><option value="7">Grade 7x7</option><option value="9">Grade 9x9</option></select>' +
      '<input type="text" class="geogrid-center companies-search" placeholder="Centro opcional: cidade ou bairro">' +
      '<button type="button" class="btn primary geogrid-run">Gerar mapa</button>' +
      '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="prospect-map"> Incluir mapa de posicionamento</label>' +
      '<button type="button" class="btn secondary prospect-audit-run">Analisar ficha</button></div>' +
      '<div class="geogrid-result"></div>';
    placeholder.append(section);
    let prospect = null;
    let manualCenter = null;
    const q = (sel) => section.querySelector(sel);
    const msg = q(".geogrid-msg");
    const result = q(".geogrid-result");
    q(".geogrid-prospect-search").addEventListener("click", async () => {
      const query = q(".geogrid-prospect").value.trim();
      if (!query) { msg.textContent = "Informe nome da empresa e cidade."; return; }
      msg.textContent = "Buscando empresa no Google...";
      try {
        const response = await fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "prospect-search", query }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Busca não concluída.");
        msg.textContent = data.results.length ? "Escolha a empresa certa:" : "Nenhuma empresa encontrada.";
        q(".geogrid-prospect-results").innerHTML = '<div style="display:grid;gap:8px;margin-top:8px">' + data.results.map((item, index) =>
          '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:12px">' +
          '<div><strong>' + item.title + '</strong>' + (item.rating ? ' <span>' + String(item.rating).replace(".", ",") + '★ (' + item.reviewCount + ')</span>' : ' <span>sem avaliações</span>') +
          '<div style="color:#6b7280;font-size:13px">' + [item.category, item.address].filter(Boolean).join(" · ") + '</div>' +
          '<div style="font-size:13px;margin-top:4px">' + (item.website ? 'Site: ' + item.website : '<span style="color:#b91c1c;font-weight:700">Sem site</span>') + ' · ' + (item.phone ? 'Tel/WhatsApp: ' + item.phone : '<span style="color:#b91c1c;font-weight:700">Sem telefone</span>') + '</div></div>' +
          '<button type="button" class="btn secondary geogrid-prospect-pick" data-index="' + index + '">Prospectar</button></div>').join("") + '</div>';
        section.querySelectorAll(".geogrid-prospect-pick").forEach((button) => button.addEventListener("click", () => {
          prospect = data.results[Number(button.dataset.index)];
          manualCenter = null;
          msg.textContent = "Prospectando: " + prospect.title + ". Informe a palavra-chave e gere o mapa.";
          q(".geogrid-prospect-results").innerHTML = "";
        }));
      } catch (error) { msg.textContent = error.message; }
    });
    async function generate() {
      if (!prospect) { msg.textContent = "Busque e escolha a empresa primeiro."; return; }
      const keyword = q(".geogrid-keyword").value.trim();
      if (!keyword) { msg.textContent = "Informe a palavra-chave."; return; }
      msg.textContent = "Consultando a grade no Google...";
      result.innerHTML = "";
      try {
        const response = await fetch("/api/overview", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "geogrid", prospect, keyword, radiusKm: Number(q(".geogrid-radius").value), grid: Number(q(".geogrid-size").value), center: manualCenter, centerQuery: manualCenter ? "" : q(".geogrid-center").value.trim() })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível gerar o mapa.");
        msg.textContent = "";
        result.innerHTML =
          '<div class="dash-strip"><div><small>Empresa</small><strong style="font-size:16px">' + data.title + '</strong></div>' +
          '<div><small>Palavra-chave</small><strong style="font-size:16px">' + data.keyword + '</strong></div>' +
          '<div><small>Top 3</small><strong>' + data.summary.top3 + '/' + data.summary.total + '</strong></div>' +
          '<div><small>Aparece</small><strong>' + data.summary.ranked + '/' + data.summary.total + '</strong></div>' +
          '<div><small>Posição média</small><strong>' + (data.summary.average ?? "—") + '</strong></div></div>' +
          '<div class="geogrid-layout"><div class="geogrid-leaflet"></div>' + geogridSidebarHtml(data) + '</div>' +
          '<p class="cutoff-msg">Centro: ' + data.centerLabel + '. Clique num pino para ver o top 10. Clique no mapa para mover o centro. Posição aproximada pela Places API do Google.</p>';
        await renderGeogridMap(result.querySelector(".geogrid-leaflet"), data, async (latlng) => {
          manualCenter = { latitude: latlng.lat, longitude: latlng.lng, label: "Ponto escolhido no mapa" };
          await generate();
        });
      } catch (error) { msg.textContent = error.message; }
    }
    q(".geogrid-run").addEventListener("click", () => { manualCenter = null; generate(); });
    q(".prospect-audit-run").addEventListener("click", async () => {
      if (!prospect) { msg.textContent = "Busque e escolha a empresa primeiro."; return; }
      msg.textContent = "Analisando a ficha pública...";
      try {
        const response = await fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "prospect-audit", prospect, keyword: q(".geogrid-keyword").value.trim() }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Análise não concluída.");
        msg.textContent = "";
        const pillars = [...new Set(data.items.map(i => i.pillar))];
        const weak = data.items.filter(i => i.fix).sort((a, b) => (b.max - b.points) - (a.max - a.points));
        const keywordText = q(".geogrid-keyword").value.trim();
        const summaryText = data.score >= 80
          ? "A ficha da " + data.title + " já está bem montada, com nota " + data.score + " de 100. O trabalho aqui é de refinamento e constância: manter postagens e fotos recentes, responder avaliações e seguir pedindo avaliação para não perder espaço para quem vem atrás."
          : data.score >= 55
          ? "A ficha da " + data.title + " funciona, mas está deixando cliente na mesa, com nota " + data.score + " de 100. Quem procura " + (keywordText || "pelo serviço") + " na região compara nota, quantidade de avaliações, fotos e informações antes de chamar no WhatsApp, e hoje " + (weak[0] ? "o ponto mais fraco é " + weak[0].label.toLowerCase() : "há pontos básicos em aberto") + "."
          : "A ficha da " + data.title + " está em nível crítico, com nota " + data.score + " de 100. Para quem procura " + (keywordText || "pelo serviço") + " no Google, ela passa menos confiança que os concorrentes da região e perde contato antes mesmo da conversa começar.";
        const opportunityText = (data.competitorReviews
          ? "Para a busca \"" + data.competitorReviews.keyword + "\", os concorrentes têm em média " + data.competitorReviews.average + " avaliações e a empresa está na posição " + data.competitorReviews.position + " de " + data.competitorReviews.total + " nesse quesito. "
          : "") + (weak.length
          ? "Corrigindo primeiro " + weak.slice(0, 3).map(i => i.label.toLowerCase()).join(", ") + ", a ficha ganha presença e confiança sem precisar de anúncio."
          : "Com a base pronta, o próximo passo é constância e prova social.");
        result.innerHTML =
          '<h3 style="margin:14px 0 2px">' + data.title + '</h3><p class="cutoff-msg">' + data.address + '</p>' +
          '<div style="text-align:center;margin:10px 0"><svg width="260" height="150" viewBox="0 0 260 150">' +
          '<path d="M30 130 A100 100 0 0 1 86 44" fill="none" stroke="#ef4444" stroke-width="22"/>' +
          '<path d="M92 41 A100 100 0 0 1 168 41" fill="none" stroke="#f59e0b" stroke-width="22"/>' +
          '<path d="M174 44 A100 100 0 0 1 230 130" fill="none" stroke="#22c55e" stroke-width="22"/>' +
          '<line x1="130" y1="130" x2="' + (130 + 82 * Math.cos(Math.PI * (1 - data.score / 100))) + '" y2="' + (130 - 82 * Math.sin(Math.PI * (1 - data.score / 100))) + '" stroke="#111827" stroke-width="4"/>' +
          '<circle cx="130" cy="130" r="8" fill="#111827"/></svg>' +
          '<div style="font-size:34px;font-weight:800;margin-top:-28px">' + data.score + '</div>' +
          '<div class="cutoff-msg">Pontuação da ficha · ' + data.band + ' · ' + (data.facts.rating ? String(data.facts.rating).replace(".", ",") + '★ · ' : '') + data.facts.reviews + ' avaliações</div></div>' +
          '<div class="dash-section-title">Resumo e oportunidade</div><p style="margin:8px 0;line-height:1.55">' + summaryText + '</p><p style="margin:8px 0;line-height:1.55">' + opportunityText + '</p>' +
          pillars.map(pillar => '<div class="dash-section-title">' + pillar + '</div>' +
            data.items.filter(i => i.pillar === pillar).map(i =>
              '<div style="margin:12px 0"><strong>' + i.label + '</strong> · ' + i.points + '/' + i.max + ' · ' + i.detail +
              '<div style="height:12px;border-radius:8px;background:linear-gradient(90deg,#fecaca 0 40%,#fde68a 40% 70%,#bbf7d0 70% 100%);position:relative;margin:6px 0">' +
              '<span style="position:absolute;left:calc(' + Math.round(i.points / i.max * 100) + '% - 2px);top:-3px;width:4px;height:18px;background:#111827;border-radius:2px"></span></div>' +
              (i.fix ? '<span class="cutoff-msg">Corrigir: ' + i.fix + '</span>' : '') + '</div>').join("")).join("") +
          (data.competitorReviews ? '<div class="dash-section-title">Concorrentes para "' + data.competitorReviews.keyword + '"</div>' +
            '<p class="cutoff-msg">Média do segmento: ' + data.competitorReviews.average + ' avaliações · posição ' + data.competitorReviews.position + ' de ' + data.competitorReviews.total + ' em quantidade de avaliações.</p>' +
            data.competitorReviews.top3.map((rival, index) => {
              const maxReviews = Math.max(...data.competitorReviews.top3.map(r => r.reviews), 1);
              return '<div style="display:flex;align-items:center;gap:8px;margin:6px 0"><span style="flex:0 0 190px;font-size:13px;' + (rival.isTarget ? 'font-weight:800' : '') + '">' + (index + 1) + 'º ' + rival.name + '</span>' +
              '<span style="flex:1;height:16px;background:#e5e7eb;border-radius:4px;overflow:hidden"><span style="display:block;height:100%;width:' + Math.round(rival.reviews / maxReviews * 100) + '%;background:' + (rival.isTarget ? '#dc2626' : '#2563eb') + '"></span></span>' +
              '<strong style="flex:0 0 90px;font-size:13px">' + rival.reviews + (rival.rating !== null ? ' · ' + String(rival.rating).replace(".", ",") + '★' : '') + '</strong></div>';
            }).join("") : '') +
          '<div class="prospect-map-result"></div>' +
          '<button type="button" class="btn primary prospect-print" style="margin-top:14px">Imprimir ou salvar em PDF</button> ' +
          '<button type="button" class="btn secondary send-to-proposal" style="margin-top:14px">Enviar análise para proposta</button>' +
          '<p class="cutoff-msg">Análise de dados públicos da ficha, sem acesso à conta da empresa. Postagens, respostas e desempenho interno só aparecem com acesso. Pontuação interna da RSA Digital, não é nota do Google.</p>';
        result.querySelector(".prospect-print").addEventListener("click", () => printWithTitle("Análise do Perfil no Google - " + data.title + " - RSA Digital Consultoria"));
        result.querySelector(".send-to-proposal").addEventListener("click", () => {
          const fixes = data.items.filter(i => i.fix).map(i => i.label + ": " + i.fix);
          const insight = summaryText + " " + opportunityText;
          localStorage.setItem("rsa:analysisForProposal", JSON.stringify({ company: data.title, insightText: insight, opportunitiesText: fixes.join("\n"), report: { score: data.score, band: data.band, facts: data.facts, items: data.items, competitorReviews: data.competitorReviews, summaryText, opportunityText } }));
          const sendButton = result.querySelector(".send-to-proposal");
          sendButton.textContent = "Análise enviada. Abra Propostas e clique em Importar análise";
          sendButton.disabled = true;
        });
        if (q(".prospect-map").checked && q(".geogrid-keyword").value.trim()) {
          const mapBox = result.querySelector(".prospect-map-result");
          mapBox.innerHTML = '<p class="cutoff-msg">Gerando mapa de posicionamento...</p>';
          fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "geogrid", prospect, keyword: q(".geogrid-keyword").value.trim(), radiusKm: Number(q(".geogrid-radius").value), grid: Number(q(".geogrid-size").value) }) })
            .then(r => r.json()).then(map => {
              if (!map.points) { mapBox.innerHTML = '<p class="cutoff-msg">Mapa não gerado.</p>'; return; }
              mapBox.innerHTML = '<div class="dash-section-title">Mapa de posicionamento para "' + map.keyword + '"</div>' +
                '<p class="cutoff-msg">Top 3 em ' + map.summary.top3 + ' de ' + map.summary.total + ' pontos · aparece em ' + map.summary.ranked + ' · posição média ' + (map.summary.average ?? "—") + '.</p>' +
                '<div class="geogrid-layout"><div class="geogrid-leaflet"></div>' + geogridSidebarHtml(map) + '</div>';
              renderGeogridMap(mapBox.querySelector(".geogrid-leaflet"), map, null);
            }).catch(() => { mapBox.innerHTML = '<p class="cutoff-msg">Mapa não gerado agora.</p>'; });
        }
      } catch (error) { msg.textContent = error.message; }
    });
  }

  function renderCompanies() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "companies-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Cadastro e seleção";
    const title = document.createElement("h2");
    title.textContent = "Empresas conectadas";
    const description = document.createElement("p");
    description.textContent = "Consulte as fichas de todas as contas Google autorizadas e escolha qual deseja gerenciar.";
    copy.append(kicker, title, description);
    const count = document.createElement("div");
    count.className = "companies-count";
    count.textContent = "Carregando…";
    heading.append(copy, count);
    section.append(heading);
    const message = document.createElement("div");
    message.className = "accounts-message";
    message.setAttribute("aria-live", "polite");
    section.append(message);
    const controls = document.createElement("div");
    controls.className = "companies-controls";
    const search = document.createElement("input");
    search.type = "search";
    search.className = "companies-search";
    search.placeholder = "Buscar por nome, endereço, site ou conta...";
    search.setAttribute("aria-label", "Buscar empresas");
    const scope = document.createElement("span");
    scope.className = "companies-scope";
    scope.textContent = "Todas as contas Google conectadas";
    controls.append(search, scope);
    section.append(controls);
    const list = document.createElement("div");
    list.className = "companies-list";
    section.append(list);
    placeholder.append(section);


    let data = [];
    function draw(query = "") {
      list.innerHTML = "";
      const term = query.trim().toLocaleLowerCase("pt-BR");
      const filtered = data.filter(loc => [
        loc.title, formatAddress(loc.address), loc.websiteUri, loc.accountLabel, loc.accountName
      ].join(" ").toLocaleLowerCase("pt-BR").includes(term));
      if (!filtered.length) {
        const empty = document.createElement("div");
        empty.className = "companies-empty";
        empty.textContent = data.length ? "Nenhuma empresa corresponde à busca." : "Nenhuma ficha encontrada nas contas consultadas.";
        list.append(empty);
        return;
      }
      filtered.forEach(loc => {
        const card = document.createElement("article");
        card.className = "company-card";
        const info = document.createElement("div");
        info.className = "company-info";
        const name = document.createElement("h3");
        name.textContent = loc.title || loc.name || "Empresa sem nome";
        const address = document.createElement("p");
        address.textContent = formatAddress(loc.address);
        const account = document.createElement("p");
        account.className = "company-account-label";
        account.textContent = "Conta: " + (loc.accountLabel || "Conta Google");
        info.append(name, address, account);
        if (loc.websiteUri) {
          const site = document.createElement("a");
          site.href = loc.websiteUri;
          site.target = "_blank";
          site.rel = "noopener noreferrer";
          site.textContent = loc.websiteUri.replace(/^https?:\/\//, "").replace(/\/$/, "");
          info.append(site);
        }
        const actions = document.createElement("div");
        actions.className = "company-actions";
        const selected = typeof selectedLocation !== "undefined" && selectedLocation?.name === loc.name;
        const status = document.createElement("span");
        status.className = "company-status" + (selected ? " is-selected" : "");
        status.textContent = selected ? "Selecionada" : "Disponível";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn " + (selected ? "secondary" : "primary");
        button.textContent = selected ? "Empresa atual" : "Gerenciar empresa";
        button.disabled = selected;
        button.addEventListener("click", () => {
          const selector = document.getElementById("locationSelect");
          if (!selector) return;
          selector.value = String(data.indexOf(loc));
          selector.dispatchEvent(new Event("change", { bubbles: true }));
          sidebar.querySelector('[data-view="reviews"]')?.click();
        });
        const inactive = /excel marmores|cl[ií]nica reali/i.test(loc.title || "");
        if (inactive) { status.textContent = "Sem gerenciamento ativo"; status.className = "company-status"; card.style.opacity = ".65"; }
        actions.append(status, button);
        [["Avaliações","reviews"],["Publicações","publications"]].forEach(([label, view]) => {
          const shortcut = document.createElement("button");
          shortcut.type = "button"; shortcut.className = "btn secondary"; shortcut.textContent = label;
          shortcut.addEventListener("click", () => { button.click(); sidebar.querySelector('[data-view="' + view + '"]')?.click(); });
          actions.append(shortcut);
        });
        const photosLink = document.createElement("a");
        photosLink.className = "btn secondary"; photosLink.href = "/fotos.html"; photosLink.textContent = "Fotos";
        actions.append(photosLink);
        card.append(info, actions);
        list.append(card);
      });
    }
    search.addEventListener("input", () => draw(search.value));

    (async () => {
      try {
        message.textContent = "Consultando as fichas de todas as contas…";
        const response = await fetch("/api/locations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cutoffs: reviewCutoffs() }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || "Não foi possível carregar as empresas.");
        (result.locations || []).forEach(location => data.push({ ...location, address: location.storefrontAddress || location.address }));
        count.textContent = data.length + (data.length === 1 ? " empresa" : " empresas");
        message.className = "accounts-message is-success";
        message.textContent = "Fichas das contas conectadas, sem duplicar. Use os atalhos para ir direto a avaliações, publicações ou fotos.";
        window.dispatchEvent(new CustomEvent("rsa:all-locations-loaded", { detail: { locations: data } }));
        draw();
      } catch (error) {
        count.textContent = "—";
        message.className = "accounts-message is-error";
        message.textContent = error.message;
      }
    })();
  }


  function renderClaimAccess() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "create-company-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Ficha que já existe no Google";
    const title = document.createElement("h2");
    title.textContent = "Reivindicar acesso de gerenciamento";
    const introDescription = document.createElement("p");
    introDescription.textContent = "Busque a empresa pelo nome e cidade. Se a ficha já tiver dono, o Google devolve o link direto para solicitar o acesso, inclusive para empresa que só atende no endereço do cliente, sem endereço público.";
    copy.append(kicker, title, introDescription);
    heading.append(copy);
    section.append(heading);

    const warning = document.createElement("p");
    warning.className = "create-company-warning";
    warning.textContent = "Abra o link de solicitação logado na conta Google que deve receber o acesso. O pedido é preenchido na tela do Google e depende da aprovação do dono atual ou do prazo de espera.";
    section.append(warning);

    const form = document.createElement("div");
    form.className = "create-company-form";
    function field(labelText, placeholderText, required) {
      const wrap = document.createElement("label");
      wrap.className = "create-field";
      const label = document.createElement("span");
      label.textContent = labelText + (required ? " *" : "");
      const input = document.createElement("input");
      input.type = "text";
      input.placeholder = placeholderText;
      input.maxLength = 120;
      wrap.append(label, input);
      form.append(wrap);
      return input;
    }
    const name = field("Nome da empresa", "Nome como aparece no Google", true);
    const city = field("Cidade", "Ex.: Guarujá SP", true);
    const phone = field("Telefone (opcional)", "Ajuda a encontrar a ficha certa", false);
    section.append(form);

    const actions = document.createElement("div");
    actions.className = "create-actions";
    const search = document.createElement("button");
    search.type = "button";
    search.className = "btn primary";
    search.textContent = "Buscar ficha no Google";
    actions.append(search);
    section.append(actions);

    const message = document.createElement("div");
    message.className = "accounts-message";
    message.setAttribute("aria-live", "polite");
    section.append(message);
    const list = document.createElement("div");
    list.className = "companies-list";
    section.append(list);
    placeholder.append(section);

    async function run() {
      const query = [name.value.trim(), city.value.trim(), phone.value.trim()].filter(Boolean).join(" ");
      if (!name.value.trim() || !city.value.trim()) {
        message.className = "accounts-message is-error";
        message.textContent = "Informe o nome da empresa e a cidade.";
        return;
      }
      search.disabled = true;
      search.textContent = "Buscando…";
      message.className = "accounts-message";
      message.textContent = "Consultando as fichas no Google…";
      list.innerHTML = "";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "claim-search", query })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível buscar a ficha.");
        const results = data.results || [];
        if (!results.length) {
          message.className = "accounts-message is-error";
          message.textContent = "Nenhuma ficha encontrada com esses dados. Confira o nome e a cidade ou crie a empresa do zero.";
          return;
        }
        message.className = "accounts-message is-success";
        message.textContent = results.length + (results.length === 1 ? " ficha encontrada." : " fichas encontradas, da mais provável para a menos provável.");
        results.forEach(item => {
          const card = document.createElement("article");
          card.className = "company-card";
          const info = document.createElement("div");
          info.className = "company-info";
          const headingEl = document.createElement("h3");
          headingEl.textContent = item.title || "Empresa sem nome";
          const meta = document.createElement("p");
          meta.textContent = [item.category, item.address, item.phone, item.website].filter(Boolean).join(" · ") || "Sem endereço público, empresa de área de atendimento.";
          info.append(headingEl, meta);
          card.append(info);
          if (item.requestAdminRightsUri) {
            const link = document.createElement("a");
            link.className = "btn primary";
            link.href = item.requestAdminRightsUri;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "Solicitar acesso";
            card.append(link);
          } else {
            const note = document.createElement("span");
            note.className = "account-status is-connected";
            note.textContent = "Sem dono identificado";
            const create = document.createElement("button");
            create.type = "button";
            create.className = "btn secondary";
            create.textContent = "Criar esta empresa";
            create.addEventListener("click", () => sidebar.querySelector('[data-view="create"]')?.click());
            card.append(note, create);
          }
          list.append(card);
        });
      } catch (error) {
        message.className = "accounts-message is-error";
        message.textContent = error.message;
      } finally {
        search.disabled = false;
        search.textContent = "Buscar ficha no Google";
      }
    }
    search.addEventListener("click", run);
    [name, city, phone].forEach(input => input.addEventListener("keydown", event => { if (event.key === "Enter") run(); }));
  }

  function renderCreateCompany() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "create-company-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Novo Perfil da Empresa";
    const title = document.createElement("h2");
    title.textContent = "Criar empresa no Google";
    const introDescription = document.createElement("p");
    introDescription.textContent = "Preencha os dados, escolha uma categoria oficial e valide as informações antes de enviar a criação ao Google.";
    copy.append(kicker, title, introDescription);
    heading.append(copy);
    section.append(heading);

    const warning = document.createElement("p");
    warning.className = "create-company-warning";
    warning.textContent = "A criação não garante publicação imediata. Empresas que atendem somente no endereço do cliente não exibem endereço público, mas o Google pode solicitar um endereço de verificação no Brasil, onde o responsável possa receber correspondência."
    section.append(warning);

    const form = document.createElement("div");
    form.className = "create-company-form";
    function field(labelText, type, placeholderText, required = false, maxLength = 250) {
      const wrap = document.createElement("label");
      wrap.className = "create-field";
      const label = document.createElement("span");
      label.textContent = labelText + (required ? " *" : "");
      const input = document.createElement("input");
      input.type = type;
      input.placeholder = placeholderText || "";
      input.maxLength = maxLength;
      input.required = required;
      wrap.append(label, input);
      form.append(wrap);
      return input;
    }
    const account = document.createElement("select");
    account.className = "companies-search";
    account.innerHTML = '<option value="">Selecione a conta Google proprietária</option>';
    const accountWrap = document.createElement("label");
    accountWrap.className = "create-field create-field-wide";
    const accountLabel = document.createElement("span");
    accountLabel.textContent = "Conta Google *";
    accountWrap.append(accountLabel, account);
    form.append(accountWrap);
    const inviteWrap = document.createElement("div");
    inviteWrap.className = "create-field create-field-wide";
    const inviteBtn = document.createElement("button");
    inviteBtn.type = "button";
    inviteBtn.className = "btn secondary";
    inviteBtn.textContent = "Gerar link para o cliente autorizar com o Gmail dele";
    const inviteOut = document.createElement("small");
    inviteBtn.addEventListener("click", async () => {
      const label = prompt("Nome do cliente ou da empresa para identificar a conta:");
      if (!label) return;
      const response = await fetch("/api/google/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "invite-link", label: "Cliente - " + label }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { inviteOut.textContent = data.message || "Não foi possível gerar o link."; return; }
      inviteOut.textContent = data.url;
      try { await navigator.clipboard.writeText(data.url); inviteOut.textContent = "Link copiado: " + data.url; } catch {}
    });
    inviteWrap.append(inviteBtn, inviteOut);
    form.append(inviteWrap);
    const roleWrap = document.createElement("label");
    roleWrap.className = "create-field create-field-wide";
    const roleLabel = document.createElement("span");
    roleLabel.textContent = "Depois de criar, a RSA Digital entra como";
    const rsaRole = document.createElement("select");
    rsaRole.className = "companies-search";
    rsaRole.innerHTML = '<option value="MANAGER">Gerente</option><option value="OWNER">Proprietária (não principal)</option><option value="">Não adicionar</option>';
    roleWrap.append(roleLabel, rsaRole);
    form.append(roleWrap);
    const businessTypeWrap = document.createElement("label");
    businessTypeWrap.className = "create-field create-field-wide";
    const businessTypeLabel = document.createElement("span");
    businessTypeLabel.textContent = "Como a empresa atende? *";
    const businessType = document.createElement("select");
    businessType.className = "companies-search";
    businessType.innerHTML = '<option value="STORE_FRONT">Atende clientes no próprio endereço</option><option value="CUSTOMER_AND_BUSINESS_LOCATION">Atende no endereço e também no local do cliente</option><option value="CUSTOMER_LOCATION_ONLY">Atende somente no endereço do cliente (sem receber público)</option>';
    businessTypeWrap.append(businessTypeLabel, businessType);
    form.append(businessTypeWrap);
    const name = field("Nome da empresa", "text", "Nome que será exibido no Google", true, 100);
    const street = field("Endereço / rua e número", "text", "Rua, avenida e número", true, 200);
    const city = field("Cidade", "text", "Cidade", true, 100);
    const state = field("Estado (UF)", "text", "Ex.: SP", true, 80);
    const postal = field("CEP", "text", "00000-000", true, 20);
    const serviceAreaWrap = document.createElement("label");
    serviceAreaWrap.className = "create-field create-field-wide";
    serviceAreaWrap.hidden = true;
    const serviceAreaLabel = document.createElement("span");
    serviceAreaLabel.textContent = "Place IDs das cidades/regiões atendidas *";
    const serviceAreaPlaceIds = document.createElement("textarea");
    serviceAreaPlaceIds.rows = 3;
    serviceAreaPlaceIds.maxLength = 4000;
    serviceAreaPlaceIds.placeholder = "Um Place ID por linha (ex.: ChIJ...)";
    const serviceAreaHelp = document.createElement("small");
    serviceAreaHelp.textContent = "Use Place IDs de cidades ou regiões do Google Maps, não apenas nomes. Até 20 áreas, uma por linha. ";
    const placeIdHelp = document.createElement("a");
    placeIdHelp.href = "https://developers.google.com/maps/documentation/places/web-service/place-id";
    placeIdHelp.target = "_blank";
    placeIdHelp.rel = "noopener noreferrer";
    placeIdHelp.textContent = "Como encontrar um Place ID";
    serviceAreaHelp.append(placeIdHelp);
    serviceAreaWrap.append(serviceAreaLabel, serviceAreaPlaceIds, serviceAreaHelp);
    form.append(serviceAreaWrap);
    function updateBusinessTypeFields() {
      const serviceOnly = businessType.value === "CUSTOMER_LOCATION_ONLY";
      const hasServiceArea = businessType.value !== "STORE_FRONT";
      [street, city, state, postal].forEach(input => {
        input.closest("label").hidden = serviceOnly;
        input.required = !serviceOnly;
      });
      serviceAreaWrap.hidden = !hasServiceArea;
      serviceAreaPlaceIds.required = hasServiceArea;
    }
    businessType.addEventListener("change", updateBusinessTypeFields);
    updateBusinessTypeFields();
    const phone = field("Telefone", "tel", "(00) 00000-0000", false, 40);
    const website = field("Site (HTTPS)", "url", "https://www.empresa.com.br", false, 300);
    const businessDescription = document.createElement("textarea");
    businessDescription.maxLength = 750;
    businessDescription.placeholder = "Descrição objetiva da empresa (até 750 caracteres)";
    const descriptionWrap = document.createElement("label");
    descriptionWrap.className = "create-field create-field-wide";
    const descriptionLabel = document.createElement("span");
    descriptionLabel.textContent = "Descrição da empresa";
    descriptionWrap.append(descriptionLabel, businessDescription);
    form.append(descriptionWrap);

    const categoryRow = document.createElement("div");
    categoryRow.className = "create-category-row";
    const categorySearch = document.createElement("input");
    categorySearch.className = "companies-search";
    categorySearch.placeholder = "Buscar categoria (ex.: oficina mecânica)";
    categorySearch.setAttribute("aria-label", "Buscar categoria oficial do Google");
    categorySearch.maxLength = 80;
    const searchCategory = document.createElement("button");
    searchCategory.type = "button";
    searchCategory.className = "btn secondary";
    searchCategory.textContent = "Buscar categoria";
    categoryRow.append(categorySearch, searchCategory);
    const categoryWrap = document.createElement("div");
    categoryWrap.className = "create-field create-field-wide";
    const categoryLabel = document.createElement("span");
    categoryLabel.textContent = "Categoria principal *";
    const categorySelect = document.createElement("select");
    categorySelect.className = "companies-search";
    categorySelect.innerHTML = '<option value="">Busque e selecione uma categoria oficial</option>';
    categoryWrap.append(categoryLabel, categoryRow, categorySelect);
    form.append(categoryWrap);

    const actions = document.createElement("div");
    actions.className = "create-actions";
    const validate = document.createElement("button");
    validate.type = "button";
    validate.className = "btn primary";
    validate.textContent = "Validar dados";
    const create = document.createElement("button");
    create.type = "button";
    create.className = "btn primary";
    create.textContent = "Criar ficha no Google";
    create.hidden = true;
    actions.append(validate, create);
    form.append(actions);

    const status = document.createElement("div");
    status.className = "accounts-message";
    status.setAttribute("aria-live", "polite");
    const result = document.createElement("div");
    result.className = "create-company-result";
    section.append(form, status, result);
    let accounts = [];
    let validatedPayload = null;
    let busy = false;

    async function loadAccounts() {
      status.textContent = "Carregando contas comerciais disponíveis…";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "accounts", key: adminAccessKey })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar as contas.");
        accounts = data.accounts || [];
        accounts.forEach(item => {
          if (item.status !== "connected") return;
          (item.googleAccounts || []).forEach(parent => {
            const option = document.createElement("option");
            option.value = JSON.stringify({ accountKey: item.id, parentAccountName: parent.name });
            option.textContent = (item.label || "Conta Google") + " — " + (parent.accountName || parent.name);
            account.append(option);
          });
        });
        status.className = "accounts-message is-success";
        status.textContent = account.options.length > 1
          ? "Selecione a conta comercial na qual a nova ficha será criada."
          : "Nenhuma conta comercial disponível para criação.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      }
    }

    searchCategory.addEventListener("click", async () => {
      const selectedAccount = account.value;
      const query = categorySearch.value.trim();
      if (!selectedAccount || query.length < 2) {
        status.className = "accounts-message is-error";
        status.textContent = "Selecione a conta e informe pelo menos duas letras para buscar a categoria.";
        return;
      }
      const selected = JSON.parse(selectedAccount);
      searchCategory.disabled = true;
      searchCategory.textContent = "Buscando…";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "categories", key: adminAccessKey, accountKey: selected.accountKey, query })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível buscar categorias.");
        categorySelect.innerHTML = '<option value="">Selecione a categoria correta</option>';
        (data.categories || []).forEach(category => {
          const option = document.createElement("option");
          option.value = category.name;
          option.textContent = category.displayName;
          categorySelect.append(option);
        });
        status.className = data.categories?.length ? "accounts-message is-success" : "accounts-message is-error";
        status.textContent = data.categories?.length
          ? data.categories.length + " categoria(s) encontrada(s). Escolha a que melhor representa a atividade principal."
          : "Nenhuma categoria encontrada. Tente outro termo; a busca do Google considera o início do nome.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      } finally {
        searchCategory.disabled = false;
        searchCategory.textContent = "Buscar categoria";
      }
    });

    function collectPayload() {
      let selected;
      try { selected = JSON.parse(account.value); } catch {}
      return {
        key: adminAccessKey,
        accountKey: selected?.accountKey || "",
        parentAccountName: selected?.parentAccountName || "",
        title: name.value.trim(),
        categoryName: categorySelect.value,
        street: street.value.trim(),
        city: city.value.trim(),
        state: state.value.trim(),
        postalCode: postal.value.trim(),
        phone: phone.value.trim(),
        website: website.value.trim(),
        description: businessDescription.value.trim(),
        businessType: businessType.value,
        serviceAreaPlaceIds: serviceAreaPlaceIds.value.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean),
        rsaRole: rsaRole.value
      };
    }

    validate.addEventListener("click", async () => {
      const payload = collectPayload();
      const serviceOnly = payload.businessType === "CUSTOMER_LOCATION_ONLY";
      const hasServiceArea = payload.businessType !== "STORE_FRONT";
      if (!payload.accountKey || !payload.title || !payload.categoryName || (!serviceOnly && (!payload.street || !payload.city || !payload.state || !payload.postalCode)) || (hasServiceArea && !payload.serviceAreaPlaceIds.length)) {
        status.className = "accounts-message is-error";
        status.textContent = serviceOnly ? "Preencha os dados obrigatórios e informe ao menos um Place ID da área atendida." : hasServiceArea ? "Preencha o endereço comercial e informe os Place IDs das áreas atendidas." : "Preencha os campos obrigatórios e selecione uma categoria oficial do Google.";
        return;
      }
      if (busy) return;
      busy = true;
      validate.disabled = true;
      validate.textContent = "Validando…";
      create.hidden = true;
      result.innerHTML = "";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, action: "create-location", mode: "validate" })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "O Google não aceitou a validação.");
        validatedPayload = { ...payload, requestId: data.requestId };
        status.className = "accounts-message is-success";
        status.textContent = data.message || "Dados validados.";
        create.hidden = false;
        const preview = document.createElement("div");
        preview.className = "create-preview";
        preview.textContent = payload.title + " · " + categorySelect.selectedOptions[0].textContent + " · " + (serviceOnly ? "Atendimento no local do cliente" : [payload.street, payload.city, payload.state, payload.postalCode].filter(Boolean).join(", ")) + (hasServiceArea ? " · " + payload.serviceAreaPlaceIds.length + " área(s) atendida(s)" : "");
        result.append(preview);
      } catch (error) {
        validatedPayload = null;
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      } finally {
        busy = false;
        validate.disabled = false;
        validate.textContent = "Validar dados";
      }
    });

    create.addEventListener("click", async () => {
      if (!validatedPayload || busy) return;
      if (!confirm("Confirma a criação da ficha “" + validatedPayload.title + "” na conta Google selecionada? Esta ação enviará o cadastro ao Google.")) return;
      busy = true;
      create.disabled = true;
      create.textContent = "Enviando…";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...validatedPayload, action: "create-location", mode: "create" })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível criar a ficha.");
        status.className = "accounts-message is-success";
        status.textContent = data.message || "Ficha criada.";
        result.innerHTML = "";
        const created = document.createElement("div");
        created.className = "create-preview";
        created.textContent = (data.location?.title || validatedPayload.title) + " · " + (data.location?.name || "Cadastro recebido pelo Google");
        result.append(created);
        create.hidden = true;
        validate.textContent = "Validar outra ficha";
        validatedPayload = null;
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      } finally {
        busy = false;
        create.disabled = false;
        create.textContent = "Criar ficha no Google";
      }
    });

    placeholder.append(section);
    loadAccounts();
  }

  function renderReports() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "reports-panel";
    const heading = document.createElement("div"); heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div"); kicker.className = "nav-placeholder-kicker"; kicker.textContent = "Desempenho do Perfil da Empresa";
    const title = document.createElement("h2"); title.textContent = "Relatório por empresa";
    const description = document.createElement("p");
    description.textContent = "Escolha uma empresa e o período para gerar o relatório de desempenho no Google, com visualizações, interações, palavras-chave e avaliações. Depois copie o link do cliente ou baixe o PDF.";
    copy.append(kicker, title, description); heading.append(copy); section.append(heading);

    const controls = document.createElement("div"); controls.className = "reports-controls reports-controls--company";
    const companySelect = document.createElement("select");
    companySelect.className = "companies-search";
    companySelect.setAttribute("aria-label", "Empresa do relatório");
    companySelect.innerHTML = '<option value="">Carregando empresas…</option>';
    companySelect.disabled = true;
    const start = document.createElement("input");
    start.type = "date"; start.className = "reports-date"; start.setAttribute("aria-label", "Data inicial");
    const end = document.createElement("input");
    end.type = "date"; end.className = "reports-date"; end.setAttribute("aria-label", "Data final");
    const run = document.createElement("button");
    run.type = "button"; run.className = "btn primary"; run.textContent = "Gerar relatório"; run.disabled = true;
    controls.append(companySelect, start, end, run);
    section.append(controls);

    const presets = document.createElement("div"); presets.className = "reports-presets";
    const toIso = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    function setPeriod(days) {
      const endDate = new Date(); endDate.setDate(endDate.getDate() - 1);
      const startDate = new Date(endDate); startDate.setDate(startDate.getDate() - (days - 1));
      start.value = toIso(startDate); end.value = toIso(endDate);
      start.max = end.value; end.max = toIso(new Date());
    }
    [30, 90].forEach((days) => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "btn secondary"; button.textContent = "Últimos " + days + " dias";
      button.addEventListener("click", () => setPeriod(days));
      presets.append(button);
    });
    const presetNote = document.createElement("span");
    presetNote.className = "reports-preset-note";
    presetNote.textContent = "O período termina ontem porque os dados do Google podem levar alguns dias para consolidar.";
    presets.append(presetNote);
    section.append(presets);
    setPeriod(30);

    const status = document.createElement("div");
    status.className = "accounts-message"; status.setAttribute("aria-live", "polite");
    status.textContent = "Carregando as fichas conectadas…";
    section.append(status);

    const actions = document.createElement("div");
    actions.className = "reports-actions"; actions.hidden = true;
    const copyLink = document.createElement("button");
    copyLink.type = "button"; copyLink.className = "btn primary"; copyLink.textContent = "Copiar link do cliente";
    const openLink = document.createElement("button");
    openLink.type = "button"; openLink.className = "btn secondary"; openLink.textContent = "Abrir relatório do cliente";
    const pdfLink = document.createElement("button");
    pdfLink.type = "button"; pdfLink.className = "btn secondary"; pdfLink.textContent = "Baixar PDF";
    const shareNote = document.createElement("span");
    shareNote.className = "reports-share-note";
    actions.append(copyLink, openLink, pdfLink, shareNote);
    section.append(actions);

    const results = document.createElement("div"); results.className = "reports-results";
    section.append(results);
    placeholder.append(section);

    let locations = [];
    let shareUrl = "";
    function ensureReportAssets() {
      if (!document.querySelector('link[href="/report.css"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet"; link.href = "/report.css";
        document.head.append(link);
      }
      if (window.RSAReport) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/report.js";
        script.onload = resolve;
        script.onerror = () => reject(new Error("Não foi possível carregar a visualização do relatório."));
        document.head.append(script);
      });
    }
    async function loadLocations() {
      try {
        const response = await fetch("/api/locations", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar as empresas. Entre na Central e tente de novo.");
        locations = (data.locations || []).slice().sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR"));
        companySelect.innerHTML = '<option value="">Selecione uma empresa</option>';
        locations.forEach((location, index) => {
          const option = document.createElement("option");
          option.value = String(index);
          option.textContent = location.title || "Empresa sem nome";
          companySelect.append(option);
        });
        companySelect.disabled = !locations.length;
        run.disabled = !locations.length;
        status.className = locations.length ? "accounts-message is-success" : "accounts-message is-error";
        status.textContent = locations.length
          ? locations.length + " fichas disponíveis. Selecione a empresa e gere o relatório."
          : "Nenhuma ficha conectada para gerar relatório.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      }
    }
    copyLink.addEventListener("click", async () => {
      if (!shareUrl) return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        status.className = "accounts-message is-success";
        status.textContent = "Link do cliente copiado. Ele abre só este relatório, sem login, por 30 dias.";
      } catch {
        window.prompt("Copie o link do cliente:", shareUrl);
      }
    });
    openLink.addEventListener("click", () => { if (shareUrl) window.open(shareUrl, "_blank", "noopener"); });
    pdfLink.addEventListener("click", () => {
      if (!shareUrl) return;
      window.open(shareUrl + (shareUrl.includes("?") ? "&print=1" : "?print=1"), "_blank", "noopener");
      status.className = "accounts-message";
      status.textContent = "Abri a versão do cliente para impressão. Na janela que abrir, escolha salvar como PDF.";
    });

    run.addEventListener("click", async () => {
      const location = locations[Number(companySelect.value)];
      if (!location) {
        status.className = "accounts-message is-error";
        status.textContent = "Selecione uma empresa primeiro.";
        companySelect.focus();
        return;
      }
      if (!start.value || !end.value || start.value > end.value) {
        status.className = "accounts-message is-error";
        status.textContent = "Informe um período válido, com a data inicial anterior à final.";
        return;
      }
      run.disabled = true;
      run.textContent = "Gerando…";
      actions.hidden = true;
      shareUrl = "";
      results.innerHTML = "";
      status.className = "accounts-message";
      status.textContent = "Consultando métricas, palavras-chave e avaliações de " + (location.title || "empresa") + " no Google…";
      try {
        const [response] = await Promise.all([
          fetch("/api/google/admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "performance-report",
              accountKey: location.accountKey,
              locationName: location.name,
              locationId: location.locationId || location.name,
              title: location.title,
              address: location.address,
              websiteUri: location.websiteUri,
              startDate: start.value,
              endDate: end.value
            })
          }),
          ensureReportAssets()
        ]);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível gerar o relatório.");
        window.RSAReport.render(results, data.report, { dark: true });
        shareUrl = window.location.origin + data.sharePath;
        const expires = data.shareExpiresAt ? new Date(data.shareExpiresAt).toLocaleDateString("pt-BR") : "";
        shareNote.textContent = "Link válido por " + (data.shareValidDays || 30) + " dias" + (expires ? ", até " + expires : "") + ".";
        actions.hidden = false;
        const warnings = data.report.warnings || [];
        status.className = warnings.length ? "accounts-message" : "accounts-message is-success";
        status.textContent = warnings.length
          ? "Relatório gerado com dados parciais. Veja o aviso no início do relatório."
          : "Relatório gerado. Copie o link do cliente ou baixe o PDF.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      } finally {
        run.disabled = false;
        run.textContent = "Gerar relatório";
      }
    });
    loadLocations();
  }
  function renderProposals() {
    placeholder.innerHTML = '<div class="nav-placeholder-card"><div class="nav-placeholder-kicker">Propostas comerciais</div><h2>Carregando propostas…</h2><p>Preparando o editor de propostas da RSA Digital.</p></div>';
    if (!document.querySelector('link[href="/proposals.css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/proposals.css";
      document.head.append(link);
    }
    const start = () => {
      if (window.RSAProposals) window.RSAProposals.render(placeholder);
    };
    if (window.RSAProposals) {
      start();
      return;
    }
    const script = document.createElement("script");
    script.src = "/proposals.js";
    script.onload = start;
    script.onerror = () => {
      placeholder.innerHTML = '<div class="nav-placeholder-card"><div class="nav-placeholder-kicker">Propostas comerciais</div><h2>Não foi possível carregar</h2><p>Atualize a página e tente abrir Propostas novamente.</p></div>';
    };
    document.head.append(script);
  }
  function renderAudit() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "audit-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Diagnóstico da ficha";
    const title = document.createElement("h2");
    title.textContent = "Auditoria e SEO local";
    const description = document.createElement("p");
    description.textContent = "Analise informações cadastradas diretamente no Perfil da Empresa Google. O diagnóstico é consultivo e não altera os dados da ficha.";
    copy.append(kicker, title, description);
    heading.append(copy);
    section.append(heading);

    const form = document.createElement("div");
    form.className = "audit-controls";
    const accountSelect = document.createElement("select");
    accountSelect.className = "companies-search";
    accountSelect.setAttribute("aria-label", "Conta Google");
    accountSelect.innerHTML = '<option value="">Selecione uma conta Google</option>';
    const locationSelect = document.createElement("select");
    locationSelect.className = "companies-search";
    locationSelect.disabled = true;
    locationSelect.setAttribute("aria-label", "Empresa para auditoria");
    locationSelect.innerHTML = '<option value="">Selecione uma empresa</option>';
    const run = document.createElement("button");
    run.type = "button";
    run.className = "btn primary";
    run.textContent = "Analisar ficha";
    run.disabled = true;
    form.append(accountSelect, locationSelect, run);
    section.append(form);

    const status = document.createElement("div");
    status.className = "accounts-message";
    status.setAttribute("aria-live", "polite");
    section.append(status);
    const result = document.createElement("div");
    result.className = "audit-results";
    section.append(result);

    if (!adminAccessKey) {
      status.className = "accounts-message is-error";
      status.textContent = "Para usar a auditoria, primeiro abra Contas Google e consulte as contas com a chave de configuração. A autorização ficará disponível apenas durante esta sessão.";
      const goAccounts = document.createElement("button");
      goAccounts.type = "button";
      goAccounts.className = "btn secondary";
      goAccounts.textContent = "Abrir Contas Google";
      goAccounts.addEventListener("click", () => sidebar.querySelector('[data-view="accounts"]')?.click());
      section.append(goAccounts);
      placeholder.append(section);
      return;
    }

    let accounts = [];
    function populateLocations() {
      const account = accounts.find(item => item.id === accountSelect.value);
      locationSelect.innerHTML = '<option value="">Selecione uma empresa</option>';
      (account?.locations || []).forEach(location => {
        const option = document.createElement("option");
        option.value = location.locationId || "";
        option.textContent = location.title || location.name;
        locationSelect.append(option);
      });
      locationSelect.disabled = !account?.locations?.length;
      run.disabled = !locationSelect.value;
    }
    accountSelect.addEventListener("change", populateLocations);
    locationSelect.addEventListener("change", () => { run.disabled = !locationSelect.value; });

    function addCheck(container, label, value, detail) {
      const row = document.createElement("div");
      row.className = "audit-check " + (value ? "is-ok" : "is-missing");
      const mark = document.createElement("span");
      mark.className = "audit-check-mark";
      mark.textContent = value ? "✓" : "!";
      const body = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = label;
      const note = document.createElement("p");
      note.textContent = detail;
      body.append(name, note);
      row.append(mark, body);
      container.append(row);
      return Boolean(value);
    }

    function renderResult(location) {
      result.innerHTML = "";
      const categories = location.categories || {};
      const primaryCategory = categories.primaryCategory?.displayName || categories.primaryCategory?.name || "";
      const additionalCategories = categories.additionalCategories || [];
      const profileDescription = (location.profile?.description || "").trim();
      const phone = location.phoneNumbers?.primaryPhone || "";
      const website = location.websiteUri || "";
      const address = location.storefrontAddress;
      const hasAddress = Boolean(address?.addressLines?.some(Boolean) || address?.locality);
      const serviceArea = location.serviceArea || {};
      const hasServiceArea = Boolean(serviceArea.businessType || serviceArea.places?.placeInfos?.length);
      const hasHours = Boolean(location.regularHours?.periods?.length);
      const serviceItems = location.serviceItems || [];
      const hasOpenInfo = Boolean(location.openInfo?.status);
      const descriptionLength = profileDescription.length;
      const addressComplete = Boolean(address?.locality && address?.regionCode && address?.addressLines?.some(Boolean));
      const serviceAreaCount = serviceArea.places?.placeInfos?.length || 0;
      const checks = [
        { group: "Informações essenciais", label: "Categoria principal", ok: Boolean(primaryCategory), priority: "alta", detail: primaryCategory || "Não há categoria principal retornada.", action: "Escolha a categoria mais específica que represente a atividade principal. Evite categorias que não correspondam aos serviços reais." },
        { group: "Informações essenciais", label: "Telefone de contato", ok: Boolean(phone), priority: "alta", detail: phone || "Telefone principal não cadastrado.", action: "Adicione um número atualizado que seja atendido pela empresa." },
        { group: "Informações essenciais", label: "Site oficial", ok: Boolean(website), priority: "média", detail: website || "Site não informado.", action: "Inclua o site oficial, se existir. Confira se abre corretamente e leva o visitante à página da empresa." },
        { group: "Informações essenciais", label: "Endereço ou área de atendimento", ok: hasAddress || hasServiceArea, priority: "alta", detail: hasAddress ? formatAddress(address) : hasServiceArea ? (serviceArea.businessType === "CUSTOMER_LOCATION_ONLY" ? "Atendimento no local do cliente." : "Área de atendimento cadastrada.") : "Endereço e área de atendimento não identificados.", action: "Cadastre o endereço quando a empresa recebe clientes ou configure a área de atendimento quando presta serviços no local do cliente." },
        { group: "Informações essenciais", label: "Horários de funcionamento", ok: hasHours, priority: "alta", detail: hasHours ? location.regularHours.periods.length + " período(s) cadastrados." : "Horários regulares não encontrados.", action: "Cadastre os dias e horários reais de atendimento e mantenha feriados e exceções atualizados." },
        { group: "Relevância local", label: "Descrição da empresa", ok: descriptionLength >= 100, priority: "média", detail: descriptionLength ? descriptionLength + " de até 750 caracteres." : "Descrição não cadastrada.", action: "Escreva uma descrição clara, natural e específica: atividade, serviços principais, público atendido e cidades/regiões. Evite repetição artificial de palavras-chave." },
        { group: "Relevância local", label: "Serviços cadastrados", ok: serviceItems.length > 0, priority: "média", detail: serviceItems.length ? serviceItems.length + " serviço(s) cadastrados." : "Nenhum serviço retornado.", action: "Cadastre os serviços efetivamente oferecidos, com nomes objetivos e descrições úteis quando disponíveis." },
        { group: "Qualidade do perfil", label: "Categorias adicionais", ok: additionalCategories.length > 0, priority: "baixa", detail: additionalCategories.length ? additionalCategories.length + " categoria(s) adicional(is)." : "Nenhuma categoria adicional cadastrada.", action: "Adicione categorias secundárias somente quando representarem outras atividades reais da empresa." },
        { group: "Qualidade do perfil", label: "Situação da ficha", ok: hasOpenInfo, priority: "média", detail: hasOpenInfo ? "Status: " + location.openInfo.status + "." : "Status da ficha não retornado nesta consulta.", action: "Confira se a ficha está aberta e se os dados de funcionamento correspondem à operação atual." }
      ];
      const completed = checks.filter(item => item.ok).length;
      const summary = document.createElement("div");
      summary.className = "audit-score";
      const scoreValue = document.createElement("strong");
      scoreValue.textContent = completed + "/" + checks.length;
      const scoreLabel = document.createElement("span");
      scoreLabel.textContent = "verificações com dados identificados";
      summary.append(scoreValue, scoreLabel);
      const company = document.createElement("h3");
      company.className = "audit-company-title";
      company.textContent = location.title || "Ficha selecionada";
      const categoryMeta = document.createElement("p");
      categoryMeta.className = "audit-meta";
      categoryMeta.textContent = "Categoria principal: " + (primaryCategory || "Não informada") +
        (additionalCategories.length ? " · " + additionalCategories.length + " secundária(s)" : "");
      result.append(summary, company, categoryMeta);

      const overview = document.createElement("div");
      overview.className = "audit-overview";
      [
        ["Telefone", phone || "Não informado"],
        ["Site", website || "Não informado"],
        ["Descrição", descriptionLength + "/750 caracteres"],
        ["Serviços", String(serviceItems.length)],
        ["Área atendida", serviceAreaCount ? serviceAreaCount + " região(ões)" : hasServiceArea ? "Configurada" : "Não identificada"]
      ].forEach(([label, value]) => {
        const card = document.createElement("div");
        card.className = "audit-overview-card";
        const name = document.createElement("span");
        name.textContent = label;
        const content = document.createElement("strong");
        content.textContent = value;
        card.append(name, content);
        overview.append(card);
      });
      result.append(overview);

      ["Informações essenciais", "Relevância local", "Qualidade do perfil"].forEach(groupName => {
        const groupChecks = checks.filter(item => item.group === groupName);
        const heading = document.createElement("h4");
        heading.className = "audit-group-title";
        heading.textContent = groupName;
        result.append(heading);
        const list = document.createElement("div");
        list.className = "audit-checks";
        groupChecks.forEach(item => addCheck(list, item.label, item.ok, item.detail));
        result.append(list);
      });

      const priorities = checks.filter(item => !item.ok).sort((a, b) => ({ alta: 0, média: 1, baixa: 2 }[a.priority] - ({ alta: 0, média: 1, baixa: 2 }[b.priority])));
      const recommendationsTitle = document.createElement("h4");
      recommendationsTitle.className = "audit-group-title";
      recommendationsTitle.textContent = "Plano de ação recomendado";
      result.append(recommendationsTitle);
      if (priorities.length) {
        const actions = document.createElement("div");
        actions.className = "audit-recommendations";
        priorities.forEach((item, index) => {
          const card = document.createElement("article");
          card.className = "audit-recommendation";
          const heading = document.createElement("strong");
          heading.textContent = (index + 1) + ". " + item.label;
          const priority = document.createElement("span");
          priority.className = "audit-priority audit-priority-" + (item.priority === "alta" ? "high" : item.priority === "média" ? "medium" : "low");
          priority.textContent = "Prioridade " + item.priority;
          const detail = document.createElement("p");
          detail.textContent = item.action;
          card.append(heading, priority, detail);
          actions.append(card);
        });
        result.append(actions);
      } else {
        const complete = document.createElement("p");
        complete.className = "audit-disclaimer";
        complete.textContent = "Todos os itens desta lista foram identificados. Ainda vale revisar a precisão das informações e a qualidade do conteúdo.";
        result.append(complete);
      }

      const foot = document.createElement("p");
      foot.className = "audit-disclaimer";
      foot.textContent = "O diagnóstico verifica somente os dados disponibilizados pela API do Google. A contagem não é uma nota oficial, não mede reputação, concorrência ou relevância real e não garante posições no Google. Dados ausentes na resposta podem depender das permissões ou dos campos disponibilizados pela API.";
      result.append(foot);
    }

    async function loadAccounts() {
      status.textContent = "Carregando contas e fichas…";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "accounts", key: adminAccessKey })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar as contas.");
        accounts = data.accounts || [];
        accounts.filter(item => item.status === "connected").forEach(account => {
          const option = document.createElement("option");
          option.value = account.id;
          option.textContent = account.label + " (" + account.locationCount + " fichas)";
          accountSelect.append(option);
        });
        status.className = "accounts-message is-success";
        status.textContent = accounts.length ? "Escolha a conta e a ficha que deseja analisar." : "Nenhuma conta Google conectada.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      }
    }

    run.addEventListener("click", async () => {
      if (!accountSelect.value || !locationSelect.value) return;
      run.disabled = true;
      run.textContent = "Analisando…";
      status.className = "accounts-message";
      status.textContent = "Consultando os campos da ficha no Google…";
      result.innerHTML = "";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "audit", key: adminAccessKey, accountKey: accountSelect.value, locationId: locationSelect.value })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível analisar a ficha.");
        renderResult(data.location || {});
        status.className = "accounts-message is-success";
        status.textContent = "Auditoria concluída com os dados retornados pelo Google.";
      } catch (error) {
        status.className = "accounts-message is-error";
        status.textContent = error.message;
      } finally {
        run.disabled = !locationSelect.value;
        run.textContent = "Analisar ficha";
      }
    });
    placeholder.append(section);
    loadAccounts();
  }

  function renderAccounts() {
    placeholder.innerHTML = "";
    const section = document.createElement("div");
    section.className = "accounts-panel";
    const heading = document.createElement("div");
    heading.className = "companies-heading";
    const copy = document.createElement("div");
    const kicker = document.createElement("div");
    kicker.className = "nav-placeholder-kicker";
    kicker.textContent = "Acesso e autorizações";
    const title = document.createElement("h2");
    title.textContent = "Contas Google conectadas";
    const description = document.createElement("p");
    description.textContent = "Contas autorizadas e fichas acessíveis por cada uma. Para conectar uma conta nova, use o botão abaixo.";
    copy.append(kicker, title, description);
    heading.append(copy);
    section.append(heading);

    const form = document.createElement("div");
    form.className = "accounts-access";
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "btn primary";
    refresh.textContent = "Atualizar";
    form.append(refresh);
    section.append(form);

    const message = document.createElement("div");
    message.className = "accounts-message";
    message.setAttribute("aria-live", "polite");
    section.append(message);

    const actions = document.createElement("div");
    actions.className = "accounts-footer";
    const add = document.createElement("a");
    add.className = "btn secondary";
    add.href = "/api/google/connect";
    add.target = "_blank";
    add.rel = "noopener noreferrer";
    add.textContent = "Adicionar outra conta Google";
    const note = document.createElement("span");
    note.textContent = "A autorização abre em uma nova aba.";
    actions.append(add, note);
    section.append(actions);

    const list = document.createElement("div");
    list.className = "accounts-list";
    section.append(list);
    
    // Alertas em tempo real (Pub/Sub): tópico do projeto Google que recebe
    // avaliação nova, edição do Google e foto de cliente. Só o dono vê.
    const notifyBox = document.createElement("details");
    notifyBox.className = "cutoff-box";
    notifyBox.style.marginTop = "18px";
    notifyBox.innerHTML = '<summary style="cursor:pointer;font-weight:700">Alertas em tempo real das fichas</summary>' +
      '<p>Quando o Google avisar avaliação nova, edição sugerida ou foto de cliente, o evento fica registrado e aparece na Visão Geral da ficha. Sem WhatsApp e sem e-mail.</p>' +
      '<p>Para ativar: crie um tópico Pub/Sub no projeto Google da RSA, libere publicação para mybusiness-api-pubsub@system.gserviceaccount.com, ' +
      'crie uma assinatura push apontando para https://sistema.rsadigitalconsultoria.com.br/api/overview e cole o tópico abaixo.</p>' +
      '<label>Conta Google<select class="companies-search notify-account"></select></label>' +
      '<label>Tópico Pub/Sub<input type="text" class="companies-search notify-topic" placeholder="projects/SEU-PROJETO/topics/alertas-perfil"></label>' +
      '<button type="button" class="btn secondary notify-preview">Ver prévia</button>' +
      '<button type="button" class="btn primary notify-confirm" disabled>Salvar alertas</button>' +
      '<span class="cutoff-msg notify-msg"></span>';
    section.append(notifyBox);
    const notifyMsg = notifyBox.querySelector(".notify-msg");
    const notifyCall = async (extra) => {
      const response = await fetch("/api/google/admin", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "notification-setting", accountKey: notifyBox.querySelector(".notify-account").value, ...extra })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Não foi possível concluir.");
      return data;
    };
    notifyBox.querySelector(".notify-account").addEventListener("change", async () => {
      try {
        const data = await notifyCall({});
        const current = (data.results || []).find(item => item.setting?.pubsubTopic)?.setting?.pubsubTopic || "";
        notifyBox.querySelector(".notify-topic").value = current;
        notifyMsg.textContent = current ? "Alertas ativos neste tópico." : "Alertas ainda não configurados nesta conta.";
      } catch (error) { notifyMsg.textContent = error.message; }
    });
    notifyBox.querySelector(".notify-preview").addEventListener("click", async () => {
      try {
        const topic = notifyBox.querySelector(".notify-topic").value.trim();
        const data = await notifyCall({ mode: "update", pubsubTopic: topic, confirm: false });
        const first = (data.results || [])[0] || {};
        notifyMsg.textContent = "Prévia: " + (first.after?.pubsubTopic
          ? "alertas de " + (first.after.notificationTypes || []).join(", ") + " no tópico " + first.after.pubsubTopic + "."
          : "desligar os alertas desta conta.") + " Nada gravado ainda.";
        const confirmBtn = notifyBox.querySelector(".notify-confirm");
        confirmBtn.disabled = false;
        confirmBtn.onclick = async () => {
          try {
            await notifyCall({ mode: "update", pubsubTopic: topic, confirm: true });
            notifyMsg.textContent = "Alertas salvos no Google.";
            confirmBtn.disabled = true;
          } catch (error) { notifyMsg.textContent = error.message; }
        };
      } catch (error) { notifyMsg.textContent = error.message; }
    });

    let busy = false;

    async function load() {
      if (busy) return;
      busy = true;
      refresh.disabled = true;
      refresh.textContent = "Consultando…";
      message.className = "accounts-message";
      message.textContent = "Consultando as autorizações e fichas no Google…";
      list.innerHTML = "";
      try {
        const response = await fetch("/api/google/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "accounts" })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Não foi possível consultar as contas.");
        const accounts = data.accounts || [];
        const notifySelect = notifyBox.querySelector(".notify-account");
        if (notifySelect) {
          notifySelect.innerHTML = accounts.filter(item => item.status === "connected")
            .map(account => '<option value="' + account.id + '">' + (account.label || "Conta Google") + '</option>').join("");
          if (notifySelect.value) notifySelect.dispatchEvent(new Event("change"));
        }
        const allLocations = accounts.filter(item => item.status === "connected").flatMap(account =>
          (account.locations || []).map(location => ({
            ...location,
            accountKey: account.id,
            accountLabel: account.label || "Conta Google"
          }))
        );
        window.dispatchEvent(new CustomEvent("rsa:all-locations-loaded", { detail: { locations: allLocations } }));
        message.className = "accounts-message is-success";
        message.textContent = accounts.length
          ? accounts.length + (accounts.length === 1 ? " conta autorizada encontrada." : " contas autorizadas encontradas.")
          : "Nenhuma conta adicional cadastrada. Conecte a conta principal ou adicione outra.";
        if (!accounts.length) {
          const empty = document.createElement("div");
          empty.className = "companies-empty";
          empty.textContent = "Nenhuma autorização encontrada no armazenamento seguro.";
          list.append(empty);
        }
        accounts.forEach(account => {
          const card = document.createElement("article");
          card.className = "account-card";
          const info = document.createElement("div");
          info.className = "company-info";
          const name = document.createElement("h3");
          name.textContent = account.label || "Conta Google";
          const meta = document.createElement("p");
          const date = account.createdAt ? new Date(account.createdAt).toLocaleDateString("pt-BR") : "Data não disponível";
          meta.textContent = "Conectada em " + date + " · " + account.locationCount + (account.locationCount === 1 ? " ficha" : " fichas");
          info.append(name, meta);
          const status = document.createElement("span");
          status.className = "account-status " + (account.status === "connected" ? "is-connected" : "is-error");
          status.textContent = account.status === "connected" ? "Autorização ativa" : "Falha na consulta";
          card.append(info, status);
          if (account.status === "error") {
            const error = document.createElement("p");
            error.className = "account-error";
            error.textContent = account.message || "Verifique a autorização desta conta.";
            card.append(error);
          } else if (account.locations?.length) {
            const details = document.createElement("details");
            details.className = "account-locations";
            const summary = document.createElement("summary");
            summary.textContent = "Ver fichas desta conta (" + account.locations.length + ")";
            details.append(summary);
            const locationList = document.createElement("ul");
            account.locations.forEach(location => {
              const item = document.createElement("li");
              const business = document.createElement("strong");
              business.textContent = location.title || "Empresa sem nome";
              const address = document.createElement("span");
              address.textContent = formatAddress(location.address);
              item.append(business, address);
              locationList.append(item);
            });
            details.append(locationList);
            card.append(details);
          }
          list.append(card);
        });
      } catch (error) {
        message.className = "accounts-message is-error";
        message.textContent = error.message || "Falha ao consultar as contas.";
      } finally {
        busy = false;
        refresh.disabled = false;
        refresh.textContent = "Atualizar";
      }
    }
    refresh.addEventListener("click", load);
    placeholder.append(section);
    load();
  }

  const refreshReviewsButton = document.getElementById("refreshBtn");

  function setView(view) {
    if (refreshReviewsButton) refreshReviewsButton.classList.toggle("hidden", view !== "reviews");
    sidebar.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
    dashboard.classList.toggle("nav-section-hidden", view !== "overview");
    const customViews = new Set(["companies", "health", "accounts", "audit", "reports", "proposals", "create", "claim", "prospecting"]);
    placeholder.classList.toggle("nav-section-hidden", !descriptions[view] && !customViews.has(view));
    if (descriptions[view]) {
      const item = descriptions[view];
      placeholder.innerHTML = `<div class="nav-placeholder-card"><div class="nav-placeholder-kicker">${item.kicker}</div><h2>${item.title}</h2><p>${item.text}</p><ul class="nav-placeholder-list">${item.items.map(value => "<li>" + value + "</li>").join("")}</ul></div>`;
    }
    if (view === "companies") renderCompanies();
    if (view === "health") renderHealth();
    if (view === "accounts") renderAccounts();
    if (view === "audit") renderAudit();
    if (view === "reports") renderReports();
    if (view === "prospecting") renderProspecting();
    if (view === "proposals") renderProposals();
    if (view === "create") renderCreateCompany();
    if (view === "claim") renderClaimAccess();
    if (view === "reviews" || view === "publications") {
      if (reviewsSection) reviewsSection.classList.remove("nav-section-hidden");
      if (publicationsSection) publicationsSection.classList.remove("nav-section-hidden");
      dashboard.classList.add("nav-section-hidden");
      placeholder.classList.add("nav-section-hidden");
      if (typeof window.showMainSection === "function") window.showMainSection(view);
    } else {
      if (reviewsSection) reviewsSection.classList.add("nav-section-hidden");
      if (publicationsSection) publicationsSection.classList.add("nav-section-hidden");
    }
    if (appBox) appBox.classList.toggle("nav-section-hidden", view !== "reviews" && view !== "publications");
    updateCompanySummary();
  }

  sidebar.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
    setView(button.dataset.view);
    if (window.matchMedia("(max-width: 900px)").matches) closeMenu();
  }));
  dashboard.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => {
    const target = button.dataset.go;
    const navButton = sidebar.querySelector('[data-view="' + target + '"]');
    if (navButton) navButton.click();
  }));

  const locationSelect = document.getElementById("locationSelect");
  if (locationSelect) locationSelect.addEventListener("change", () => {
    updateCompanySummary();
    if (sidebar.querySelector('[data-view="companies"]')?.classList.contains("active")) renderCompanies();
  });
  window.addEventListener("rsa:locations-updated", () => {
    updateCompanySummary();
    loadOverview();
    if (sidebar.querySelector('[data-view="companies"]')?.classList.contains("active")) renderCompanies();
  });
  const connectButton = document.getElementById("connectBtn");
  if (connectButton) connectButton.addEventListener("click", () => setTimeout(updateCompanySummary, 700));
  setView("overview");
})();