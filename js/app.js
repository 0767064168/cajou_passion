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

  const PAYMENT_METHODS_META = {
    wave: {
      id: "wave",
      label: "Wave Business",
      shortLabel: "Wave",
      appName: "Wave",
      logo: "assets/images/logo-wave.png",
      btnClass: "btn-wave",
      txLabel: "Réf. Wave",
      txPlaceholder: "Ex : T261225XXXX",
      accentStroke: "#1BA6F5",
      defaultInstructions:
        "Ouvrez votre application Wave, scannez le QR code ci-dessus et réglez le montant exact indiqué."
    },
    orange: {
      id: "orange",
      label: "Orange Money",
      shortLabel: "Orange Money",
      appName: "Orange Money",
      logo: "assets/images/logo-orange-money.svg",
      btnClass: "btn-orange-pay",
      txLabel: "Réf. Orange Money",
      txPlaceholder: "Ex : MP261225.XXXX",
      accentStroke: "#FF6600",
      defaultInstructions:
        "Ouvrez votre application Orange Money, scannez le QR code ci-dessus et réglez le montant exact indiqué."
    },
    mtn: {
      id: "mtn",
      label: "MTN MoMo",
      shortLabel: "MTN MoMo",
      appName: "MTN MoMo",
      logo: "assets/images/logo-mtn-momo.svg",
      btnClass: "btn-mtn-pay",
      txLabel: "Réf. MTN MoMo",
      txPlaceholder: "Ex : 1234567890",
      accentStroke: "#D4A100",
      defaultInstructions:
        "Ouvrez votre application MTN MoMo, scannez le QR code ci-dessus et réglez le montant exact indiqué."
    }
  };

  const getPaymentMethodMeta = (id) => PAYMENT_METHODS_META[id] || PAYMENT_METHODS_META.wave;

  const getPaymentConfig = (id) => {
    const key = PAYMENT_METHODS_META[id] ? id : "wave";
    const def = window.CAJOU_DEFAULT_CONFIG[key] || {};
    return { ...def, ...(state.data[key] || {}) };
  };

  const getEnabledPaymentMethods = () => {
    const enabled = ["wave", "orange", "mtn"].filter((id) => {
      const cfg = getPaymentConfig(id);
      return cfg.enabled !== false;
    });
    return enabled.length ? enabled : ["wave"];
  };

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

  const generateOrderRef = () =>
    typeof Store.generateSecureOrderRef === "function"
      ? Store.generateSecureOrderRef()
      : `CP-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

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
      orange: window.CAJOU_DEFAULT_CONFIG.orange,
      mtn: window.CAJOU_DEFAULT_CONFIG.mtn,
      faq: window.CAJOU_DEFAULT_CONFIG.faq,
      reviews: window.CAJOU_DEFAULT_CONFIG.reviews || [],
      coupons: window.CAJOU_DEFAULT_CONFIG.coupons || [],
      deliveryZones: window.CAJOU_DEFAULT_CONFIG.deliveryZones,
      promotions: window.CAJOU_DEFAULT_CONFIG.promotions || [],
      products: window.CAJOU_DEFAULT_CONFIG.products
    },
    cart: loadCart(),
    filter: "all",
    appliedCoupon: null,
    selectedPaymentMethod: "wave"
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

    const maxStock =
      found.variant.stockQty === null || found.variant.stockQty === undefined
        ? 99
        : Math.max(0, Number(found.variant.stockQty));
    const prevQty = state.cart[variantId] || 0;
    const requested = Math.max(0, Math.min(99, Number(nextQty) || 0));
    const safeQty = requested > maxStock ? maxStock : requested;

    if (requested > maxStock && !silent) {
      showToast(
        maxStock === 0
          ? `${found.product.name} (${found.variant.weight}) est en rupture de stock`
          : `Stock limité : ${maxStock} unité${maxStock > 1 ? "s" : ""} disponible${maxStock > 1 ? "s" : ""}`
      );
    }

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
    if (heroTitle && brand.heroTitle) {
      let safeTitle = Store.sanitizeRichText ? Store.sanitizeRichText(brand.heroTitle) : escapeHtml(brand.heroTitle);
      if (!/<em>/i.test(safeTitle)) {
        safeTitle = safeTitle.replace(/\b(croquante)\b/i, "<em>$1</em>");
      }
      heroTitle.innerHTML = safeTitle;
    }

    const heroLead = document.getElementById("heroLead");
    if (heroLead && brand.heroLead) {
      heroLead.innerHTML = Store.sanitizeRichText ? Store.sanitizeRichText(brand.heroLead) : escapeHtml(brand.heroLead);
    }

    const footerPhone = document.getElementById("footerPhone");
    const footerEmail = document.getElementById("footerEmail");
    const footerLocation = document.getElementById("footerLocation");
    const footerWa = document.getElementById("footerWhatsappLink");
    const floatingWa = document.getElementById("floatingWhatsappBtn");
    const waveSubtitle = document.getElementById("waveHighlightSubtitle");
    const yearNow = document.getElementById("yearNow");

    if (footerPhone) {
      footerPhone.textContent = brand.displayPhone || "Téléphone à configurer";
      footerPhone.style.opacity = brand.displayPhone ? "1" : "0.58";
    }
    if (footerEmail) footerEmail.textContent = brand.email || "";
    if (footerLocation) footerLocation.textContent = brand.location || "Côte d'Ivoire";

    const waNum = sanitizePhoneForWa(brand.whatsappNumber);
    const defaultWaMsg = `Bonjour ${brand.name} ! Je souhaite avoir des informations sur vos produits et passer commande.`;
    const waIntroText = (brand.whatsappMessage || "").trim() || defaultWaMsg;
    const waIntro = encodeURIComponent(waIntroText);
    const waHref = waNum ? `https://wa.me/${waNum}?text=${waIntro}` : "";

    if (footerWa) {
      if (waHref) {
        footerWa.href = waHref;
        footerWa.style.display = "inline-flex";
      } else {
        footerWa.style.display = "none";
      }
    }
    if (floatingWa) {
      if (waHref) {
        floatingWa.href = waHref;
        floatingWa.style.display = "inline-flex";
      } else {
        floatingWa.style.display = "none";
      }
    }

    if (waveSubtitle) {
      const enabledLabels = getEnabledPaymentMethods().map((id) => getPaymentMethodMeta(id).shortLabel);
      waveSubtitle.textContent = `${enabledLabels.join(" • ")} — Livraison partout en Côte d'Ivoire`;
    }
    if (yearNow) yearNow.textContent = String(new Date().getFullYear());

    // Synchronisation des pages réseaux sociaux (Facebook, TikTok, Instagram)
    const socialMap = {
      facebook: { url: brand.facebookUrl || "", label: "Facebook", fallback: "Actualités & offres" },
      tiktok: { url: brand.tiktokUrl || "", label: "TikTok", fallback: "Vidéos & coulisses" },
      instagram: { url: brand.instagramUrl || "", label: "Instagram", fallback: "Photos & recettes" }
    };
    document.querySelectorAll("[data-social]").forEach((el) => {
      const key = el.getAttribute("data-social");
      const meta = socialMap[key];
      if (!meta) return;
      const cleanUrl = meta.url.trim();
      const isValid = /^https?:\/\//i.test(cleanUrl);
      if (isValid) {
        el.href = cleanUrl;
        el.removeAttribute("data-social-pending");
        const statusEl = el.querySelector(`[data-social-status="${key}"]`);
        if (statusEl) statusEl.textContent = meta.fallback;
      } else {
        el.href = "#reseaux";
        el.setAttribute("data-social-pending", meta.label);
        const statusEl = el.querySelector(`[data-social-status="${key}"]`);
        if (statusEl) statusEl.textContent = "Bientôt disponible";
      }
    });

    renderPromoBanner();
  }

  let promoCountdownTimer = null;

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (x) => String(x).padStart(2, "0");
    if (days > 0) return `${pad(days)}j ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
    return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  }

  function renderPromoBanner() {
    const strip = document.getElementById("promoStrip");
    if (!strip) return;
    clearInterval(promoCountdownTimer);
    promoCountdownTimer = null;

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
    const endMs = lead.endsAt ? new Date(lead.endsAt).getTime() : NaN;
    const hasEnd = !isNaN(endMs) && endMs > Date.now();
    const endLabel = hasEnd ? `Jusqu'au ${formatDateShort(lead.endsAt)}` : "";

    strip.innerHTML = `
      <span class="promo-strip-pill">Promo ${escapeHtml(discountText)}</span>
      <span>${escapeHtml(msg)}</span>
      ${hasEnd ? `<span class="promo-countdown tabular" id="promoCountdown">Fin dans ${formatCountdown(endMs - Date.now())}</span>` : ""}
      ${endLabel ? `<span style="opacity:0.86;font-weight:500;">• ${escapeHtml(endLabel)}</span>` : ""}
    `;
    strip.classList.add("visible");

    if (hasEnd) {
      promoCountdownTimer = setInterval(() => {
        const cdEl = document.getElementById("promoCountdown");
        const remaining = endMs - Date.now();
        if (!cdEl) {
          clearInterval(promoCountdownTimer);
          promoCountdownTimer = null;
          return;
        }
        if (remaining <= 0) {
          clearInterval(promoCountdownTimer);
          promoCountdownTimer = null;
          renderPromoBanner();
          renderCatalog();
          return;
        }
        cdEl.textContent = `Fin dans ${formatCountdown(remaining)}`;
      }, 1000);
    }
  }

  function getFreeDeliveryThreshold() {
    return Math.max(0, Number(state.data.brand?.freeDeliveryThreshold) || 0);
  }

  function getEffectiveDeliveryFee(zone, netProductSubtotal) {
    const baseFee = Math.max(0, Number(zone?.fee) || 0);
    const threshold = getFreeDeliveryThreshold();
    if (threshold > 0 && netProductSubtotal >= threshold) return 0;
    return baseFee;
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
        const hasStockLimit = variant.stockQty !== null && variant.stockQty !== undefined;
        const maxQty = hasStockLimit ? Math.max(0, Number(variant.stockQty)) : 99;
        const isOut = !variant.inStock || (hasStockLimit && maxQty === 0);
        const isLowStock = !isOut && hasStockLimit && maxQty <= 5;
        const activeCls = qty > 0 ? "active" : "";
        const oosCls = isOut ? "out-of-stock" : "";
        const popularChip =
          variant.popular && !isOut && !hasPromo
            ? `<span class="variant-chip">Populaire</span>`
            : "";
        const lowStockChip = isLowStock
          ? `<span class="stock-low-chip">Plus que ${maxQty} !</span>`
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

        const controlsHtml = !isOut
          ? `
            <div class="qty-stepper" aria-label="Quantité pour ${escapeHtml(product.name)} ${escapeHtml(variant.weight)}">
              <button type="button" class="qty-btn minus" data-action="dec" data-variant="${escapeHtml(variant.id)}" aria-label="Retirer 1 ${escapeHtml(variant.label)}" ${qty === 0 ? "disabled" : ""}>−</button>
              <span class="qty-value tabular" aria-live="polite">${qty}</span>
              <button type="button" class="qty-btn plus" data-action="inc" data-variant="${escapeHtml(variant.id)}" aria-label="Ajouter 1 ${escapeHtml(variant.label)}" ${hasStockLimit && qty >= maxQty ? "disabled" : ""}>+</button>
            </div>
          `
          : `<span class="oos-label">Rupture</span>`;

        return `
          <div class="variant-row ${activeCls} ${oosCls}" data-variant-row="${escapeHtml(variant.id)}">
            <div class="variant-info">
              <span class="variant-name-line">
                ${escapeHtml(variant.label)}
                ${popularChip}
                ${lowStockChip}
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

    const isCoffret = product.category === "coffrets";
    return `
      <article class="product-card ${isFeaturedJar ? "featured-jar" : ""} ${isCoffret ? "coffret-card" : ""} ${productTotalQty > 0 ? "has-items" : ""}" data-product-id="${escapeHtml(product.id)}">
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

  function renderCatalog(animateCards = false) {
    const container = document.getElementById("catalogContainer");
    if (!container) return;

    const pochons = state.data.products.filter((p) => p.category === "pochons");
    const tartinables = state.data.products.filter((p) => p.category === "tartinables");
    const coffrets = state.data.products.filter((p) => p.category === "coffrets");
    const others = state.data.products.filter(
      (p) => p.category !== "pochons" && p.category !== "tartinables" && p.category !== "coffrets"
    );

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

    if ((state.filter === "all" || state.filter === "coffrets") && coffrets.length > 0) {
      html += `
        <div class="catalog-group-label catalog-group-coffrets" id="coffrets">
          <h3>Coffrets &amp; Packs Découverte</h3>
          <span>Idéal à offrir ou partager</span>
        </div>
        <div class="product-grid two-col">
          ${coffrets.map((p) => renderProductCard(p, false)).join("")}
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

    if (animateCards) {
      container.querySelectorAll(".product-card").forEach((card, idx) => {
        card.style.setProperty("--stagger", `${Math.min(idx * 70, 420)}ms`);
        card.classList.add("anim-in");
      });
    }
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

    if (floatingBar) {
      const wasVisible = floatingBar.classList.contains("visible");
      floatingBar.classList.toggle("visible", count > 0);
      document.body.classList.toggle("has-cart-items", count > 0);
      if (bump && count > 0) {
        floatingBar.classList.remove("pulse-add");
        void floatingBar.offsetWidth;
        floatingBar.classList.add("pulse-add");
        if (!wasVisible) {
          floatingBar.classList.add("just-entered");
          setTimeout(() => floatingBar.classList.remove("just-entered"), 650);
        }
      }
    }
    if (floatingCount) {
      floatingCount.textContent = String(count);
      if (bump && count > 0) {
        floatingCount.classList.remove("bump");
        void floatingCount.offsetWidth;
        floatingCount.classList.add("bump");
      }
    }
    if (floatingLabel) {
      floatingLabel.textContent = `${count} article${count > 1 ? "s" : ""} sélectionné${count > 1 ? "s" : ""}`;
    }
    if (floatingTotal) {
      floatingTotal.textContent = formatPrice(subtotal);
      if (bump && count > 0) {
        floatingTotal.classList.remove("price-pop");
        void floatingTotal.offsetWidth;
        floatingTotal.classList.add("price-pop");
      }
    }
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

    const freeThreshold = getFreeDeliveryThreshold();
    const freeRemaining = Math.max(0, freeThreshold - subtotal);
    const freePct = freeThreshold > 0 ? Math.min(100, Math.round((subtotal / freeThreshold) * 100)) : 0;
    const freeUnlocked = freeThreshold > 0 && freeRemaining === 0;
    const freeShipHtml =
      freeThreshold > 0
        ? `<div class="free-ship-gauge ${freeUnlocked ? "is-unlocked" : ""}">
             <div class="free-ship-gauge-head">
               <span>${
                 freeUnlocked
                   ? "Livraison gratuite débloquée !"
                   : `Plus que <strong class="tabular">${formatPrice(freeRemaining)}</strong> pour la livraison gratuite !`
               }</span>
               <span class="free-ship-gauge-pct tabular">${freePct}%</span>
             </div>
             <div class="free-ship-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${freePct}">
               <div class="free-ship-fill" style="width:${freePct}%;"></div>
             </div>
           </div>`
        : "";

    footer.innerHTML = `
      ${freeShipHtml}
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
        <span>${freeUnlocked ? `<span class="checkout-free-badge">Gratuite ✓</span>` : "Choisie à l'étape suivante"}</span>
      </div>
      <div class="summary-row total">
        <span>Total estimé</span>
        <span class="tabular">${formatPrice(subtotal)}</span>
      </div>
      <button type="button" class="btn btn-wave btn-block" id="proceedCheckoutBtn">
        Valider &amp; choisir mon paiement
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
   * Avis Clients (Témoignages)
   * ------------------------------------------------------------------------ */
  function renderReviews() {
    const grid = document.getElementById("reviewsGrid");
    const summaryPill = document.getElementById("reviewsSummaryPill");
    const section = document.getElementById("avis");
    if (!grid) return;

    const reviews = (state.data.reviews || []).filter((r) => r.isActive !== false);
    if (reviews.length === 0) {
      if (section) section.style.display = "none";
      return;
    }
    if (section) section.style.display = "";

    const avg =
      reviews.reduce((sum, r) => sum + Math.min(5, Math.max(1, Number(r.rating) || 5)), 0) /
      reviews.length;
    const avgLabel = avg.toFixed(1).replace(".", ",");
    if (summaryPill) {
      summaryPill.hidden = false;
      summaryPill.innerHTML = `
        <span class="reviews-summary-stars" aria-hidden="true">${"★".repeat(Math.round(avg))}${"☆".repeat(5 - Math.round(avg))}</span>
        <strong class="tabular">${avgLabel} / 5</strong>
        <span style="color:var(--ink-muted);font-weight:600;">• ${reviews.length} avis vérifié${reviews.length > 1 ? "s" : ""}</span>
      `;
    }

    const getInitials = (name = "") =>
      String(name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0] || "")
        .join("")
        .toUpperCase() || "CP";

    grid.innerHTML = reviews
      .map((r) => {
        const rating = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)));
        const starsHtml = Array.from({ length: 5 }, (_, i) =>
          `<span class="${i < rating ? "" : "off"}">★</span>`
        ).join("");
        return `
          <article class="review-card reveal in">
            <div class="review-card-top">
              <div class="review-stars" aria-label="Note ${rating} sur 5">${starsHtml}</div>
              ${r.isVerified !== false ? `<span class="review-verified">✓ Client vérifié</span>` : ""}
            </div>
            <p class="review-quote">« ${escapeHtml(r.comment)} »</p>
            <div class="review-author">
              <span class="review-avatar" aria-hidden="true">${escapeHtml(getInitials(r.authorName))}</span>
              <div>
                <strong>${escapeHtml(r.authorName)}</strong>
                ${r.city ? `<span>${escapeHtml(r.city)}</span>` : ""}
              </div>
            </div>
          </article>
        `;
      })
      .join("");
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
          <div class="faq-answer">
            <div class="faq-answer-inner">${escapeHtml(item.a)}</div>
          </div>
        </div>`
      )
      .join("");

    // Mesure la vraie hauteur du premier élément ouvert (évite toute coupure de texte)
    const syncOpenFaqHeight = () => {
      list.querySelectorAll(".faq-item.open .faq-answer").forEach((ans) => {
        ans.style.maxHeight = `${ans.scrollHeight + 12}px`;
      });
    };
    requestAnimationFrame(syncOpenFaqHeight);
    window.addEventListener("resize", syncOpenFaqHeight, { passive: true });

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
          answer.style.maxHeight = `${answer.scrollHeight + 12}px`;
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

    const netSubtotal = Math.max(0, subtotal - couponDiscount);
    const effectiveFee = getEffectiveDeliveryFee(defaultZone, netSubtotal);
    const isAutoFree = effectiveFee === 0 && (Number(defaultZone.fee) || 0) > 0;
    const total = netSubtotal + effectiveFee;
    const { wave, brand } = state.data;

    const formatDeliveryDisplay = (zoneObj, feeVal) => {
      const baseFee = Number(zoneObj?.fee) || 0;
      if (feeVal === 0 && baseFee > 0) {
        return `<span class="checkout-old-fee tabular">${formatPrice(baseFee)}</span><span class="checkout-free-badge">Gratuite</span>`;
      }
      return feeVal === 0 ? "Gratuit" : formatPrice(feeVal);
    };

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
            <strong class="tabular" id="checkoutDeliveryFee">${formatDeliveryDisplay(defaultZone, effectiveFee)}</strong>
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
            <label for="loyaltyPhone">Téléphone fidélité (optionnel)</label>
            <input class="form-control" id="loyaltyPhone" type="tel" placeholder="+225 07 XX XX XX XX" />
          </div>
          <div class="form-group">
            <label for="loyaltyReferral">Code de parrainage (optionnel)</label>
            <input class="form-control" id="loyaltyReferral" type="text" placeholder="Ex : CP-123ABC" />
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label for="custName">Nom complet *</label>
            <input class="form-control" id="custName" name="custName" type="text" placeholder="Ex : Aya Kouassi" required />
          </div>
          <div class="form-group">
            <label for="custPhone">Téléphone (Mobile Money / Appel) *</label>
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

        ${(() => {
          const enabledMethods = getEnabledPaymentMethods();
          if (!enabledMethods.includes(state.selectedPaymentMethod)) {
            state.selectedPaymentMethod = enabledMethods[0];
          }
          const selMeta = getPaymentMethodMeta(state.selectedPaymentMethod);
          const selCfg = getPaymentConfig(state.selectedPaymentMethod);
          return `
            <div class="payment-picker-wrap">
              <div class="payment-picker-label">Choisissez votre moyen de paiement *</div>
              <div class="payment-picker-grid" role="radiogroup" aria-label="Moyen de paiement">
                ${enabledMethods
                  .map((id) => {
                    const m = getPaymentMethodMeta(id);
                    const checked = id === state.selectedPaymentMethod;
                    return `
                      <label class="payment-option payment-option--${m.id} ${checked ? "is-selected" : ""}">
                        <input type="radio" name="paymentMethod" value="${m.id}" ${checked ? "checked" : ""} />
                        <span class="payment-option-logo">
                          <img src="${m.logo}" alt="Logo ${escapeHtml(m.label)}" width="36" height="36" />
                        </span>
                        <span class="payment-option-text">
                          <strong>${escapeHtml(m.shortLabel)}</strong>
                          <small>Scan QR</small>
                        </span>
                        <span class="payment-option-check" aria-hidden="true">✓</span>
                      </label>
                    `;
                  })
                  .join("")}
              </div>
            </div>

            <div class="wave-pre-submit-note is-${selMeta.id}" id="paymentPreNote">
              <span class="wave-logo-mark">
                <img id="paymentPreLogo" src="${selMeta.logo}" alt="Logo ${escapeHtml(selMeta.label)}" width="38" height="38" />
              </span>
              <div>
                <strong id="paymentPreTitle">Paiement par scan QR ${escapeHtml(selMeta.shortLabel)}</strong>
                <p id="paymentPreDesc">Après validation, le QR code ${escapeHtml(selMeta.label)} de <strong>${escapeHtml(selCfg.merchantName || brand.name)}</strong> s'affichera immédiatement pour régler <strong class="tabular" id="wavePreTotalText">${formatPrice(total)}</strong> depuis votre application ${escapeHtml(selMeta.appName)}.</p>
              </div>
            </div>

            <div id="checkoutErrorBanner" class="checkout-error-banner" role="alert" style="display:none;"></div>

            <div style="margin-top:1rem;">
              <button type="submit" class="btn ${selMeta.btnClass} btn-block" id="submitWaveOrderBtn">
                Valider &amp; afficher le QR code ${escapeHtml(selMeta.shortLabel)}
              </button>
            </div>
          `;
        })()}
      </form>
    `;

    document.getElementById("editCartFromCheckout")?.addEventListener("click", () => {
      closeModal("checkoutModal");
      openCartDrawer();
    });

    const zoneSelect = document.getElementById("custZone");
    const getCurrentGrandTotal = () => {
      const z = zones.find((x) => x.id === zoneSelect.value) || defaultZone;
      let cDisc = 0;
      if (state.appliedCoupon) {
        const chk = Store.validateCoupon(state.appliedCoupon.code, subtotal, state.data.coupons);
        if (chk.valid) cDisc = chk.discount;
      }
      const netSub = Math.max(0, subtotal - cDisc);
      const fee = getEffectiveDeliveryFee(z, netSub);
      return { z, fee, grand: netSub + fee };
    };
    const recalcCheckoutTotals = () => {
      const { z, fee, grand } = getCurrentGrandTotal();
      const feeEl = document.getElementById("checkoutDeliveryFee");
      if (feeEl) feeEl.innerHTML = formatDeliveryDisplay(z, fee);
      document.getElementById("checkoutGrandTotal").textContent = formatPrice(grand);
      const preTotal = document.getElementById("wavePreTotalText");
      if (preTotal) preTotal.textContent = formatPrice(grand);
    };
    zoneSelect?.addEventListener("change", recalcCheckoutTotals);

    const syncPaymentPickerUI = (methodId) => {
      const meta = getPaymentMethodMeta(methodId);
      const cfg = getPaymentConfig(methodId);
      state.selectedPaymentMethod = meta.id;
      body.querySelectorAll(".payment-option").forEach((lbl) => {
        const input = lbl.querySelector('input[name="paymentMethod"]');
        lbl.classList.toggle("is-selected", Boolean(input && input.value === meta.id));
      });
      const noteEl = document.getElementById("paymentPreNote");
      if (noteEl) noteEl.className = `wave-pre-submit-note is-${meta.id}`;
      const logoEl = document.getElementById("paymentPreLogo");
      if (logoEl) {
        logoEl.src = meta.logo;
        logoEl.alt = `Logo ${meta.label}`;
      }
      const titleEl = document.getElementById("paymentPreTitle");
      if (titleEl) titleEl.textContent = `Paiement par scan QR ${meta.shortLabel}`;
      const descEl = document.getElementById("paymentPreDesc");
      if (descEl) {
        const { grand } = getCurrentGrandTotal();
        descEl.innerHTML = `Après validation, le QR code ${escapeHtml(meta.label)} de <strong>${escapeHtml(cfg.merchantName || brand.name)}</strong> s'affichera immédiatement pour régler <strong class="tabular" id="wavePreTotalText">${formatPrice(grand)}</strong> depuis votre application ${escapeHtml(meta.appName)}.`;
      }
      const submitBtn = document.getElementById("submitWaveOrderBtn");
      if (submitBtn) {
        submitBtn.className = `btn ${meta.btnClass} btn-block`;
        submitBtn.textContent = `Valider & afficher le QR code ${meta.shortLabel}`;
      }
    };
    body.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (radio.checked) syncPaymentPickerUI(radio.value);
      });
    });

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
    const waveTxRef = form.waveTxRef ? form.waveTxRef.value.trim() : "";
    const zoneId = form.custZone.value;
    const loyaltyPhone = form.loyaltyPhone?.value.trim() || "";
    const loyaltyReferral = form.loyaltyReferral?.value.trim() || "";
    const paymentMethod = form.paymentMethod ? form.paymentMethod.value : (state.selectedPaymentMethod || "wave");
    const payMeta = getPaymentMethodMeta(paymentMethod);
    state.selectedPaymentMethod = payMeta.id;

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

    const netSubtotal = Math.max(0, subtotal - couponDiscount);
    const effectiveFee = getEffectiveDeliveryFee(zone, netSubtotal);
    const total = netSubtotal + effectiveFee;
    const ref = generateOrderRef();

    if (loyaltyPhone) {
      try {
        await Store.ensureLoyaltyMember({
          name,
          phone: loyaltyPhone,
          referralCode: loyaltyReferral
        });
      } catch (err) {
        console.warn("Impossible d'activer le programme de fidélité :", err);
      }
    }

    const order = {
      ref,
      createdAt: new Date().toISOString(),
      customer: { name, phone, address, note },
      zone,
      items: entries.map((e) => ({
        variantId: e.variantId,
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
      loyaltyPhone,
      deliveryFee: effectiveFee,
      total,
      waveTxRef,
      paymentMethod: payMeta.id,
      paymentStatus: "en_attente"
    };

    const errBanner = document.getElementById("checkoutErrorBanner");
    if (errBanner) {
      errBanner.style.display = "none";
      errBanner.textContent = "";
    }

    let savedOrder;
    try {
      savedOrder = await Store.createOrder(order);
    } catch (err) {
      if (errBanner) {
        errBanner.style.display = "block";
        errBanner.textContent =
          err?.message ||
          "Impossible d'enregistrer votre commande pour le moment. Vérifiez votre connexion puis réessayez.";
      } else {
        showToast("Erreur lors de l'enregistrement de la commande");
      }
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = `Valider & afficher le QR code ${payMeta.shortLabel}`;
      }
      return;
    }

    // Vide immédiatement le panier dès que la commande est enregistrée (même si le client ferme la fenêtre)
    state.cart = {};
    saveCart();
    state.appliedCoupon = null;

    const { wave } = state.data;
    if (payMeta.id === "wave") {
      if (wave.mode === "api" && wave.apiEndpoint) {
        try {
          const res = await fetch(wave.apiEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ order: savedOrder })
          });
          const data = await res.json();
          if (res.ok && data.wave_launch_url) {
            savedOrder.waveLaunchUrl = data.wave_launch_url;
          }
        } catch {}
      } else if (isWaveLinkReady(wave.merchantLink)) {
        savedOrder.waveLaunchUrl = buildWaveMerchantUrl(wave.merchantLink, savedOrder.total, savedOrder.ref);
      }
    }

    // Rafraîchit les stocks affichés dans la boutique immédiatement
    state.data = await Store.loadStoreData({ includeInactive: false });
    updateUI();
    renderOrderConfirmation(savedOrder);
  }

  function buildWhatsAppOrderMessage(order) {
    const { brand } = state.data;
    const payMeta = getPaymentMethodMeta(order.paymentMethod || "wave");
    const payCfg = getPaymentConfig(payMeta.id);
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
      `*Paiement :* ${payMeta.label} (${payCfg.merchantName || brand.name})`
    );
    if (order.waveTxRef) lines.push(`*${payMeta.txLabel} :* ${order.waveTxRef}`);
    return lines.join("\n");
  }

  function renderOrderConfirmation(order) {
    const body = document.getElementById("checkoutModalBody");
    if (!body) return;

    const { wave, brand } = state.data;
    const payMeta = getPaymentMethodMeta(order.paymentMethod || "wave");
    const payCfg = getPaymentConfig(payMeta.id);
    const waNumber = sanitizePhoneForWa(brand.whatsappNumber);
    const waUrl = waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(buildWhatsAppOrderMessage(order))}`
      : "";

    const rawQrUrl = (payCfg.qrCodeUrl || "").trim();
    const hasUploadedQr = Boolean(rawQrUrl && (!Store.isSafeUrl || Store.isSafeUrl(rawQrUrl)));
    const waveTargetUrl =
      payMeta.id === "wave"
        ? order.waveLaunchUrl || (isWaveLinkReady(wave.merchantLink) ? wave.merchantLink : "")
        : "";
    const generatedQrUrl =
      payMeta.id === "wave" && !hasUploadedQr && waveTargetUrl
        ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=6&data=${encodeURIComponent(waveTargetUrl)}`
        : "";
    const displayQrUrl = hasUploadedQr ? rawQrUrl : generatedQrUrl;
    const isOfficialCard = hasUploadedQr && /(wave|orange|mtn)-qr-cajou-passion\.(png|jpg|jpeg|webp)/i.test(displayQrUrl);
    const displayPayPhone = payCfg.phoneNumber || brand.displayPhone || "";

    const createdDate = order.createdAt ? new Date(order.createdAt) : new Date();
    const formattedDateTime = (() => {
      try {
        return new Intl.DateTimeFormat("fr-FR", {
          day: "2-digit",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        }).format(createdDate);
      } catch {
        return "";
      }
    })();
    const totalQty = (order.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const hasTxRef = Boolean(order.waveTxRef && order.waveTxRef.trim());
    const contactParts = [brand.displayPhone, brand.email, brand.location].filter(Boolean);

    body.innerHTML = `
      <div class="wave-panel is-${payMeta.id}" style="margin-bottom:1.1rem;">
        <div class="wave-panel-head">
          <div>
            <h3>Scannez pour payer avec ${escapeHtml(payMeta.shortLabel)}</h3>
            <span>${escapeHtml(payCfg.merchantName || brand.name)} • Réf. ${escapeHtml(order.ref)}</span>
          </div>
          <span class="wave-amount-pill tabular">${formatPrice(order.total)}</span>
        </div>

        <div class="wave-qr-card">
          <div class="wave-qr-frame ${isOfficialCard ? "wave-qr-frame--card" : ""}">
            ${
              displayQrUrl
                ? `<img src="${escapeHtml(displayQrUrl)}" alt="QR Code ${escapeHtml(payMeta.label)} ${escapeHtml(payCfg.merchantName || brand.name)}" />`
                : `<div class="wave-qr-placeholder">
                     <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="${payMeta.accentStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M20 14v3h-1"/><path d="M14 20h6v-1"/></svg>
                     <strong>QR code ${escapeHtml(payMeta.shortLabel)} bientôt actif</strong>
                     <span>Ajoutez l'image de votre QR code ${escapeHtml(payMeta.label)} depuis l'<strong>Espace Admin</strong> (Site &amp; Paiements) pour l'afficher ici.</span>
                   </div>`
            }
          </div>
          <p class="wave-qr-caption">
            ${escapeHtml(payCfg.instructions || payMeta.defaultInstructions)}
          </p>
          ${
            displayQrUrl || waveTargetUrl
              ? `<div class="wave-qr-actions">
                   ${
                     hasUploadedQr
                       ? `<a href="${escapeHtml(displayQrUrl)}" download="${payMeta.id}-qr-${escapeHtml(order.ref)}.${/\.jpe?g(\?|$)/i.test(displayQrUrl) ? "jpg" : "png"}" class="btn btn-outline btn-sm">Enregistrer le QR</a>`
                       : ""
                   }
                   ${
                     waveTargetUrl
                       ? `<a href="${escapeHtml(waveTargetUrl)}" target="_blank" rel="noopener" class="btn btn-wave btn-sm">Ouvrir Wave sur ce téléphone</a>`
                       : ""
                   }
                 </div>`
              : ""
          }
        </div>

        <div class="wave-copy-grid">
          <div class="wave-copy-box">
            <div>
              <small>Montant exact à régler</small>
              <strong class="tabular">${formatPrice(order.total)}</strong>
            </div>
            <button type="button" class="copy-mini-btn" data-copy="${order.total}">Copier</button>
          </div>
          <div class="wave-copy-box">
            <div>
              <small>Compte ${escapeHtml(payMeta.label)}</small>
              <strong class="tabular">${escapeHtml(displayPayPhone || payCfg.merchantName || brand.name)}</strong>
            </div>
            ${displayPayPhone ? `<button type="button" class="copy-mini-btn" data-copy="${escapeHtml(displayPayPhone)}">Copier</button>` : ""}
          </div>
        </div>

        <div class="wave-tx-box">
          <label for="postScanTxRef" style="color:rgba(244,250,255,0.9);font-size:0.78rem;font-weight:600;">Déjà payé ? Ajoutez la référence ${escapeHtml(payMeta.shortLabel)} reçue (optionnel)</label>
          <div class="wave-tx-row">
            <input class="form-control" id="postScanTxRef" type="text" placeholder="${escapeHtml(payMeta.txPlaceholder)}" value="${escapeHtml(order.waveTxRef || "")}" />
            <button type="button" class="btn ${payMeta.btnClass} btn-sm" id="savePostScanTxBtn">Confirmer</button>
          </div>
          <div id="postScanTxFeedback" style="font-size:0.76rem;margin-top:0.35rem;color:#FFE7A3;display:none;"></div>
        </div>
      </div>

      <div id="receiptPrintArea">
        <article class="receipt-luxury" aria-label="Reçu de commande ${escapeHtml(order.ref)}">
          <div class="receipt-accent-bar" aria-hidden="true"></div>

          <header class="receipt-brand-header">
            <div class="receipt-brand-main">
              <img src="assets/images/logo-cajou-passion.jpg" alt="Logo ${escapeHtml(brand.name)}" class="receipt-logo-primary" />
              <div>
                <h3 class="receipt-brand-title">${escapeHtml(brand.name)}</h3>
                <p class="receipt-brand-slogan">${escapeHtml(brand.slogan || "Le cajou autrement !")}</p>
              </div>
            </div>
            <div class="receipt-origin-badge">
              <img src="assets/images/logo-maison-du-cajou.jpg" alt="Logo La Maison du Cajou" class="receipt-logo-origin" />
              <div>
                <span class="receipt-origin-kicker">Origine</span>
                <strong class="receipt-origin-name">La Maison du Cajou</strong>
              </div>
            </div>
          </header>

          <div class="receipt-meta-strip">
            <div>
              <span class="receipt-meta-label">Reçu de commande</span>
              <strong class="receipt-meta-ref tabular">${escapeHtml(order.ref)}</strong>
            </div>
            <div>
              <span class="receipt-meta-label">Date &amp; heure</span>
              <span class="receipt-meta-date">${escapeHtml(formattedDateTime)}</span>
            </div>
            <div class="receipt-status-wrap">
              <span class="receipt-status-pill ${hasTxRef ? "is-sent" : ""}" id="receiptStatusPill">
                ${hasTxRef ? `${escapeHtml(payMeta.txLabel)} transmise` : `En attente ${escapeHtml(payMeta.shortLabel)}`}
              </span>
            </div>
          </div>

          <div class="receipt-info-grid">
            <div class="receipt-info-block">
              <span class="receipt-section-title">Client</span>
              <strong class="receipt-info-name">${escapeHtml(order.customer.name)}</strong>
              <span class="receipt-info-line tabular">${escapeHtml(order.customer.phone)}</span>
            </div>
            <div class="receipt-info-block">
              <span class="receipt-section-title">Livraison</span>
              <strong class="receipt-info-zone">${escapeHtml(order.zone?.label || "Côte d'Ivoire")}</strong>
              <span class="receipt-info-line">${escapeHtml(order.customer.address)}</span>
              ${
                order.zone?.delay
                  ? `<span class="receipt-delay-tag">Délai estimé : ${escapeHtml(order.zone.delay)}</span>`
                  : ""
              }
              ${
                order.customer.note
                  ? `<span class="receipt-info-note">Note : ${escapeHtml(order.customer.note)}</span>`
                  : ""
              }
            </div>
          </div>

          <div class="receipt-table-wrap">
            <table class="receipt-table">
              <thead>
                <tr>
                  <th>Article &amp; format</th>
                  <th class="num">Qté</th>
                  <th class="num">P.U.</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                ${order.items
                  .map((it) => {
                    const hasItemPromo = it.originalPrice && Number(it.originalPrice) > Number(it.price);
                    return `
                    <tr>
                      <td>
                        <div class="receipt-item-name">${escapeHtml(it.name)}</div>
                        <div class="receipt-item-sub">
                          <span>${escapeHtml(it.variant || it.weight || "")}</span>
                          ${it.promoLabel ? `<span class="receipt-item-promo">${escapeHtml(it.promoLabel)}</span>` : ""}
                        </div>
                      </td>
                      <td class="num tabular">${it.qty}</td>
                      <td class="num tabular">
                        ${hasItemPromo ? `<span class="receipt-price-old">${formatPrice(it.originalPrice)}</span>` : ""}
                        <span>${formatPrice(it.price)}</span>
                      </td>
                      <td class="num tabular receipt-item-total">${formatPrice(it.lineTotal)}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>

          <div class="receipt-bottom-grid">
            <div class="receipt-payment-box">
              <div class="receipt-payment-head">
                <img src="${payMeta.logo}" alt="Logo ${escapeHtml(payMeta.label)}" class="receipt-wave-icon" />
                <div>
                  <span class="receipt-meta-label">Mode de paiement</span>
                  <strong>${escapeHtml(payMeta.label)}</strong>
                </div>
              </div>
              <div class="receipt-payment-detail">
                <div><span>Bénéficiaire :</span> <strong>${escapeHtml(payCfg.merchantName || brand.name)}</strong></div>
                ${displayPayPhone ? `<div><span>Numéro :</span> <strong class="tabular">${escapeHtml(displayPayPhone)}</strong></div>` : ""}
                <div id="receiptTxRefRow" style="${hasTxRef ? "" : "display:none;"}">
                  <span>${escapeHtml(payMeta.txLabel)} :</span> <strong class="tabular" id="receiptTxRefVal">${escapeHtml(order.waveTxRef || "")}</strong>
                </div>
                <div><span>Articles :</span> <strong class="tabular">${totalQty} article${totalQty > 1 ? "s" : ""}</strong></div>
              </div>
            </div>

            <div class="receipt-totals-box">
              <div class="receipt-total-row">
                <span>Sous-total produits</span>
                <strong class="tabular">${formatPrice(order.subtotal)}</strong>
              </div>
              ${
                order.discountTotal > 0
                  ? `<div class="receipt-total-row is-promo">
                       <span>Remise promotionnelle</span>
                       <strong class="tabular">-${formatPrice(order.discountTotal)}</strong>
                     </div>`
                  : ""
              }
              ${
                order.couponCode && order.couponDiscount > 0
                  ? `<div class="receipt-total-row is-coupon">
                       <span>Code promo (${escapeHtml(order.couponCode)})</span>
                       <strong class="tabular">-${formatPrice(order.couponDiscount)}</strong>
                     </div>`
                  : ""
              }
              <div class="receipt-total-row">
                <span>Frais de livraison</span>
                <strong class="tabular">${order.deliveryFee === 0 ? "Gratuit" : formatPrice(order.deliveryFee)}</strong>
              </div>
              <div class="receipt-grand-total">
                <span>Total net à payer</span>
                <strong class="tabular">${formatPrice(order.total)}</strong>
              </div>
            </div>
          </div>

          <footer class="receipt-footer">
            <p class="receipt-thanks">Merci pour votre confiance et bonne dégustation !</p>
            <p class="receipt-origin-sign">
              Produits authentiques issus de <strong>La Maison du Cajou</strong> — <em>L'Art des Saveurs Africaines</em>
            </p>
            ${
              contactParts.length
                ? `<p class="receipt-contact">${contactParts.map((c) => escapeHtml(c)).join(" • ")}</p>`
                : ""
            }
          </footer>
        </article>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.75rem;margin-top:0.9rem;">
        ${
          waUrl
            ? `<a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-block" id="postOrderWaBtn">
                Envoyer mon récapitulatif sur WhatsApp
              </a>`
            : ""
        }
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" style="flex:1;" id="printReceiptBtn">Imprimer le reçu</button>
          <button type="button" class="btn btn-dark" style="flex:1;" id="finishOrderBtn">Nouvelle commande</button>
        </div>
      </div>
    `;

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

    document.getElementById("savePostScanTxBtn")?.addEventListener("click", async () => {
      const txInput = document.getElementById("postScanTxRef");
      const txFb = document.getElementById("postScanTxFeedback");
      const txVal = (txInput?.value || "").trim();
      if (!txVal) {
        showToast(`Saisissez la référence reçue sur ${payMeta.shortLabel}`);
        return;
      }
      order.waveTxRef = txVal;
      await Store.updateOrderWaveRef(order.ref, txVal);
      if (txFb) {
        txFb.style.display = "block";
        txFb.textContent = `Référence ${txVal} enregistrée ✓ Merci !`;
      }
      const receiptTxRow = document.getElementById("receiptTxRefRow");
      const receiptTxVal = document.getElementById("receiptTxRefVal");
      const statusPill = document.getElementById("receiptStatusPill");
      if (receiptTxRow) receiptTxRow.style.display = "block";
      if (receiptTxVal) receiptTxVal.textContent = txVal;
      if (statusPill) {
        statusPill.textContent = `${payMeta.txLabel} transmise`;
        statusPill.classList.add("is-sent");
      }
      const waBtn = document.getElementById("postOrderWaBtn");
      if (waBtn && waNumber) {
        waBtn.href = `https://wa.me/${waNumber}?text=${encodeURIComponent(buildWhatsAppOrderMessage(order))}`;
      }
      showToast("Référence de paiement enregistrée ✓");
    });

    document.getElementById("printReceiptBtn")?.addEventListener("click", () => window.print());
    document.getElementById("finishOrderBtn")?.addEventListener("click", () => {
      state.cart = {};
      saveCart();
      updateUI();
      closeModal("checkoutModal");
      showToast("Merci pour votre commande Cajou Passion !");
    });

    // Ramène immédiatement la modale en haut pour afficher le QR code Wave sans défilement
    body.scrollTop = 0;
    body.closest(".modal-dialog")?.scrollTo({ top: 0, behavior: "auto" });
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
      const pendingSocial = e.target.closest("[data-social-pending]");
      if (pendingSocial) {
        e.preventDefault();
        const label = pendingSocial.getAttribute("data-social-pending");
        showToast(`Page ${label} bientôt disponible — lien configurable dans l'Admin`);
      }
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
        renderCatalog(true);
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

    // Order tracking triggers
    const openTracker = (prefillRef = "") => {
      document.getElementById("mobileNav")?.classList.remove("open");
      document.getElementById("globalOverlay")?.classList.remove("open");
      document.body.classList.remove("modal-open");
      const input = document.getElementById("trackRefInput");
      if (input && prefillRef) input.value = prefillRef;
      openModal("trackOrderModal");
      setTimeout(() => input?.focus(), 140);
    };
    document.getElementById("openTrackOrderBtn")?.addEventListener("click", () => openTracker(""));
    document.getElementById("footerTrackOrderBtn")?.addEventListener("click", () => openTracker(""));
    document.getElementById("mobileTrackOrderBtn")?.addEventListener("click", () => openTracker(""));
    document.getElementById("trackOrderForm")?.addEventListener("submit", handleTrackOrderSubmit);

    // Public Review Submission Modal
    document.getElementById("openReviewModalBtn")?.addEventListener("click", () => {
      const fb = document.getElementById("publicReviewFeedback");
      if (fb) {
        fb.className = "coupon-feedback";
        fb.textContent = "";
      }
      openModal("reviewModal");
      setTimeout(() => document.getElementById("revName")?.focus(), 140);
    });
    document.getElementById("publicReviewForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("submitReviewBtn");
      const fb = document.getElementById("publicReviewFeedback");
      const payload = {
        authorName: document.getElementById("revName")?.value || "",
        city: document.getElementById("revCity")?.value || "",
        rating: Number(document.getElementById("revRating")?.value) || 5,
        comment: document.getElementById("revComment")?.value || ""
      };
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Envoi en cours...";
      }
      try {
        await Store.submitPublicReview(payload);
        if (fb) {
          fb.className = "coupon-feedback ok";
          fb.textContent = "Merci pour votre avis ! Il sera affiché dès validation par notre équipe.";
        }
        e.currentTarget.reset();
        showToast("Avis envoyé pour validation ✓");
        setTimeout(() => closeModal("reviewModal"), 1600);
      } catch (err) {
        if (fb) {
          fb.className = "coupon-feedback err";
          fb.textContent = err?.message || "Impossible d'envoyer votre avis pour le moment.";
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Envoyer mon avis";
        }
      }
    });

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
        closeModal("trackOrderModal");
        closeModal("reviewModal");
      }
    });

    const header = document.getElementById("siteHeader");
    const progressBar = document.getElementById("scrollProgressBar");
    const heroSection = document.getElementById("accueil");
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scrollTicking = false;

    const onScrollFrame = () => {
      const y = window.scrollY || 0;
      header?.classList.toggle("scrolled", y > 18);

      if (progressBar) {
        const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const pct = Math.max(0, Math.min(1, y / docH));
        progressBar.style.transform = `scaleX(${pct.toFixed(4)})`;
      }

      if (heroSection && !reduceMotion && y <= heroSection.offsetHeight + 120) {
        const shift = Math.round(y * 0.22);
        heroSection.style.setProperty("--hero-parallax", `${shift}px`);
      }
      scrollTicking = false;
    };

    window.addEventListener(
      "scroll",
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          requestAnimationFrame(onScrollFrame);
        }
      },
      { passive: true }
    );
    onScrollFrame();
  }

  /* --------------------------------------------------------------------------
   * Suivi de commande client (Référence CP-2026-XXXX)
   * ------------------------------------------------------------------------ */
  const TRACK_STEPS = [
    { key: "nouvelle", label: "Reçue" },
    { key: "confirmee", label: "Confirmée" },
    { key: "en_preparation", label: "Préparation" },
    { key: "expediee", label: "Expédiée" },
    { key: "livree", label: "Livrée" }
  ];

  async function handleTrackOrderSubmit(e) {
    e.preventDefault();
    const input = document.getElementById("trackRefInput");
    const area = document.getElementById("trackResultArea");
    const btn = document.getElementById("trackSubmitBtn");
    const ref = (input?.value || "").trim().toUpperCase();
    if (!area) return;

    if (!ref) {
      area.innerHTML = `<div class="track-alert err">Veuillez saisir votre numéro de référence (ex : CP-2026-1234).</div>`;
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Recherche...";
    }
    area.innerHTML = `<p class="track-hint">Recherche de la commande <strong>${escapeHtml(ref)}</strong>...</p>`;

    try {
      const order = await Store.trackOrder(ref);
      if (!order) {
        area.innerHTML = `
          <div class="track-alert err">
            Aucune commande trouvée pour <strong>${escapeHtml(ref)}</strong>.<br/>
            <small>Vérifiez la référence sur votre reçu ou votre message WhatsApp.</small>
          </div>`;
        return;
      }

      const isCancelled = order.orderStatus === "annulee";
      const currentIdx = TRACK_STEPS.findIndex((s) => s.key === order.orderStatus);
      const trackPayMeta = getPaymentMethodMeta(order.paymentMethod || "wave");
      const payLabel =
        order.paymentStatus === "paye"
          ? `Paiement ${trackPayMeta.shortLabel} confirmé ✓`
          : order.paymentStatus === "echoue"
            ? "Paiement échoué"
            : order.waveTxRef
              ? `${trackPayMeta.txLabel} transmise (${order.waveTxRef})`
              : `Paiement ${trackPayMeta.shortLabel} en attente`;

      const payCls =
        order.paymentStatus === "paye"
          ? "paid"
          : order.paymentStatus === "echoue"
            ? "fail"
            : "pending";

      const stepsHtml = isCancelled
        ? `<div class="track-alert err">Cette commande a été annulée. Contactez-nous si vous avez besoin d'aide.</div>`
        : `<div class="track-stepper" aria-label="Avancement de la commande">
             ${TRACK_STEPS.map((st, idx) => {
               const done = currentIdx >= 0 && idx < currentIdx;
               const active = idx === currentIdx;
               return `
                 <div class="track-step ${done ? "done" : ""} ${active ? "active" : ""}">
                   <span class="track-step-dot">${done ? "✓" : idx + 1}</span>
                   <span class="track-step-lbl">${escapeHtml(st.label)}</span>
                 </div>`;
             }).join("")}
           </div>`;

      const itemsHtml = (order.items || [])
        .map(
          (it) => `
          <div class="checkout-recap-row">
            <span>${it.qty}× ${escapeHtml(it.name)} (${escapeHtml(it.variant || it.weight || "")})</span>
            <strong class="tabular">${formatPrice(it.lineTotal)}</strong>
          </div>`
        )
        .join("");

      area.innerHTML = `
        <div class="track-card">
          <div class="track-card-head">
            <div>
              <span class="track-ref tabular">${escapeHtml(order.ref)}</span>
              <div class="track-date">${escapeHtml(formatDateShort(order.createdAt))} • ${escapeHtml((order.zoneLabel || "Côte d'Ivoire").split("—")[0].trim())}</div>
            </div>
            <span class="track-pay-pill ${payCls}">${escapeHtml(payLabel)}</span>
          </div>

          ${stepsHtml}

          <div class="checkout-recap-list" style="margin-top:1rem;padding-top:0.85rem;border-top:1px dashed var(--border-strong);">
            ${itemsHtml}
            <div class="checkout-recap-row">
              <span>Livraison</span>
              <strong class="tabular">${Number(order.deliveryFee) === 0 ? "Gratuit" : formatPrice(order.deliveryFee)}</strong>
            </div>
            <div class="summary-row total" style="margin:0.45rem 0 0;">
              <span>Total</span>
              <span class="tabular">${formatPrice(order.total)}</span>
            </div>
          </div>
        </div>`;
    } catch {
      area.innerHTML = `<div class="track-alert err">Impossible de consulter le suivi pour le moment. Réessayez dans un instant.</div>`;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Rechercher";
      }
    }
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
    document.querySelectorAll("#catalogContainer .product-card").forEach((card, idx) => {
      card.style.setProperty("--stagger", `${Math.min(idx * 70, 420)}ms`);
      card.classList.add("anim-in");
    });
    renderReviews();
    renderFaq();
    checkWaveReturnStatus();

    // Enregistre le Service Worker PWA (uniquement en HTTP/HTTPS)
    if ("serviceWorker" in navigator && /^https?:$/i.test(window.location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
