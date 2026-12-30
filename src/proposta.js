/* Página pública da proposta comercial (do Rafael/RSA ou do gestor dono). */
(() => {
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function paragraphs(container, text) {
    let tone = "";
    String(text || "").split(/\n{2,}/).map(part => part.trim()).filter(Boolean)
      .forEach(part => {
        if (part.startsWith("## ")) {
          const topic = part.slice(3).trim();
          tone = /falta|problema|alerta|atenção|hoje/i.test(topic) ? "is-warn" : "";
          container.append(el("h3", "proposal-topic" + (tone ? " " + tone : ""), topic));
          return;
        }
        const partLines = part.split("\n").map(line => line.trim()).filter(Boolean);
        if (partLines.length && partLines.every(line => line.startsWith("- "))) {
          const list = el("ul", "proposal-list is-compact");
          partLines.forEach(line => {
            const itemText = line.slice(2).trim();
            let itemTone = tone;
            if (/não está|não encontra|não tem|não há|sem site|sem link|sem avalia/i.test(itemText)) itemTone = "is-alert";
            else if (tone && /depende|não|sem /i.test(itemText)) itemTone = "is-warn";
            list.append(el("li", itemTone, itemText));
          });
          container.append(list);
          return;
        }
        container.append(el("p", "", part));
      });
  }

  function parsePrice(value) {
    const match = String(value || "").replace(/\./g, "").match(/(\d+(?:,\d{1,2})?)/);
    return match ? Number(match[1].replace(",", ".")) : 0;
  }

  function formatBRL(value) {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function lines(text) {
    return String(text || "").split("\n").map(line => line.trim()).filter(Boolean);
  }

  function bulletList(text) {
    const items = lines(text);
    if (!items.length) return null;
    const list = el("ul", "proposal-list");
    items.forEach(item => list.append(el("li", "", item)));
    return list;
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(String(value).length === 10 ? value + "T12:00:00" : value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR");
  }

  function section(title) {
    const node = el("section", "proposal-section");
    if (title) node.append(el("h2", "", title));
    return node;
  }

  // owner null = proposta do Rafael (marca RSA). Gestor: nome/empresa dele.
  function ownerBrand(proposal) {
    const owner = proposal?.owner;
    if (!owner) {
      return { isManager: false, person: "Rafael Assis", firstName: "Rafael", brand: "RSA Digital Consultoria", greetingBrand: "RSA Digital" };
    }
    const person = String(owner.name || "").trim();
    const brand = String(owner.company || "").trim() || person || "Proposta comercial";
    return {
      isManager: true,
      person,
      firstName: person.split(/\s+/)[0] || "",
      brand,
      greetingBrand: brand
    };
  }

  function setToolbarBrand(text) {
    const brand = document.querySelector(".brand");
    if (brand) brand.textContent = text;
  }

  function whatsappUrl(content, owner) {
    const digits = String(content.whatsapp || "").replace(/\D/g, "");
    if (!digits) return "";
    const greeting = owner.firstName ? "Olá, " + owner.firstName + "! " : "Olá! ";
    const message = greeting + "Recebi a proposta da " + owner.greetingBrand + " para a " +
      (content.companyName || "minha empresa") + " e quero conversar sobre os próximos passos.";
    return "https://wa.me/" + digits + "?text=" + encodeURIComponent(message);
  }

  function whatsappButton(content, label = "Conversar no WhatsApp", owner = ownerBrand(null)) {
    const url = whatsappUrl(content, owner);
    if (!url) return null;
    const link = el("a", "proposal-button is-whatsapp", label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }

  function renderProposal(box, proposal) {
    const content = proposal.content || {};
    const owner = ownerBrand(proposal);
    if (owner.isManager) setToolbarBrand(owner.brand);
    document.title = "Proposta para " + (content.companyName || "sua empresa") + " | " + owner.brand;
    box.innerHTML = "";
    const doc = el("div", "proposal-doc");

    const hero = el("header", "proposal-hero");
    const heroCopy = el("div", "proposal-hero-copy");
    heroCopy.append(el("div", "proposal-kicker", owner.brand));
    heroCopy.append(el("h1", "", "Proposta para " + (content.companyName || "sua empresa")));
    const subtitleParts = [content.segment, content.city].filter(Boolean);
    if (subtitleParts.length) {
      heroCopy.append(el("p", "proposal-hero-segment", subtitleParts.join(" · ")));
    }
    const heroIntro = el("div", "proposal-hero-subtitle");
    paragraphs(heroIntro,
      (content.contactName ? content.contactName + ", esta" : "Esta") +
      " proposta foi elaborada a partir das informações compartilhadas, da análise do perfil da empresa no Instagram e de um levantamento de referências do segmento.\n\n" +
      "As recomendações foram estruturadas para fortalecer a presença digital" +
      (content.companyName ? " do " + content.companyName : " da empresa") +
      ", ampliar sua visibilidade nas buscas e criar melhores oportunidades de atração de clientes.\n\n" +
      "Caso alguma das estratégias apresentadas não esteja alinhada aos objetivos da empresa, podemos reavaliar as recomendações antes de iniciar o projeto.");
    heroCopy.append(heroIntro);
    const metaParts = [];
    if (proposal.createdAt) metaParts.push("Preparada em " + formatDate(proposal.createdAt));
    if (content.validUntil) metaParts.push("válida até " + formatDate(content.validUntil));
    if (owner.person) metaParts.push("por " + owner.person);
    heroCopy.append(el("p", "proposal-hero-meta", metaParts.join(" · ")));
    hero.append(heroCopy);
    if (content.coverImageUrl) {
      const coverWrap = el("div", "proposal-cover-wrap");
      const cover = el("img", "proposal-cover");
      cover.src = content.coverImageUrl;
      cover.alt = "Imagem de " + (content.companyName || "empresa");
      coverWrap.append(cover);
      hero.append(coverWrap);
    }
    doc.append(hero);

    if (content.validUntil && content.validUntil < new Date().toISOString().slice(0, 10)) {
      doc.append(el("div", "proposal-expired",
        "A validade desta proposta terminou em " + formatDate(content.validUntil) +
        ". Fale comigo no WhatsApp para confirmar as condições atualizadas."));
    }

    if (content.aboutText) {
      const about = section(content.aboutTitle || (owner.person ? "Prazer, eu sou " + owner.person : "Um pouco sobre mim"));
      const layout = el("div", content.aboutPhotoUrl ? "proposal-about" : "");
      if (content.aboutPhotoUrl) {
        const photoWrap = el("div", "proposal-about-photo");
        const photo = el("img");
        photo.src = content.aboutPhotoUrl;
        photo.alt = owner.person || "Foto de apresentação";
        photo.loading = "lazy";
        photoWrap.append(photo);
        layout.append(photoWrap);
      }
      const copy = el("div");
      paragraphs(copy, content.aboutText);
      layout.append(copy);
      about.append(layout);
      doc.append(about);
    }

    if ((content.testimonials || []).length || (content.videos || []).length) {
      const testimonials = section(owner.isManager
        ? "Depoimentos extraídos do Google"
        : "Depoimentos da RSA Digital extraídos do Google");
      testimonials.id = "depoimentos";
      const summary = content.testimonialSummary || {};
      if (summary.rating) {
        const badge = el("div", "proposal-testimonial-badge");
        badge.append(
          el("span", "", Number(summary.rating).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + " ★★★★★"),
          document.createTextNode("avaliações no Google")
        );
        testimonials.append(badge);
      }
      if ((content.testimonials || []).length) {
        const carousel = el("div", "proposal-carousel");
        const track = el("div", "proposal-carousel-track");
        const avatarColors = ["#7b1fa2", "#1565c0", "#00838f", "#2e7d32", "#ef6c00", "#c62828", "#4527a0", "#00695c"];
        content.testimonials.forEach(item => {
          const card = el("article", "proposal-review");
          const head = el("div", "proposal-review-head");
          const name = String(item.name || (owner.isManager ? "Cliente" : "Cliente RSA Digital"));
          const avatar = el("span", "proposal-review-avatar", name.trim().charAt(0).toUpperCase());
          let hash = 0;
          for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
          avatar.style.background = avatarColors[hash % avatarColors.length];
          if (item.photoUrl) {
            const photo = document.createElement("img");
            photo.src = item.photoUrl;
            photo.alt = "";
            photo.loading = "lazy";
            photo.referrerPolicy = "no-referrer";
            photo.addEventListener("error", () => { photo.remove(); avatar.textContent = name.trim().charAt(0).toUpperCase(); });
            avatar.textContent = "";
            avatar.append(photo);
          }
          const identity = el("div", "proposal-review-identity");
          identity.append(el("strong", "", name));
          if (item.date) identity.append(el("span", "", formatDate(item.date)));
          head.append(avatar, identity);
          card.append(head);
          card.append(el("div", "proposal-stars", "★".repeat(Math.max(1, Math.min(5, item.rating || 5)))));
          const text = el("p", "proposal-review-text", item.text || "");
          card.append(text);
          if (String(item.text || "").length > 220) {
            const toggle = el("button", "proposal-review-toggle", "Ler comentário completo");
            toggle.type = "button";
            toggle.addEventListener("click", () => {
              const expanded = card.classList.toggle("is-expanded");
              toggle.textContent = expanded ? "Ver menos" : "Ler comentário completo";
            });
            card.append(toggle);
          }
          track.append(card);
        });
        const nav = el("div", "proposal-carousel-nav");
        const previous = el("button", "", "‹");
        previous.type = "button";
        previous.setAttribute("aria-label", "Depoimento anterior");
        const next = el("button", "", "›");
        next.type = "button";
        next.setAttribute("aria-label", "Próximo depoimento");
        const scrollByCard = direction => {
          const card = track.querySelector(".proposal-review");
          track.scrollBy({ left: direction * ((card ? card.offsetWidth : 340) + 14), behavior: "smooth" });
        };
        previous.addEventListener("click", () => scrollByCard(-1));
        next.addEventListener("click", () => scrollByCard(1));
        nav.append(previous, next);
        carousel.append(nav, track);
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          let autoPaused = false;
          const pauseAuto = () => { autoPaused = true; };
          const resumeAuto = () => { autoPaused = false; };
          carousel.addEventListener("pointerenter", pauseAuto);
          carousel.addEventListener("pointerleave", resumeAuto);
          carousel.addEventListener("focusin", pauseAuto);
          carousel.addEventListener("focusout", resumeAuto);
          track.addEventListener("touchstart", pauseAuto, { passive: true });
          setInterval(() => {
            if (autoPaused || document.hidden) return;
            const maxScroll = track.scrollWidth - track.clientWidth;
            if (track.scrollLeft >= maxScroll - 8) {
              track.scrollTo({ left: 0, behavior: "smooth" });
            } else {
              scrollByCard(1);
            }
          }, 4000);
        }
        testimonials.append(carousel);
      }
      if ((content.videos || []).length) {
        testimonials.append(el("h3", "", "Depoimentos em áudio e vídeo"));
        const cards = el("div", "proposal-cards");
        content.videos.forEach(item => {
          const card = el("article", "proposal-card");
          const video = el("video", "proposal-video");
          video.controls = true;
          video.preload = "metadata";
          video.playsInline = true;
          if (item.posterUrl) video.poster = item.posterUrl;
          const source = el("source");
          source.src = item.url;
          video.append(source);
          card.append(video);
          const printCard = el("div", "proposal-print-video");
          printCard.append(el("strong", "", "Depoimento em vídeo de " + (item.name || (owner.isManager ? "cliente" : "cliente RSA Digital"))));
          const printLink = el("a", "", "Assistir na proposta online");
          printLink.href = window.location.href.split("#")[0] + "#depoimentos";
          printCard.append(document.createElement("br"), printLink);
          card.append(printCard);
          card.append(el("h3", "", item.name || (owner.isManager ? "Cliente" : "Cliente RSA Digital")));
          if (item.caption) paragraphs(card, item.caption);
          cards.append(card);
        });
        testimonials.append(cards);
      }
      doc.append(testimonials);
    }

    if (content.insightText || content.opportunitiesText) {
      const insight = section(content.insightTitle || "O que eu vi no seu perfil do Google");
      const report = content.analysisReport;
      if (report && report.items) {
        insight.append(el("h3", "proposal-topic", "Saúde do Perfil da Empresa no Google"));
        const gauge = el("div", "proposal-analysis-gauge");
        gauge.innerHTML = '<svg width="240" height="140" viewBox="0 0 260 150">' +
          '<path d="M30 130 A100 100 0 0 1 86 44" fill="none" stroke="#ef4444" stroke-width="22"/>' +
          '<path d="M92 41 A100 100 0 0 1 168 41" fill="none" stroke="#f59e0b" stroke-width="22"/>' +
          '<path d="M174 44 A100 100 0 0 1 230 130" fill="none" stroke="#22c55e" stroke-width="22"/>' +
          '<line x1="130" y1="130" x2="' + (130 + 82 * Math.cos(Math.PI * (1 - report.score / 100))) + '" y2="' + (130 - 82 * Math.sin(Math.PI * (1 - report.score / 100))) + '" stroke="#111827" stroke-width="4"/>' +
          '<circle cx="130" cy="130" r="8" fill="#111827"/></svg>' +
          '<div class="proposal-analysis-score">' + report.score + '</div>' +
          '<p>Pontuação da ficha · ' + report.band + (report.facts?.rating ? ' · ' + String(report.facts.rating).replace(".", ",") + '★ · ' + report.facts.reviews + ' avaliações' : '') + '</p>';
        insight.append(gauge);
        [...new Set(report.items.map(i => i.pillar))].forEach(pillar => {
          insight.append(el("h3", "proposal-topic", pillar));
          report.items.filter(i => i.pillar === pillar).forEach(item => {
            const row = el("div", "proposal-analysis-item");
            row.innerHTML = '<strong>' + item.label + '</strong> · ' + item.points + '/' + item.max + ' · ' + item.detail +
              '<div class="proposal-analysis-bar"><em class="bar-ruim">Ruim</em><em class="bar-razoavel">Razoável</em><em class="bar-bom">Bom</em><span style="left:calc(' + Math.round(item.points / item.max * 100) + '% - 2px)"></span></div>' +
              (item.fix ? '<small>Corrigir: ' + item.fix + '</small>' : '');
            insight.append(row);
          });
        });
        if (report.competitorReviews) {
          insight.append(el("h3", "proposal-topic", 'Concorrentes para "' + report.competitorReviews.keyword + '"'));
          insight.append(el("p", "", 'Média do segmento: ' + report.competitorReviews.average + ' avaliações · posição ' + report.competitorReviews.position + ' de ' + report.competitorReviews.total + ' em quantidade de avaliações.'));
          const maxReviews = Math.max(...report.competitorReviews.top3.map(r => r.reviews), 1);
          report.competitorReviews.top3.forEach((rival, index) => {
            const row = el("div", "proposal-rival" + (rival.isTarget ? " is-target" : ""));
            row.innerHTML = '<span class="proposal-rival-name">' + (index + 1) + 'º ' + rival.name + '</span>' +
              '<span class="proposal-rival-track"><span style="width:' + Math.round(rival.reviews / maxReviews * 100) + '%;background:' + (rival.isTarget ? '#dc2626' : '#2563eb') + '"></span></span>' +
              '<strong>' + rival.reviews + (rival.rating !== null ? ' · ' + String(rival.rating).replace(".", ",") + '★' : '') + '</strong>';
            insight.append(row);
          });
        }
      }
      paragraphs(insight, content.insightText);
      const opportunityItems = lines(content.opportunitiesText);
      if (opportunityItems.length) {
        insight.append(el("h3", "proposal-topic", "O que eu faria primeiro"));
        const timeline = el("ol", "proposal-timeline");
        opportunityItems.forEach((item, index) => {
          const step = el("li");
          step.append(el("span", "proposal-timeline-step", String(index + 1)));
          step.append(el("span", "", item));
          timeline.append(step);
        });
        insight.append(timeline);
      }

      doc.append(insight);
    }

    if (content.websiteText) {
      const website = section(content.websiteTitle || "Por que um site muda o jogo");
      paragraphs(website, content.websiteText);
      doc.append(website);
    }

    if ((content.competitors || []).length) {
      const competitors = section("Seus concorrentes já estão se mexendo");
      competitors.append(el("p", "", "Estes são alguns concorrentes diretos no Google. A comparação ajuda a enxergar onde a " + (content.companyName || "empresa") + " está hoje e o que pode melhorar."));
      const cards = el("div", "proposal-cards");
      content.competitors.forEach(competitor => {
        const card = el("article", "proposal-card");
        if (competitor.imageUrl) {
          const image = el("img");
          image.src = competitor.imageUrl;
          image.alt = "Perfil de " + (competitor.name || "concorrente") + " no Google";
          image.loading = "lazy";
          card.append(image);
        }
        card.append(el("h3", "", competitor.name || "Concorrente"));
        if (competitor.rating || competitor.reviewCount) {
          const rating = competitor.rating
            ? Number(competitor.rating).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + " ★"
            : "";
          const reviews = competitor.reviewCount ? competitor.reviewCount + " avaliações" : "";
          card.append(el("div", "proposal-rating", [rating, reviews].filter(Boolean).join(" · ")));
        }
        if (competitor.note) paragraphs(card, competitor.note);
        const noteText = String(competitor.note || "");
        const checks = [
          ["Fotos na galeria" + (competitor.photoCount ? " (" + competitor.photoCount + ")" : ""),
            competitor.hasPhotos !== undefined ? competitor.hasPhotos : /foto/i.test(noteText)],
          ["Botão de WhatsApp",
            competitor.hasWhatsapp !== undefined ? competitor.hasWhatsapp : /whatsapp/i.test(noteText)],
          ["Site próprio",
            competitor.hasWebsite !== undefined ? competitor.hasWebsite : /site próprio|site cadastrado/i.test(noteText)]
        ];
        const checkList = el("ul", "proposal-checks");
        checks.filter(([, ok], index) => ok ||
          [competitor.hasPhotos, competitor.hasWhatsapp, competitor.hasWebsite][index] !== undefined)
        .forEach(([label, ok]) => {
          checkList.append(el("li", ok ? "is-ok" : "is-missing", (ok ? "✓ " : "— ") + label));
        });
        card.append(checkList);
        cards.append(card);
      });
      competitors.append(cards);
      doc.append(competitors);
    }


    let selectedPlan = null;
    let selectedPayment = "";
    const choiceBox = el("div", "proposal-choice");
    const planButtons = [];

    function paymentChoicesFor(plan) {
      const total = parsePrice(plan.price);
      const defined = lines(content.paymentOptionsText);
      if (total && defined.length) {
        return defined.map(option => {
          const text = option.replace(/\s*\|\s*/g, " ").toLowerCase();
          const percent = Number((text.match(/(\d+(?:,\d+)?)\s*%/) || [])[1]?.replace(",", ".") || 0);
          const installments = Number((text.match(/(\d+)\s*x/) || [])[1] || 0);
          if (/pix/.test(text) && /desconto/.test(text)) {
            return "Pix à vista — " + formatBRL(total * (1 - percent / 100)) +
              (percent ? " (" + percent.toLocaleString("pt-BR") + "% de desconto)" : "");
          }
          if (installments > 1 && /sem juros/.test(text)) {
            return installments + "x de " + formatBRL(total / installments) +
              (/boleto/.test(text) ? " no boleto, sem juros" : " sem juros");
          }
          if (installments > 1 && percent) {
            const adjusted = total * (1 + percent / 100);
            return installments + "x de " + formatBRL(adjusted / installments) +
              (/cartão/.test(text) ? " no cartão" : /boleto/.test(text) ? " no boleto" : "") +
              " (total de " + formatBRL(adjusted) + ")";
          }
          return option.replace(/\s*\|\s*/, " — ");
        });
      }
      const choices = [];
      if (plan.price) choices.push("Pix à vista — " + plan.price + (plan.period && plan.period.includes("domínio") ? " + domínio" : ""));
      choices.push("Cartão de crédito");
      choices.push("Quero conversar sobre o pagamento");
      return choices;
    }

    function renderChoice() {
      choiceBox.innerHTML = "";
      if (!selectedPlan) {
        choiceBox.append(el("p", "proposal-choice-empty",
          "Escolha um plano acima, no botão \"Quero este\", e me diga aqui como prefere pagar."));
        return;
      }
      const summary = el("p", "proposal-choice-summary");
      summary.append(document.createTextNode("Você escolheu: "));
      summary.append(el("strong", "", selectedPlan.name + (selectedPlan.price ? " — " + selectedPlan.price : "")));
      choiceBox.append(summary);
      choiceBox.append(el("p", "proposal-choice-label", "Como você prefere pagar?"));
      const choices = el("div", "proposal-choice-options");
      paymentChoicesFor(selectedPlan).forEach(choice => {
        const button = el("button", "proposal-choice-option" + (choice === selectedPayment ? " is-selected" : ""));
        button.type = "button";
        button.append(el("span", "proposal-choice-radio", choice === selectedPayment ? "●" : "○"));
        button.append(document.createTextNode(choice));
        button.addEventListener("click", () => {
          selectedPayment = choice;
          renderChoice();
        });
        choices.append(button);
      });
      choiceBox.append(choices);
      const digits = String(content.whatsapp || "").replace(/\D/g, "");
      if (digits) {
        const message = (owner.firstName ? "Olá, " + owner.firstName + "! " : "Olá! ") +
          "Recebi a proposta da " + owner.greetingBrand + " para o " +
          (content.companyName || "minha empresa") + ". Quero o plano " + selectedPlan.name +
          (selectedPlan.price ? " (" + selectedPlan.price + ")" : "") +
          ". A forma de pagamento que prefiro é: " + selectedPayment +
          ". Podemos conversar sobre os próximos passos?";
        const cta = el("a", "proposal-button is-whatsapp proposal-choice-cta" + (selectedPayment ? "" : " is-disabled"),
          selectedPayment ? "Confirmar no WhatsApp" : "Escolha a forma de pagamento");
        cta.href = selectedPayment
          ? "https://wa.me/" + digits + "?text=" + encodeURIComponent(message)
          : "#pagamento";
        if (selectedPayment) { cta.target = "_blank"; cta.rel = "noopener"; }
        // Popup de maquininha é do Rafael; na proposta do gestor o botão
        // abre o WhatsApp direto.
        if (selectedPayment && !owner.isManager) {
          cta.addEventListener("click", (event) => {
            event.preventDefault();
            const overlay = el("div", "proposal-modal-overlay");
            const modal = el("div", "proposal-modal");
            modal.append(el("p", "", "Gostaria de falar também sobre maquininha de cartão?"));
            const row = el("div", "proposal-modal-row");
            const yes = el("button", "proposal-modal-yes", "Sim");
            const no = el("button", "proposal-modal-no", "Não");
            const go = (also) => {
              overlay.remove();
              const finalMessage = also ? message + " Também quero falar sobre maquininha de cartão." : message;
              window.open("https://wa.me/" + digits + "?text=" + encodeURIComponent(finalMessage), "_blank", "noopener");
            };
            yes.addEventListener("click", () => go(true));
            no.addEventListener("click", () => go(false));
            row.append(yes, no);
            modal.append(row);
            overlay.append(modal);
            document.body.append(overlay);
          });
        }
        choiceBox.append(cta);
      }
    }
    renderChoice();

    if ((content.plans || []).length) {
      const plans = section("Planos e investimento");
      plans.append(el("p", "", "Separei os caminhos possíveis, do mais completo ao mais enxuto. Se ficar alguma dúvida entre eles, eu explico com calma no WhatsApp."));
      const cards = el("div", "proposal-cards" + (content.plans.length === 3 ? " is-three" : ""));
      [...content.plans].sort((a, b) => parsePrice(b.price) - parsePrice(a.price)).forEach(plan => {
        const card = el("article", "proposal-card proposal-plan" + (plan.recommended ? " is-recommended" : ""));
        if (plan.recommended) card.append(el("span", "proposal-plan-badge", "Recomendado"));
        card.append(el("h3", "", plan.name));
        if (plan.description) paragraphs(card, plan.description);
        card.append(el("div", "proposal-price", plan.price || "Investimento sob medida"));
        if (plan.period) card.append(el("div", "proposal-period", plan.period));
        const features = bulletList(plan.featuresText);
        if (features) card.append(features);
        const choose = el("button", "proposal-button proposal-plan-choose" + (plan.recommended ? " is-gold" : ""), "Quero este");
        choose.type = "button";
        choose.addEventListener("click", () => {
          selectedPlan = plan;
          selectedPayment = "";
          planButtons.forEach(item => {
            const active = item.plan === plan;
            item.button.textContent = active ? "Selecionado ✓" : "Quero este";
            item.card.classList.toggle("is-selected", active);
          });
          renderChoice();
          const paymentSection = document.getElementById("pagamento");
          if (paymentSection) paymentSection.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        planButtons.push({ plan, button: choose, card });
        card.append(choose);
        cards.append(card);
      });
      plans.append(cards);
      doc.append(plans);
    }

    if (!owner.isManager) {
      const others = section("Outras oportunidades");
      others.append(el("p", "", "Além do trabalho no Google, também indico maquininhas de cartão para a empresa vender com taxas melhores. Toque para conhecer cada uma:"));
      const grid = el("div", "proposal-products");
      [
        { name: "PagBank", logo: "https://upload.wikimedia.org/wikipedia/commons/1/13/Logotipo_do_PagBank.svg", note: "Fale comigo no WhatsApp", url: "https://wa.me/" + String(content.whatsapp || "").replace(/\D/g, "") + "?text=" + encodeURIComponent("Olá Rafael, quero saber mais sobre a maquininha PagBank.") },
        { name: "Ton", logo: "https://martech-web-cdn.stone.com.br/incoming/ton/a275c9e3-2f24-4ea3-8477-69d5d6daebfe/logo-ton-rebranding-verde-escuro.svg?w=84&h=84", note: "Ver maquininhas Ton", url: "https://www.ton.com.br/catalogo?referrer=8BB39E8F-39E4-4D27-ACFD-E6CA8602093C&userAnticipation=0&utm_medium=invite_share&utm_source=revendedor" },
        { name: "SumUp", logo: "https://cdn.brandkit.superlabs.co/assets/sumup.com/b9e2935d7d27334d3451.svg", note: "Ver maquininhas SumUp", url: "https://www.sumup.com/pt-br/invite/?fbuy_ref_code=REF-TTdFQ0FaQ1Y&share_id=tq1qc4J_cxiaaic" },
        { name: "InfinitePay", logo: "https://cdn.prod.website-files.com/65c1399ac999a342139b5069/65c1399ac999a342139b5434_logo_brlc_preto.svg", note: "Ver maquininha InfinitePay", url: "https://buy.infinitepay.io/v2/smart?rid=rafakel_sa" }
      ].forEach(product => {
        const card = el("a", "proposal-product");
        card.href = product.url; card.target = "_blank"; card.rel = "noopener";
        card.innerHTML = '<img class="proposal-product-logo logo-' + product.name.toLowerCase() + '" src="' + product.logo + '" alt="' + product.name + '" loading="lazy">' + '' + '<small>' + product.note + '</small>';
        grid.append(card);
      });
      others.append(grid);
      doc.append(others);
    }

    if (content.paymentText || content.paymentOptionsText || (content.plans || []).length) {
      const payment = section("Formas de pagamento");
      payment.id = "pagamento";
      payment.append(choiceBox);
      const options = lines(content.paymentOptionsText);
      if (options.length) {
        const list = el("div", "proposal-payment-list");
        options.forEach(option => {
          const row = el("div", "proposal-payment-row");
          const separator = option.includes("|") ? "|" : ",";
          const [value, ...rest] = option.split(separator);
          row.append(el("strong", "", value.trim()));
          if (rest.length) row.append(el("span", "", rest.join(separator).trim()));
          list.append(row);
        });
        payment.append(list);
      }
      if (content.paymentText) {
        const notes = el("div", "proposal-payment-notes");
        paragraphs(notes, content.paymentText);
        payment.append(notes);
      }
      doc.append(payment);
    }

    if ((content.faq || []).length) {
      const faq = section("Perguntas frequentes");
      const list = el("div", "proposal-faq");
      content.faq.forEach(item => {
        const article = el("article");
        article.append(el("h3", "", item.question));
        paragraphs(article, item.answer);
        list.append(article);
      });
      faq.append(list);
      doc.append(faq);
    }

    const signature = el("div", "proposal-signature");
    if (owner.person) signature.append(el("strong", "", owner.person));
    signature.append(
      document.createTextNode(owner.brand +
        (content.validUntil ? " · proposta válida até " + formatDate(content.validUntil) : ""))
    );
    doc.append(signature);
    doc.append(el("footer", "proposal-footer",
      "Proposta preparada pela " + owner.brand + " para " + (content.companyName || "a sua empresa") + "."));
    box.append(doc);

    const floating = whatsappButton(content, "Conversar no WhatsApp", owner);
    if (floating) {
      floating.classList.add("floating-whatsapp");
      document.body.append(floating);
    }
    return content;
  }

  window.addEventListener("error", (event) => {
    const box = document.getElementById("proposal");
    if (box && box.textContent.includes("Carregando proposta")) {
      setToolbarBrand("Proposta comercial");
      box.innerHTML = '<div class="state error"><h1>Proposta indisponível</h1><p>Não foi possível montar esta proposta. Recarregue a página ou peça um novo link a quem enviou a proposta.</p></div>';
    }
  });

  async function start() {
    const box = document.getElementById("proposal");
    const pdfButton = document.getElementById("pdfBtn");
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token") || "";
    const pathCode = window.location.pathname.match(/^\/p\/([A-Za-z0-9]{8})\/?$/);
    const code = params.get("code") || (pathCode ? pathCode[1] : "");
    pdfButton.addEventListener("click", () => window.print());
    if (!token && !code) {
      box.innerHTML = "";
      setToolbarBrand("Proposta comercial");
      const state = el("div", "state error");
      state.append(
        el("h1", "", "Link incompleto"),
        el("p", "", "Este endereço não traz a chave da proposta. Peça um novo link a quem enviou a proposta.")
      );
      box.append(state);
      return;
    }
    try {
      let response;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await fetch("/api/session?proposal=" + encodeURIComponent(code) + "&token=" + encodeURIComponent(token), {
            cache: "no-store"
          });
          break;
        } catch (error) {
          if (attempt === 2) throw new Error("A proposta demorou para carregar. Recarregue a página ou peça um novo link a quem enviou a proposta.");
        }
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Não foi possível abrir esta proposta.");
      renderProposal(box, data.proposal);
      pdfButton.hidden = false;
      if (params.get("print") === "1") {
        setTimeout(() => window.print(), 600);
      }
    } catch (error) {
      box.innerHTML = "";
      setToolbarBrand("Proposta comercial");
      document.title = "Proposta indisponível";
      const state = el("div", "state error");
      state.append(
        el("h1", "", "Proposta indisponível"),
        el("p", "", error.message)
      );
      box.append(state);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
