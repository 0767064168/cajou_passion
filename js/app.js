/**
 * ============================================================================
 * CAJOU PASSION — Boutique Publique Interactive (Supabase + Moteur Promos)
 * ============================================================================
 */
(() => {
  "use strict";

  const Store = window.CajouStore;
  const CART_KEY = "cajou_passion_cart_v1";

  /* --------------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------------ */
  const formatPrice = (value, currency = state.data.brand.currency || "FCFA") => {
    const n = Math.round(Number(value) || 0);
    return `${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${currency}`;
  };

  const formatDateShort = (iso) => {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "short",
        year: "numeric"
      }).format(new Date(iso));
    } catch {
      return "";
    }
  };

  const escapeHtml = (str = "") =>
    String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const sanitizePhoneForWa = (raw = "") => String(raw).replace(/[^\d]/g, "");

  const isWaveLinkReady = (link = "") =>
    Boolean(link && /^https?:\/\//i.test(link) && !/VOTRE_ID|EXAMPLE|placeholder/i.test(link));

  const buildWaveMerchantUrl = (baseUrl, amount, orderRef) => {
    if (!baseUrl) return "";
    try {
      const url = new URL(baseUrl);
      if (amount > 0) url.searchParams.set("amount", String(Math.round(amount)));
      if (orderRef) url.searchParams.set("client_reference", orderRef);
      return url.toString();
    } catch {
      return baseUrl;
    }
  };

  const generateOrderRef = () => {
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `CP-${year}-${rand}`;
  };

  /* --------------------------------------------------------------------------
   * State
   * ------------------------------------------------------------------------ */
  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch {}
  }

  const state = {
    data: {
      source: "local",
      brand: window.CAJOU_DEFAULT_CONFIG.brand,
      wave: window.CAJOU_DEFAULT_CONFIG.wave,
      faq: window.CAJOU_DEFAULT_CONFIG.faq,
      coupons: window.CAJOU_DEFAULT_CONFIG.coupons || [],
      deliveryZones: window.CAJOU_DEFAULT_CONFIG.deliveryZones,
      promotions: window.CAJOU_DEFAULT_CONFIG.promotions || [],
      products: window.CAJOU_DEFAULT_CONFIG.products
    },
    cart: loadCart(),
    filter: "all",
    appliedCoupon: null
  };

  /* --------------------------------------------------------------------------
   * Lookups & Totals (with automatic promotion pricing)
   * ------------------------------------------------------------------------ */
  function findVariant(variantId) {
    for (const product of state.data.products) {
      for (const variant of product.variants || []) {
        if (variant.id === variantId) {
          return { product, variant };
        }
      }
    }
    return null;
  }

  function getVariantPricing(product, variant) {
    return Store.getBestVariantPromo(product, variant, state.data.promotions);
  }

  function getCartEntries() {
    const entries = [];
    for (const [variantId, qty] of Object.entries(state.cart)) {
      const q = Number(qty) || 0;
      if (q <= 0) continue;
      const found = findVariant(variantId);
      if (!found || !found.variant.inStock) continue;
      const pricing = getVariantPricing(found.product, found.variant);
      entries.push({
        variantId,
        qty: q,
        product: found.product,
        variant: found.variant,
        originalPrice: pricing.originalPrice,
        unitPrice: pricing.finalPrice,
        savingsPerUnit: pricing.savings,
        promoLabel: pricing.label,
        promoTitle: pricing.promo ? pricing.promo.title : "",
        lineOriginalTotal: pricing.originalPrice * q,
        lineTotal: pricing.finalPrice * q,
        lineSavings: pricing.savings * q
      });
    }
    return entries;
  }

  function getCartTotals() {
    const entries = getCartEntries();
    const count = entries.reduce((sum, i) => sum + i.qty, 0);
    const originalSubtotal = entries.reduce((sum, i) => sum + i.lineOriginalTotal, 0);
    const discountTotal = entries.reduce((sum, i) => sum + i.lineSavings, 0);
    const subtotal = entries.reduce((sum, i) => sum + i.lineTotal, 0);
    return { entries, count, originalSubtotal, discountTotal, subtotal };
  }

  function setQuantity(variantId, nextQty, { silent = false } = {}) {
    const found = findVariant(variantId);
    if (!found) return;
    if (!found.variant.inStock && nextQty > 0) return;

    const prevQty = state.cart[variantId] || 0;
    const safeQty = Math.max(0, Math.min(99, Number(nextQty) || 0));

    if (safeQty === 0) delete state.cart[variantId];
    else state.cart[variantId] = safeQty;

    saveCart();
    updateUI(true);

    if (!silent && safeQty !== prevQty) {
      if (safeQty > prevQty) {
        showToast(`${found.product.name} (${found.variant.weight}) — ${safeQty} au panier`);
      } else if (safeQty === 0) {
        showToast(`${found.product.name} (${found.variant.weight}) retiré`);
      }
    }
  }

  /* --------------------------------------------------------------------------
   * Toast
   * ------------------------------------------------------------------------ */
  let toastTimer = null;
  function showToast(message) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    container.innerHTML = `<div class="toast"><span class="toast-dot"></span><span>${escapeHtml(message)}</span></div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      container.innerHTML = "";
    }, 2500);
  }

  /* --------------------------------------------------------------------------
   * Brand Meta & Active Promotion Banner
   * ------------------------------------------------------------------------ */
  function renderBrandMeta() {
    const { brand, wave } = state.data;

    document.querySelectorAll('[data-brand="name"]').forEach((el) => (el.textContent = brand.name));
    document.querySelectorAll('[data-brand="slogan"]').forEach((el) => (el.textContent = brand.slogan));
    document.querySelectorAll('[data-brand="description"]').forEach((el) => (el.textContent = brand.description));

    const announceText = document.getElementById("announceText");
    if (announceText && brand.announceText) announceText.textContent = brand.announceText;

    const heroTitle = document.getElementById("heroTitle");
    if (heroTitle && brand.heroTitle) heroTitle.innerHTML = brand.heroTitle;

    const heroLead = document.getElementById("heroLead");
    if (heroLead && brand.heroLead) heroLead.innerHTML = brand.heroLead;

    const footerPhone = document.getElementById("footerPhone");
    const footerEmail = document.getElementById("footerEmail");
    const footerLocation = document.getElementById("footerLocation");
    const footerWa = document.getElementById("footerWhatsappLink");
    const waveSubtitle = document.getElementById("waveHighlightSubtitle");
    const yearNow = document.getElementById("yearNow");

    if (footerPhone) {
      footerPhone.textContent = brand.displayPhone || "Téléphone à configurer";
      footerPhone.style.opacity = brand.displayPhone ? "1" : "0.58";
    }
    if (footerEmail) footerEmail.textContent = brand.email || "";
    if (footerLocation) footerLocation.textContent = brand.location || "Côte d'Ivoire";

    if (footerWa) {
      const waNum = sanitizePhoneForWa(brand.whatsappNumber);
      if (waNum) {
        const intro = encodeURIComponent(`Bonjour ${brand.name}, je souhaite avoir des informations sur vos produits.`);
        footerWa.href = `https://wa.me/${waNum}?text=${intro}`;
        footerWa.style.display = "inline-flex";
      } else {
        footerWa.style.display = "none";
      }
    }

    if (waveSubtitle) {
      waveSubtitle.textContent = `Compte marchand ${wave.merchantName || brand.name} • Livraison partout en Côte d'Ivoire`;
    }
    if (yearNow) yearNow.textContent = String(new Date().getFullYear());

    renderPromoBanner();
  }

  function renderPromoBanner() {
    const strip = document.getElementById("promoStrip");
    if (!strip) return;
    const active = Store.getActivePromotions(state.data.promotions);
    if (active.length === 0) {
      strip.classList.remove("visible");
      strip.innerHTML = "";
      return;
    }
    const lead = active[0];
    const discountText =
      lead.discountType === "percent"
        ? `-${lead.discountValue}%`
        : `-${formatPrice(lead.discountValue)}`;
    const msg = lead.bannerText || lead.title;
    const endLabel = lead.endsAt ? `Valable jusqu'au ${formatDateShort(lead.endsAt)}` : "";

    strip.innerHTML = `
      <span class="promo-strip-pill">Promo ${escapeHtml(discountText)}</span>
      <span>${escapeHtml(msg)}</span>
      ${endLabel ? `<span style="opacity:0.86;font-weight:500;">• ${escapeHtml(endLabel)}</span>` : ""}
    `;
    strip.classList.add("visible");
  }

  /* --------------------------------------------------------------------------
   * Catalog Rendering
   * ------------------------------------------------------------------------ */
  function renderSpiceMeter(intensity) {
    if (!intensity || intensity <= 0) return "";
    let dots = "";
    for (let i = 1; i <= 3; i++) {
      dots += `<span class="${i <= intensity ? "" : "off"}" aria-hidden="true">●</span>`;
    }
    const label = intensity === 3 ? "Relevé" : intensity === 2 ? "Moyen" : "Doux";
    return `<span class="spice-meter" title="Intensité épicée : ${label}">${dots}</span>`;
  }

  function renderProductCard(product, isFeaturedJar = false) {
    const variants = product.variants || [];
    const productTotalQty = variants.reduce(
      (sum, v) => sum + (v.inStock ? state.cart[v.id] || 0 : 0),
      0
    );

    const bestCardPromo = variants
      .map((v) => getVariantPricing(product, v))
      .find((p) => p.savings > 0);

    const variantsHtml = variants
      .map((variant) => {
        const qty = variant.inStock ? state.cart[variant.id] || 0 : 0;
        const pricing = getVariantPricing(product, variant);
        const hasPromo = pricing.savings > 0;
        const isPricePending = pricing.originalPrice === 0;
        const activeCls = qty > 0 ? "active" : "";
        const oosCls = variant.inStock ? "" : "out-of-stock";
        const popularChip =
          variant.popular && variant.inStock && !hasPromo
            ? `<span class="variant-chip">Populaire</span>`
            : "";

        const priceHtml = isPricePending
          ? `<span class="variant-price" style="color:var(--ink-muted);font-size:0.84rem;">Prix à venir</span>`
          : hasPromo
            ? `<div class="variant-price-wrap">
                 <span class="variant-price-old tabular">${formatPrice(pricing.originalPrice)}</span>
                 <span class="variant-price is-promo tabular">${formatPrice(pricing.finalPrice)}</span>
                 <span class="variant-promo-chip tabular">${escapeHtml(pricing.label)}</span>
               </div>`
            : `<span class="variant-price tabular">${formatPrice(pricing.finalPrice)}</span>`;

        const controlsHtml = variant.inStock
          ? `
            <div class="qty-stepper" aria-label="Quantité pour ${escapeHtml(product.name)} ${escapeHtml(variant.weight)}">
              <button type="button" class="qty-btn minus" data-action="dec" data-variant="${escapeHtml(variant.id)}" aria-label="Retirer 1 ${escapeHtml(variant.label)}" ${qty === 0 ? "disabled" : ""}>−</button>
              <span class="qty-value tabular" aria-live="polite">${qty}</span>
              <button type="button" class="qty-btn plus" data-action="inc" data-variant="${escapeHtml(variant.id)}" aria-label="Ajouter 1 ${escapeHtml(variant.label)}">+</button>
            </div>
          `
          : `<span class="oos-label">Rupture</span>`;

        return `
          <div class="variant-row ${activeCls} ${oosCls}" data-variant-row="${escapeHtml(variant.id)}">
            <div class="variant-info">
              <span class="variant-name-line">
                ${escapeHtml(variant.label)}
                ${popularChip}
              </span>
              ${priceHtml}
              ${qty > 0 && !isPricePending ? `<span class="variant-subtotal tabular">Sous-total : ${formatPrice(pricing.finalPrice * qty)}</span>` : ""}
            </div>
            ${controlsHtml}
          </div>
        `;
      })
      .join("");

    const badgeHtml = bestCardPromo
      ? `<span class="product-badge promo">Promo ${escapeHtml(bestCardPromo.label)}</span>`
      : product.badge
        ? `<span class="product-badge">${escapeHtml(product.badge)}</span>`
        : "";

    return `
      <article class="product-card ${isFeaturedJar ? "featured-jar" : ""} ${productTotalQty > 0 ? "has-items" : ""}" data-product-id="${escapeHtml(product.id)}">
        <div class="product-media">
          <img src="${escapeHtml(product.image || "assets/images/pochon-torrefie.jpg")}" alt="${escapeHtml(product.name)}" loading="lazy" />
          ${badgeHtml}
          <span class="product-qty-pill tabular" aria-live="polite">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            ${productTotalQty} sélectionné${productTotalQty > 1 ? "s" : ""}
          </span>
        </div>

        <div class="product-body">
          <div class="product-meta-top">
            <span class="flavor-tag">
              <span class="flavor-dot" style="background:${escapeHtml(product.accentColor || "#E55B0D")};"></span>
              ${escapeHtml(product.shortTag)}
            </span>
            ${renderSpiceMeter(product.intensity)}
          </div>
          <h3 class="product-title">${escapeHtml(product.name)}</h3>
          <p class="product-desc">${escapeHtml(product.description)}</p>
          <div class="variant-list">${variantsHtml}</div>
        </div>
      </article>
    `;
  }

  function renderCatalog() {
    const container = document.getElementById("catalogContainer");
    if (!container) return;

    const pochons = state.data.products.filter((p) => p.category === "pochons");
    const tartinables = state.data.products.filter((p) => p.category === "tartinables");
    const others = state.data.products.filter((p) => p.category !== "pochons" && p.category !== "tartinables");

    let html = "";
    if ((state.filter === "all" || state.filter === "pochons") && pochons.length > 0) {
      html += `
        <div class="catalog-group-label" id="pochons">
          <h3>Nos Pochons d'Amandes</h3>
          <span>${pochons.length} saveurs</span>
        </div>
        <div class="product-grid">
          ${pochons.map((p) => renderProductCard(p, false)).join("")}
        </div>
      `;
    }

    if ((state.filter === "all" || state.filter === "tartinables") && tartinables.length > 0) {
      html += `
        <div class="catalog-group-label" id="tartinables">
          <h3>Pâte &amp; Beurre d'Amande</h3>
          <span>Artisanaux</span>
        </div>
        <div class="product-grid two-col">
          ${tartinables.map((p) => renderProductCard(p, true)).join("")}
        </div>
      `;
    }

    if (state.filter === "all" && others.length > 0) {
      html += `
        <div class="catalog-group-label" id="autres">
          <h3>Autres Créations</h3>
          <span>Nouveautés</span>
        </div>
        <div class="product-grid">
          ${others.map((p) => renderProductCard(p, false)).join("")}
        </div>
      `;
    }

    container.innerHTML =
      html ||
      `<p style="text-align:center;color:var(--ink-muted);padding:3rem 0;">Aucun produit disponible dans cette catégorie pour le moment.</p>`;
  }

  /* --------------------------------------------------------------------------
   * Cart Indicators & Drawer
   * ------------------------------------------------------------------------ */
  function renderCartIndicators(bump = false) {
    const { count, subtotal } = getCartTotals();

    const headerBadge = document.getElementById("headerCartCount");
    const floatingBar = document.getElementById("floatingCartBar");
    const floatingCount = document.getElementById("floatingCartCount");
    const floatingLabel = document.getElementById("floatingCartLabel");
    const floatingTotal = document.getElementById("floatingCartTotal");

    if (headerBadge) {
      headerBadge.textContent = String(count);
      if (bump) {
        headerBadge.classList.remove("bump");
        void headerBadge.offsetWidth;
        headerBadge.classList.add("bump");
      }
    }

    if (floatingBar) floatingBar.classList.toggle("visible", count > 0);
    if (floatingCount) floatingCount.textContent = String(count);
    if (floatingLabel) {
      floatingLabel.textContent = `${count} article${count > 1 ? "s" : ""} sélectionné${count > 1 ? "s" : ""}`;
    }
    if (floatingTotal) floatingTotal.textContent = formatPrice(subtotal);
  }

  function renderCartDrawer() {
    const body = document.getElementById("cartDrawerBody");
    const footer = document.getElementById("cartDrawerFooter");
    const sub = document.getElementById("cartDrawerSub");
    if (!body || !footer) return;

    const { entries, count, originalSubtotal, discountTotal, subtotal } = getCartTotals();
    if (sub) {
      sub.textContent =
        count === 0
          ? "Votre panier est actuellement vide"
          : `${count} article${count > 1 ? "s" : ""} • Modifiez les quantités librement`;
    }

    if (entries.length === 0) {
      body.innerHTML = `
        <div class="cart-empty">
          <div class="cart-empty-icon">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
          </div>
          <h3>Votre panier est vide</h3>
          <p>Utilisez les signes <strong>+</strong> et <strong>−</strong> sur nos pochons, pâtes et beurres d'amande pour composer votre commande.</p>
          <button class="btn btn-primary" type="button" id="emptyCartBrowseBtn">Choisir mes saveurs</button>
        </div>
      `;
      footer.innerHTML = "";
      document.getElementById("emptyCartBrowseBtn")?.addEventListener("click", () => {
        closeCartDrawer();
        document.getElementById("boutique")?.scrollIntoView({ behavior: "smooth" });
      });
      return;
    }

    body.innerHTML = entries
      .map(
        (entry) => `
        <div class="cart-item">
          <div class="cart-item-img">
            <img src="${escapeHtml(entry.product.image || "assets/images/pochon-torrefie.jpg")}" alt="${escapeHtml(entry.product.name)}" />
          </div>
          <div class="cart-item-main">
            <div class="cart-item-top">
              <div>
                <p class="cart-item-title">${escapeHtml(entry.product.name)}</p>
                <div class="cart-item-variant">
                  ${escapeHtml(entry.variant.label)} •
                  ${
                    entry.savingsPerUnit > 0
                      ? `<span style="text-decoration:line-through;opacity:0.7;">${formatPrice(entry.originalPrice)}</span> <strong style="color:#C8281C;">${formatPrice(entry.unitPrice)}</strong>`
                      : formatPrice(entry.unitPrice)
                  }
                </div>
              </div>
              <button class="cart-remove" type="button" data-action="remove" data-variant="${escapeHtml(entry.variantId)}" aria-label="Supprimer">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
              </button>
            </div>
            <div class="cart-item-bottom">
              <div class="qty-stepper">
                <button type="button" class="qty-btn" data-action="dec" data-variant="${escapeHtml(entry.variantId)}" aria-label="Diminuer">−</button>
                <span class="qty-value tabular">${entry.qty}</span>
                <button type="button" class="qty-btn plus" data-action="inc" data-variant="${escapeHtml(entry.variantId)}" aria-label="Augmenter">+</button>
              </div>
              <span class="cart-item-price tabular">${formatPrice(entry.lineTotal)}</span>
            </div>
          </div>
        </div>`
      )
      .join("");

    footer.innerHTML = `
      ${
        discountTotal > 0
          ? `<div class="savings-banner">
               <span>Économie promotion appliquée</span>
               <strong class="tabular">-${formatPrice(discountTotal)}</strong>
             </div>`
          : ""
      }
      <div class="summary-row">
        <span>Sous-total (${count} article${count > 1 ? "s" : ""})</span>
        <strong class="tabular">${formatPrice(discountTotal > 0 ? originalSubtotal : subtotal)}</strong>
      </div>
      ${
        discountTotal > 0
          ? `<div class="summary-row" style="color:#C8281C;font-weight:700;">
               <span>Remise promo</span>
               <strong class="tabular">-${formatPrice(discountTotal)}</strong>
             </div>`
          : ""
      }
      <div class="summary-row">
        <span>Livraison (Côte d'Ivoire)</span>
        <span>Choisie à l'étape suivante</span>
      </div>
      <div class="summary-row total">
        <span>Total estimé</span>
        <span class="tabular">${formatPrice(subtotal)}</span>
      </div>
      <button type="button" class="btn btn-wave btn-block" id="proceedCheckoutBtn">
        Valider &amp; payer avec Wave Business
      </button>
      <button type="button" class="clear-cart-btn" id="clearCartBtn">Vider mon panier</button>
    `;

    document.getElementById("proceedCheckoutBtn")?.addEventListener("click", () => {
      closeCartDrawer();
      openCheckoutModal();
    });

    document.getElementById("clearCartBtn")?.addEventListener("click", () => {
      state.cart = {};
      saveCart();
      updateUI();
      showToast("Panier vidé");
    });
  }

  function updateUI(bump = false) {
    renderCatalog();
    renderCartIndicators(bump);
    renderCartDrawer();
  }

  /* --------------------------------------------------------------------------
   * Drawer & Modal Controls
   * ------------------------------------------------------------------------ */
  function openCartDrawer() {
    const drawer = document.getElementById("cartDrawer");
    document.getElementById("globalOverlay")?.classList.add("open");
    drawer?.classList.add("open");
    drawer?.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
  }

  function closeCartDrawer() {
    const drawer = document.getElementById("cartDrawer");
    drawer?.classList.remove("open");
    drawer?.setAttribute("aria-hidden", "true");
    document.getElementById("mobileNav")?.classList.remove("open");
    document.getElementById("globalOverlay")?.classList.remove("open");
    if (!document.querySelector(".modal.open")) {
      document.body.classList.remove("modal-open");
    }
  }

  function openModal(id) {
    document.getElementById(id)?.classList.add("open");
    document.body.classList.add("modal-open");
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.remove("open");
    if (!document.querySelector(".modal.open") && !document.getElementById("cartDrawer")?.classList.contains("open")) {
      document.body.classList.remove("modal-open");
    }
  }

  /* --------------------------------------------------------------------------
   * FAQ
   * ------------------------------------------------------------------------ */
  function renderFaq() {
    const list = document.getElementById("faqList");
    if (!list) return;
    list.innerHTML = (state.data.faq || [])
      .map(
        (item, idx) => `
        <div class="faq-item ${idx === 0 ? "open" : ""}">
          <button class="faq-trigger" type="button" aria-expanded="${idx === 0 ? "true" : "false"}">
            <span>${escapeHtml(item.q)}</span>
            <span class="faq-chevron" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </span>
          </button>
          <div class="faq-answer" style="${idx === 0 ? "max-height:300px;" : ""}">
            <div class="faq-answer-inner">${escapeHtml(item.a)}</div>
          </div>
        </div>`
      )
      .join("");

    list.querySelectorAll(".faq-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".faq-item");
        const answer = item.querySelector(".faq-answer");
        const isOpen = item.classList.contains("open");
        list.querySelectorAll(".faq-item").forEach((el) => {
          el.classList.remove("open");
          el.querySelector(".faq-answer").style.maxHeight = null;
          el.querySelector(".faq-trigger").setAttribute("aria-expanded", "false");
        });
        if (!isOpen) {
          item.classList.add("open");
          answer.style.maxHeight = `${answer.scrollHeight}px`;
          btn.setAttribute("aria-expanded", "true");
        }
      });
    });
  }

  /* --------------------------------------------------------------------------
   * Checkout Modal & Wave Business Flow
   * ------------------------------------------------------------------------ */
  function openCheckoutModal() {
    const { count } = getCartTotals();
    if (count === 0) {
      showToast("Ajoutez d'abord un article au panier");
      document.getElementById("boutique")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    renderCheckoutForm();
    openModal("checkoutModal");
  }

  function renderCheckoutForm() {
    const body = document.getElementById("checkoutModalBody");
    if (!body) return;

    const { entries, originalSubtotal, discountTotal, subtotal } = getCartTotals();
    const zones = state.data.deliveryZones.length
      ? state.data.deliveryZones
      : [{ id: "ci", label: "Livraison Côte d'Ivoire", fee: 0, delay: "Sous 24h-72h" }];
    const defaultZone = zones[0];

    // Re-validate applied coupon against current subtotal
    let couponDiscount = 0;
    let couponMessage = "";
    let couponOk = false;
    if (state.appliedCoupon) {
      const check = Store.validateCoupon(state.appliedCoupon.code, subtotal, state.data.coupons);
      if (check.valid) {
        couponDiscount = check.discount;
        couponOk = true;
        couponMessage = `Code ${check.coupon.code} appliqué (${check.label} : -${formatPrice(couponDiscount)})`;
      } else {
        couponMessage = check.error;
        state.appliedCoupon = null;
      }
    }

    const total = Math.max(0, subtotal - couponDiscount) + (Number(defaultZone.fee) || 0);
    const { wave, brand } = state.data;
    const hasWaveLink = isWaveLinkReady(wave.merchantLink);
    const displayWavePhone = wave.phoneNumber || brand.displayPhone || "À configurer dans l'admin";

    body.innerHTML = `
      <form id="checkoutForm" novalidate>
        <div class="checkout-recap">
          <div class="checkout-recap-title">
            <span>Récapitulatif de votre commande</span>
            <button type="button" id="editCartFromCheckout" style="color:var(--brand-orange);font-size:0.8rem;font-weight:700;">Modifier</button>
          </div>
          <div class="checkout-recap-list">
            ${entries
              .map(
                (e) => `
                <div class="checkout-recap-row">
                  <span>${e.qty}× ${escapeHtml(e.product.name)} (${escapeHtml(e.variant.weight)}) ${e.promoLabel ? `<strong style="color:#C8281C;">${escapeHtml(e.promoLabel)}</strong>` : ""}</span>
                  <strong class="tabular">${formatPrice(e.lineTotal)}</strong>
                </div>`
              )
              .join("")}
          </div>
          <div class="summary-row">
            <span>Sous-total produits</span>
            <strong class="tabular">${formatPrice(discountTotal > 0 ? originalSubtotal : subtotal)}</strong>
          </div>
          ${
            discountTotal > 0
              ? `<div class="summary-row" style="color:#C8281C;font-weight:700;">
                   <span>Remise promotionnelle</span>
                   <strong class="tabular">-${formatPrice(discountTotal)}</strong>
                 </div>`
              : ""
          }
          <div class="summary-row" id="checkoutCouponRow" style="color:var(--brand-green);font-weight:700;${couponDiscount > 0 ? "" : "display:none;"}">
            <span id="checkoutCouponLabel">Code promo ${state.appliedCoupon ? escapeHtml(state.appliedCoupon.code) : ""}</span>
            <strong class="tabular" id="checkoutCouponAmount">-${formatPrice(couponDiscount)}</strong>
          </div>
          <div class="summary-row">
            <span>Frais de livraison</span>
            <strong class="tabular" id="checkoutDeliveryFee">${defaultZone.fee === 0 ? "Gratuit" : formatPrice(defaultZone.fee)}</strong>
          </div>
          <div class="summary-row total" style="margin-bottom:0;">
            <span>Total à payer</span>
            <span class="tabular" id="checkoutGrandTotal">${formatPrice(total)}</span>
          </div>
        </div>

        <div class="coupon-box">
          <label for="couponInput" style="display:block;font-size:0.78rem;font-weight:700;color:var(--ink-espresso);margin-bottom:0.42rem;">Vous avez un code promo ?</label>
          <div class="coupon-row">
            <input class="form-control" id="couponInput" type="text" placeholder="Ex : BIENVENUE10" value="${state.appliedCoupon ? escapeHtml(state.appliedCoupon.code) : ""}" />
            <button type="button" class="btn btn-dark btn-sm" id="applyCouponBtn">Appliquer</button>
          </div>
          <div class="coupon-feedback ${couponMessage ? (couponOk ? "ok" : "err") : ""}" id="couponFeedback">
            <span>${escapeHtml(couponMessage)}</span>
            ${couponOk ? `<button type="button" id="removeCouponBtn" style="color:#C8281C;font-weight:700;font-size:0.76rem;">Retirer</button>` : ""}
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label for="custName">Nom complet *</label>
            <input class="form-control" id="custName" name="custName" type="text" placeholder="Ex : Aya Kouassi" required />
          </div>
          <div class="form-group">
            <label for="custPhone">Téléphone (Wave / Appel) *</label>
            <input class="form-control" id="custPhone" name="custPhone" type="tel" placeholder="+225 07 XX XX XX XX" required />
          </div>
          <div class="form-group full">
            <label for="custZone">Ville / Zone de livraison (Partout en Côte d'Ivoire) *</label>
            <select class="form-control" id="custZone" name="custZone">
              ${zones
                .map(
                  (z) =>
                    `<option value="${escapeHtml(z.id)}">${escapeHtml(z.label)} — ${z.fee === 0 ? "Gratuit" : formatPrice(z.fee)} (${escapeHtml(z.delay || "Rapide")})</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-group full">
            <label for="custAddress">Commune, quartier / gare &amp; adresse précise *</label>
            <input class="form-control" id="custAddress" name="custAddress" type="text" placeholder="Ex : Cocody Angré 8e tranche, ou Yamoussoukro / Bouaké..." required />
          </div>
          <div class="form-group full">
            <label for="custNote">Précision pour la livraison (optionnel)</label>
            <input class="form-control" id="custNote" name="custNote" type="text" placeholder="Ex : Appeler avant l'arrivée, nom du transporteur souhaité..." />
          </div>
        </div>

        <div class="wave-panel">
          <div class="wave-panel-head">
            <div>
              <h3>Paiement Wave Business</h3>
              <span>${escapeHtml(wave.merchantName || brand.name)}</span>
            </div>
            <span class="wave-amount-pill tabular" id="waveAmountBadge">${formatPrice(total)}</span>
          </div>

          ${
            !hasWaveLink
              ? `<div class="wave-config-notice">
                  Le lien Wave Business sera bientôt activé depuis l'<strong>Espace Admin</strong>. Votre commande est tout de même enregistrée dans la base de données.
                </div>`
              : ""
          }

          <p style="margin:0 0 0.85rem;font-size:0.83rem;color:rgba(244,250,255,0.82);">
            ${escapeHtml(wave.instructions)}
          </p>

          <div class="wave-copy-grid">
            <div class="wave-copy-box">
              <div>
                <small>Numéro Wave Business</small>
                <strong class="tabular">${escapeHtml(displayWavePhone)}</strong>
              </div>
              ${wave.phoneNumber ? `<button type="button" class="copy-mini-btn" data-copy="${escapeHtml(wave.phoneNumber)}">Copier</button>` : ""}
            </div>
            <div class="wave-copy-box">
              <div>
                <small>Montant exact</small>
                <strong class="tabular" id="waveCopyAmountText">${formatPrice(total)}</strong>
              </div>
              <button type="button" class="copy-mini-btn" id="waveCopyAmountBtn" data-copy="${total}">Copier</button>
            </div>
          </div>

          <div class="form-group" style="margin-top:0.85rem;">
            <label for="waveTxRef" style="color:rgba(244,250,255,0.88);font-size:0.78rem;">Référence de transaction Wave (optionnel)</label>
            <input class="form-control" id="waveTxRef" name="waveTxRef" type="text" placeholder="Ex : T261225XXXX" style="background:rgba(255,255,255,0.95);" />
          </div>

          <div style="display:flex;flex-direction:column;gap:0.65rem;margin-top:1.1rem;">
            <button type="submit" class="btn btn-wave btn-block" id="submitWaveOrderBtn">
              Confirmer ma commande
            </button>
          </div>
        </div>
      </form>
    `;

    document.getElementById("editCartFromCheckout")?.addEventListener("click", () => {
      closeModal("checkoutModal");
      openCartDrawer();
    });

    const zoneSelect = document.getElementById("custZone");
    const recalcCheckoutTotals = () => {
      const z = zones.find((x) => x.id === zoneSelect.value) || defaultZone;
      let cDisc = 0;
      if (state.appliedCoupon) {
        const chk = Store.validateCoupon(state.appliedCoupon.code, subtotal, state.data.coupons);
        if (chk.valid) cDisc = chk.discount;
      }
      const grand = Math.max(0, subtotal - cDisc) + (Number(z.fee) || 0);
      document.getElementById("checkoutDeliveryFee").textContent = z.fee === 0 ? "Gratuit" : formatPrice(z.fee);
      document.getElementById("checkoutGrandTotal").textContent = formatPrice(grand);
      document.getElementById("waveAmountBadge").textContent = formatPrice(grand);
      document.getElementById("waveCopyAmountText").textContent = formatPrice(grand);
      document.getElementById("waveCopyAmountBtn").setAttribute("data-copy", String(grand));
    };
    zoneSelect?.addEventListener("change", recalcCheckoutTotals);

    document.getElementById("applyCouponBtn")?.addEventListener("click", () => {
      const raw = document.getElementById("couponInput")?.value || "";
      const check = Store.validateCoupon(raw, subtotal, state.data.coupons);
      const fb = document.getElementById("couponFeedback");
      const cRow = document.getElementById("checkoutCouponRow");
      const cLabel = document.getElementById("checkoutCouponLabel");
      const cAmt = document.getElementById("checkoutCouponAmount");

      if (!check.valid) {
        state.appliedCoupon = null;
        if (fb) {
          fb.className = "coupon-feedback err";
          fb.innerHTML = `<span>${escapeHtml(check.error)}</span>`;
        }
        if (cRow) cRow.style.display = "none";
        recalcCheckoutTotals();
        return;
      }

      state.appliedCoupon = check.coupon;
      if (fb) {
        fb.className = "coupon-feedback ok";
        fb.innerHTML = `<span>Code ${escapeHtml(check.coupon.code)} appliqué (${escapeHtml(check.label)} : -${formatPrice(check.discount)})</span><button type="button" id="removeCouponBtn" style="color:#C8281C;font-weight:700;font-size:0.76rem;">Retirer</button>`;
        document.getElementById("removeCouponBtn")?.addEventListener("click", () => {
          state.appliedCoupon = null;
          document.getElementById("couponInput").value = "";
          fb.innerHTML = "";
          cRow.style.display = "none";
          recalcCheckoutTotals();
        });
      }
      if (cRow) cRow.style.display = "flex";
      if (cLabel) cLabel.textContent = `Code promo ${check.coupon.code}`;
      if (cAmt) cAmt.textContent = `-${formatPrice(check.discount)}`;
      recalcCheckoutTotals();
      showToast(`Code promo ${check.coupon.code} appliqué ✓`);
    });

    document.getElementById("removeCouponBtn")?.addEventListener("click", () => {
      state.appliedCoupon = null;
      document.getElementById("couponInput").value = "";
      document.getElementById("couponFeedback").innerHTML = "";
      document.getElementById("checkoutCouponRow").style.display = "none";
      recalcCheckoutTotals();
    });

    body.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const value = btn.getAttribute("data-copy");
        try {
          await navigator.clipboard.writeText(value);
          const original = btn.textContent;
          btn.textContent = "Copié ✓";
          setTimeout(() => (btn.textContent = original), 1500);
        } catch {
          showToast("Copie manuelle : " + value);
        }
      });
    });

    document.getElementById("checkoutForm")?.addEventListener("submit", handleCheckoutSubmit);
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.custName.value.trim();
    const phone = form.custPhone.value.trim();
    const address = form.custAddress.value.trim();
    const note = form.custNote.value.trim();
    const waveTxRef = form.waveTxRef.value.trim();
    const zoneId = form.custZone.value;

    if (!name || !phone || !address) {
      showToast("Veuillez remplir votre nom, téléphone et adresse");
      return;
    }

    const submitBtn = document.getElementById("submitWaveOrderBtn");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Enregistrement de la commande...";
    }

    const { entries, originalSubtotal, discountTotal, subtotal } = getCartTotals();
    const zone = state.data.deliveryZones.find((z) => z.id === zoneId) || {
      id: "ci",
      label: "Côte d'Ivoire",
      fee: 0
    };
    let couponCode = "";
    let couponDiscount = 0;
    if (state.appliedCoupon) {
      const check = Store.validateCoupon(state.appliedCoupon.code, subtotal, state.data.coupons);
      if (check.valid) {
        couponCode = check.coupon.code;
        couponDiscount = check.discount;
      }
    }

    const total = Math.max(0, subtotal - couponDiscount) + (Number(zone.fee) || 0);
    const ref = generateOrderRef();

    const order = {
      ref,
      createdAt: new Date().toISOString(),
      customer: { name, phone, address, note },
      zone,
      items: entries.map((e) => ({
        name: e.product.name,
        variant: e.variant.label,
        weight: e.variant.weight,
        originalPrice: e.originalPrice,
        price: e.unitPrice,
        promoLabel: e.promoLabel,
        qty: e.qty,
        lineTotal: e.lineTotal
      })),
      subtotal: discountTotal > 0 ? originalSubtotal : subtotal,
      discountTotal,
      couponCode,
      couponDiscount,
      deliveryFee: Number(zone.fee) || 0,
      total,
      waveTxRef,
      paymentStatus: "en_attente"
    };

    await Store.createOrder(order);
    state.appliedCoupon = null;

    const { wave } = state.data;
    if (wave.mode === "api" && wave.apiEndpoint) {
      try {
        const res = await fetch(wave.apiEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order })
        });
        const data = await res.json();
        if (res.ok && data.wave_launch_url) {
          order.waveLaunchUrl = data.wave_launch_url;
        }
      } catch {}
    } else if (isWaveLinkReady(wave.merchantLink)) {
      order.waveLaunchUrl = buildWaveMerchantUrl(wave.merchantLink, total, ref);
    }

    renderOrderConfirmation(order);
  }

  function buildWhatsAppOrderMessage(order) {
    const { brand, wave } = state.data;
    const lines = [
      `Bonjour *${brand.name}* ! Je souhaite valider ma commande :`,
      ``,
      `*Référence :* ${order.ref}`,
      `*Client :* ${order.customer.name}`,
      `*Téléphone :* ${order.customer.phone}`,
      `*Zone :* ${order.zone.label}`,
      `*Adresse :* ${order.customer.address}`
    ];
    if (order.customer.note) lines.push(`*Note :* ${order.customer.note}`);
    lines.push(``, `*Détail :*`);
    order.items.forEach((it) => {
      const promo = it.promoLabel ? ` (${it.promoLabel})` : "";
      lines.push(`• ${it.qty}× ${it.name} (${it.variant})${promo} — ${formatPrice(it.lineTotal)}`);
    });
    if (order.discountTotal > 0) {
      lines.push(``, `Sous-total initial : ${formatPrice(order.subtotal)}`, `Remise promo : -${formatPrice(order.discountTotal)}`);
    }
    if (order.couponCode && order.couponDiscount > 0) {
      lines.push(`Code promo (${order.couponCode}) : -${formatPrice(order.couponDiscount)}`);
    }
    lines.push(
      `Livraison : ${order.deliveryFee === 0 ? "Gratuit" : formatPrice(order.deliveryFee)}`,
      `*TOTAL À PAYER : ${formatPrice(order.total)}*`,
      ``,
      `*Paiement :* Wave Business (${wave.merchantName || brand.name})`
    );
    if (order.waveTxRef) lines.push(`*Réf. Wave :* ${order.waveTxRef}`);
    return lines.join("\n");
  }

  function renderOrderConfirmation(order) {
    const body = document.getElementById("checkoutModalBody");
    if (!body) return;

    const waNumber = sanitizePhoneForWa(state.data.brand.whatsappNumber);
    const waUrl = waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(buildWhatsAppOrderMessage(order))}`
      : "";

    body.innerHTML = `
      <div id="receiptPrintArea">
        <div class="receipt-card">
          <div class="receipt-head">
            <div class="receipt-success-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <h3>Commande enregistrée !</h3>
            <span class="receipt-ref tabular">Réf. ${escapeHtml(order.ref)}</span>
          </div>

          <div class="checkout-recap-list" style="margin-bottom:0.9rem;padding-bottom:0.9rem;border-bottom:1px dashed var(--border-strong);">
            <div class="checkout-recap-row"><span>Client</span><strong>${escapeHtml(order.customer.name)}</strong></div>
            <div class="checkout-recap-row"><span>Téléphone</span><strong class="tabular">${escapeHtml(order.customer.phone)}</strong></div>
            <div class="checkout-recap-row"><span>Destination</span><strong style="text-align:right;max-width:60%;">${escapeHtml(order.customer.address)}</strong></div>
          </div>

          <div class="checkout-recap-list" style="margin-bottom:0.85rem;">
            ${order.items
              .map(
                (it) => `
                <div class="checkout-recap-row">
                  <span>${it.qty}× ${escapeHtml(it.name)} (${escapeHtml(it.variant)})</span>
                  <strong class="tabular">${formatPrice(it.lineTotal)}</strong>
                </div>`
              )
              .join("")}
            ${
              order.discountTotal > 0
                ? `<div class="checkout-recap-row" style="color:#C8281C;"><span>Remise promo</span><strong class="tabular">-${formatPrice(order.discountTotal)}</strong></div>`
                : ""
            }
            ${
              order.couponCode && order.couponDiscount > 0
                ? `<div class="checkout-recap-row" style="color:var(--brand-green);"><span>Code promo (${escapeHtml(order.couponCode)})</span><strong class="tabular">-${formatPrice(order.couponDiscount)}</strong></div>`
                : ""
            }
            <div class="checkout-recap-row"><span>Livraison</span><strong class="tabular">${order.deliveryFee === 0 ? "Gratuit" : formatPrice(order.deliveryFee)}</strong></div>
          </div>

          <div class="summary-row total" style="margin-bottom:0;">
            <span>Total Wave Business</span>
            <span class="tabular">${formatPrice(order.total)}</span>
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.75rem;">
        ${
          order.waveLaunchUrl
            ? `<a href="${escapeHtml(order.waveLaunchUrl)}" target="_blank" rel="noopener" class="btn btn-wave btn-block">
                Ouvrir Wave Business &amp; payer ${formatPrice(order.total)}
              </a>`
            : ""
        }
        ${
          waUrl
            ? `<a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-block">
                Confirmer ma commande sur WhatsApp
              </a>`
            : ""
        }
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" style="flex:1;" id="printReceiptBtn">Imprimer le reçu</button>
          <button type="button" class="btn btn-dark" style="flex:1;" id="finishOrderBtn">Nouvelle commande</button>
        </div>
      </div>
    `;

    document.getElementById("printReceiptBtn")?.addEventListener("click", () => window.print());
    document.getElementById("finishOrderBtn")?.addEventListener("click", () => {
      state.cart = {};
      saveCart();
      updateUI();
      closeModal("checkoutModal");
      showToast("Merci pour votre commande Cajou Passion !");
    });
  }

  /* --------------------------------------------------------------------------
   * Events & Boot
   * ------------------------------------------------------------------------ */
  function bindEvents() {
    document.body.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (btn) {
        const action = btn.getAttribute("data-action");
        const variantId = btn.getAttribute("data-variant");
        const cur = state.cart[variantId] || 0;
        if (action === "inc") setQuantity(variantId, cur + 1);
        else if (action === "dec") setQuantity(variantId, cur - 1);
        else if (action === "remove") setQuantity(variantId, 0);
        return;
      }
      const closeModalAttr = e.target.closest("[data-close-modal]");
      if (closeModalAttr) closeModal(closeModalAttr.getAttribute("data-close-modal"));
    });

    document.querySelectorAll(".filter-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".filter-tab").forEach((t) => {
          t.classList.remove("active");
          t.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        state.filter = tab.getAttribute("data-filter");
        renderCatalog();
      });
    });

    document.querySelectorAll("[data-jump-filter]").forEach((link) => {
      link.addEventListener("click", () => {
        const tab = document.querySelector(`.filter-tab[data-filter="${link.getAttribute("data-jump-filter")}"]`);
        tab?.click();
      });
    });

    document.getElementById("openCartBtn")?.addEventListener("click", openCartDrawer);
    document.getElementById("floatingOpenCartBtn")?.addEventListener("click", openCartDrawer);
    document.getElementById("footerOpenCartBtn")?.addEventListener("click", openCartDrawer);
    document.getElementById("closeCartBtn")?.addEventListener("click", closeCartDrawer);
    document.getElementById("globalOverlay")?.addEventListener("click", closeCartDrawer);
    document.getElementById("openCheckoutFromBanner")?.addEventListener("click", openCheckoutModal);

    document.getElementById("mobileMenuBtn")?.addEventListener("click", () => {
      document.getElementById("globalOverlay")?.classList.add("open");
      document.getElementById("mobileNav")?.classList.add("open");
      document.body.classList.add("modal-open");
    });
    document.getElementById("closeMobileNav")?.addEventListener("click", closeCartDrawer);
    document.querySelectorAll(".mobile-nav-link").forEach((a) => a.addEventListener("click", closeCartDrawer));
    document.getElementById("mobileOpenCartBtn")?.addEventListener("click", () => {
      document.getElementById("mobileNav")?.classList.remove("open");
      openCartDrawer();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCartDrawer();
        closeModal("checkoutModal");
      }
    });

    const header = document.getElementById("siteHeader");
    window.addEventListener(
      "scroll",
      () => header?.classList.toggle("scrolled", window.scrollY > 18),
      { passive: true }
    );
  }

  function initReveal() {
    const els = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
  }

  function checkWaveReturnStatus() {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("paiement");
    const ref = params.get("ref");
    if (status === "succes") {
      state.cart = {};
      saveCart();
      showToast(`Paiement Wave confirmé${ref ? ` (${ref})` : ""} ! Merci.`);
      window.history.replaceState({}, "", window.location.pathname);
    } else if (status === "erreur") {
      showToast("Paiement Wave interrompu. Votre panier est conservé.");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }

  async function init() {
    bindEvents();
    initReveal();
    // Charge d'abord immédiatement les données locales pour zéro délai d'affichage, puis synchronise Supabase
    state.data = await Store.loadStoreData({ includeInactive: false });
    renderBrandMeta();
    updateUI();
    renderFaq();
    checkWaveReturnStatus();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
