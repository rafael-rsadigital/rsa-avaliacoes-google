/* Login isolado de gestor + tela Gestores (Rafael) + Meu plano (gestor). */
(() => {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  async function api(path, body) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Não foi possível concluir.");
    return data;
  }
  const admin = (action, extra) => api("/api/google/admin", { action, ...(extra || {}) });
  const brl = (v) => "R$ " + Number(v || 0).toFixed(2).replace(".", ",");

  // Formulario de login do gestor dentro da caixa de entrada atual.
  const loginBox = document.getElementById("loginBox");
  if (loginBox && !document.getElementById("managerLoginBox")) {
    const box = document.createElement("div");
    box.id = "managerLoginBox";
    box.style.cssText = "margin-top:18px;border-top:1px solid #26374d;padding-top:16px;width:100%";
    const invite = new URLSearchParams(location.search).get("convite");
    box.innerHTML = invite
      ? `<strong>Criar sua senha de gestor</strong><p>Defina uma senha para entrar na sua Central.</p>
         <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
         <input type="password" id="invitePassword" placeholder="Nova senha (mínimo 8 caracteres)" autocomplete="new-password" style="flex:1;min-width:220px;background:#0b1726;border:1px solid #354960;border-radius:9px;padding:12px;color:var(--text)">
         <button class="btn primary" id="inviteBtn">Criar senha e entrar</button></div><p id="managerLoginMsg"></p>`
      : `<strong>É gestor?</strong><p>Entre com seu e-mail e senha.</p>
         <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
         <input type="email" id="managerEmail" placeholder="E-mail" autocomplete="username" style="flex:1;min-width:200px;background:#0b1726;border:1px solid #354960;border-radius:9px;padding:12px;color:var(--text)">
         <input type="password" id="managerPassword" placeholder="Senha" autocomplete="current-password" style="flex:1;min-width:180px;background:#0b1726;border:1px solid #354960;border-radius:9px;padding:12px;color:var(--text)">
         <button class="btn primary" id="managerLoginBtn">Entrar como gestor</button></div><p id="managerLoginMsg"></p>`;
    loginBox.appendChild(box);
    const msg = box.querySelector("#managerLoginMsg");
    const loginBtn = box.querySelector("#managerLoginBtn");
    if (loginBtn) loginBtn.onclick = async () => {
      loginBtn.disabled = true;
      try {
        await api("/api/session", { action: "manager-login", email: box.querySelector("#managerEmail").value, password: box.querySelector("#managerPassword").value });
        location.reload();
      } catch (e) { msg.textContent = e.message; loginBtn.disabled = false; }
    };
    const inviteBtn = box.querySelector("#inviteBtn");
    if (inviteBtn) inviteBtn.onclick = async () => {
      inviteBtn.disabled = true;
      try {
        await api("/api/session", { action: "manager-invite-accept", token: invite, password: box.querySelector("#invitePassword").value });
        location.href = "/";
      } catch (e) { msg.textContent = e.message; inviteBtn.disabled = false; }
    };
  }

  function panel(title, html) {
    let el = document.getElementById("managersPanel");
    if (!el) {
      el = document.createElement("section");
      el.id = "managersPanel";
      el.style.cssText = "position:fixed;inset:0;background:rgba(6,12,22,.72);z-index:60;overflow:auto;padding:24px";
      document.body.appendChild(el);
    }
    el.innerHTML = `<div style="max-width:920px;margin:24px auto;background:#fff;color:#172033;border-radius:16px;padding:24px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h2 style="margin:0">${esc(title)}</h2>
      <button class="btn secondary" id="managersClose" type="button">Fechar</button></div>
      <div id="managersBody" style="margin-top:16px">${html}</div></div>`;
    el.querySelector("#managersClose").onclick = () => el.remove();
    return el.querySelector("#managersBody");
  }
  const input = (id, ph, type) => `<input id="${id}" type="${type || "text"}" placeholder="${esc(ph)}" style="padding:11px;border:1px solid #cbd5e1;border-radius:9px;min-width:180px;flex:1">`;

  async function renderGestores() {
    const body = panel("Gestores", "Carregando...");
    try {
      const { managers } = await admin("managers-list");
      body.innerHTML = `
        <h3>Novo gestor</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${input("mgName", "Nome")}${input("mgCompany", "Empresa")}${input("mgEmail", "E-mail", "email")}${input("mgLimit", "Limite de fichas", "number")}${input("mgMaps", "Mapas/mês (padrão 25)", "number")}
        <label style="display:flex;align-items:center;gap:6px"><input id="mgFree" type="checkbox"> Parceiro sem custo</label>
        <button class="btn primary" id="mgCreate" type="button">Criar e gerar convite</button></div>
        <p id="mgMsg"></p>
        <h3 style="margin-top:24px">Gestores cadastrados</h3>
        <div id="mgList">${managers.length ? "" : "<p>Nenhum gestor ainda.</p>"}</div>`;
      const list = body.querySelector("#mgList");
      for (const m of managers) {
        const q = m.quota || {}; const b = m.billing || {}; const mq = m.mapQuota || {};
        const card = document.createElement("article");
        card.style.cssText = "border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin:10px 0";
        card.innerHTML = `<strong>${esc(m.company || m.name || m.email)}</strong> · ${esc(m.email)} · estado: ${esc(m.status)}<br>
          Plano: ${q.usedThisMonth ?? 0} de ${q.limit ?? m.maxLocations} fichas usadas neste mês · ${q.activeCount ?? 0} ativas · contas: ${esc((m.accountLabels || []).join(", ") || "nenhuma")}<br>
          Valor estimado do mês: <strong>${b.free ? "sem custo (parceiro)" : brl(b.total)}</strong> · fichas ${b.locationsUsed ?? 0} × ${brl(b.unitPrice)} = ${brl(b.locationsTotal)} · mapas ${mq.used ?? 0} de ${mq.limit == null ? "sem limite" : mq.limit} neste mês${b.mapsTotal ? " · pacote de mapas " + brl(b.mapsTotal) : ""}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center">
            <label>Mapas/mês <input class="mgMapLimit" type="number" min="0" value="${mq.limit == null ? 25 : mq.limit}" style="width:80px;padding:8px;border:1px solid #cbd5e1;border-radius:8px"></label>
            <button class="btn secondary" data-act="maps" type="button">Salvar limite de mapas</button>
            <button class="btn secondary" data-act="free" type="button">${m.freePartner ? "Voltar a cobrar" : "Liberar sem custo"}</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <button class="btn secondary" data-act="suspend" type="button">Suspender</button>
            <button class="btn secondary" data-act="reactivate" type="button">Reativar</button>
            <button class="btn secondary" data-act="extra" type="button">Liberar vaga adicional</button>
            <button class="btn secondary" data-act="activities" type="button">Atividades</button>
          </div><div class="mgExtra"></div>`;
        card.querySelectorAll("[data-act]").forEach((btn) => btn.onclick = async () => {
          const out = card.querySelector(".mgExtra");
          try {
            if (btn.dataset.act === "suspend") await admin("manager-status", { managerId: m.id, status: "suspended" });
            if (btn.dataset.act === "reactivate") await admin("manager-status", { managerId: m.id, status: "active" });
            if (btn.dataset.act === "extra") await admin("manager-extra-slot", { managerId: m.id, qty: 1 });
            if (btn.dataset.act === "maps") await admin("manager-update", { managerId: m.id, mapMonthlyLimit: Number(card.querySelector(".mgMapLimit").value) || 0 });
            if (btn.dataset.act === "free") await admin("manager-update", { managerId: m.id, freePartner: !m.freePartner });
            if (btn.dataset.act === "activities") {
              const { activities } = await admin("manager-activities", { managerId: m.id });
              out.innerHTML = activities.length ? "<ul>" + activities.map((a) => `<li>${esc(new Date(a.at).toLocaleString("pt-BR"))} · ${esc(a.action)}${a.locationId ? " · ficha " + esc(a.locationId) : ""}</li>`).join("") + "</ul>" : "<p>Sem atividades registradas.</p>";
              return;
            }
            renderGestores();
          } catch (e) { out.textContent = e.message; }
        });
        list.appendChild(card);
      }
      body.querySelector("#mgCreate").onclick = async () => {
        const msg = body.querySelector("#mgMsg");
        try {
          const data = await admin("manager-create", {
            name: body.querySelector("#mgName").value, company: body.querySelector("#mgCompany").value,
            email: body.querySelector("#mgEmail").value, maxLocations: Number(body.querySelector("#mgLimit").value) || 10,
            mapMonthlyLimit: body.querySelector("#mgMaps").value === "" ? 25 : Number(body.querySelector("#mgMaps").value),
            freePartner: body.querySelector("#mgFree").checked
          });
          msg.innerHTML = `Convite criado. Envie este link ao gestor (válido por 7 dias): <br><code style="word-break:break-all">${esc(data.inviteUrl)}</code>`;
        } catch (e) { msg.textContent = e.message; }
      };
    } catch (e) { body.textContent = e.message; }
  }

  async function renderMeuPlano(manager, notice) {
    const body = panel("Meu plano e minhas fichas", "Carregando...");
    try {
      const { available, quota, mapQuota, billing } = await admin("manager-available");
      const b = billing || {}; const mq = mapQuota || {};
      body.innerHTML = `
        <p><strong>${esc(manager.company || manager.name || "")}</strong> · ${quota.usedThisMonth} de ${quota.limit} fichas usadas neste mês · ${quota.activeCount} ativas.
        Desativar não devolve a vaga do mês, exceto nas primeiras 24 horas.</p>
        <p>Preço por ficha ativada no mês, sem mínimo: até 10 fichas R$ 9,90/ficha · 11 a 20 R$ 7,90/ficha · 21 ou mais R$ 6,90/ficha.
        Você ativou <strong>${b.locationsUsed ?? quota.usedThisMonth} ficha(s)</strong> neste mês${b.unitPrice ? " a " + brl(b.unitPrice) + "/ficha" : ""}: <strong>${b.free ? "sem custo (parceiro)" : brl(b.locationsTotal)}</strong>.
        Mapas de posicionamento (grade 5x5): <strong>${mq.used ?? 0} de ${mq.limit == null ? "sem limite" : mq.limit}</strong> neste mês${b.mapsTotal ? " · pacote " + brl(b.mapsTotal) : " · pacote de 25 mapas por R$ 14,90/mês"}.
        Valor estimado do mês: <strong>${b.free ? "sem custo" : brl(b.total)}</strong>.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
          <a class="btn primary" href="/api/google/connect?manager=1" style="text-decoration:none">Conectar conta Google</a>
          <button class="btn primary" id="activateAll" type="button">Ativar todas as fichas</button>
          <button class="btn secondary" id="buyExtra" type="button">Liberar vaga adicional neste mês</button>
          <button class="btn secondary" id="newKey" type="button">Gerar chave para minha IA</button>
        </div><p id="planMsg">${esc(notice || "")}</p>
        ${notice ? '<button class="btn primary" id="refreshCentral" type="button">Atualizar a Central</button>' : ""}
        <h3>Fichas das minhas contas</h3><div id="availList"></div>`;
      const list = body.querySelector("#availList");
      if (!available.length) list.innerHTML = "<p>Nenhuma conta conectada ainda. Conecte sua conta Google para escolher as fichas.</p>";
      for (const item of available) {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;justify-content:space-between;gap:12px;align-items:center;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin:8px 0";
        if (item.error) { row.innerHTML = `<span>${esc(item.accountLabel)}: ${esc(item.error)}</span><a class="btn secondary" href="/api/google/connect?manager=1" style="text-decoration:none">Reconectar</a>`; list.appendChild(row); continue; }
        row.innerHTML = `<span><strong>${esc(item.title)}</strong><br><small>${esc(item.accountLabel)}</small></span>
          <button class="btn ${item.active ? "danger" : "primary"}" type="button">${item.active ? "Desativar" : "Ativar"}</button>`;
        row.querySelector("button").onclick = async (event) => {
          event.target.disabled = true;
          try {
            await admin(item.active ? "manager-deactivate" : "manager-activate", { locationId: item.locationId });
            const fresh = await admin("manager-me");
            renderMeuPlano(fresh.manager, item.active
              ? "Ficha desativada. Atualize a Central para ela sair das telas."
              : "Ficha ativada. Quando terminar de ativar, atualize a Central para ela aparecer em Negócios, Avaliações e Fotos.");
          } catch (e) { body.querySelector("#planMsg").textContent = e.message; event.target.disabled = false; }
        };
        list.appendChild(row);
      }
      const refreshCentral = body.querySelector("#refreshCentral");
      if (refreshCentral) refreshCentral.onclick = () => location.reload();
      body.querySelector("#activateAll").onclick = async (event) => {
        event.target.disabled = true;
        try {
          const data = await admin("manager-activate-all");
          renderMeuPlano(data.manager, data.message);
        } catch (e) { body.querySelector("#planMsg").textContent = e.message; event.target.disabled = false; }
      };
      body.querySelector("#buyExtra").onclick = async () => {
        try { const data = await admin("manager-buy-extra", { qty: 1 }); body.querySelector("#planMsg").textContent = data.message; renderMeuPlano(data.manager); }
        catch (e) { body.querySelector("#planMsg").textContent = e.message; }
      };
      body.querySelector("#newKey").onclick = async () => {
        try {
          const data = await admin("manager-new-key");
          body.querySelector("#planMsg").innerHTML = `Sua chave para conectar na sua IA (Claude, Muse, Manus). Guarde no gerenciador de senhas, ela só aparece agora:<br><code style="word-break:break-all">${esc(data.key)}</code><br>Endereço do servidor: <code>https://sistema.rsadigitalconsultoria.com.br/api/mcp</code>`;
        } catch (e) { body.querySelector("#planMsg").textContent = e.message; }
      };
    } catch (e) { body.textContent = e.message; }
  }

  fetch("/api/session").then((r) => r.json()).then((session) => {
    if (!session.authenticated) return;
    const nav = document.querySelector(".app-nav");
    if (!nav) return;
    const addButton = (label, onclick) => {
      const btn = document.createElement("button");
      btn.className = "app-nav-link"; btn.type = "button";
      btn.innerHTML = `<span class="app-nav-icon">◆</span>${esc(label)}`;
      btn.onclick = onclick;
      nav.appendChild(btn);
      return btn;
    };
    if (session.actor === "owner") addButton("Gestores", renderGestores);
    if (session.actor === "manager") {
      // Gestor nao ve criar/reivindicar nem Contas Google: conecta a conta
      // e gerencia as fichas em Meu plano e fichas.
      nav.querySelectorAll('[data-view="claim"],[data-view="create"],[data-view="accounts"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-go="accounts"]').forEach((el) => el.remove());
      const foot = document.querySelector(".app-sidebar-foot");
      if (foot && session.manager) {
        const q = session.manager.quota || {};
        foot.textContent = (session.manager.company || session.manager.name || "Gestor") + " · Plano: " + (q.usedThisMonth ?? 0) + " de " + (q.limit ?? session.manager.maxLocations) + " fichas neste mês";
      }
      addButton("Meu plano e fichas", () => renderMeuPlano(session.manager));
      // Grade do mapa travada em 5x5 para gestor (servidor tambem trava).
      const lockGrid = () => document.querySelectorAll(".geogrid-size").forEach((sel) => {
        sel.querySelectorAll("option").forEach((opt) => { if (opt.value !== "5") opt.remove(); });
        sel.value = "5";
      });
      lockGrid();
      new MutationObserver(lockGrid).observe(document.body, { childList: true, subtree: true });
    }
  }).catch(() => {});
})();
