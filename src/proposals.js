/* Editor de propostas comerciais da Central RSA Digital. */
(() => {
  const STATUS_LABELS = {
    draft: "Rascunho",
    sent: "Enviada",
    viewed: "Visualizada",
    accepted: "Aceita",
    archived: "Arquivada"
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value || {}));
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    const node = el("button", className || "btn secondary", label);
    node.type = "button";
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }

  function formatDate(value) {
    if (!value) return "sem validade definida";
    const date = new Date(String(value).length === 10 ? value + "T12:00:00" : value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("pt-BR");
  }

  function formatDateTime(value) {
    if (!value) return "ainda não aberta pelo cliente";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function isoDatePlus(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  async function api(action, payload = {}) {
    const response = await fetch("/api/google/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Não foi possível concluir a operação.");
    return data;
  }

  function render(container) {
    const state = {
      proposals: [],
      templates: null,
      actor: null,
      current: null,
      dirty: false,
      googleTestimonials: null,
      googleSummary: null
    };

    container.innerHTML = "";
    const panel = el("div", "proposals-panel");
    const heading = el("div", "proposals-heading");
    const headingCopy = el("div");
    headingCopy.append(
      el("div", "proposals-kicker", "Propostas comerciais"),
      el("h2", "", "Propostas para empresas"),
      el("p", "", "Monte a proposta, copie o link do cliente ou baixe o PDF. Os textos, planos e depoimentos em vídeo ficam salvos como modelo para reaproveitar.")
    );
    heading.append(headingCopy);
    const message = el("div", "proposals-message", "Carregando propostas…");
    message.setAttribute("aria-live", "polite");
    const body = el("div");
    panel.append(heading, message, body);
    container.append(panel);

    function setMessage(text, type = "") {
      message.textContent = text || "";
      message.className = "proposals-message" + (type ? " is-" + type : "");
    }

    function newContent() {
      const templates = clone(state.templates || {});
      delete templates.videoLibrary;
      return {
        companyName: "",
        segment: "",
        city: "",
        contactName: "",
        coverImageUrl: "",
        validUntil: isoDatePlus(Number(templates.linkDays) || 30),
        competitors: [],
        videos: [],
        ...templates
      };
    }

    function mergedContent(content) {
      return { ...newContent(), ...clone(content || {}) };
    }

    async function loadAll() {
      const [listData, templateData] = await Promise.all([
        api("proposal-list"),
        api("proposal-templates-get")
      ]);
      state.proposals = listData.proposals || [];
      state.templates = templateData.templates || {};
      state.actor = templateData.actor || null;
    }

    async function copyText(text, successMessage) {
      try {
        await navigator.clipboard.writeText(text);
        setMessage(successMessage, "success");
      } catch {
        window.prompt("Copie o link da proposta:", text);
      }
    }

    async function proposalUrl(id) {
      const data = await api("proposal-link", { id });
      return {
        url: window.location.origin + data.sharePath,
        expiresAt: data.shareExpiresAt,
        days: data.shareValidDays
      };
    }

    async function copyProposalLink(id) {
      const link = await proposalUrl(id);
      await copyText(
        link.url,
        "Link copiado. Ele abre só esta proposta, sem login, por " + link.days + " dias, até " + formatDate(link.expiresAt) + "."
      );
    }

    async function openProposal(id, print = false) {
      const win = window.open("about:blank", "_blank");
      try {
        const link = await proposalUrl(id);
        const url = link.url + (print ? "?print=1" : "");
        if (win) win.location.href = url;
        else window.location.href = url;
      } catch (error) {
        if (win) win.close();
        throw error;
      }
    }

    function renderList() {
      state.current = null;
      state.dirty = false;
      body.innerHTML = "";
      const toolbar = el("div", "proposals-toolbar");
      const search = el("input", "proposals-search");
      search.type = "search";
      search.placeholder = "Buscar por empresa, segmento, cidade ou status";
      search.setAttribute("aria-label", "Buscar propostas");
      const newButton = button("Nova proposta", "btn primary", () => {
        openEditor({
          id: null,
          status: "draft",
          views: 0,
          lastViewedAt: null,
          content: newContent()
        });
      });
      toolbar.append(search, newButton);
      const list = el("div", "proposals-list");
      body.append(toolbar, list);

      function draw() {
        const query = search.value.trim().toLowerCase();
        const filtered = state.proposals.filter(proposal => {
          const content = proposal.content || {};
          const haystack = [
            content.companyName, content.segment, content.city,
            STATUS_LABELS[proposal.status] || proposal.status
          ].join(" ").toLowerCase();
          return !query || haystack.includes(query);
        });
        list.innerHTML = "";
        if (!filtered.length) {
          list.append(el("div", "proposals-empty",
            state.proposals.length
              ? "Nenhuma proposta encontrada para essa busca."
              : "Nenhuma proposta criada ainda. Clique em Nova proposta para montar a primeira."));
          return;
        }
        filtered.forEach(proposal => {
          const content = proposal.content || {};
          const row = el("article", "proposal-row");
          const main = el("div", "proposal-row-main");
          const title = el("h3", "", content.companyName || "Empresa sem nome");
          const meta = el("p");
          const status = el("span", "proposal-status is-" + proposal.status, STATUS_LABELS[proposal.status] || proposal.status);
          meta.append(status, document.createTextNode(
            [content.segment, content.city].filter(Boolean).join(" · ")
          ));
          const detail = el("p", "",
            "Validade: " + formatDate(content.validUntil) +
            " · Visualizações: " + (proposal.views || 0) +
            " · Última abertura: " + formatDateTime(proposal.lastViewedAt));
          main.append(title, meta, detail);

          const actions = el("div", "proposals-actions");
          actions.append(
            button("Editar", "btn primary", () => openEditor(proposal)),
            button("Copiar link", "btn secondary", async () => {
              try { await copyProposalLink(proposal.id); } catch (error) { setMessage(error.message, "error"); }
            }),
            button("PDF", "btn secondary", async () => {
              try { await openProposal(proposal.id, true); } catch (error) { setMessage(error.message, "error"); }
            }),
            button("Duplicar", "btn secondary", async () => {
              try {
                const data = await api("proposal-duplicate", { id: proposal.id });
                await loadAll();
                setMessage("Proposta duplicada como rascunho.", "success");
                openEditor(data.proposal);
              } catch (error) { setMessage(error.message, "error"); }
            }),
            button("Revogar link", "btn secondary", async () => {
              if (!window.confirm("Revogar o link atual desta proposta? Quem tiver o link antigo não conseguirá mais abrir.")) return;
              try {
                await api("proposal-revoke", { id: proposal.id });
                await loadAll();
                renderList();
                setMessage("Link revogado. Copie um novo link quando quiser enviar de novo.", "success");
              } catch (error) { setMessage(error.message, "error"); }
            }),
            button("Excluir", "btn danger", async () => {
              if (!window.confirm("Excluir esta proposta? O link deixará de funcionar.")) return;
              try {
                await api("proposal-delete", { id: proposal.id });
                await loadAll();
                renderList();
                setMessage("Proposta excluída.", "success");
              } catch (error) { setMessage(error.message, "error"); }
            })
          );
          row.append(main, actions);
          list.append(row);
        });
      }
      search.addEventListener("input", draw);
      draw();
    }

    function field(labelText, value, onInput, options = {}) {
      const wrap = el("div", "proposal-field" + (options.wide ? " is-wide" : ""));
      const label = el("label", "", labelText);
      const input = options.textarea ? el("textarea") : el("input");
      if (!options.textarea) input.type = options.type || "text";
      if (options.step) input.step = options.step;
      if (options.min !== undefined) input.min = options.min;
      if (options.max !== undefined) input.max = options.max;
      if (options.placeholder) input.placeholder = options.placeholder;
      if (options.textarea && options.tall) input.className = "is-tall";
      input.value = value === undefined || value === null ? "" : value;
      input.addEventListener("input", () => {
        state.dirty = true;
        onInput(options.number ? Number(input.value) : input.value);
      });
      wrap.append(label, input);
      if (options.hint) wrap.append(el("p", "proposal-help", options.hint));
      return wrap;
    }

    function section(title, helpText) {
      const node = el("section", "proposal-section");
      node.append(el("h4", "", title));
      if (helpText) node.append(el("p", "proposal-help", helpText));
      return node;
    }

    async function uploadFile(file, kind) {
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      const maxSize = kind === "video" ? 50 * 1024 * 1024 : 20 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new Error(kind === "video"
          ? "O vídeo passou de 50 MB. Exporte uma versão menor e tente de novo."
          : "A imagem passou de 20 MB. Envie uma versão menor.");
      }
      const signed = await api("proposal-upload-sign", {
        kind,
        extension,
        fileName: file.name.replace(/\.[^.]+$/, ""),
        proposalId: state.current?.id || ""
      });
      const types = {
        jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
        mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm"
      };
      const response = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || types[extension] || "application/octet-stream",
          "x-upsert": "true"
        },
        body: file
      });
      if (!response.ok) throw new Error("Falha ao enviar o arquivo. Tente novamente.");
      return signed.publicUrl;
    }

    function imageField(labelText, getValue, setValue, kind) {
      const wrap = el("div", "proposal-field is-wide");
      wrap.append(el("label", "", labelText));
      const urlInput = el("input");
      urlInput.type = "url";
      urlInput.placeholder = "https://... ou envie um arquivo abaixo";
      urlInput.value = getValue() || "";
      const preview = el("img", "proposal-preview");
      preview.alt = "Prévia da imagem";
      preview.hidden = !urlInput.value;
      if (urlInput.value) preview.src = urlInput.value;
      urlInput.addEventListener("input", () => {
        state.dirty = true;
        setValue(urlInput.value.trim());
        preview.hidden = !urlInput.value.trim();
        if (urlInput.value.trim()) preview.src = urlInput.value.trim();
      });
      const upload = el("div", "proposal-upload");
      const fileInput = el("input");
      fileInput.type = "file";
      fileInput.accept = "image/jpeg,image/png,image/webp";
      const uploadButton = button("Enviar imagem", "btn secondary", async () => {
        const file = fileInput.files?.[0];
        if (!file) {
          setMessage("Escolha uma imagem primeiro.", "error");
          return;
        }
        uploadButton.disabled = true;
        uploadButton.textContent = "Enviando…";
        try {
          const url = await uploadFile(file, kind);
          urlInput.value = url;
          setValue(url);
          preview.src = url;
          preview.hidden = false;
          state.dirty = true;
          setMessage("Imagem enviada. Salve a proposta para guardar a alteração.", "success");
        } catch (error) {
          setMessage(error.message, "error");
        } finally {
          uploadButton.disabled = false;
          uploadButton.textContent = "Enviar imagem";
        }
      });
      upload.append(fileInput, uploadButton);
      wrap.append(urlInput, upload, preview);
      return wrap;
    }

    function repeatCard(title, onRemove) {
      const card = el("div", "proposal-card");
      const head = el("div", "proposal-card-head");
      head.append(el("strong", "", title));
      const remove = el("button", "proposal-remove", "Remover");
      remove.type = "button";
      remove.addEventListener("click", onRemove);
      head.append(remove);
      card.append(head);
      return card;
    }

    function openEditor(record) {
      state.current = {
        ...clone(record),
        content: mergedContent(record.content)
      };
      state.dirty = !record.id;
      state.googleTestimonials = null;
      state.googleSummary = null;
      const content = state.current.content;
      body.innerHTML = "";
      const editor = el("div", "proposals-editor");

      const top = el("div", "proposals-editor-top");
      const topCopy = el("div");
      topCopy.append(
        el("h3", "", record.id ? "Editar proposta" : "Nova proposta"),
        el("p", "", record.id
          ? "Visualizações: " + (record.views || 0) + " · Última abertura: " + formatDateTime(record.lastViewedAt)
          : "Preencha a empresa e ajuste as seções. O link é gerado depois de salvar.")
      );
      const back = button("Voltar para a lista", "btn secondary", async () => {
        if (state.dirty && !window.confirm("Voltar sem salvar as alterações desta proposta?")) return;
        try {
          await loadAll();
          renderList();
          setMessage("");
        } catch (error) { setMessage(error.message, "error"); }
      });
      top.append(topCopy, back);
      editor.append(top);

      // Empresa e capa
      const companySection = section("Empresa e capa", "Estes dados abrem a proposta e identificam para quem ela foi preparada.");
      const companyGrid = el("div", "proposal-grid");
      companyGrid.append(
        field("Nome da empresa *", content.companyName, value => { content.companyName = value; }, { placeholder: "Ex.: Clínica Sorriso" }),
        field("Nome do contato", content.contactName, value => { content.contactName = value; }, { placeholder: "Quem vai receber a proposta" }),
        field("Segmento", content.segment, value => { content.segment = value; }, { placeholder: "Ex.: Odontologia" }),
        field("Cidade", content.city, value => { content.city = value; }, { placeholder: "Ex.: Guarujá/SP" }),
        field("Validade da proposta", content.validUntil, value => { content.validUntil = value; }, { type: "date" }),
        field("Dias de validade do link", content.linkDays, value => { content.linkDays = value; }, { type: "number", min: 1, max: 365, number: true })
      );
      const statusWrap = el("div", "proposal-field");
      statusWrap.append(el("label", "", "Status"));
      const statusSelect = el("select");
      Object.entries(STATUS_LABELS).forEach(([value, label]) => {
        const option = el("option", "", label);
        option.value = value;
        option.selected = state.current.status === value;
        statusSelect.append(option);
      });
      statusSelect.addEventListener("change", () => {
        state.current.status = statusSelect.value;
        state.dirty = true;
      });
      statusWrap.append(statusSelect);
      companyGrid.append(statusWrap);
      companyGrid.append(imageField(
        "Foto ou logo da empresa na capa (opcional)",
        () => content.coverImageUrl,
        value => { content.coverImageUrl = value; },
        "cover"
      ));
      companySection.append(companyGrid);
      editor.append(companySection);

      // Insight
      const insightSection = section("Análise do perfil no Google", "Escreva o que você viu na ficha da empresa e transforme os gargalos em oportunidades claras.");
      const checklist = el("div", "proposal-checklist");
      [
        "Nota e número de avaliações", "Fotos reais e atualizadas",
        "Serviços cadastrados", "Postagens recentes",
        "Horários e informações de contato", "Descrição da empresa",
        "Site vinculado à ficha", "Respostas às avaliações"
      ].forEach(item => checklist.append(el("span", "", "✓ " + item)));
      const insightGrid = el("div", "proposal-grid");
      insightGrid.append(
        field("Título da seção", content.insightTitle, value => { content.insightTitle = value; }, { wide: true }),
        field("Seu insight sobre a empresa", content.insightText, value => { content.insightText = value; }, { textarea: true, tall: true, wide: true }),
        field("Oportunidades (uma por linha)", content.opportunitiesText, value => { content.opportunitiesText = value; }, { textarea: true, wide: true })
      );
      const savedAnalysis = localStorage.getItem("rsa:analysisForProposal");
      if (savedAnalysis) {
        let savedCompany = "";
        try { savedCompany = JSON.parse(savedAnalysis).company || ""; } catch {}
        const importButton = button(savedCompany ? "Importar análise da " + savedCompany : "Importar análise da ficha", "btn secondary", () => {
          try {
            const analysis = JSON.parse(savedAnalysis);
            const normalize = (value) => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, "").trim();
            if (analysis.company && content.companyName && !normalize(content.companyName).includes(normalize(analysis.company).split(" ").slice(0, 2).join(" ")) &&
                !normalize(analysis.company).includes(normalize(content.companyName).split(" ").slice(0, 2).join(" "))) {
              if (!window.confirm("A análise guardada é da " + analysis.company + ", mas esta proposta é da " + content.companyName + ". Importar mesmo assim?")) return;
            }
            content.insightText = analysis.insightText || content.insightText;
            content.opportunitiesText = analysis.opportunitiesText || content.opportunitiesText;
            if (analysis.report) content.analysisReport = analysis.report;
            if (!content.companyName && analysis.company) content.companyName = analysis.company;
            state.dirty = true;
            insightSection.querySelectorAll(".proposal-field").forEach((wrap) => {
              const label = wrap.querySelector("label")?.textContent || "";
              const input = wrap.querySelector("textarea, input");
              if (!input) return;
              if (label.includes("Seu insight")) input.value = content.insightText;
              if (label.includes("Oportunidades")) input.value = content.opportunitiesText;
            });
            importButton.textContent = "Análise importada. Revise o texto e salve a proposta";
            importButton.disabled = true;
          } catch {}
        });
        insightSection.append(importButton);
      }
      insightSection.append(checklist, insightGrid);
      editor.append(insightSection);

      // Site
      const websiteSection = section("Importância do site", "Texto padrão editável. Ajuste para o segmento e para a realidade desta empresa.");
      const websiteGrid = el("div", "proposal-grid");
      websiteGrid.append(
        field("Título da seção", content.websiteTitle, value => { content.websiteTitle = value; }, { wide: true }),
        field("Texto sobre o site", content.websiteText, value => { content.websiteText = value; }, { textarea: true, tall: true, wide: true })
      );
      websiteSection.append(websiteGrid);
      editor.append(websiteSection);

      // Concorrentes
      const competitorsSection = section("Concorrentes", "Adicione concorrentes reais e, se quiser, o print do perfil de cada um no Google.");
      const competitorsBox = el("div", "proposal-repeat");
      function renderCompetitors() {
        competitorsBox.innerHTML = "";
        if (!content.competitors.length) {
          competitorsBox.append(el("div", "proposals-empty", "Nenhum concorrente adicionado. Esta seção só aparece na proposta se houver pelo menos um."));
        }
        content.competitors.forEach((competitor, index) => {
          const card = repeatCard("Concorrente " + (index + 1), () => {
            content.competitors.splice(index, 1);
            state.dirty = true;
            renderCompetitors();
          });
          const grid = el("div", "proposal-grid");
          grid.append(
            field("Nome", competitor.name, value => { competitor.name = value; }),
            field("Nota no Google", competitor.rating || "", value => { competitor.rating = value; }, { type: "number", min: 0, max: 5, step: "0.1", number: true }),
            field("Número de avaliações", competitor.reviewCount || "", value => { competitor.reviewCount = value; }, { type: "number", min: 0, number: true }),
            field("O que ele faz bem", competitor.note, value => { competitor.note = value; }, { textarea: true, wide: true }),
            field("Fotos na galeria (quantidade)", competitor.photoCount || "", value => { competitor.photoCount = value; competitor.hasPhotos = value > 0; }, { type: "number", min: 0, number: true }),
            field("Tem botão de WhatsApp? (1 = sim, 0 = não)", competitor.hasWhatsapp ? 1 : 0, value => { competitor.hasWhatsapp = value > 0; }, { type: "number", min: 0, max: 1, number: true }),
            field("Tem site próprio? (1 = sim, 0 = não)", competitor.hasWebsite ? 1 : 0, value => { competitor.hasWebsite = value > 0; }, { type: "number", min: 0, max: 1, number: true })
          );
          grid.append(imageField(
            "Print do perfil do concorrente",
            () => competitor.imageUrl,
            value => { competitor.imageUrl = value; },
            "competitor"
          ));
          card.append(grid);
          competitorsBox.append(card);
        });
      }
      renderCompetitors();
      const addCompetitor = button("Adicionar concorrente", "btn secondary proposal-add", () => {
        content.competitors.push({ name: "", rating: 0, reviewCount: 0, note: "", imageUrl: "" });
        state.dirty = true;
        renderCompetitors();
      });
      competitorsSection.append(competitorsBox, addCompetitor);
      editor.append(competitorsSection);

      // Depoimentos do Google
      const isManager = state.actor?.type === "manager";
      const testimonialsSection = section("Depoimentos da sua ficha no Google", isManager
        ? "Marque quais depoimentos salvos no seu modelo entram nesta proposta."
        : "Carregue as avaliações da ficha Rafael - RSA Digital e marque quais entram nesta proposta.");
      const testimonialSummary = el("p", "proposal-help");
      function drawTestimonialSummary() {
        const summary = content.testimonialSummary || {};
        testimonialSummary.textContent = summary.total
          ? "Selo da proposta: " + Number(summary.rating || 0).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) +
            " · " + summary.total + " avaliações no Google. Selecionados: " + content.testimonials.length + "."
          : "Nenhum depoimento selecionado ainda.";
      }
      const testimonialsBox = el("div", "proposal-check-list");
      function testimonialKey(item) {
        return (item.name || "") + "|" + (item.text || "");
      }
      function renderTestimonials(items) {
        testimonialsBox.innerHTML = "";
        if (!items.length) {
          testimonialsBox.append(el("div", "proposals-empty", "Clique em carregar para buscar os depoimentos da sua ficha."));
          drawTestimonialSummary();
          return;
        }
        const selected = new Set(content.testimonials.map(testimonialKey));
        items.forEach(item => {
          const label = el("label", "proposal-check");
          const checkbox = el("input");
          checkbox.type = "checkbox";
          checkbox.checked = selected.has(testimonialKey(item));
          checkbox.addEventListener("change", () => {
            state.dirty = true;
            if (checkbox.checked) {
              if (!content.testimonials.some(current => testimonialKey(current) === testimonialKey(item))) {
                content.testimonials.push(clone(item));
              }
            } else {
              content.testimonials = content.testimonials.filter(current => testimonialKey(current) !== testimonialKey(item));
            }
            drawTestimonialSummary();
          });
          const copy = el("span");
          copy.append(
            el("strong", "", item.name + " · " + "★".repeat(item.rating || 5)),
            el("small", "", item.text)
          );
          label.append(checkbox, copy);
          testimonialsBox.append(label);
        });
        drawTestimonialSummary();
      }
      renderTestimonials(content.testimonials || []);
      const loadTestimonials = button("Carregar depoimentos do Google", "btn secondary proposal-add", async () => {
        loadTestimonials.disabled = true;
        loadTestimonials.textContent = "Carregando…";
        try {
          const data = await api("proposal-google-testimonials");
          state.googleTestimonials = data.testimonials || [];
          state.googleSummary = data.summary || { rating: 0, total: 0 };
          content.testimonialSummary = clone(state.googleSummary);
          state.dirty = true;
          renderTestimonials(state.googleTestimonials);
          setMessage(
            "Depoimentos carregados da ficha " + (data.businessName || "Rafael - RSA Digital") +
            ": " + state.googleSummary.total + " avaliações. Marque os que quer mostrar.",
            "success"
          );
        } catch (error) {
          setMessage(error.message, "error");
        } finally {
          loadTestimonials.disabled = false;
          loadTestimonials.textContent = "Carregar depoimentos do Google";
        }
      });
      testimonialsSection.append(testimonialSummary, testimonialsBox);
      if (!isManager) testimonialsSection.append(loadTestimonials);
      editor.append(testimonialsSection);

      // Vídeos
      const videosSection = section("Depoimentos em vídeo", "Suba os vídeos uma vez para a biblioteca e marque quais entram em cada proposta.");
      const videosBox = el("div", "proposal-check-list");
      function renderVideos() {
        videosBox.innerHTML = "";
        const library = state.templates?.videoLibrary || [];
        if (!library.length) {
          videosBox.append(el("div", "proposals-empty", "A biblioteca está vazia. Envie o primeiro vídeo abaixo."));
          return;
        }
        const selectedIds = new Set((content.videos || []).map(video => video.id));
        library.forEach(video => {
          const label = el("label", "proposal-check");
          const checkbox = el("input");
          checkbox.type = "checkbox";
          checkbox.checked = selectedIds.has(video.id);
          checkbox.addEventListener("change", () => {
            state.dirty = true;
            if (checkbox.checked) {
              if (!content.videos.some(item => item.id === video.id)) content.videos.push(clone(video));
            } else {
              content.videos = content.videos.filter(item => item.id !== video.id);
            }
          });
          const copy = el("span");
          copy.append(
            el("strong", "", video.name || "Depoimento em vídeo"),
            el("small", "", video.caption || "Vídeo salvo na biblioteca")
          );
          label.append(checkbox, copy);
          videosBox.append(label);
        });
      }
      renderVideos();
      const videoForm = el("div", "proposal-grid");
      const videoName = { value: "" };
      const videoCaption = { value: "" };
      videoForm.append(
        field("Nome do cliente do vídeo", "", value => { videoName.value = value; }),
        field("Legenda curta", "", value => { videoCaption.value = value; })
      );
      const videoUploadWrap = el("div", "proposal-field is-wide");
      videoUploadWrap.append(el("label", "", "Enviar vídeo para a biblioteca (MP4, MOV ou WebM, até 50 MB)"));
      const videoUpload = el("div", "proposal-upload");
      const videoFile = el("input");
      videoFile.type = "file";
      videoFile.accept = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
      const videoButton = button("Enviar e selecionar", "btn secondary", async () => {
        const file = videoFile.files?.[0];
        if (!file) {
          setMessage("Escolha o arquivo de vídeo primeiro.", "error");
          return;
        }
        videoButton.disabled = true;
        videoButton.textContent = "Enviando vídeo…";
        try {
          const url = await uploadFile(file, "video");
          const item = {
            id: "video-" + Date.now(),
            name: videoName.value.trim() || "Cliente",
            caption: videoCaption.value.trim(),
            url,
            posterUrl: ""
          };
          state.templates.videoLibrary = [...(state.templates.videoLibrary || []), item];
          const saved = await api("proposal-templates-save", { templates: state.templates });
          state.templates = saved.templates;
          content.videos.push(clone(item));
          state.dirty = true;
          renderVideos();
          setMessage("Vídeo salvo na biblioteca e selecionado nesta proposta. Salve a proposta para guardar.", "success");
        } catch (error) {
          setMessage(error.message, "error");
        } finally {
          videoButton.disabled = false;
          videoButton.textContent = "Enviar e selecionar";
        }
      });
      videoUpload.append(videoFile, videoButton);
      videoUploadWrap.append(videoUpload);
      videoForm.append(videoUploadWrap);
      videosSection.append(videosBox, videoForm);
      editor.append(videosSection);

      // Sobre
      const aboutSection = section("Sobre você", "Apresentação curta de Rafael Assis e da RSA Digital Consultoria.");
      const aboutGrid = el("div", "proposal-grid");
      aboutGrid.append(
        field("Título da seção", content.aboutTitle, value => { content.aboutTitle = value; }, { wide: true }),
        field("Texto sobre você", content.aboutText, value => { content.aboutText = value; }, { textarea: true, tall: true, wide: true })
      );
      aboutGrid.append(imageField(
        "Sua foto (opcional)",
        () => content.aboutPhotoUrl,
        value => { content.aboutPhotoUrl = value; },
        "about"
      ));
      aboutSection.append(aboutGrid);
      editor.append(aboutSection);

      // Planos
      const plansSection = section("Planos e investimento", "Preencha os preços uma vez e salve como modelo para reaproveitar nas próximas propostas.");
      const plansBox = el("div", "proposal-repeat");
      function renderPlans() {
        plansBox.innerHTML = "";
        content.plans.forEach((plan, index) => {
          const card = repeatCard("Plano " + (index + 1), () => {
            content.plans.splice(index, 1);
            state.dirty = true;
            renderPlans();
          });
          const grid = el("div", "proposal-grid");
          grid.append(
            field("Nome do plano", plan.name, value => { plan.name = value; }),
            field("Preço", plan.price, value => { plan.price = value; }, { placeholder: "Ex.: R$ 497" }),
            field("Período ou condição", plan.period, value => { plan.period = value; }, { placeholder: "Ex.: por mês" })
          );
          const recommendedWrap = el("label", "proposal-inline-check");
          const recommended = el("input");
          recommended.type = "checkbox";
          recommended.checked = Boolean(plan.recommended);
          recommended.addEventListener("change", () => {
            plan.recommended = recommended.checked;
            state.dirty = true;
          });
          recommendedWrap.append(recommended, document.createTextNode("Plano recomendado"));
          grid.append(recommendedWrap);
          grid.append(
            field("Descrição curta", plan.description, value => { plan.description = value; }, { textarea: true, wide: true }),
            field("O que inclui (um item por linha)", plan.featuresText, value => { plan.featuresText = value; }, { textarea: true, wide: true })
          );
          card.append(grid);
          plansBox.append(card);
        });
      }
      renderPlans();
      const addPlan = button("Adicionar plano", "btn secondary proposal-add", () => {
        content.plans.push({ name: "", price: "", period: "", description: "", featuresText: "", recommended: false });
        state.dirty = true;
        renderPlans();
      });
      plansSection.append(plansBox, addPlan);
      editor.append(plansSection);

      // Pagamento e FAQ
      const paymentSection = section("Formas de pagamento", "Explique as condições sem prometer parcelamento que ainda não foi definido.");
      const paymentGrid = el("div", "proposal-grid");
      paymentGrid.append(
        field("Texto de pagamento", content.paymentText, value => { content.paymentText = value; }, { textarea: true, wide: true }),
        field("Opções (uma por linha)", content.paymentOptionsText, value => { content.paymentOptionsText = value; }, { textarea: true, wide: true })
      );
      paymentSection.append(paymentGrid);
      editor.append(paymentSection);

      const faqSection = section("Perguntas frequentes", "Responda as dúvidas que mais travam a decisão do cliente.");
      const faqBox = el("div", "proposal-repeat");
      function renderFaq() {
        faqBox.innerHTML = "";
        content.faq.forEach((item, index) => {
          const card = repeatCard("Pergunta " + (index + 1), () => {
            content.faq.splice(index, 1);
            state.dirty = true;
            renderFaq();
          });
          const grid = el("div", "proposal-grid");
          grid.append(
            field("Pergunta", item.question, value => { item.question = value; }, { wide: true }),
            field("Resposta", item.answer, value => { item.answer = value; }, { textarea: true, wide: true })
          );
          card.append(grid);
          faqBox.append(card);
        });
      }
      renderFaq();
      const addFaq = button("Adicionar pergunta", "btn secondary proposal-add", () => {
        content.faq.push({ question: "", answer: "" });
        state.dirty = true;
        renderFaq();
      });
      faqSection.append(faqBox, addFaq);
      editor.append(faqSection);

      // Fechamento
      const closingSection = section("Fechamento e WhatsApp", "O botão da proposta abre o WhatsApp com uma mensagem citando a empresa.");
      const closingGrid = el("div", "proposal-grid");
      closingGrid.append(
        field("WhatsApp com DDI e DDD", content.whatsapp, value => { content.whatsapp = value.replace(/\D/g, ""); }, { placeholder: "5511999999999" }),
        field("Título do fechamento", content.closingTitle, value => { content.closingTitle = value; }),
        field("Texto do fechamento", content.closingText, value => { content.closingText = value; }, { textarea: true, wide: true })
      );
      closingSection.append(closingGrid);
      editor.append(closingSection);

      async function saveCurrent() {
        if (!content.companyName.trim()) {
          throw new Error("Informe o nome da empresa antes de salvar.");
        }
        const data = await api("proposal-save", {
          id: state.current.id || undefined,
          status: state.current.status,
          content
        });
        // Mantém o mesmo objeto de conteúdo para os campos já montados
        // continuarem editando concorrentes, planos e FAQ após salvar.
        state.current = {
          ...data.proposal,
          content
        };
        state.dirty = false;
        await loadAll();
        return state.current;
      }

      async function ensureSaved() {
        if (!state.current.id || state.dirty) return saveCurrent();
        return state.current;
      }

      const actions = el("div", "proposals-sticky-actions");
      const saveButton = button("Salvar proposta", "btn primary", async () => {
        saveButton.disabled = true;
        try {
          await saveCurrent();
          setMessage("Proposta salva. Agora você pode copiar o link, abrir a prévia ou baixar o PDF.", "success");
        } catch (error) { setMessage(error.message, "error"); }
        finally { saveButton.disabled = false; }
      });
      const templateButton = button("Salvar como modelo", "btn secondary", async () => {
        templateButton.disabled = true;
        try {
          const templates = {
            ...clone(state.templates || {}),
            linkDays: content.linkDays,
            whatsapp: content.whatsapp,
            insightTitle: content.insightTitle,
            insightText: content.insightText,
            opportunitiesText: content.opportunitiesText,
            websiteTitle: content.websiteTitle,
            websiteText: content.websiteText,
            aboutTitle: content.aboutTitle,
            aboutText: content.aboutText,
            aboutPhotoUrl: content.aboutPhotoUrl,
            plans: clone(content.plans),
            paymentText: content.paymentText,
            paymentOptionsText: content.paymentOptionsText,
            faq: clone(content.faq),
            closingTitle: content.closingTitle,
            closingText: content.closingText,
            testimonials: clone(content.testimonials),
            testimonialSummary: clone(content.testimonialSummary)
          };
          const data = await api("proposal-templates-save", { templates });
          state.templates = data.templates;
          setMessage("Modelo salvo. As próximas propostas já nascem com estes textos, planos e condições.", "success");
        } catch (error) { setMessage(error.message, "error"); }
        finally { templateButton.disabled = false; }
      });
      const copyButton = button("Copiar link", "btn secondary", async () => {
        try {
          const saved = await ensureSaved();
          await copyProposalLink(saved.id);
        } catch (error) { setMessage(error.message, "error"); }
      });
      const previewButton = button("Ver como o cliente vê", "btn secondary", async () => {
        try {
          const saved = await ensureSaved();
          await openProposal(saved.id, false);
        } catch (error) { setMessage(error.message, "error"); }
      });
      const pdfButton = button("Baixar PDF", "btn secondary", async () => {
        try {
          const saved = await ensureSaved();
          await openProposal(saved.id, true);
          setMessage("Abri a proposta para impressão. Na janela que abrir, escolha salvar como PDF.");
        } catch (error) { setMessage(error.message, "error"); }
      });
      const duplicateButton = button("Duplicar", "btn secondary", async () => {
        try {
          const saved = await ensureSaved();
          const data = await api("proposal-duplicate", { id: saved.id });
          await loadAll();
          setMessage("Proposta duplicada como rascunho.", "success");
          openEditor(data.proposal);
        } catch (error) { setMessage(error.message, "error"); }
      });
      const revokeButton = button("Revogar link", "btn secondary", async () => {
        if (!state.current.id) {
          setMessage("Salve a proposta antes de revogar um link.", "error");
          return;
        }
        if (!window.confirm("Revogar o link atual desta proposta? Quem tiver o link antigo não conseguirá mais abrir.")) return;
        try {
          const data = await api("proposal-revoke", { id: state.current.id });
          state.current.linkVersion = data.proposal.linkVersion;
          await loadAll();
          setMessage("Link revogado. Copie um novo link quando quiser enviar de novo.", "success");
        } catch (error) { setMessage(error.message, "error"); }
      });
      const deleteButton = button("Excluir", "btn danger", async () => {
        if (!state.current.id) {
          renderList();
          return;
        }
        if (!window.confirm("Excluir esta proposta? O link deixará de funcionar.")) return;
        try {
          await api("proposal-delete", { id: state.current.id });
          await loadAll();
          renderList();
          setMessage("Proposta excluída.", "success");
        } catch (error) { setMessage(error.message, "error"); }
      });
      actions.append(saveButton, templateButton, copyButton, previewButton, pdfButton, duplicateButton, revokeButton, deleteButton);
      editor.append(actions);
      body.append(editor);
      setMessage(record.id ? "Editando a proposta de " + (content.companyName || "empresa") + "." : "Nova proposta a partir do modelo salvo.");
      panel.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }

    loadAll()
      .then(() => {
        renderList();
        setMessage(state.proposals.length
          ? state.proposals.length + " proposta(s) salva(s)."
          : "Nenhuma proposta ainda. Crie a primeira pelo botão Nova proposta.");
      })
      .catch(error => {
        body.innerHTML = "";
        body.append(el("div", "proposals-empty", error.message));
        setMessage(error.message, "error");
      });
  }

  window.RSAProposals = { render };
})();
