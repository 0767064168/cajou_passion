/**
 * ============================================================================
 * CAJOU PASSION — Logique Complete du Dashboard Admin CMS (Supabase + Local)
 * ============================================================================
 */
(() => {
  "use strict";

  const Store = window.CajouStore;

  const esc = (s = "") =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const fmtPrice = (n, currency = state.data?.brand?.currency || "FCFA") =>
    `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${currency}`;

  const toDatetimeLocal = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const pad = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const fmtDate = (iso) => {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const state = {
    session: null,
    view: "dashboard",
    dashPeriod: "7d",
    productSearch: "",
    productCategoryFilter: "all",
    orderStatusFilter: "all",
    data: null,
    orders: []
  };

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("adminToast");
    if (!el) return;
    el.innerHTML = `<div class="toast">${esc(msg)}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.innerHTML = ""), 2800);
  }

  function notifyWhatsAppStatus(order, status) {
    if (!order?.customer?.phone) return;
    const labels = {
      confirmee: "confirmée",
      en_preparation: "en cours de préparation",
      expediee: "expédiée",
      livree: "livrée",
      annulee: "annulée"
    };
    const label = labels[status];
    if (!label) return;
    const phone = String(order.customer.phone).replace(/\D/g, "");
    const message = `Bonjour ${order.customer.name || ""}, votre commande ${order.ref} est ${label}. Merci pour votre confiance — Cajou Passion.`;
    const url = `https://wa.me/${phone.startsWith("225") ? phone : `225${phone}`}?text=${encodeURIComponent(message)}`;
    if (Store.client) {
      Store.client.from("whatsapp_notifications").insert({
        order_ref: order.ref,
        phone,
        template: `order_${status}`,
        message,
        status: "pending"
      }).then(() => {});
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  /* --------------------------------------------------------------------------
   * Auth & Bootstrap
   * ------------------------------------------------------------------------ */
  function renderAuthBanner() {
    const box = document.getElementById("supabaseStatusBanner");
    const submitBtn = document.getElementById("loginSubmitBtn");
    const form = document.getElementById("loginForm");
    if (!box) return;

    if (Store.isSupabaseConfigured) {
      box.innerHTML = "";
      if (submitBtn) submitBtn.disabled = false;
      if (form) form.style.display = "flex";
    } else {
      box.innerHTML = `
        <div class="notice-box warn">
          Connexion serveur non configurée. Utilisez <strong>Ouvrir en mode Aperçu local</strong> pour tester.
        </div>`;
      if (submitBtn) submitBtn.disabled = true;
    }
  }

  async function enterDashboard(session) {
    state.session = session;
    document.getElementById("authScreen").hidden = true;
    document.getElementById("adminShell").hidden = false;

    document.getElementById("sidebarUserEmail").textContent = session.email || "admin";
    document.getElementById("connectionBadge").textContent =
      session.mode === "supabase" ? "Supabase connecté ✓" : "Aperçu local (Démo)";

    await refreshData();
    renderView();
  }

  async function refreshData() {
    state.data = await Store.loadStoreData({ includeInactive: true });
    try {
      state.orders = await Store.listOrders();
    } catch (e) {
      console.warn("Erreur lecture commandes:", e);
      state.orders = [];
    }
    const pendingCount = state.orders.filter((o) => o.orderStatus === "nouvelle").length;
    const pill = document.getElementById("ordersCountPill");
    if (pill) {
      pill.textContent = String(pendingCount);
      pill.hidden = pendingCount === 0;
    }
    const pendingReviewsCount = (state.data?.reviews || []).filter((r) => r.isActive === false).length;
    const revPill = document.getElementById("reviewsPendingPill");
    if (revPill) {
      revPill.textContent = String(pendingReviewsCount);
      revPill.hidden = pendingReviewsCount === 0;
    }
  }

  /* --------------------------------------------------------------------------
   * Navigation & View Router
   * ------------------------------------------------------------------------ */
  const VIEW_TITLES = {
    dashboard: "Tableau de bord & Statistiques",
    products: "Produits & Formats",
    coffrets: "Coffrets & Packs Découverte",
    promotions: "Promotions & Périodes",
    coupons: "Codes promo",
    orders: "Commandes clients",
    delivery: "Livraisons (Côte d'Ivoire)",
    reviews: "Avis clients & Témoignages",
    faq: "Gestion de la FAQ",
    admins: "Administrateurs & Sécurité",
    loyalty: "Fidélité & Parrainage",
    settings: "Contenu du site & Paiements"
  };

  function setView(view) {
    state.view = view;
    if (view === "coffrets") state.productCategoryFilter = "coffrets";
    else if (view === "products" && state.productCategoryFilter === "coffrets") state.productCategoryFilter = "all";
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });
    document.getElementById("viewTitle").textContent = VIEW_TITLES[view] || "Admin";
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebarOverlay")?.classList.remove("open");
    renderView();
  }

  function renderView() {
    const content = document.getElementById("adminContent");
    if (!content || !state.data) return;

    if (state.view === "dashboard") renderDashboard(content);
    else if (state.view === "products") renderProducts(content);
    else if (state.view === "coffrets") renderProducts(content, { coffretsOnly: true });
    else if (state.view === "promotions") renderPromotions(content);
    else if (state.view === "coupons") renderCoupons(content);
    else if (state.view === "orders") renderOrders(content);
    else if (state.view === "delivery") renderDelivery(content);
    else if (state.view === "reviews") renderReviewsAdmin(content);
    else if (state.view === "faq") renderFaqAdmin(content);
    else if (state.view === "admins") renderAdmins(content);
    else if (state.view === "loyalty") renderLoyalty(content);
    else if (state.view === "settings") renderSettings(content);
  }

  /* --------------------------------------------------------------------------
   * 1. Dashboard Overview Premium + KPIs & Graphiques SVG
   * ------------------------------------------------------------------------ */
  function buildAnalytics(period = "7d") {
    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const periodDays = period === "30d" ? 30 : period === "7d" ? 7 : 14;
    const cutoffMs = period === "all" ? 0 : today.getTime() - (periodDays - 1) * 86400000;

    const periodOrders = state.orders.filter((o) => {
      if (period === "all") return true;
      const t = new Date(o.createdAt).getTime();
      return !isNaN(t) && t >= cutoffMs;
    });

    const validOrders = periodOrders.filter((o) => o.orderStatus !== "annulee");
    const cancelledOrders = periodOrders.filter((o) => o.orderStatus === "annulee");
    const revenue = validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const paidOrders = validOrders.filter((o) => o.paymentStatus === "paye");
    const paidRevenue = paidOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const pendingPayOrders = validOrders.filter((o) => o.paymentStatus !== "paye" && o.paymentStatus !== "echoue");
    const failedPayOrders = periodOrders.filter((o) => o.paymentStatus === "echoue" || o.orderStatus === "annulee");
    const avgBasket = validOrders.length ? Math.round(revenue / validOrders.length) : 0;
    const collectionRate = revenue > 0 ? Math.round((paidRevenue / revenue) * 100) : 0;
    const totalUnits = validOrders.reduce(
      (sum, o) => sum + (o.items || []).reduce((a, it) => a + (Number(it.qty) || 0), 0),
      0
    );
    const promoSavings = validOrders.reduce(
      (sum, o) => sum + (Number(o.discountTotal) || 0) + (Number(o.couponDiscount) || 0),
      0
    );

    // Série temporelle (7j, 30j ou 14 derniers jours en vue Tout)
    const days = [];
    for (let i = periodDays - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label =
        periodDays > 10
          ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" }).format(d)
          : new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" }).format(d);
      days.push({ key, label, revenue: 0, count: 0 });
    }
    validOrders.forEach((o) => {
      const dt = new Date(o.createdAt);
      if (isNaN(dt.getTime())) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const bucket = days.find((x) => x.key === key);
      if (bucket) {
        bucket.revenue += Number(o.total) || 0;
        bucket.count += 1;
      }
    });
    const maxDayRev = Math.max(1, ...days.map((d) => d.revenue));

    // Pipeline de traitement
    const pipeline = [
      { key: "nouvelle", label: "Nouvelles", count: periodOrders.filter((o) => o.orderStatus === "nouvelle").length, color: "#D9910B" },
      { key: "confirmee", label: "Confirmées", count: periodOrders.filter((o) => o.orderStatus === "confirmee").length, color: "#1B82C4" },
      { key: "en_preparation", label: "En prép.", count: periodOrders.filter((o) => o.orderStatus === "en_preparation").length, color: "#7C4DFF" },
      { key: "expediee", label: "Expédiées", count: periodOrders.filter((o) => o.orderStatus === "expediee").length, color: "#E55B0D" },
      { key: "livree", label: "Livrées", count: periodOrders.filter((o) => o.orderStatus === "livree").length, color: "#2F7A28" }
    ];

    // Top produits vendus
    const prodMap = {};
    validOrders.forEach((o) => {
      (o.items || []).forEach((it) => {
        const k = it.name || "Produit";
        if (!prodMap[k]) prodMap[k] = { name: k, qty: 0, revenue: 0 };
        prodMap[k].qty += Number(it.qty) || 0;
        prodMap[k].revenue += Number(it.lineTotal) || 0;
      });
    });
    const topProducts = Object.values(prodMap).sort((a, b) => b.qty - a.qty).slice(0, 5);
    const maxProdQty = Math.max(1, ...topProducts.map((p) => p.qty));

    // Top zones CI
    const zoneMap = {};
    validOrders.forEach((o) => {
      const label = (o.zone?.label || "Côte d'Ivoire").split("—")[0].trim();
      if (!zoneMap[label]) zoneMap[label] = { label, count: 0, revenue: 0 };
      zoneMap[label].count += 1;
      zoneMap[label].revenue += Number(o.total) || 0;
    });
    const topZones = Object.values(zoneMap).sort((a, b) => b.count - a.count).slice(0, 5);
    const maxZoneCount = Math.max(1, ...topZones.map((z) => z.count));

    return {
      periodOrders,
      validOrders,
      cancelledOrders,
      revenue,
      paidRevenue,
      paidCount: paidOrders.length,
      pendingPayCount: pendingPayOrders.length,
      failedPayCount: failedPayOrders.length,
      avgBasket,
      collectionRate,
      totalUnits,
      promoSavings,
      days,
      maxDayRev,
      pipeline,
      topProducts,
      maxProdQty,
      topZones,
      maxZoneCount
    };
  }

  function buildRevenueAreaSvg(days, maxDayRev) {
    const W = 640;
    const H = 200;
    const padL = 12;
    const padR = 12;
    const padT = 22;
    const padB = 12;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(1, days.length - 1);
    const hasAny = days.some((d) => d.revenue > 0);

    const pts = days.map((d, i) => {
      const x = padL + (i / n) * plotW;
      const y = padT + plotH - (hasAny ? (d.revenue / maxDayRev) * plotH : 0);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), d };
    });

    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`;

    const gridLines = [0, 0.33, 0.66, 1].map((t) => {
      const gy = (padT + plotH * t).toFixed(1);
      return `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="rgba(59,26,11,0.08)" stroke-dasharray="${t === 1 ? "0" : "4 5"}" />`;
    }).join("");

    const dots = pts.map((p) => {
      const showVal = days.length <= 10 && p.d.revenue > 0;
      const shortVal = p.d.revenue >= 1000 ? `${Math.round(p.d.revenue / 1000)}k` : `${p.d.revenue}`;
      return `
        <g class="svg-point">
          <title>${esc(p.d.label)} : ${fmtPrice(p.d.revenue)} (${p.d.count} cmd)</title>
          <circle cx="${p.x}" cy="${p.y}" r="${p.d.revenue > 0 ? 5.2 : 3.2}" fill="${p.d.revenue > 0 ? "#E55B0D" : "#D6C5B2"}" stroke="#FFF" stroke-width="2" />
          ${showVal ? `<text x="${p.x}" y="${Math.max(12, p.y - 10)}" text-anchor="middle" class="svg-val-label">${shortVal}</text>` : ""}
        </g>`;
    }).join("");

    const axisEvery = days.length > 16 ? 5 : days.length > 10 ? 2 : 1;
    const axisLabels = days.map((d, i) => {
      const show = i % axisEvery === 0 || i === days.length - 1;
      return `<span>${show ? esc(d.label) : ""}</span>`;
    }).join("");

    return `
      <div class="svg-chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" class="svg-area-chart" role="img" aria-label="Évolution du chiffre d'affaires">
          <defs>
            <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#E55B0D" stop-opacity="0.34" />
              <stop offset="100%" stop-color="#F2B21B" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${gridLines}
          <path d="${areaPath}" fill="url(#revAreaGrad)" />
          <path d="${linePath}" fill="none" stroke="#E55B0D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          ${dots}
        </svg>
        <div class="chart-axis">${axisLabels}</div>
      </div>`;
  }

  function buildPaymentDonutSvg(stats) {
    const total = stats.paidCount + stats.pendingPayCount + stats.failedPayCount;
    const r = 46;
    const C = 2 * Math.PI * r;
    const segments = [
      { key: "paid", label: "Payées", count: stats.paidCount, color: "#2F7A28" },
      { key: "pending", label: "En attente", count: stats.pendingPayCount, color: "#F2B21B" },
      { key: "failed", label: "Annulées / Échouées", count: stats.failedPayCount, color: "#C8281C" }
    ];

    let offset = 0;
    const arcs = total > 0
      ? segments.filter((s) => s.count > 0).map((s) => {
          const frac = s.count / total;
          const dash = (frac * C).toFixed(2);
          const gap = (C - frac * C).toFixed(2);
          const html = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${dash} ${gap}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)" stroke-linecap="butt" />`;
          offset += frac * C;
          return html;
        }).join("")
      : `<circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(59,26,11,0.1)" stroke-width="14" />`;

    const legend = segments.map((s) => {
      const pct = total > 0 ? Math.round((s.count / total) * 100) : 0;
      return `
        <div class="donut-legend-row">
          <span class="donut-dot" style="background:${s.color};"></span>
          <span class="donut-lbl">${esc(s.label)}</span>
          <strong class="tabular">${s.count} <small>(${pct}%)</small></strong>
        </div>`;
    }).join("");

    return `
      <div class="donut-card-body">
        <div class="donut-svg-wrap">
          <svg viewBox="0 0 120 120" width="142" height="142" aria-label="Répartition des paiements">
            ${arcs}
          </svg>
          <div class="donut-center">
            <strong class="tabular">${stats.collectionRate}%</strong>
            <span>Encaissé</span>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      </div>`;
  }

  function renderDashboard(el) {
    const activeProducts = state.data.products.filter((p) => p.isActive).length;
    const totalVariants = state.data.products.reduce((s, p) => s + (p.variants || []).length, 0);
    const activePromos = Store.getActivePromotions(state.data.promotions).length;
    const activeCoupons = (state.data.coupons || []).filter((c) => Store.getCouponStatus(c) === "active").length;
    const stats = buildAnalytics(state.dashPeriod);
    const recent = state.orders.slice(0, 6);
    const periodLabel = state.dashPeriod === "7d" ? "7 derniers jours" : state.dashPeriod === "30d" ? "30 derniers jours" : "Toutes les périodes";
    const todayFormatted = (() => {
      try {
        return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
      } catch {
        return "";
      }
    })();
    const newOrdersCount = state.orders.filter((o) => o.orderStatus === "nouvelle").length;
    const lowStockItems = [];
    state.data.products.forEach((p) => {
      (p.variants || []).forEach((v) => {
        const hasQty = v.stockQty !== null && v.stockQty !== undefined;
        if (!v.inStock || (hasQty && Number(v.stockQty) <= 5)) {
          lowStockItems.push({
            name: p.name,
            variant: v.label,
            qty: hasQty ? Number(v.stockQty) : 0
          });
        }
      });
    });

    el.innerHTML = `
      ${
        lowStockItems.length > 0
          ? `<div class="notice-box warn" style="margin-bottom:1.1rem;border-color:rgba(200,40,28,0.3);background:#FFF1EE;color:#7C1C13;">
               <strong>Alerte stock (${lowStockItems.length}) :</strong>
               ${lowStockItems.slice(0, 4).map((it) => `${esc(it.name)} (${esc(it.variant)} : <strong>${it.qty === 0 ? "Rupture" : it.qty + " restant"}</strong>)`).join(" • ")}
               ${lowStockItems.length > 4 ? ` • +${lowStockItems.length - 4} autre(s)` : ""}
             </div>`
          : ""
      }

      <div class="dash-hero">
        <div class="dash-hero-text">
          <div class="dash-hero-kicker">
            <span class="dash-live-dot"></span>
            ${state.session.mode === "supabase" ? "Supabase connecté en direct" : "Tableau de bord exécutif"} • ${esc(todayFormatted)}
          </div>
          <h3>Pilotage ${esc(state.data.brand.name || "Cajou Passion")}</h3>
          <p>
            ${newOrdersCount > 0
              ? `Vous avez <strong>${newOrdersCount} nouvelle(s) commande(s)</strong> à traiter. Suivez vos encaissements Mobile Money, vos ventes et vos zones de livraison.`
              : `Suivez vos revenus, vos encaissements Mobile Money, vos produits phares et vos livraisons partout en Côte d'Ivoire.`
            }
          </p>
        </div>
        <div class="dash-hero-controls">
          <div class="period-pills" role="tablist" aria-label="Période d'analyse">
            <button type="button" class="period-pill ${state.dashPeriod === "7d" ? "active" : ""}" data-period="7d">7 jours</button>
            <button type="button" class="period-pill ${state.dashPeriod === "30d" ? "active" : ""}" data-period="30d">30 jours</button>
            <button type="button" class="period-pill ${state.dashPeriod === "all" ? "active" : ""}" data-period="all">Tout</button>
          </div>
          <button type="button" class="btn btn-outline-white btn-sm" id="dashRefreshBtn">Actualiser</button>
        </div>
      </div>

      <div class="kpi-grid-premium">
        <div class="kpi-card-p accent-orange">
          <div class="kpi-top">
            <span class="kpi-label">Chiffre d'affaires</span>
            <span class="kpi-icon orange" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            </span>
          </div>
          <div class="kpi-value tabular">${fmtPrice(stats.revenue)}</div>
          <div class="kpi-sub">Panier moyen : <strong class="tabular">${fmtPrice(stats.avgBasket)}</strong></div>
        </div>

        <div class="kpi-card-p accent-blue">
          <div class="kpi-top">
            <span class="kpi-label">Encaissé Mobile Money</span>
            <span class="kpi-icon blue" aria-hidden="true" style="width:auto;padding:0 7px;gap:3px;">
              <img src="assets/images/logo-wave.png" alt="" width="16" height="16" style="border-radius:4px;object-fit:cover;" />
              <img src="assets/images/logo-orange-money.svg" alt="" width="16" height="16" style="border-radius:4px;object-fit:cover;" />
              <img src="assets/images/logo-mtn-momo.svg" alt="" width="16" height="16" style="border-radius:4px;object-fit:cover;" />
            </span>
          </div>
          <div class="kpi-value tabular">${fmtPrice(stats.paidRevenue)}</div>
          <div class="kpi-meter"><span style="width:${stats.collectionRate}%;background:linear-gradient(90deg,#1DC8FE,#0B87C7);"></span></div>
          <div class="kpi-sub">Taux d'encaissement : <strong>${stats.collectionRate}%</strong> (${stats.paidCount} payée${stats.paidCount > 1 ? "s" : ""})</div>
        </div>

        <div class="kpi-card-p accent-amber">
          <div class="kpi-top">
            <span class="kpi-label">Commandes</span>
            <span class="kpi-icon amber" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            </span>
          </div>
          <div class="kpi-value tabular">${stats.periodOrders.length}</div>
          <div class="kpi-sub"><strong>${stats.pendingPayCount}</strong> en attente • ${stats.cancelledOrders.length} annulée(s)</div>
        </div>

        <div class="kpi-card-p accent-green">
          <div class="kpi-top">
            <span class="kpi-label">Articles vendus</span>
            <span class="kpi-icon green" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
            </span>
          </div>
          <div class="kpi-value tabular">${stats.totalUnits}</div>
          <div class="kpi-sub">Pochons &amp; pots sur ${esc(periodLabel.toLowerCase())}</div>
        </div>

        <div class="kpi-card-p accent-espresso">
          <div class="kpi-top">
            <span class="kpi-label">Catalogue actif</span>
            <span class="kpi-icon espresso" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
            </span>
          </div>
          <div class="kpi-value tabular">${activeProducts}<small class="kpi-denom">/${state.data.products.length}</small></div>
          <div class="kpi-sub">${totalVariants} formats configurés</div>
        </div>

        <div class="kpi-card-p accent-red">
          <div class="kpi-top">
            <span class="kpi-label">Promos &amp; Remises</span>
            <span class="kpi-icon red" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
            </span>
          </div>
          <div class="kpi-value tabular">${activePromos + activeCoupons}</div>
          <div class="kpi-sub">${fmtPrice(stats.promoSavings)} de remises accordées</div>
        </div>
      </div>

      <div class="pipeline-bar">
        ${stats.pipeline
          .map(
            (st) => `
            <div class="pipeline-step">
              <span class="pipeline-dot" style="background:${st.color};"></span>
              <span class="pipeline-label">${esc(st.label)}</span>
              <strong class="tabular">${st.count}</strong>
            </div>`
          )
          .join("")}
      </div>

      <div class="stats-grid">
        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <div>
              <h3>Courbe des revenus</h3>
              <span class="hint">${esc(periodLabel)} • ${stats.validOrders.length} commande(s) valide(s)</span>
            </div>
            <strong class="tabular" style="font-size:1.05rem;color:var(--orange-dark);">${fmtPrice(stats.revenue)}</strong>
          </div>
          ${buildRevenueAreaSvg(stats.days, stats.maxDayRev)}
        </div>

        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <div>
              <h3>Statuts de paiement</h3>
              <span class="hint">Répartition sur ${stats.periodOrders.length} commande(s)</span>
            </div>
          </div>
          ${buildPaymentDonutSvg(stats)}
        </div>
      </div>

      <div class="stats-grid equal">
        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <h3>Top produits vendus</h3>
            <span class="hint">Par volume</span>
          </div>
          ${
            stats.topProducts.length === 0
              ? `<p class="hint" style="margin:0;">Les produits les plus commandés apparaîtront ici dès vos premières ventes.</p>`
              : `<div class="hbar-list">
                   ${stats.topProducts
                     .map((p, idx) => {
                       const share = stats.totalUnits > 0 ? Math.round((p.qty / stats.totalUnits) * 100) : 0;
                       return `
                       <div class="hbar-item">
                         <div class="hbar-head">
                           <div class="rank-name"><span class="rank-pill">#${idx + 1}</span><strong>${esc(p.name)}</strong></div>
                           <span class="tabular">${p.qty} u. • ${share}% • ${fmtPrice(p.revenue)}</span>
                         </div>
                         <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((p.qty / stats.maxProdQty) * 100)}%;"></div></div>
                       </div>`;
                     })
                     .join("")}
                 </div>`
          }
        </div>

        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <h3>Villes / Zones les plus livrées</h3>
            <span class="hint">Côte d'Ivoire</span>
          </div>
          ${
            stats.topZones.length === 0
              ? `<p class="hint" style="margin:0;">Répartition géographique des livraisons en Côte d'Ivoire.</p>`
              : `<div class="hbar-list">
                   ${stats.topZones
                     .map((z, idx) => {
                       const share = stats.validOrders.length > 0 ? Math.round((z.count / stats.validOrders.length) * 100) : 0;
                       return `
                       <div class="hbar-item">
                         <div class="hbar-head">
                           <div class="rank-name"><span class="rank-pill green">#${idx + 1}</span><strong>${esc(z.label)}</strong></div>
                           <span class="tabular">${z.count} cmd • ${share}% • ${fmtPrice(z.revenue)}</span>
                         </div>
                         <div class="hbar-track"><div class="hbar-fill green" style="width:${Math.round((z.count / stats.maxZoneCount) * 100)}%;"></div></div>
                       </div>`;
                     })
                     .join("")}
                 </div>`
          }
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Actions rapides</h3></div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" id="qaAddProduct">+ Ajouter un produit</button>
          <button type="button" class="btn btn-outline" id="qaSeeCoffrets">Gérer les coffrets</button>
          <button type="button" class="btn btn-dark" id="qaAddPromo">+ Promotion</button>
          <button type="button" class="btn btn-outline" id="qaAddCoupon">+ Code promo</button>
          <button type="button" class="btn btn-outline" id="qaEditSocial">Réseaux sociaux</button>
          <button type="button" class="btn btn-outline" id="qaEditFaq">Modifier FAQ</button>
          <button type="button" class="btn btn-outline" id="qaExportCsv">Exporter CSV</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Dernières commandes</h3>
          <button type="button" class="btn btn-outline btn-sm" id="qaSeeOrders">Voir tout (${state.orders.length})</button>
        </div>
        ${
          recent.length === 0
            ? `<p style="color:var(--ink-muted);margin:0;">Aucune commande enregistrée pour le moment. Les commandes passées sur la boutique apparaîtront ici automatiquement.</p>`
            : `<div class="table-wrap">
                 <table>
                   <thead><tr><th>Réf.</th><th>Client</th><th>Destination</th><th>Articles</th><th>Total</th><th>Paiement</th><th>Statut</th></tr></thead>
                   <tbody>
                     ${recent
                       .map((o) => {
                         const qty = (o.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);
                         return `
                         <tr>
                           <td><strong class="tabular">${esc(o.ref)}</strong><br/><small style="color:var(--ink-muted);">${esc(fmtDate(o.createdAt))}</small></td>
                           <td>${esc(o.customer?.name || "")}<br/><small style="color:var(--ink-muted);">${esc(o.customer?.phone || "")}</small></td>
                           <td>${esc((o.zone?.label || "").split("—")[0].trim())}</td>
                           <td class="tabular">${qty}</td>
                           <td><strong class="tabular">${fmtPrice(o.total)}</strong></td>
                           <td><span class="badge ${esc(o.paymentStatus || "en_attente")}">${esc(o.paymentStatus || "en_attente")}</span></td>
                           <td><span class="badge ${esc(o.orderStatus)}">${esc(o.orderStatus)}</span></td>
                         </tr>`;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    `;

    el.querySelectorAll("[data-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dashPeriod = btn.getAttribute("data-period") || "7d";
        renderDashboard(el);
      });
    });
    document.getElementById("dashRefreshBtn")?.addEventListener("click", async () => {
      await refreshData();
      toast("Tableau de bord actualisé ✓");
    });
    document.getElementById("qaAddProduct")?.addEventListener("click", () => openProductModal(null));
    document.getElementById("qaSeeCoffrets")?.addEventListener("click", () => setView("coffrets"));
    document.getElementById("qaAddPromo")?.addEventListener("click", () => openPromoModal(null));
    document.getElementById("qaAddCoupon")?.addEventListener("click", () => openCouponModal(null));
    document.getElementById("qaEditSocial")?.addEventListener("click", () => setView("settings"));
    document.getElementById("qaEditFaq")?.addEventListener("click", () => setView("faq"));
    document.getElementById("qaExportCsv")?.addEventListener("click", () => exportOrdersCsv(state.orders));
    document.getElementById("qaSeeOrders")?.addEventListener("click", () => setView("orders"));
  }

  /* --------------------------------------------------------------------------
   * 2. Produits & Formats (Full CRUD + Upload Image)
   * ------------------------------------------------------------------------ */
  function renderProducts(el, opts = {}) {
    const isCoffretsView = Boolean(opts.coffretsOnly || state.view === "coffrets");
    const q = state.productSearch.toLowerCase().trim();
    const cat = isCoffretsView ? "coffrets" : state.productCategoryFilter;

    const filtered = state.data.products.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (q && !`${p.name} ${p.shortTag} ${p.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const catLabel = (c) => {
      if (c === "pochons") return "Pochons";
      if (c === "tartinables") return "Pâte & Beurre";
      if (c === "coffrets") return "Coffrets & Packs";
      return "Autres";
    };

    const supabaseMissingCoffrets =
      state.data.source === "supabase" &&
      isCoffretsView &&
      !state.data.products.some((p) => p.category === "coffrets");

    el.innerHTML = `
      ${
        supabaseMissingCoffrets
          ? `<div class="notice-box warn" style="margin-bottom:1.1rem;">
               <strong>Coffrets non encore créés dans Supabase :</strong> ré-exécutez <code>supabase/schema.sql</code> dans <strong>Supabase → SQL Editor</strong> pour importer automatiquement la <em>Box Découverte 5 Saveurs</em> et le <em>Pack Gourmand Ultime</em> — ou cliquez sur <strong>+ Nouveau coffret</strong> ci-dessous pour en créer un directement.
             </div>`
          : ""
      }
      <div class="panel">
        <div class="panel-head">
          <h3>${isCoffretsView ? `Coffrets &amp; Packs (${filtered.length})` : `Catalogue complet (${filtered.length})`}</h3>
          <div class="toolbar">
            <input type="search" class="input" id="prodSearchInput" placeholder="${isCoffretsView ? "Rechercher un coffret..." : "Rechercher un produit..."}" value="${esc(state.productSearch)}" style="width:220px;" />
            ${
              isCoffretsView
                ? ""
                : `<select class="select" id="prodCatSelect" style="width:auto;">
                     <option value="all" ${cat === "all" ? "selected" : ""}>Toutes catégories</option>
                     <option value="pochons" ${cat === "pochons" ? "selected" : ""}>Pochons</option>
                     <option value="tartinables" ${cat === "tartinables" ? "selected" : ""}>Pâte &amp; Beurre</option>
                     <option value="coffrets" ${cat === "coffrets" ? "selected" : ""}>Coffrets &amp; Packs</option>
                     <option value="autres" ${cat === "autres" ? "selected" : ""}>Autres</option>
                   </select>`
            }
            <button type="button" class="btn btn-primary" id="newProductBtn">${isCoffretsView ? "+ Nouveau coffret" : "+ Nouveau produit"}</button>
          </div>
        </div>

        ${
          filtered.length === 0
            ? `<p style="color:var(--ink-muted);margin:0.5rem 0 0;">Aucun ${isCoffretsView ? "coffret" : "produit"} trouvé.</p>`
            : `<div class="admin-products-grid">`
        }
          ${filtered
            .map((p) => {
              const variants = (p.variants || [])
                .map((v) => {
                  const promo = Store.getBestVariantPromo(p, v, state.data.promotions);
                  const priceLabel =
                    v.price === 0
                      ? `<span style="color:var(--ink-subtle);">À définir</span>`
                      : promo.savings > 0
                        ? `<span style="text-decoration:line-through;color:var(--ink-subtle);margin-right:4px;">${fmtPrice(v.price)}</span><strong style="color:var(--red);">${fmtPrice(promo.finalPrice)}</strong>`
                        : `<strong>${fmtPrice(v.price)}</strong>`;
                  const hasQty = v.stockQty !== null && v.stockQty !== undefined;
                  const stockBadge =
                    !v.inStock || (hasQty && Number(v.stockQty) === 0)
                      ? `<span class="badge inactive">Rupture</span>`
                      : hasQty && Number(v.stockQty) <= 5
                        ? `<span class="badge warn">Stock : ${v.stockQty}</span>`
                        : hasQty
                          ? `<span class="badge ok">Stock : ${v.stockQty}</span>`
                          : "";
                  return `
                    <div class="ap-var-row">
                      <span>${esc(v.label)} ${stockBadge}</span>
                      <span class="tabular">${priceLabel}</span>
                    </div>`;
                })
                .join("");

              return `
                <article class="ap-card ${p.isActive ? "" : "is-hidden"}">
                  <div class="ap-top">
                    <img src="${esc(p.image || "assets/images/pochon-torrefie.jpg")}" alt="${esc(p.name)}" class="ap-img ${p.category === "coffrets" ? "is-coffret" : ""}" />
                    <div class="ap-info">
                      <h4 class="ap-title">${esc(p.name)}</h4>
                      <div class="ap-meta">
                        <span class="badge ${p.isActive ? "active" : "inactive"}">${p.isActive ? "Visible" : "Masqué"}</span>
                        <span>${esc(catLabel(p.category))}</span>
                        ${p.badge ? `<span>• ${esc(p.badge)}</span>` : ""}
                      </div>
                    </div>
                  </div>
                  <div class="ap-variants">${variants || '<span style="color:var(--ink-muted);font-size:0.82rem;">Aucun format</span>'}</div>
                  <div class="ap-actions">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${esc(p.id)}">Modifier</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-prod="${esc(p.id)}">Supprimer</button>
                  </div>
                </article>`;
            })
            .join("")}
        ${filtered.length === 0 ? "" : "</div>"}
      </div>
    `;

    document.getElementById("prodSearchInput")?.addEventListener("input", (e) => {
      state.productSearch = e.target.value;
      renderProducts(el, opts);
    });
    document.getElementById("prodCatSelect")?.addEventListener("change", (e) => {
      state.productCategoryFilter = e.target.value;
      renderProducts(el, opts);
    });
    document.getElementById("newProductBtn")?.addEventListener("click", () =>
      openProductModal(null, isCoffretsView ? "coffrets" : "pochons")
    );
    el.querySelectorAll("[data-edit-prod]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const prod = state.data.products.find((x) => x.id === btn.dataset.editProd);
        if (prod) openProductModal(prod);
      })
    );
    el.querySelectorAll("[data-del-prod]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const prod = state.data.products.find((x) => x.id === btn.dataset.delProd);
        if (!prod || !confirm(`Supprimer définitivement « ${prod.name} » ?`)) return;
        try {
          await Store.deleteProduct(prod.id);
          await refreshData();
          renderProducts(el);
          toast("Produit supprimé");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );
  }

  function openProductModal(product, defaultCategory = "pochons") {
    const isNew = !product;
    const isDefCoffret = defaultCategory === "coffrets";
    const p = product
      ? JSON.parse(JSON.stringify(product))
      : {
          id: "",
          category: defaultCategory,
          name: "",
          shortTag: isDefCoffret ? "Coffret complet" : "",
          badge: isDefCoffret ? "Cadeau idéal" : "",
          accentColor: isDefCoffret ? "#D97706" : "#E55B0D",
          intensity: 0,
          image: isDefCoffret ? "assets/images/coffret-5-saveurs.jpg?v=2" : "assets/images/pochon-torrefie.jpg",
          description: "",
          ingredients: "",
          isActive: true,
          sortOrder: state.data.products.length + 1,
          variants: isDefCoffret
            ? [
                { id: "", label: "Box 5 × 50g", weight: "250g total", price: 0, inStock: true, popular: false },
                { id: "", label: "Box 5 × 100g", weight: "500g total", price: 0, inStock: true, popular: true }
              ]
            : [
                { id: "", label: "Pochon 50g", weight: "50g", price: 0, inStock: true, popular: false },
                { id: "", label: "Pochon 100g", weight: "100g", price: 0, inStock: true, popular: false }
              ]
        };

    const drawModal = () => {
      openEditorModal(
        isNew ? (isDefCoffret ? "Ajouter un coffret" : "Ajouter un produit") : `Modifier — ${p.name}`,
        `
        <form id="productEditorForm">
          <div class="form-grid">
            <div class="field full">
              <label>Photo du produit</label>
              <div class="img-upload-row">
                <img src="${esc(p.image || "assets/images/pochon-torrefie.jpg")}" class="img-preview" id="peImgPreview" alt="Aperçu" />
                <div style="flex:1;display:flex;flex-direction:column;gap:0.45rem;">
                  <input type="text" class="input" id="peImage" value="${esc(p.image || "")}" placeholder="URL de l'image ou chemin assets/images/..." />
                  <input type="file" id="peImageFile" accept="image/*" style="font-size:0.8rem;" />
                  <span class="hint">${Store.isSupabaseConfigured ? "Upload direct vers Supabase Storage (bucket product-images)." : "En mode aperçu local, la photo est prévisualisée instantanément."}</span>
                </div>
              </div>
            </div>

            <div class="field">
              <label for="peName">Nom du produit *</label>
              <input class="input" id="peName" value="${esc(p.name)}" placeholder="Ex : Cajou au Miel" required />
            </div>
            <div class="field">
              <label for="peCategory">Catégorie</label>
              <select class="select" id="peCategory">
                <option value="pochons" ${p.category === "pochons" ? "selected" : ""}>Pochons</option>
                <option value="tartinables" ${p.category === "tartinables" ? "selected" : ""}>Pâte &amp; Beurre</option>
                <option value="coffrets" ${p.category === "coffrets" ? "selected" : ""}>Coffrets &amp; Packs</option>
                <option value="autres" ${p.category === "autres" ? "selected" : ""}>Autres créations</option>
              </select>
            </div>
            <div class="field">
              <label for="peShortTag">Étiquette saveur</label>
              <input class="input" id="peShortTag" value="${esc(p.shortTag)}" placeholder="Ex : Épicé, Doux, Nature..." />
            </div>
            <div class="field">
              <label for="peBadge">Badge carte (optionnel)</label>
              <input class="input" id="peBadge" value="${esc(p.badge)}" placeholder="Ex : Nouveau, Best-seller..." />
            </div>
            <div class="field">
              <label for="peColor">Couleur d'accent</label>
              <input class="input" type="color" id="peColor" value="${esc(p.accentColor || "#E55B0D")}" style="height:42px;padding:4px;" />
            </div>
            <div class="field">
              <label for="peIntensity">Intensité épicée (0 à 3)</label>
              <select class="select" id="peIntensity">
                <option value="0" ${p.intensity == 0 ? "selected" : ""}>0 — Doux / Non épicé</option>
                <option value="1" ${p.intensity == 1 ? "selected" : ""}>1 — Légèrement épicé</option>
                <option value="2" ${p.intensity == 2 ? "selected" : ""}>2 — Moyen</option>
                <option value="3" ${p.intensity == 3 ? "selected" : ""}>3 — Relevé</option>
              </select>
            </div>
            <div class="field full">
              <label for="peDesc">Description</label>
              <textarea class="textarea" id="peDesc" rows="2">${esc(p.description)}</textarea>
            </div>
            <div class="field full">
              <label for="peIng">Ingrédients</label>
              <input class="input" id="peIng" value="${esc(p.ingredients || "")}" />
            </div>
            <div class="field">
              <label class="check-inline" style="margin-top:0.2rem;">
                <input type="checkbox" id="peActive" ${p.isActive ? "checked" : ""} /> Produit visible sur la boutique publique
              </label>
            </div>
            <div class="field">
              <label for="peSort">Ordre d'affichage</label>
              <input class="input tabular" type="number" id="peSort" value="${p.sortOrder || 1}" />
            </div>
          </div>

          <hr style="border:none;border-top:1px solid var(--border);margin:1.25rem 0;" />

          <div class="panel-head" style="margin-bottom:0.65rem;">
            <h4 style="margin:0;font-size:0.96rem;">Formats, poids &amp; prix (FCFA)</h4>
            <button type="button" class="btn btn-outline btn-sm" id="addVariantRowBtn">+ Ajouter un format</button>
          </div>
          <div id="variantsEditorList">
            ${(p.variants || [])
              .map(
                (v, i) => `
                <div class="variant-editor-row" data-vi="${i}">
                  <input class="input" data-vf="label" value="${esc(v.label)}" placeholder="Ex : Pochon 100g" />
                  <input class="input" data-vf="weight" value="${esc(v.weight)}" placeholder="100g" />
                  <input class="input tabular" type="number" min="0" step="50" data-vf="price" value="${v.price}" placeholder="Prix FCFA" />
                  <input class="input tabular" type="number" min="0" step="1" data-vf="stockQty" value="${v.stockQty === null || v.stockQty === undefined ? "" : v.stockQty}" placeholder="Qté (∞)" title="Laissez vide pour stock illimité" />
                  <label class="check-inline"><input type="checkbox" data-vf="inStock" ${v.inStock ? "checked" : ""} /> Dispo</label>
                  <label class="check-inline"><input type="checkbox" data-vf="popular" ${v.popular ? "checked" : ""} /> Top</label>
                  <button type="button" class="icon-btn" data-del-var="${i}" title="Retirer">✕</button>
                </div>`
              )
              .join("")}
          </div>

          <div style="display:flex;justify-content:flex-end;gap:0.65rem;margin-top:1.25rem;">
            <button type="button" class="btn btn-outline" id="cancelProdModal">Annuler</button>
            <button type="submit" class="btn btn-primary" id="saveProdModalBtn">Enregistrer le produit</button>
          </div>
        </form>
        `
      );

      const syncDraft = () => {
        p.name = document.getElementById("peName").value.trim();
        p.category = document.getElementById("peCategory").value;
        p.shortTag = document.getElementById("peShortTag").value.trim();
        p.badge = document.getElementById("peBadge").value.trim();
        p.accentColor = document.getElementById("peColor").value;
        p.intensity = Number(document.getElementById("peIntensity").value) || 0;
        p.image = document.getElementById("peImage").value.trim();
        p.description = document.getElementById("peDesc").value.trim();
        p.ingredients = document.getElementById("peIng").value.trim();
        p.isActive = document.getElementById("peActive").checked;
        p.sortOrder = Number(document.getElementById("peSort").value) || 1;
        p.variants = [...document.querySelectorAll("#variantsEditorList .variant-editor-row")].map((row, idx) => {
          const rawStock = row.querySelector('[data-vf="stockQty"]').value.trim();
          const stockQty = rawStock === "" ? null : Math.max(0, Math.round(Number(rawStock)));
          return {
            id: p.variants[idx]?.id || "",
            label: row.querySelector('[data-vf="label"]').value.trim(),
            weight: row.querySelector('[data-vf="weight"]').value.trim(),
            price: Math.max(0, Number(row.querySelector('[data-vf="price"]').value) || 0),
            stockQty,
            inStock: stockQty === 0 ? false : row.querySelector('[data-vf="inStock"]').checked,
            popular: row.querySelector('[data-vf="popular"]').checked
          };
        });
      };

      document.getElementById("peImage")?.addEventListener("input", (e) => {
        document.getElementById("peImgPreview").src = e.target.value;
      });

      document.getElementById("peImageFile")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          toast("Chargement de l'image...");
          const url = await Store.uploadProductImage(file);
          document.getElementById("peImage").value = url;
          document.getElementById("peImgPreview").src = url;
          toast("Image prête ✓");
        } catch (err) {
          toast("Erreur upload : " + err.message);
        }
      });

      document.getElementById("addVariantRowBtn")?.addEventListener("click", () => {
        syncDraft();
        p.variants.push({ id: "", label: "Format 1kg", weight: "1kg", price: 0, inStock: true, popular: false });
        drawModal();
      });

      document.querySelectorAll("[data-del-var]").forEach((btn) =>
        btn.addEventListener("click", () => {
          syncDraft();
          const idx = Number(btn.dataset.delVar);
          p.variants.splice(idx, 1);
          drawModal();
        })
      );

      document.getElementById("cancelProdModal")?.addEventListener("click", closeEditorModal);

      document.getElementById("productEditorForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        syncDraft();
        if (!p.name) {
          toast("Le nom du produit est obligatoire");
          return;
        }
        try {
          const btn = document.getElementById("saveProdModalBtn");
          btn.disabled = true;
          btn.textContent = "Enregistrement...";
          await Store.saveProduct(p);
          await refreshData();
          closeEditorModal();
          renderView();
          toast("Produit enregistré ✓");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      });
    };

    drawModal();
  }

  /* --------------------------------------------------------------------------
   * 3. Promotions & Périodes (Full CRUD Scheduler)
   * ------------------------------------------------------------------------ */
  function describePromoScope(promo) {
    if (promo.scope === "all") return "Toute la boutique";
    if (promo.scope === "category") return `Catégorie : ${promo.targetValue}`;
    if (promo.scope === "product") {
      const prod = state.data.products.find((p) => p.id === promo.targetValue);
      return `Produit : ${prod ? prod.name : promo.targetValue}`;
    }
    if (promo.scope === "variant") {
      for (const p of state.data.products) {
        const v = (p.variants || []).find((x) => x.id === promo.targetValue);
        if (v) return `${p.name} — ${v.label}`;
      }
      return `Format : ${promo.targetValue}`;
    }
    return promo.scope;
  }

  function renderPromotions(el) {
    const promos = state.data.promotions || [];
    const statusLabels = {
      active: "Active maintenant",
      scheduled: "Programmée",
      expired: "Expirée",
      inactive: "Désactivée"
    };

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Promotions planifiées (${promos.length})</h3>
            <p class="hint" style="margin:2px 0 0;">Les prix barrés et réductions s'appliquent automatiquement sur la boutique pendant la période choisie.</p>
          </div>
          <button type="button" class="btn btn-primary" id="newPromoBtn">+ Nouvelle promotion</button>
        </div>

        ${
          promos.length === 0
            ? `<p style="color:var(--ink-muted);">Aucune promotion créée. Cliquez sur « + Nouvelle promotion » pour lancer une réduction.</p>`
            : `<div class="table-wrap">
                 <table>
                   <thead>
                     <tr>
                       <th>Promotion</th>
                       <th>Réduction</th>
                       <th>Cible</th>
                       <th>Période</th>
                       <th>Statut</th>
                       <th>Actions</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${promos
                       .map((p) => {
                         const st = Store.getPromoStatus(p);
                         const val = p.discountType === "percent" ? `-${p.discountValue}%` : `-${fmtPrice(p.discountValue)}`;
                         return `
                           <tr>
                             <td><strong>${esc(p.title)}</strong>${p.bannerText ? `<br/><small style="color:var(--ink-muted);">${esc(p.bannerText)}</small>` : ""}</td>
                             <td><strong class="tabular" style="color:var(--red);">${esc(val)}</strong></td>
                             <td>${esc(describePromoScope(p))}</td>
                             <td style="font-size:0.8rem;">Du ${fmtDate(p.startsAt)}<br/>au ${fmtDate(p.endsAt)}</td>
                             <td><span class="badge ${st}">${statusLabels[st] || st}</span></td>
                             <td>
                               <div class="toolbar">
                                 <button type="button" class="btn btn-outline btn-sm" data-edit-promo="${esc(p.id)}">Modifier</button>
                                 <button type="button" class="btn btn-danger btn-sm" data-del-promo="${esc(p.id)}">Suppr.</button>
                               </div>
                             </td>
                           </tr>`;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    `;

    document.getElementById("newPromoBtn")?.addEventListener("click", () => openPromoModal(null));
    el.querySelectorAll("[data-edit-promo]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const promo = promos.find((x) => x.id === btn.dataset.editPromo);
        if (promo) openPromoModal(promo);
      })
    );
    el.querySelectorAll("[data-del-promo]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (!confirm("Supprimer cette promotion ?")) return;
        try {
          await Store.deletePromotion(btn.dataset.delPromo);
          await refreshData();
          renderPromotions(el);
          toast("Promotion supprimée");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );
  }

  function openPromoModal(promo) {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
    const p = promo
      ? { ...promo }
      : {
          id: "",
          title: "",
          description: "",
          bannerText: "",
          scope: "all",
          targetValue: "",
          discountType: "percent",
          discountValue: 15,
          startsAt: now.toISOString(),
          endsAt: weekLater.toISOString(),
          isActive: true
        };

    const drawTargetSelect = (scope, current) => {
      if (scope === "all") return `<input class="input" value="Toute la boutique" disabled />`;
      if (scope === "category") {
        return `
          <select class="select" id="prTarget">
            <option value="pochons" ${current === "pochons" ? "selected" : ""}>Pochons (toutes saveurs)</option>
            <option value="tartinables" ${current === "tartinables" ? "selected" : ""}>Pâte &amp; Beurre d'amande</option>
            <option value="coffrets" ${current === "coffrets" ? "selected" : ""}>Coffrets &amp; Packs découverte</option>
          </select>`;
      }
      if (scope === "product") {
        return `
          <select class="select" id="prTarget">
            ${state.data.products.map((prod) => `<option value="${esc(prod.id)}" ${current === prod.id ? "selected" : ""}>${esc(prod.name)}</option>`).join("")}
          </select>`;
      }
      const opts = [];
      state.data.products.forEach((prod) => {
        (prod.variants || []).forEach((v) => {
          opts.push(`<option value="${esc(v.id)}" ${current === v.id ? "selected" : ""}>${esc(prod.name)} — ${esc(v.label)} (${fmtPrice(v.price)})</option>`);
        });
      });
      return `<select class="select" id="prTarget">${opts.join("")}</select>`;
    };

    openEditorModal(
      promo ? `Modifier — ${promo.title}` : "Nouvelle promotion par période",
      `
      <form id="promoForm">
        <div class="form-grid">
          <div class="field full">
            <label for="prTitle">Nom de la promotion *</label>
            <input class="input" id="prTitle" value="${esc(p.title)}" placeholder="Ex : Promo Fêtes de fin d'année -20%" required />
          </div>
          <div class="field full">
            <label for="prBanner">Message bannière (affiché en haut de la boutique)</label>
            <input class="input" id="prBanner" value="${esc(p.bannerText || "")}" placeholder="Ex : Profitez de -20% sur nos pochons 100g jusqu'au 31 décembre !" />
          </div>
          <div class="field">
            <label for="prScope">Appliquer à</label>
            <select class="select" id="prScope">
              <option value="all" ${p.scope === "all" ? "selected" : ""}>Toute la boutique</option>
              <option value="category" ${p.scope === "category" ? "selected" : ""}>Une catégorie</option>
              <option value="product" ${p.scope === "product" ? "selected" : ""}>Un produit précis</option>
              <option value="variant" ${p.scope === "variant" ? "selected" : ""}>Un format précis (ex : 50g)</option>
            </select>
          </div>
          <div class="field">
            <label>Cible</label>
            <div id="prTargetWrap">${drawTargetSelect(p.scope, p.targetValue)}</div>
          </div>
          <div class="field">
            <label for="prType">Type de réduction</label>
            <select class="select" id="prType">
              <option value="percent" ${p.discountType === "percent" ? "selected" : ""}>Pourcentage (%)</option>
              <option value="fixed" ${p.discountType === "fixed" ? "selected" : ""}>Montant fixe (FCFA)</option>
            </select>
          </div>
          <div class="field">
            <label for="prValue">Valeur de réduction *</label>
            <input class="input tabular" type="number" min="1" id="prValue" value="${p.discountValue}" required />
          </div>
          <div class="field">
            <label for="prStart">Date &amp; heure de début *</label>
            <input class="input" type="datetime-local" id="prStart" value="${toDatetimeLocal(p.startsAt)}" required />
          </div>
          <div class="field">
            <label for="prEnd">Date &amp; heure de fin *</label>
            <input class="input" type="datetime-local" id="prEnd" value="${toDatetimeLocal(p.endsAt)}" required />
          </div>
          <div class="field full">
            <label class="check-inline">
              <input type="checkbox" id="prActive" ${p.isActive ? "checked" : ""} /> Promotion activée (appliquée automatiquement entre les dates)
            </label>
          </div>
        </div>

        <div class="notice-box ok" id="promoPreviewBox" style="margin-top:1rem;"></div>

        <div style="display:flex;justify-content:flex-end;gap:0.65rem;margin-top:1.1rem;">
          <button type="button" class="btn btn-outline" id="cancelPromoModal">Annuler</button>
          <button type="submit" class="btn btn-primary">Enregistrer la promotion</button>
        </div>
      </form>
      `
    );

    const updatePreview = () => {
      const t = document.getElementById("prType").value;
      const v = Number(document.getElementById("prValue").value) || 0;
      const sample = 6500;
      const calc = Store.computeDiscountedPrice(sample, { discountType: t, discountValue: v });
      document.getElementById("promoPreviewBox").innerHTML =
        `Aperçu sur un article à <strong>${fmtPrice(sample)}</strong> : <span style="text-decoration:line-through;opacity:0.7;">${fmtPrice(sample)}</span> → <strong>${fmtPrice(calc.finalPrice)}</strong> (${esc(calc.label)})`;
    };

    document.getElementById("prScope")?.addEventListener("change", (e) => {
      document.getElementById("prTargetWrap").innerHTML = drawTargetSelect(e.target.value, "");
    });
    document.getElementById("prType")?.addEventListener("change", updatePreview);
    document.getElementById("prValue")?.addEventListener("input", updatePreview);
    updatePreview();

    document.getElementById("cancelPromoModal")?.addEventListener("click", closeEditorModal);

    document.getElementById("promoForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const start = new Date(document.getElementById("prStart").value);
      const end = new Date(document.getElementById("prEnd").value);
      if (isNaN(start) || isNaN(end) || end <= start) {
        toast("La date de fin doit être postérieure à la date de début");
        return;
      }
      const scope = document.getElementById("prScope").value;
      try {
        await Store.savePromotion({
          id: p.id || undefined,
          title: document.getElementById("prTitle").value.trim(),
          bannerText: document.getElementById("prBanner").value.trim(),
          scope,
          targetValue: scope === "all" ? null : document.getElementById("prTarget")?.value || null,
          discountType: document.getElementById("prType").value,
          discountValue: Number(document.getElementById("prValue").value) || 0,
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          isActive: document.getElementById("prActive").checked
        });
        await refreshData();
        closeEditorModal();
        renderPromotions(document.getElementById("adminContent"));
        toast("Promotion enregistrée ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 3b. Codes Promo (Coupons saisis au checkout)
   * ------------------------------------------------------------------------ */
  function renderCoupons(el) {
    const coupons = state.data.coupons || [];
    const statusLabels = {
      active: "Actif",
      scheduled: "Programmé",
      expired: "Expiré",
      exhausted: "Épuisé",
      inactive: "Désactivé"
    };

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Codes promo (${coupons.length})</h3>
            <p class="hint" style="margin:2px 0 0;">Vos clients peuvent saisir un code promo au moment de valider leur commande.</p>
          </div>
          <button type="button" class="btn btn-primary" id="newCouponBtn">+ Nouveau code promo</button>
        </div>

        ${
          coupons.length === 0
            ? `<p style="color:var(--ink-muted);">Aucun code promo créé pour le moment.</p>`
            : `<div class="table-wrap">
                 <table>
                   <thead>
                     <tr>
                       <th>Code</th>
                       <th>Réduction</th>
                       <th>Min. achat</th>
                       <th>Utilisations</th>
                       <th>Période</th>
                       <th>Statut</th>
                       <th>Actions</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${coupons
                       .map((c) => {
                         const st = Store.getCouponStatus(c);
                         const val = c.discountType === "percent" ? `-${c.discountValue}%` : `-${fmtPrice(c.discountValue)}`;
                         const usage = c.maxUses ? `${c.usesCount || 0} / ${c.maxUses}` : `${c.usesCount || 0} (illimité)`;
                         return `
                           <tr>
                             <td><span class="code-pill">${esc(c.code)}</span>${c.description ? `<br/><small style="color:var(--ink-muted);">${esc(c.description)}</small>` : ""}</td>
                             <td><strong class="tabular" style="color:var(--green);">${esc(val)}</strong></td>
                             <td class="tabular">${c.minOrderAmount > 0 ? fmtPrice(c.minOrderAmount) : "Aucun"}</td>
                             <td class="tabular">${esc(usage)}</td>
                             <td style="font-size:0.78rem;">Du ${fmtDate(c.startsAt)}<br/>au ${fmtDate(c.endsAt)}</td>
                             <td><span class="badge ${st}">${statusLabels[st] || st}</span></td>
                             <td>
                               <div class="toolbar">
                                 <button type="button" class="btn btn-outline btn-sm" data-edit-cpn="${esc(c.id)}">Modifier</button>
                                 <button type="button" class="btn btn-danger btn-sm" data-del-cpn="${esc(c.id)}">Suppr.</button>
                               </div>
                             </td>
                           </tr>`;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    `;

    document.getElementById("newCouponBtn")?.addEventListener("click", () => openCouponModal(null));
    el.querySelectorAll("[data-edit-cpn]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const c = coupons.find((x) => x.id === btn.dataset.editCpn);
        if (c) openCouponModal(c);
      })
    );
    el.querySelectorAll("[data-del-cpn]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (!confirm("Supprimer ce code promo ?")) return;
        try {
          await Store.deleteCoupon(btn.dataset.delCpn);
          await refreshData();
          renderCoupons(el);
          toast("Code promo supprimé");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );
  }

  function openCouponModal(coupon) {
    const now = new Date();
    const monthLater = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
    const c = coupon
      ? { ...coupon }
      : {
          id: "",
          code: "",
          description: "",
          discountType: "percent",
          discountValue: 10,
          minOrderAmount: 0,
          maxUses: "",
          usesCount: 0,
          startsAt: now.toISOString(),
          endsAt: monthLater.toISOString(),
          isActive: true
        };

    openEditorModal(
      coupon ? `Modifier — ${coupon.code}` : "Nouveau code promo",
      `
      <form id="couponForm">
        <div class="form-grid">
          <div class="field">
            <label for="cpCode">Code promo *</label>
            <input class="input" id="cpCode" value="${esc(c.code)}" placeholder="EX : CAJOU10" style="text-transform:uppercase;font-weight:800;" required />
          </div>
          <div class="field">
            <label for="cpType">Type de réduction</label>
            <select class="select" id="cpType">
              <option value="percent" ${c.discountType === "percent" ? "selected" : ""}>Pourcentage (%)</option>
              <option value="fixed" ${c.discountType === "fixed" ? "selected" : ""}>Montant fixe (FCFA)</option>
            </select>
          </div>
          <div class="field">
            <label for="cpValue">Valeur *</label>
            <input class="input tabular" type="number" min="1" id="cpValue" value="${c.discountValue}" required />
          </div>
          <div class="field">
            <label for="cpMin">Montant minimum (FCFA)</label>
            <input class="input tabular" type="number" min="0" step="100" id="cpMin" value="${c.minOrderAmount || 0}" />
          </div>
          <div class="field">
            <label for="cpMaxUses">Limite d'utilisations (vide = illimité)</label>
            <input class="input tabular" type="number" min="1" id="cpMaxUses" value="${c.maxUses ?? ""}" placeholder="Illimité" />
          </div>
          <div class="field">
            <label for="cpDesc">Description interne</label>
            <input class="input" id="cpDesc" value="${esc(c.description || "")}" placeholder="Ex : Offre Instagram" />
          </div>
          <div class="field">
            <label for="cpStart">Date de début *</label>
            <input class="input" type="datetime-local" id="cpStart" value="${toDatetimeLocal(c.startsAt)}" required />
          </div>
          <div class="field">
            <label for="cpEnd">Date de fin *</label>
            <input class="input" type="datetime-local" id="cpEnd" value="${toDatetimeLocal(c.endsAt)}" required />
          </div>
          <div class="field full">
            <label class="check-inline">
              <input type="checkbox" id="cpActive" ${c.isActive ? "checked" : ""} /> Code promo actif
            </label>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:0.65rem;margin-top:1.1rem;">
          <button type="button" class="btn btn-outline" id="cancelCouponModal">Annuler</button>
          <button type="submit" class="btn btn-primary">Enregistrer le code</button>
        </div>
      </form>
      `
    );

    document.getElementById("cancelCouponModal")?.addEventListener("click", closeEditorModal);
    document.getElementById("couponForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const start = new Date(document.getElementById("cpStart").value);
      const end = new Date(document.getElementById("cpEnd").value);
      if (isNaN(start) || isNaN(end) || end <= start) {
        toast("La date de fin doit être postérieure à la date de début");
        return;
      }
      try {
        await Store.saveCoupon({
          id: c.id || undefined,
          code: document.getElementById("cpCode").value.trim(),
          description: document.getElementById("cpDesc").value.trim(),
          discountType: document.getElementById("cpType").value,
          discountValue: Number(document.getElementById("cpValue").value) || 0,
          minOrderAmount: Number(document.getElementById("cpMin").value) || 0,
          maxUses: document.getElementById("cpMaxUses").value.trim() || null,
          usesCount: c.usesCount || 0,
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          isActive: document.getElementById("cpActive").checked
        });
        await refreshData();
        closeEditorModal();
        renderView();
        toast("Code promo enregistré ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 4. Commandes Clients + Export CSV Excel
   * ------------------------------------------------------------------------ */
  function exportOrdersCsv(orders) {
    if (!orders || orders.length === 0) {
      toast("Aucune commande à exporter.");
      return;
    }
    const csvEsc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Reference",
      "Date",
      "Client",
      "Telephone",
      "Zone",
      "Adresse",
      "Articles",
      "Sous-total",
      "Remise Promo",
      "Code Promo",
      "Remise Code",
      "Livraison",
      "Total FCFA",
      "Mode paiement",
      "Ref transaction",
      "Paiement",
      "Statut"
    ];
    const lines = [headers.map(csvEsc).join(";")];
    orders.forEach((o) => {
      const itemsText = (o.items || []).map((i) => `${i.qty}x ${i.name} (${i.variant})`).join(" | ");
      lines.push(
        [
          o.ref,
          fmtDate(o.createdAt),
          o.customer?.name || "",
          o.customer?.phone || "",
          o.zone?.label || "",
          o.customer?.address || "",
          itemsText,
          o.subtotal || 0,
          o.discountTotal || 0,
          o.couponCode || "",
          o.couponDiscount || 0,
          o.deliveryFee || 0,
          o.total || 0,
          getPayMeta(o.paymentMethod).label,
          o.waveTxRef || "",
          o.paymentStatus || "",
          o.orderStatus || ""
        ]
          .map(csvEsc)
          .join(";")
      );
    });
    const bom = "\uFEFF";
    const blob = new Blob([bom + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = URL.createObjectURL(blob);
    a.download = `commandes-cajou-passion-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`${orders.length} commande(s) exportée(s) en CSV ✓`);
  }

  function sanitizeCiPhoneForWa(raw = "") {
    let digits = String(raw || "").replace(/[^\d]/g, "");
    if (!digits) return "";
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.length === 10 && digits.startsWith("0")) digits = `225${digits}`;
    return digits;
  }

  const ADMIN_PAY_META = {
    wave: { label: "Wave Business", shortLabel: "Wave", txLabel: "Réf. Wave", logo: "assets/images/logo-wave.png" },
    orange: { label: "Orange Money", shortLabel: "Orange", txLabel: "Réf. Orange Money", logo: "assets/images/logo-orange-money.svg" },
    mtn: { label: "MTN MoMo", shortLabel: "MTN MoMo", txLabel: "Réf. MTN MoMo", logo: "assets/images/logo-mtn-momo.svg" }
  };
  const getPayMeta = (id) => ADMIN_PAY_META[id] || ADMIN_PAY_META.wave;

  function buildOrderStatusWaUrl(order) {
    const phone = sanitizeCiPhoneForWa(order?.customer?.phone || "");
    if (!phone) return "";
    const brandName = state.data?.brand?.name || "Cajou Passion";
    const firstName = String(order?.customer?.name || "").trim().split(/\s+/)[0] || "";
    const greeting = firstName ? `Bonjour ${firstName} !` : "Bonjour !";
    const statusMap = {
      nouvelle: `Nous avons bien reçu votre commande *${order.ref}* (${fmtPrice(order.total)}). Merci de votre confiance chez *${brandName}* !`,
      confirmee: `Votre commande *${order.ref}* (${fmtPrice(order.total)}) est *confirmée* ✓ Nous lançons sa préparation dès maintenant.`,
      en_preparation: `Votre commande *${order.ref}* est actuellement *en cours de préparation* avec des pochons bien frais !`,
      expediee: `Bonne nouvelle ! Votre commande *${order.ref}* a été *expédiée* vers *${order.zone?.label || "votre destination"}*. Vous serez contacté(e) pour la remise.`,
      livree: `Votre commande *${order.ref}* a bien été *livrée* ! Merci pour votre confiance et bonne dégustation avec *${brandName}* ! N'hésitez pas à nous laisser un avis.`,
      annulee: `Votre commande *${order.ref}* a été *annulée*. N'hésitez pas à nous répondre ici si vous souhaitez la reprogrammer.`
    };
    const bodyText = statusMap[order.orderStatus] || statusMap.nouvelle;
    const payMeta = getPayMeta(order.paymentMethod);
    const payNote =
      order.paymentStatus === "paye"
        ? `\nStatut paiement : ${payMeta.shortLabel} confirmé ✓`
        : order.paymentStatus === "en_attente"
          ? `\nStatut paiement : En attente de règlement ${payMeta.shortLabel}`
          : "";
    return `https://wa.me/${phone}?text=${encodeURIComponent(`${greeting}\n\n${bodyText}${payNote}\n\n— L'équipe ${brandName}`)}`;
  }

  function buildAdminReceiptHtml(order) {
    const brand = state.data?.brand || {};
    const payMeta = getPayMeta(order.paymentMethod);
    const payCfg = (state.data?.[order.paymentMethod] || state.data?.wave || {});
    const totalQty = (order.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const hasTxRef = Boolean(order.waveTxRef && order.waveTxRef.trim());
    const isPaid = order.paymentStatus === "paye";
    const statusText = isPaid
      ? `Paiement ${payMeta.shortLabel} confirmé ✓`
      : hasTxRef
        ? `${payMeta.txLabel} transmise`
        : `En attente ${payMeta.shortLabel}`;
    const displayPayPhone = payCfg.phoneNumber || brand.displayPhone || "";
    const contactParts = [brand.displayPhone, brand.email, brand.location].filter(Boolean);

    return `
      <article class="receipt-luxury" aria-label="Reçu de commande ${esc(order.ref)}">
        <div class="receipt-accent-bar" aria-hidden="true"></div>
        <header class="receipt-brand-header">
          <div class="receipt-brand-main">
            <img src="assets/images/logo-cajou-passion.jpg" alt="Logo ${esc(brand.name || "Cajou Passion")}" class="receipt-logo-primary" />
            <div>
              <h3 class="receipt-brand-title">${esc(brand.name || "Cajou Passion")}</h3>
              <p class="receipt-brand-slogan">${esc(brand.slogan || "Le cajou autrement !")}</p>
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
            <strong class="receipt-meta-ref tabular">${esc(order.ref)}</strong>
          </div>
          <div>
            <span class="receipt-meta-label">Date &amp; heure</span>
            <span class="receipt-meta-date">${esc(fmtDate(order.createdAt))}</span>
          </div>
          <div class="receipt-status-wrap">
            <span class="receipt-status-pill ${isPaid || hasTxRef ? "is-sent" : ""}">${esc(statusText)}</span>
          </div>
        </div>

        <div class="receipt-info-grid">
          <div class="receipt-info-block">
            <span class="receipt-section-title">Client</span>
            <strong class="receipt-info-name">${esc(order.customer?.name || "")}</strong>
            <span class="receipt-info-line tabular">${esc(order.customer?.phone || "")}</span>
          </div>
          <div class="receipt-info-block">
            <span class="receipt-section-title">Livraison</span>
            <strong class="receipt-info-zone">${esc(order.zone?.label || "Côte d'Ivoire")}</strong>
            <span class="receipt-info-line">${esc(order.customer?.address || "")}</span>
            ${order.customer?.note ? `<span class="receipt-info-note">Note : ${esc(order.customer.note)}</span>` : ""}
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
              ${(order.items || [])
                .map((it) => {
                  const hasItemPromo = it.originalPrice && Number(it.originalPrice) > Number(it.price);
                  return `
                    <tr>
                      <td>
                        <div class="receipt-item-name">${esc(it.name)}</div>
                        <div class="receipt-item-sub">
                          <span>${esc(it.variant || it.weight || "")}</span>
                          ${it.promoLabel ? `<span class="receipt-item-promo">${esc(it.promoLabel)}</span>` : ""}
                        </div>
                      </td>
                      <td class="num tabular">${it.qty}</td>
                      <td class="num tabular">
                        ${hasItemPromo ? `<span class="receipt-price-old">${fmtPrice(it.originalPrice)}</span>` : ""}
                        <span>${fmtPrice(it.price)}</span>
                      </td>
                      <td class="num tabular receipt-item-total">${fmtPrice(it.lineTotal)}</td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>

        <div class="receipt-bottom-grid">
          <div class="receipt-payment-box">
            <div class="receipt-payment-head">
              <img src="${payMeta.logo}" alt="Logo ${esc(payMeta.label)}" class="receipt-wave-icon" />
              <div>
                <span class="receipt-meta-label">Mode de paiement</span>
                <strong>${esc(payMeta.label)}</strong>
              </div>
            </div>
            <div class="receipt-payment-detail">
              <div><span>Bénéficiaire :</span> <strong>${esc(payCfg.merchantName || brand.name || "Cajou Passion")}</strong></div>
              ${displayPayPhone ? `<div><span>Numéro :</span> <strong class="tabular">${esc(displayPayPhone)}</strong></div>` : ""}
              ${hasTxRef ? `<div><span>${esc(payMeta.txLabel)} :</span> <strong class="tabular">${esc(order.waveTxRef)}</strong></div>` : ""}
              <div><span>Articles :</span> <strong class="tabular">${totalQty} article${totalQty > 1 ? "s" : ""}</strong></div>
            </div>
          </div>

          <div class="receipt-totals-box">
            <div class="receipt-total-row">
              <span>Sous-total produits</span>
              <strong class="tabular">${fmtPrice(order.subtotal)}</strong>
            </div>
            ${order.discountTotal > 0 ? `<div class="receipt-total-row is-promo"><span>Remise promotionnelle</span><strong class="tabular">-${fmtPrice(order.discountTotal)}</strong></div>` : ""}
            ${order.couponCode && order.couponDiscount > 0 ? `<div class="receipt-total-row is-coupon"><span>Code promo (${esc(order.couponCode)})</span><strong class="tabular">-${fmtPrice(order.couponDiscount)}</strong></div>` : ""}
            <div class="receipt-total-row">
              <span>Frais de livraison</span>
              <strong class="tabular">${Number(order.deliveryFee) === 0 ? "Gratuit" : fmtPrice(order.deliveryFee)}</strong>
            </div>
            <div class="receipt-grand-total">
              <span>Total net à payer</span>
              <strong class="tabular">${fmtPrice(order.total)}</strong>
            </div>
          </div>
        </div>

        <footer class="receipt-footer">
          <p class="receipt-thanks">Merci pour votre confiance et bonne dégustation !</p>
          <p class="receipt-origin-sign">Produits authentiques issus de <strong>La Maison du Cajou</strong> — <em>L'Art des Saveurs Africaines</em></p>
          ${contactParts.length ? `<p class="receipt-contact">${contactParts.map((c) => esc(c)).join(" • ")}</p>` : ""}
        </footer>
      </article>
    `;
  }

  function printAdminReceipt(order) {
    const area = document.getElementById("adminReceiptPrintArea");
    if (!area || !order) return;
    area.innerHTML = buildAdminReceiptHtml(order);
    window.print();
  }

  function renderOrders(el) {
    const f = state.orderStatusFilter;
    const rows = state.orders.filter((o) => f === "all" || o.orderStatus === f);

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <h3>Commandes (${rows.length})</h3>
          <div class="toolbar">
            <select class="select" id="orderFilterSel" style="width:auto;">
              <option value="all" ${f === "all" ? "selected" : ""}>Tous les statuts</option>
              <option value="nouvelle" ${f === "nouvelle" ? "selected" : ""}>Nouvelle</option>
              <option value="confirmee" ${f === "confirmee" ? "selected" : ""}>Confirmée</option>
              <option value="en_preparation" ${f === "en_preparation" ? "selected" : ""}>En préparation</option>
              <option value="expediee" ${f === "expediee" ? "selected" : ""}>Expédiée</option>
              <option value="livree" ${f === "livree" ? "selected" : ""}>Livrée</option>
              <option value="annulee" ${f === "annulee" ? "selected" : ""}>Annulée</option>
            </select>
            <button type="button" class="btn btn-dark btn-sm" id="exportCsvBtn">Exporter CSV (Excel)</button>
          </div>
        </div>

        ${
          rows.length === 0
            ? `<p style="color:var(--ink-muted);">Aucune commande dans ce filtre.</p>`
            : `<div class="table-wrap">
                 <table>
                   <thead><tr><th>Réf.</th><th>Date</th><th>Client</th><th>Total</th><th>Paiement</th><th>Statut</th><th>Détail</th></tr></thead>
                   <tbody>
                     ${rows
                       .map(
                         (o) => {
                         const pm = getPayMeta(o.paymentMethod);
                         return `
                         <tr>
                           <td><strong class="tabular">${esc(o.ref)}</strong></td>
                           <td style="font-size:0.78rem;">${fmtDate(o.createdAt)}</td>
                           <td>${esc(o.customer?.name || "")}<br/><small style="color:var(--ink-muted);">${esc(o.customer?.phone || "")}</small></td>
                           <td><strong class="tabular">${fmtPrice(o.total)}</strong>${o.discountTotal > 0 ? `<br/><small style="color:var(--red);">Promo -${fmtPrice(o.discountTotal)}</small>` : ""}</td>
                           <td>
                             <div style="display:flex;align-items:center;gap:0.35rem;margin-bottom:0.25rem;font-size:0.74rem;font-weight:700;color:var(--ink-muted);">
                               <img src="${pm.logo}" alt="" width="16" height="16" style="border-radius:4px;" />
                               <span>${esc(pm.shortLabel)}</span>
                             </div>
                             <select class="select" data-pay-sel="${esc(o.id || o.ref)}" style="padding:0.35rem 0.5rem;font-size:0.78rem;">
                               <option value="en_attente" ${o.paymentStatus === "en_attente" ? "selected" : ""}>En attente</option>
                               <option value="paye" ${o.paymentStatus === "paye" ? "selected" : ""}>Payé</option>
                               <option value="echoue" ${o.paymentStatus === "echoue" ? "selected" : ""}>Échoué</option>
                             </select>
                           </td>
                           <td>
                             <select class="select" data-ord-sel="${esc(o.id || o.ref)}" style="padding:0.35rem 0.5rem;font-size:0.78rem;">
                               <option value="nouvelle" ${o.orderStatus === "nouvelle" ? "selected" : ""}>Nouvelle</option>
                               <option value="confirmee" ${o.orderStatus === "confirmee" ? "selected" : ""}>Confirmée</option>
                               <option value="en_preparation" ${o.orderStatus === "en_preparation" ? "selected" : ""}>En préparation</option>
                               <option value="expediee" ${o.orderStatus === "expediee" ? "selected" : ""}>Expédiée</option>
                               <option value="livree" ${o.orderStatus === "livree" ? "selected" : ""}>Livrée</option>
                               <option value="annulee" ${o.orderStatus === "annulee" ? "selected" : ""}>Annulée</option>
                             </select>
                           </td>
                           <td>
                             <div class="ord-actions">
                               <button type="button" class="btn btn-outline btn-sm" data-view-ord="${esc(o.ref)}">Voir</button>
                               ${
                                 buildOrderStatusWaUrl(o)
                                   ? `<a href="${buildOrderStatusWaUrl(o)}" target="_blank" rel="noopener" class="btn btn-wa btn-sm" title="Notifier le client sur WhatsApp selon le statut actuel">WA</a>`
                                   : ""
                               }
                             </div>
                           </td>
                         </tr>`;
                         }
                       )
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    `;

    document.getElementById("orderFilterSel")?.addEventListener("change", (e) => {
      state.orderStatusFilter = e.target.value;
      renderOrders(el);
    });
    document.getElementById("exportCsvBtn")?.addEventListener("click", () => exportOrdersCsv(rows));

    el.querySelectorAll("[data-pay-sel]").forEach((sel) =>
      sel.addEventListener("change", async () => {
        try {
          await Store.updateOrderStatus(sel.dataset.paySel, { paymentStatus: sel.value });
          if (sel.value === "paye") {
            const ord = state.orders.find((o) => (o.id || o.ref) === sel.dataset.paySel || o.ref === sel.dataset.paySel);
            if (ord && !ord.stockDecremented) {
              await Store.decrementOrderStock(ord);
            }
          }
          await refreshData();
          toast(sel.value === "paye" ? "Paiement confirmé & stock vérifié ✓" : "Paiement mis à jour");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );

    el.querySelectorAll("[data-ord-sel]").forEach((sel) =>
      sel.addEventListener("change", async () => {
        try {
          const nextStatus = sel.value;
          const ord = state.orders.find((o) => (o.id || o.ref) === sel.dataset.ordSel || o.ref === sel.dataset.ordSel);
          await Store.updateOrderStatus(sel.dataset.ordSel, { orderStatus: nextStatus });
          let stockMsg = "";
          if (nextStatus === "annulee" && ord && ord.stockDecremented) {
            const restored = await Store.restoreOrderStock(ord);
            if (restored) stockMsg = " & stock restitué";
          }
          await refreshData();
          renderOrders(el);
          if (ord) notifyWhatsAppStatus(ord, nextStatus);
          toast(`Statut mis à jour${stockMsg} — message WhatsApp prêt ✓`);
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );

    el.querySelectorAll("[data-view-ord]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const o = state.orders.find((x) => x.ref === btn.dataset.viewOrd);
        if (!o) return;
        const waStatusUrl = buildOrderStatusWaUrl(o);
        openEditorModal(
          `Commande ${o.ref}`,
          `
          <div style="display:flex;flex-direction:column;gap:0.55rem;font-size:0.9rem;">
            <div><strong>Client :</strong> ${esc(o.customer?.name)} (${esc(o.customer?.phone)})</div>
            <div><strong>Zone :</strong> ${esc(o.zone?.label)}</div>
            <div><strong>Adresse :</strong> ${esc(o.customer?.address)}</div>
            ${o.customer?.note ? `<div><strong>Note :</strong> ${esc(o.customer.note)}</div>` : ""}
            <div><strong>Moyen de paiement :</strong> ${esc(getPayMeta(o.paymentMethod).label)}</div>
            ${o.waveTxRef ? `<div><strong>${esc(getPayMeta(o.paymentMethod).txLabel)} :</strong> ${esc(o.waveTxRef)}</div>` : ""}
            <hr style="border:none;border-top:1px solid var(--border);margin:0.5rem 0;" />
            ${(o.items || [])
              .map(
                (i) =>
                  `<div style="display:flex;justify-content:space-between;"><span>${i.qty}× ${esc(i.name)} (${esc(i.variant)})</span><strong class="tabular">${fmtPrice(i.lineTotal)}</strong></div>`
              )
              .join("")}
            <hr style="border:none;border-top:1px dashed var(--border-strong);margin:0.5rem 0;" />
            ${o.discountTotal > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--red);"><span>Remise promo</span><strong>-${fmtPrice(o.discountTotal)}</strong></div>` : ""}
            ${o.couponCode && o.couponDiscount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--green);"><span>Code promo (${esc(o.couponCode)})</span><strong>-${fmtPrice(o.couponDiscount)}</strong></div>` : ""}
            <div style="display:flex;justify-content:space-between;"><span>Livraison</span><strong>${Number(o.deliveryFee) === 0 ? "Gratuit" : fmtPrice(o.deliveryFee)}</strong></div>
            <div style="display:flex;justify-content:space-between;font-size:1.1rem;"><strong>Total</strong><strong class="tabular">${fmtPrice(o.total)}</strong></div>
            <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-top:0.85rem;padding-top:0.85rem;border-top:1px solid var(--border);">
              <button type="button" class="btn btn-dark btn-sm" id="modalPrintReceiptBtn" style="flex:1;">Imprimer le reçu (double logo)</button>
              ${
                waStatusUrl
                  ? `<a href="${waStatusUrl}" target="_blank" rel="noopener" class="btn btn-wa btn-sm" style="flex:1;">Notifier sur WhatsApp</a>`
                  : ""
              }
            </div>
          </div>`
        );
        document.getElementById("modalPrintReceiptBtn")?.addEventListener("click", () => printAdminReceipt(o));
      })
    );
  }

  /* --------------------------------------------------------------------------
   * 5. Zones de Livraison (Partout en Côte d'Ivoire)
   * ------------------------------------------------------------------------ */
  function renderDelivery(el) {
    const zones = state.data.deliveryZones || [];
    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Livraisons partout en Côte d'Ivoire (${zones.length} zones)</h3>
            <p class="hint" style="margin:2px 0 0;">Modifiez librement les tarifs, délais ou ajoutez des villes supplémentaires.</p>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-outline btn-sm" id="addZoneBtn">+ Ajouter une ville / zone</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveZonesBtn">Enregistrer tout</button>
          </div>
        </div>

        <div id="zonesList">
          ${zones
            .map(
              (z, i) => `
              <div class="zone-row" data-zi="${i}">
                <input class="input" data-zf="label" value="${esc(z.label)}" placeholder="Ville / Commune / Région" />
                <input class="input tabular" type="number" min="0" step="100" data-zf="fee" value="${z.fee}" placeholder="Tarif FCFA" />
                <input class="input" data-zf="delay" value="${esc(z.delay || "")}" placeholder="Ex : 48h" />
                <label class="check-inline"><input type="checkbox" data-zf="isActive" ${z.isActive !== false ? "checked" : ""} /> Active</label>
                <button type="button" class="icon-btn" data-del-z="${i}" title="Supprimer">✕</button>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    const collectZones = () =>
      [...document.querySelectorAll("#zonesList .zone-row")].map((row, idx) => ({
        id: zones[idx]?.id || "",
        label: row.querySelector('[data-zf="label"]').value.trim(),
        fee: Math.max(0, Number(row.querySelector('[data-zf="fee"]').value) || 0),
        delay: row.querySelector('[data-zf="delay"]').value.trim(),
        isActive: row.querySelector('[data-zf="isActive"]').checked
      }));

    document.getElementById("addZoneBtn")?.addEventListener("click", () => {
      state.data.deliveryZones = [...collectZones(), { id: `zone-${Date.now()}`, label: "", fee: 3000, delay: "48h", isActive: true }];
      renderDelivery(el);
    });

    el.querySelectorAll("[data-del-z]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectZones();
        list.splice(Number(btn.dataset.delZ), 1);
        state.data.deliveryZones = list;
        renderDelivery(el);
      })
    );

    document.getElementById("saveZonesBtn")?.addEventListener("click", async () => {
      try {
        await Store.saveDeliveryZones(collectZones());
        await refreshData();
        renderDelivery(el);
        toast("Zones de livraison enregistrées ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 5b. Gestion de la FAQ
   * ------------------------------------------------------------------------ */
  function renderFaqAdmin(el) {
    const items = (state.data.faq || []).map((f, i) => ({
      id: f.id || `faq-${i + 1}`,
      q: f.q || "",
      a: f.a || "",
      isActive: f.isActive !== false
    }));

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Questions fréquentes (${items.length})</h3>
            <p class="hint" style="margin:2px 0 0;">Ajoutez, réordonnez ou masquez les questions affichées sur la boutique publique.</p>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-outline btn-sm" id="addFaqBtn">+ Ajouter une question</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveFaqBtn">Enregistrer la FAQ</button>
          </div>
        </div>

        <div id="faqEditorList">
          ${items
            .map(
              (f, i) => `
              <div class="faq-editor-card" data-fi="${i}">
                <div class="faq-editor-top">
                  <strong style="font-size:0.82rem;color:var(--ink-muted);">Question #${i + 1}</strong>
                  <div class="faq-order-btns">
                    <label class="check-inline"><input type="checkbox" data-ff="isActive" ${f.isActive ? "checked" : ""} /> Visible</label>
                    <button type="button" class="icon-btn" data-faq-up="${i}" title="Monter" ${i === 0 ? "disabled" : ""}>↑</button>
                    <button type="button" class="icon-btn" data-faq-down="${i}" title="Descendre" ${i === items.length - 1 ? "disabled" : ""}>↓</button>
                    <button type="button" class="btn btn-danger btn-sm" data-faq-del="${i}">Suppr.</button>
                  </div>
                </div>
                <input class="input" data-ff="q" value="${esc(f.q)}" placeholder="Question affichée au client..." />
                <textarea class="textarea" data-ff="a" rows="2" placeholder="Réponse claire et concise...">${esc(f.a)}</textarea>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    const collectFaq = () =>
      [...document.querySelectorAll("#faqEditorList .faq-editor-card")].map((card, idx) => ({
        id: items[idx]?.id || `faq-${Date.now()}-${idx}`,
        q: card.querySelector('[data-ff="q"]').value.trim(),
        a: card.querySelector('[data-ff="a"]').value.trim(),
        isActive: card.querySelector('[data-ff="isActive"]').checked
      }));

    document.getElementById("addFaqBtn")?.addEventListener("click", () => {
      state.data.faq = [...collectFaq(), { id: `faq-${Date.now()}`, q: "", a: "", isActive: true }];
      renderFaqAdmin(el);
    });

    el.querySelectorAll("[data-faq-up]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectFaq();
        const i = Number(btn.dataset.faqUp);
        if (i <= 0) return;
        [list[i - 1], list[i]] = [list[i], list[i - 1]];
        state.data.faq = list;
        renderFaqAdmin(el);
      })
    );

    el.querySelectorAll("[data-faq-down]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectFaq();
        const i = Number(btn.dataset.faqDown);
        if (i >= list.length - 1) return;
        [list[i], list[i + 1]] = [list[i + 1], list[i]];
        state.data.faq = list;
        renderFaqAdmin(el);
      })
    );

    el.querySelectorAll("[data-faq-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectFaq();
        list.splice(Number(btn.dataset.faqDel), 1);
        state.data.faq = list;
        renderFaqAdmin(el);
      })
    );

    document.getElementById("saveFaqBtn")?.addEventListener("click", async () => {
      try {
        await Store.saveFaqItems(collectFaq());
        await refreshData();
        renderFaqAdmin(el);
        toast("FAQ enregistrée ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 5c. Gestion des Avis Clients (Témoignages)
   * ------------------------------------------------------------------------ */
  function renderReviewsAdmin(el) {
    const items = (state.data.reviews || []).map((r, i) => ({
      id: r.id || `rev-${i + 1}`,
      authorName: r.authorName || "",
      city: r.city || "",
      rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
      comment: r.comment || "",
      isVerified: r.isVerified !== false,
      isActive: r.isActive !== false
    }));

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Avis clients (${items.length})</h3>
            <p class="hint" style="margin:2px 0 0;">Ajoutez, modifiez ou masquez les témoignages affichés sur la boutique publique.</p>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-outline btn-sm" id="addReviewBtn">+ Ajouter un avis</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveReviewsBtn">Enregistrer les avis</button>
          </div>
        </div>

        <div id="reviewsEditorList">
          ${
            items.length === 0
              ? `<p style="color:var(--ink-muted);">Aucun avis client enregistré. Cliquez sur « + Ajouter un avis » pour commencer.</p>`
              : items
                  .map(
                    (r, i) => `
                <div class="review-editor-card" data-ri="${i}">
                  <div class="faq-editor-top">
                    <strong style="font-size:0.82rem;color:var(--ink-muted);">Avis #${i + 1}</strong>
                    <div class="faq-order-btns">
                      <label class="check-inline"><input type="checkbox" data-rf="isVerified" ${r.isVerified ? "checked" : ""} /> Vérifié</label>
                      <label class="check-inline"><input type="checkbox" data-rf="isActive" ${r.isActive ? "checked" : ""} /> Visible</label>
                      <button type="button" class="icon-btn" data-rev-up="${i}" title="Monter" ${i === 0 ? "disabled" : ""}>↑</button>
                      <button type="button" class="icon-btn" data-rev-down="${i}" title="Descendre" ${i === items.length - 1 ? "disabled" : ""}>↓</button>
                      <button type="button" class="btn btn-danger btn-sm" data-rev-del="${i}">Suppr.</button>
                    </div>
                  </div>
                  <div class="review-editor-grid">
                    <input class="input" data-rf="authorName" value="${esc(r.authorName)}" placeholder="Nom du client (ex : Aya Kouassi)" />
                    <input class="input" data-rf="city" value="${esc(r.city)}" placeholder="Ville / Quartier (ex : Cocody)" />
                    <select class="select" data-rf="rating">
                      <option value="5" ${r.rating === 5 ? "selected" : ""}>★★★★★ (5/5)</option>
                      <option value="4" ${r.rating === 4 ? "selected" : ""}>★★★★☆ (4/5)</option>
                      <option value="3" ${r.rating === 3 ? "selected" : ""}>★★★☆☆ (3/5)</option>
                      <option value="2" ${r.rating === 2 ? "selected" : ""}>★★☆☆☆ (2/5)</option>
                      <option value="1" ${r.rating === 1 ? "selected" : ""}>★☆☆☆☆ (1/5)</option>
                    </select>
                  </div>
                  <textarea class="textarea" data-rf="comment" rows="2" placeholder="Commentaire authentique du client...">${esc(r.comment)}</textarea>
                </div>`
                  )
                  .join("")
          }
        </div>
      </div>
    `;

    const collectReviews = () =>
      [...document.querySelectorAll("#reviewsEditorList .review-editor-card")].map((card, idx) => ({
        id: items[idx]?.id || `rev-${Date.now()}-${idx}`,
        authorName: card.querySelector('[data-rf="authorName"]').value.trim(),
        city: card.querySelector('[data-rf="city"]').value.trim(),
        rating: Math.min(5, Math.max(1, Number(card.querySelector('[data-rf="rating"]').value) || 5)),
        comment: card.querySelector('[data-rf="comment"]').value.trim(),
        isVerified: card.querySelector('[data-rf="isVerified"]').checked,
        isActive: card.querySelector('[data-rf="isActive"]').checked
      }));

    document.getElementById("addReviewBtn")?.addEventListener("click", () => {
      state.data.reviews = [
        ...collectReviews(),
        { id: `rev-${Date.now()}`, authorName: "", city: "", rating: 5, comment: "", isVerified: true, isActive: true }
      ];
      renderReviewsAdmin(el);
    });

    el.querySelectorAll("[data-rev-up]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectReviews();
        const i = Number(btn.dataset.revUp);
        if (i <= 0) return;
        [list[i - 1], list[i]] = [list[i], list[i - 1]];
        state.data.reviews = list;
        renderReviewsAdmin(el);
      })
    );

    el.querySelectorAll("[data-rev-down]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectReviews();
        const i = Number(btn.dataset.revDown);
        if (i >= list.length - 1) return;
        [list[i], list[i + 1]] = [list[i + 1], list[i]];
        state.data.reviews = list;
        renderReviewsAdmin(el);
      })
    );

    el.querySelectorAll("[data-rev-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const list = collectReviews();
        list.splice(Number(btn.dataset.revDel), 1);
        state.data.reviews = list;
        renderReviewsAdmin(el);
      })
    );

    document.getElementById("saveReviewsBtn")?.addEventListener("click", async () => {
      try {
        await Store.saveReviews(collectReviews());
        await refreshData();
        renderReviewsAdmin(el);
        toast("Avis clients enregistrés ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 5d. Administrateurs & Sécurité (Changement de mot de passe + Équipe admin)
   * ------------------------------------------------------------------------ */
  async function renderAdmins(el) {
    const currentEmail = (state.session?.email || "").toLowerCase();
    const currentUserId = state.session?.user?.id || "";

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Changer mon mot de passe</h3>
            <p class="hint" style="margin:2px 0 0;">Compte connecté : <strong>${esc(state.session?.email || "Administrateur")}</strong></p>
          </div>
        </div>
        <form id="changePasswordForm">
          <div class="form-grid">
            <div class="field">
              <label for="admNewPwd">Nouveau mot de passe (min. 8 caractères) *</label>
              <input class="input" type="password" id="admNewPwd" minlength="8" placeholder="••••••••" autocomplete="new-password" required />
            </div>
            <div class="field">
              <label for="admConfirmPwd">Confirmer le nouveau mot de passe *</label>
              <input class="input" type="password" id="admConfirmPwd" minlength="8" placeholder="••••••••" autocomplete="new-password" required />
            </div>
          </div>
          <div id="changePwdFeedback" style="font-size:0.82rem;font-weight:600;margin-top:0.55rem;"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-top:0.9rem;">
            <label class="check-inline"><input type="checkbox" id="togglePwdVisibility" /> Afficher les mots de passe</label>
            <button type="submit" class="btn btn-primary" id="changePwdBtn">Mettre à jour le mot de passe</button>
          </div>
        </form>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>Créer / ajouter un administrateur</h3>
            <p class="hint" style="margin:2px 0 0;">Ajoutez un nouveau compte administrateur ou collaborateur pour gérer la boutique et les commandes.</p>
          </div>
        </div>
        <form id="createAdminForm">
          <div class="form-grid">
            <div class="field">
              <label for="newAdmName">Nom complet *</label>
              <input class="input" id="newAdmName" placeholder="Ex : Kouassi Marie" required />
            </div>
            <div class="field">
              <label for="newAdmEmail">Adresse email *</label>
              <input class="input" type="email" id="newAdmEmail" placeholder="collegue@cajoupassion.ci" required />
            </div>
            <div class="field">
              <label for="newAdmRole">Rôle</label>
              <select class="select" id="newAdmRole">
                <option value="admin">Administrateur (accès complet + équipe)</option>
                <option value="staff">Collaborateur (produits, promos &amp; commandes)</option>
              </select>
            </div>
            <div class="field">
              <label for="newAdmPwd">Mot de passe provisoire (min. 8 car.)</label>
              <input class="input" type="password" id="newAdmPwd" minlength="8" placeholder="Optionnel si le compte existe déjà" autocomplete="new-password" />
            </div>
          </div>
          <div id="createAdmFeedback" style="font-size:0.82rem;font-weight:600;margin-top:0.55rem;"></div>
          <div style="display:flex;justify-content:flex-end;margin-top:0.9rem;">
            <button type="submit" class="btn btn-dark" id="createAdmBtn">+ Créer l'administrateur</button>
          </div>
        </form>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Équipe administratrice</h3>
        </div>
        <div id="adminsListWrap"><p style="color:var(--ink-muted);">Chargement...</p></div>
      </div>
    `;

    const loadAdminsTable = async () => {
      const wrap = document.getElementById("adminsListWrap");
      if (!wrap) return;
      try {
        const { active, pending } = await Store.listAdmins();
        if (active.length === 0 && pending.length === 0) {
          wrap.innerHTML = `<p style="color:var(--ink-muted);">Aucun administrateur enregistré.</p>`;
          return;
        }
        const activeRows = active.map((a) => {
          const isSelf = (currentUserId && a.user_id === currentUserId) || (currentEmail && String(a.email).toLowerCase() === currentEmail);
          return `
            <tr>
              <td><strong>${esc(a.full_name || "Administrateur")}</strong>${isSelf ? ` <span class="badge active" style="margin-left:0.35rem;">Vous</span>` : ""}</td>
              <td>${esc(a.email)}</td>
              <td><span class="badge ${a.role === "admin" ? "active" : "scheduled"}">${a.role === "admin" ? "Administrateur" : "Collaborateur"}</span></td>
              <td><span class="badge active">Actif</span></td>
              <td>
                <button type="button" class="btn btn-danger btn-sm" data-del-adm="${esc(a.user_id || "")}" data-del-email="${esc(a.email)}" data-del-pending="0" ${isSelf ? "disabled title='Vous ne pouvez pas vous retirer'" : ""}>Retirer</button>
              </td>
            </tr>`;
        });
        const pendingRows = pending.map(
          (p) => `
            <tr>
              <td><strong>${esc(p.full_name || "Administrateur")}</strong></td>
              <td>${esc(p.email)}</td>
              <td><span class="badge ${p.role === "admin" ? "active" : "scheduled"}">${p.role === "admin" ? "Administrateur" : "Collaborateur"}</span></td>
              <td><span class="badge scheduled">En attente</span></td>
              <td>
                <button type="button" class="btn btn-danger btn-sm" data-del-adm="" data-del-email="${esc(p.email)}" data-del-pending="1">Annuler</button>
              </td>
            </tr>`
        );

        wrap.innerHTML = `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>Statut</th><th>Action</th></tr></thead>
              <tbody>${activeRows.concat(pendingRows).join("")}</tbody>
            </table>
          </div>`;

        wrap.querySelectorAll("[data-del-adm]").forEach((btn) =>
          btn.addEventListener("click", async () => {
            const isPending = btn.dataset.delPending === "1";
            const label = isPending ? "annuler cette invitation" : "retirer cet administrateur";
            if (!confirm(`Voulez-vous vraiment ${label} (${btn.dataset.delEmail}) ?`)) return;
            try {
              await Store.removeAdmin({
                userId: btn.dataset.delAdm,
                email: btn.dataset.delEmail,
                isPending
              });
              toast(isPending ? "Invitation annulée" : "Administrateur retiré");
              await loadAdminsTable();
            } catch (err) {
              toast("Erreur : " + err.message);
            }
          })
        );
      } catch (err) {
        wrap.innerHTML = `<p style="color:var(--red);">Impossible de charger la liste : ${esc(err.message)}</p>`;
      }
    };

    document.getElementById("togglePwdVisibility")?.addEventListener("change", (e) => {
      const t = e.target.checked ? "text" : "password";
      document.getElementById("admNewPwd").type = t;
      document.getElementById("admConfirmPwd").type = t;
    });

    document.getElementById("changePasswordForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fb = document.getElementById("changePwdFeedback");
      const btn = document.getElementById("changePwdBtn");
      const p1 = document.getElementById("admNewPwd").value;
      const p2 = document.getElementById("admConfirmPwd").value;
      if (p1.length < 8) {
        fb.style.color = "var(--red)";
        fb.textContent = "Le mot de passe doit contenir au moins 8 caractères.";
        return;
      }
      if (p1 !== p2) {
        fb.style.color = "var(--red)";
        fb.textContent = "Les deux mots de passe ne correspondent pas.";
        return;
      }
      btn.disabled = true;
      btn.textContent = "Mise à jour...";
      try {
        const res = await Store.changePassword(p1);
        fb.style.color = "var(--green)";
        fb.textContent = `✓ ${res.message}`;
        e.currentTarget.reset();
        toast("Mot de passe mis à jour ✓");
      } catch (err) {
        fb.style.color = "var(--red)";
        fb.textContent = err.message || "Impossible de modifier le mot de passe.";
      } finally {
        btn.disabled = false;
        btn.textContent = "Mettre à jour le mot de passe";
      }
    });

    document.getElementById("createAdminForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fb = document.getElementById("createAdmFeedback");
      const btn = document.getElementById("createAdmBtn");
      const payload = {
        fullName: document.getElementById("newAdmName").value.trim(),
        email: document.getElementById("newAdmEmail").value.trim(),
        role: document.getElementById("newAdmRole").value,
        password: document.getElementById("newAdmPwd").value
      };
      btn.disabled = true;
      btn.textContent = "Création...";
      try {
        const res = await Store.createAdminAccount(payload);
        fb.style.color = "var(--green)";
        if (res.needsEmailConfirm) {
          fb.textContent = `✓ Compte créé pour ${res.email}. Dès validation du lien reçu par email, ses droits admin seront activés automatiquement.`;
        } else if (res.alreadyExisted) {
          fb.textContent = `✓ ${res.email} a maintenant les droits ${res.role === "admin" ? "Administrateur" : "Collaborateur"}.`;
        } else if (res.status === "pending") {
          fb.textContent = `✓ Invitation enregistrée pour ${res.email}. Ses droits s'activeront automatiquement dès la création de son compte.`;
        } else {
          fb.textContent = `✓ Administrateur ${res.email} créé et activé avec succès !`;
        }
        e.currentTarget.reset();
        toast("Administrateur ajouté ✓");
        await loadAdminsTable();
      } catch (err) {
        fb.style.color = "var(--red)";
        fb.textContent = err.message || "Impossible de créer l'administrateur.";
      } finally {
        btn.disabled = false;
        btn.textContent = "+ Créer l'administrateur";
      }
    });

    await loadAdminsTable();
  }

  async function renderLoyalty(el) {
    el.innerHTML = `<div class="panel"><div class="panel-head"><h3>Chargement du programme de fidélité...</h3></div></div>`;
    if (!Store.client) {
      el.innerHTML = `<div class="panel"><div class="panel-head"><h3>Fidélité & Parrainage</h3></div><p>Les membres locaux sont disponibles uniquement en mode démo. Connectez Supabase pour gérer les points.</p></div>`;
      return;
    }
    const { data, error } = await Store.client
      .from("loyalty_members")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) {
      el.innerHTML = `<div class="notice-box err">Impossible de charger les membres : ${esc(error.message)}</div>`;
      return;
    }
    const members = data || [];
    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <div><h3>Programme de fidélité (${members.length})</h3><p class="hint" style="margin:2px 0 0;">1 point par tranche de 100 FCFA dépensés. Parrainage : 500 points au filleul inscrit.</p></div>
        </div>
        ${members.length ? `
          <div class="table-wrap"><table><thead><tr><th>Client</th><th>Téléphone</th><th>Code</th><th>Solde</th><th>Total gagné</th><th>Parrainé par</th></tr></thead>
          <tbody>${members.map((m) => `<tr><td><strong>${esc(m.full_name)}</strong></td><td>${esc(m.phone)}</td><td><span class="code-pill">${esc(m.referral_code)}</span></td><td class="tabular">${m.points_balance} pts</td><td class="tabular">${m.lifetime_points} pts</td><td>${esc(m.referred_by || "—")}</td></tr>`).join("")}</tbody></table></div>`
          : `<p style="color:var(--ink-muted);">Aucun membre fidèle pour le moment.</p>`}
      </div>`;
  }

  /* --------------------------------------------------------------------------
   * 6. Contenu du site & Paiements Mobile Money (Wave, Orange Money, MTN MoMo)
   * ------------------------------------------------------------------------ */
  function renderSettings(el) {
    const { brand, wave } = state.data;
    const orange = { ...(window.CAJOU_DEFAULT_CONFIG.orange || {}), ...(state.data.orange || {}) };
    const mtn = { ...(window.CAJOU_DEFAULT_CONFIG.mtn || {}), ...(state.data.mtn || {}) };
    el.innerHTML = `
      <form id="settingsForm">
        <div class="panel">
          <div class="panel-head"><h3>Identité &amp; textes du site public</h3></div>
          <div class="form-grid">
            <div class="field"><label for="stName">Nom de la boutique</label><input class="input" id="stName" value="${esc(brand.name)}" /></div>
            <div class="field"><label for="stSlogan">Slogan</label><input class="input" id="stSlogan" value="${esc(brand.slogan)}" /></div>
            <div class="field full"><label for="stAnnounce">Barre d'annonce en haut du site</label><input class="input" id="stAnnounce" value="${esc(brand.announceText || "")}" /></div>
            <div class="field full"><label for="stHeroTitle">Titre principal (Hero — HTML léger autorisé ex: &lt;em&gt;)</label><input class="input" id="stHeroTitle" value="${esc(brand.heroTitle || "")}" /></div>
            <div class="field full"><label for="stHeroLead">Sous-titre principal (Hero)</label><textarea class="textarea" id="stHeroLead" rows="2">${esc(brand.heroLead || "")}</textarea></div>
            <div class="field full"><label for="stDesc">Description courte (pied de page)</label><textarea class="textarea" id="stDesc" rows="2">${esc(brand.description || "")}</textarea></div>
            <div class="field"><label for="stWa">Numéro WhatsApp (format 22507... — optionnel)</label><input class="input" id="stWa" value="${esc(brand.whatsappNumber || "")}" placeholder="Ex : 2250700000000" /></div>
            <div class="field"><label for="stPhone">Téléphone affiché</label><input class="input" id="stPhone" value="${esc(brand.displayPhone || "")}" placeholder="+225 ..." /></div>
            <div class="field full">
              <label for="stWaMsg">Message de bienvenue WhatsApp pré-rempli</label>
              <textarea class="textarea" id="stWaMsg" rows="2" placeholder="Bonjour Cajou Passion ! Je souhaite avoir des informations sur vos produits...">${esc(brand.whatsappMessage || "")}</textarea>
              <small style="color:var(--ink-muted);font-size:0.75rem;">Utilisé automatiquement quand un client clique sur le bouton WhatsApp flottant ou « Écrire sur WhatsApp ».</small>
            </div>
            <div class="field"><label for="stEmail">Email de contact</label><input class="input" id="stEmail" value="${esc(brand.email || "")}" /></div>
            <div class="field"><label for="stLocation">Localisation</label><input class="input" id="stLocation" value="${esc(brand.location || "Côte d'Ivoire")}" /></div>
            <div class="field"><label for="stCurrency">Devise</label><input class="input" id="stCurrency" value="${esc(brand.currency || "FCFA")}" /></div>
            <div class="field">
              <label for="stFreeShip">Seuil livraison gratuite (FCFA — 0 = désactivé)</label>
              <input class="input tabular" type="number" min="0" step="500" id="stFreeShip" value="${Math.max(0, Number(brand.freeDeliveryThreshold) || 0)}" placeholder="Ex : 15000" />
              <small style="color:var(--ink-muted);font-size:0.75rem;">Affiche une jauge de progression dans le panier et offre automatiquement la livraison dès ce montant.</small>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Réseaux sociaux (Facebook, TikTok &amp; Instagram)</h3></div>
          <div class="form-grid">
            <div class="field full">
              <label for="stFacebookUrl">Page Facebook</label>
              <input class="input" id="stFacebookUrl" type="url" value="${esc(brand.facebookUrl || "")}" placeholder="https://www.facebook.com/votrepage" />
            </div>
            <div class="field full">
              <label for="stTiktokUrl">Compte TikTok</label>
              <input class="input" id="stTiktokUrl" type="url" value="${esc(brand.tiktokUrl || "")}" placeholder="https://www.tiktok.com/@votrecompte" />
            </div>
            <div class="field full">
              <label for="stInstagramUrl">Compte Instagram</label>
              <input class="input" id="stInstagramUrl" type="url" value="${esc(brand.instagramUrl || "")}" placeholder="https://www.instagram.com/votrecompte" />
            </div>
          </div>
          <small style="display:block;margin-top:0.55rem;color:var(--ink-muted);font-size:0.78rem;">Les logos officiels s'affichent automatiquement dans la section Communauté et le pied de page de votre boutique.</small>
        </div>

        <div class="panel">
          <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <img src="assets/images/logo-wave.png" alt="" width="28" height="28" style="border-radius:7px;" />
              <h3 style="margin:0;">Paiement Wave Business (QR Code)</h3>
            </div>
            <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="stWaveEnabled" ${wave.enabled !== false ? "checked" : ""} />
              Actif sur la boutique
            </label>
          </div>
          <div class="form-grid">
            <div class="field"><label for="stWaveName">Nom du compte Wave Business</label><input class="input" id="stWaveName" value="${esc(wave.merchantName || "")}" /></div>
            <div class="field"><label for="stWavePhone">Numéro Wave Business (affiché en secours)</label><input class="input" id="stWavePhone" value="${esc(wave.phoneNumber || "")}" placeholder="+225 ..." /></div>
            <div class="field full">
              <label for="stWaveQrUrl">QR Code Wave Business (photo ou capture d'écran)</label>
              <div style="display:flex;gap:0.9rem;align-items:center;flex-wrap:wrap;margin-top:0.2rem;">
                <div style="width:92px;height:92px;border-radius:12px;border:1.5px dashed var(--border-strong);background:#fff;display:grid;place-items:center;overflow:hidden;flex-shrink:0;">
                  ${wave.qrCodeUrl
                    ? `<img id="stWaveQrPreview" src="${esc(wave.qrCodeUrl)}" alt="Aperçu QR Wave" style="width:100%;height:100%;object-fit:contain;" /><span id="stWaveQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;display:none;">Aucun QR</span>`
                    : `<img id="stWaveQrPreview" src="" alt="" style="width:100%;height:100%;object-fit:contain;display:none;" /><span id="stWaveQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;">Aucun QR</span>`
                  }
                </div>
                <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:0.45rem;">
                  <input class="input" id="stWaveQrUrl" value="${esc(wave.qrCodeUrl || "")}" placeholder="URL de l'image ou importez votre QR code ci-dessous" />
                  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
                    <label class="btn btn-dark btn-sm" style="cursor:pointer;">
                      Importer le QR code
                      <input type="file" id="stWaveQrFile" accept="image/*" hidden />
                    </label>
                    <button type="button" class="btn btn-outline btn-sm" id="stWaveQrClearBtn">Retirer</button>
                  </div>
                  <small style="color:var(--muted);font-size:0.76rem;">Affiché au client lorsqu'il choisit <strong>Wave Business</strong>.</small>
                </div>
              </div>
            </div>
            <div class="field full"><label for="stWaveLink">Lien marchand Wave Business (optionnel — ex : pay.wave.com/m/...)</label><input class="input" id="stWaveLink" value="${esc(wave.merchantLink || "")}" placeholder="https://pay.wave.com/m/M_ci_.../c/ci/" /></div>
            <div class="field">
              <label for="stWaveMode">Mode Wave</label>
              <select class="select" id="stWaveMode">
                <option value="merchant_link" ${wave.mode === "merchant_link" ? "selected" : ""}>QR code / Lien marchand (Sans serveur)</option>
                <option value="api" ${wave.mode === "api" ? "selected" : ""}>API Wave Checkout v1 (Serveur Node)</option>
              </select>
            </div>
            <div class="field"><label for="stWaveApi">Endpoint API serveur</label><input class="input" id="stWaveApi" value="${esc(wave.apiEndpoint || "/api/wave/checkout")}" /></div>
            <div class="field full"><label for="stWaveInst">Instructions affichées sous le QR code Wave</label><textarea class="textarea" id="stWaveInst" rows="2">${esc(wave.instructions || "")}</textarea></div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <img src="assets/images/logo-orange-money.svg" alt="" width="28" height="28" style="border-radius:7px;" />
              <h3 style="margin:0;">Paiement Orange Money (QR Code)</h3>
            </div>
            <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="stOrangeEnabled" ${orange.enabled !== false ? "checked" : ""} />
              Actif sur la boutique
            </label>
          </div>
          <div class="form-grid">
            <div class="field"><label for="stOrangeName">Nom du compte Orange Money</label><input class="input" id="stOrangeName" value="${esc(orange.merchantName || "")}" /></div>
            <div class="field"><label for="stOrangePhone">Numéro Orange Money (affiché en secours)</label><input class="input" id="stOrangePhone" value="${esc(orange.phoneNumber || "")}" placeholder="+225 07 ..." /></div>
            <div class="field full">
              <label for="stOrangeQrUrl">QR Code Orange Money (photo ou capture d'écran)</label>
              <div style="display:flex;gap:0.9rem;align-items:center;flex-wrap:wrap;margin-top:0.2rem;">
                <div style="width:92px;height:92px;border-radius:12px;border:1.5px dashed var(--border-strong);background:#fff;display:grid;place-items:center;overflow:hidden;flex-shrink:0;">
                  ${orange.qrCodeUrl
                    ? `<img id="stOrangeQrPreview" src="${esc(orange.qrCodeUrl)}" alt="Aperçu QR Orange Money" style="width:100%;height:100%;object-fit:contain;" /><span id="stOrangeQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;display:none;">Aucun QR</span>`
                    : `<img id="stOrangeQrPreview" src="" alt="" style="width:100%;height:100%;object-fit:contain;display:none;" /><span id="stOrangeQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;">Aucun QR</span>`
                  }
                </div>
                <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:0.45rem;">
                  <input class="input" id="stOrangeQrUrl" value="${esc(orange.qrCodeUrl || "")}" placeholder="URL de l'image ou importez votre QR code Orange Money" />
                  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
                    <label class="btn btn-dark btn-sm" style="cursor:pointer;">
                      Importer le QR code
                      <input type="file" id="stOrangeQrFile" accept="image/*" hidden />
                    </label>
                    <button type="button" class="btn btn-outline btn-sm" id="stOrangeQrClearBtn">Retirer</button>
                  </div>
                  <small style="color:var(--muted);font-size:0.76rem;">Affiché au client lorsqu'il choisit <strong>Orange Money</strong>.</small>
                </div>
              </div>
            </div>
            <div class="field full"><label for="stOrangeInst">Instructions affichées sous le QR code Orange Money</label><textarea class="textarea" id="stOrangeInst" rows="2">${esc(orange.instructions || "")}</textarea></div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <img src="assets/images/logo-mtn-momo.svg" alt="" width="28" height="28" style="border-radius:7px;" />
              <h3 style="margin:0;">Paiement MTN MoMo (QR Code)</h3>
            </div>
            <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="stMtnEnabled" ${mtn.enabled !== false ? "checked" : ""} />
              Actif sur la boutique
            </label>
          </div>
          <div class="form-grid">
            <div class="field"><label for="stMtnName">Nom du compte MTN MoMo</label><input class="input" id="stMtnName" value="${esc(mtn.merchantName || "")}" /></div>
            <div class="field"><label for="stMtnPhone">Numéro MTN MoMo (affiché en secours)</label><input class="input" id="stMtnPhone" value="${esc(mtn.phoneNumber || "")}" placeholder="+225 05 ..." /></div>
            <div class="field full">
              <label for="stMtnQrUrl">QR Code MTN MoMo (photo ou capture d'écran)</label>
              <div style="display:flex;gap:0.9rem;align-items:center;flex-wrap:wrap;margin-top:0.2rem;">
                <div style="width:92px;height:92px;border-radius:12px;border:1.5px dashed var(--border-strong);background:#fff;display:grid;place-items:center;overflow:hidden;flex-shrink:0;">
                  ${mtn.qrCodeUrl
                    ? `<img id="stMtnQrPreview" src="${esc(mtn.qrCodeUrl)}" alt="Aperçu QR MTN MoMo" style="width:100%;height:100%;object-fit:contain;" /><span id="stMtnQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;display:none;">Aucun QR</span>`
                    : `<img id="stMtnQrPreview" src="" alt="" style="width:100%;height:100%;object-fit:contain;display:none;" /><span id="stMtnQrEmpty" style="font-size:0.7rem;color:var(--muted);text-align:center;padding:0.25rem;">Aucun QR</span>`
                  }
                </div>
                <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:0.45rem;">
                  <input class="input" id="stMtnQrUrl" value="${esc(mtn.qrCodeUrl || "")}" placeholder="URL de l'image ou importez votre QR code MTN MoMo" />
                  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
                    <label class="btn btn-dark btn-sm" style="cursor:pointer;">
                      Importer le QR code
                      <input type="file" id="stMtnQrFile" accept="image/*" hidden />
                    </label>
                    <button type="button" class="btn btn-outline btn-sm" id="stMtnQrClearBtn">Retirer</button>
                  </div>
                  <small style="color:var(--muted);font-size:0.76rem;">Affiché au client lorsqu'il choisit <strong>MTN MoMo</strong>.</small>
                </div>
              </div>
            </div>
            <div class="field full"><label for="stMtnInst">Instructions affichées sous le QR code MTN MoMo</label><textarea class="textarea" id="stMtnInst" rows="2">${esc(mtn.instructions || "")}</textarea></div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Enregistrer tous les paramètres</button>
        </div>
      </form>
    `;

    const bindQrUploader = (prefix, label) => {
      const qrInput = document.getElementById(`${prefix}Url`);
      const qrPreview = document.getElementById(`${prefix}Preview`);
      const qrEmpty = document.getElementById(`${prefix}Empty`);
      const syncQrPreview = (url) => {
        if (!qrPreview) return;
        if (url) {
          qrPreview.src = url;
          qrPreview.style.display = "block";
          if (qrEmpty) qrEmpty.style.display = "none";
        } else {
          qrPreview.src = "";
          qrPreview.style.display = "none";
          if (qrEmpty) qrEmpty.style.display = "inline";
        }
      };
      qrInput?.addEventListener("input", () => syncQrPreview(qrInput.value.trim()));
      document.getElementById(`${prefix}ClearBtn`)?.addEventListener("click", () => {
        if (qrInput) qrInput.value = "";
        syncQrPreview("");
      });
      document.getElementById(`${prefix}File`)?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          toast(`Chargement du QR code ${label}...`);
          const url = await Store.uploadProductImage(file);
          if (qrInput) qrInput.value = url;
          syncQrPreview(url);
          toast(`QR code ${label} chargé — cliquez sur Enregistrer ✓`);
        } catch (err) {
          toast(`Erreur import QR ${label} : ` + err.message);
        }
      });
    };

    bindQrUploader("stWaveQr", "Wave");
    bindQrUploader("stOrangeQr", "Orange Money");
    bindQrUploader("stMtnQr", "MTN MoMo");

    document.getElementById("settingsForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const waveEnabled = document.getElementById("stWaveEnabled")?.checked !== false;
        const orangeEnabled = document.getElementById("stOrangeEnabled")?.checked !== false;
        const mtnEnabled = document.getElementById("stMtnEnabled")?.checked !== false;
        if (!waveEnabled && !orangeEnabled && !mtnEnabled) {
          toast("Activez au moins un moyen de paiement (Wave, Orange Money ou MTN MoMo).");
          return;
        }
        const waveQrUrl = document.getElementById("stWaveQrUrl").value.trim();
        const orangeQrUrl = document.getElementById("stOrangeQrUrl").value.trim();
        const mtnQrUrl = document.getElementById("stMtnQrUrl").value.trim();
        for (const [label, url] of [["Wave", waveQrUrl], ["Orange Money", orangeQrUrl], ["MTN MoMo", mtnQrUrl]]) {
          if (url && Store.isSafeUrl && !Store.isSafeUrl(url)) {
            toast(`URL du QR code ${label} invalide (utilisez https:// ou importez une image).`);
            return;
          }
        }
        await Store.saveSettings(
          {
            name: document.getElementById("stName").value.trim(),
            slogan: document.getElementById("stSlogan").value.trim(),
            announceText: document.getElementById("stAnnounce").value.trim(),
            heroTitle: Store.sanitizeRichText
              ? Store.sanitizeRichText(document.getElementById("stHeroTitle").value.trim())
              : document.getElementById("stHeroTitle").value.trim(),
            heroLead: Store.sanitizeRichText
              ? Store.sanitizeRichText(document.getElementById("stHeroLead").value.trim())
              : document.getElementById("stHeroLead").value.trim(),
            description: document.getElementById("stDesc").value.trim(),
            whatsappNumber: document.getElementById("stWa").value.trim(),
            whatsappMessage: document.getElementById("stWaMsg").value.trim(),
            displayPhone: document.getElementById("stPhone").value.trim(),
            email: document.getElementById("stEmail").value.trim(),
            location: document.getElementById("stLocation").value.trim(),
            currency: document.getElementById("stCurrency").value.trim() || "FCFA",
            freeDeliveryThreshold: Math.max(0, Math.round(Number(document.getElementById("stFreeShip").value) || 0)),
            facebookUrl: document.getElementById("stFacebookUrl").value.trim(),
            tiktokUrl: document.getElementById("stTiktokUrl").value.trim(),
            instagramUrl: document.getElementById("stInstagramUrl").value.trim()
          },
          {
            enabled: waveEnabled,
            merchantName: document.getElementById("stWaveName").value.trim(),
            phoneNumber: document.getElementById("stWavePhone").value.trim(),
            qrCodeUrl: waveQrUrl,
            merchantLink: document.getElementById("stWaveLink").value.trim(),
            mode: document.getElementById("stWaveMode").value,
            apiEndpoint: document.getElementById("stWaveApi").value.trim(),
            instructions: document.getElementById("stWaveInst").value.trim()
          },
          {
            orange: {
              enabled: orangeEnabled,
              merchantName: document.getElementById("stOrangeName").value.trim(),
              phoneNumber: document.getElementById("stOrangePhone").value.trim(),
              qrCodeUrl: orangeQrUrl,
              instructions: document.getElementById("stOrangeInst").value.trim()
            },
            mtn: {
              enabled: mtnEnabled,
              merchantName: document.getElementById("stMtnName").value.trim(),
              phoneNumber: document.getElementById("stMtnPhone").value.trim(),
              qrCodeUrl: mtnQrUrl,
              instructions: document.getElementById("stMtnInst").value.trim()
            }
          }
        );
        await refreshData();
        toast("Paramètres enregistrés ✓");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    });
  }

  /* --------------------------------------------------------------------------
   * Editor Modal Helpers
   * ------------------------------------------------------------------------ */
  function openEditorModal(title, html) {
    document.getElementById("editorModalTitle").textContent = title;
    document.getElementById("editorModalBody").innerHTML = html;
    document.getElementById("editorModal").classList.add("open");
  }

  function closeEditorModal() {
    document.getElementById("editorModal").classList.remove("open");
  }

  /* --------------------------------------------------------------------------
   * Event Wiring
   * ------------------------------------------------------------------------ */
  async function boot() {
    renderAuthBanner();

    document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("authError");
      errEl.textContent = "";
      try {
        const session = await Store.signIn(
          document.getElementById("loginEmail").value.trim(),
          document.getElementById("loginPassword").value
        );
        await enterDashboard(session);
      } catch (err) {
        errEl.textContent = err.message || "Connexion impossible.";
      }
    });

    document.getElementById("enterDemoBtn")?.addEventListener("click", async () => {
      await enterDashboard(Store.enterLocalDemo());
    });

    document.getElementById("forgotPasswordBtn")?.addEventListener("click", async () => {
      const errEl = document.getElementById("authError");
      const email = document.getElementById("loginEmail")?.value.trim() || "";
      if (errEl) errEl.textContent = "";
      try {
        await Store.requestPasswordReset(email);
        toast("Lien de réinitialisation envoyé par email ✓");
      } catch (err) {
        if (errEl) errEl.textContent = err.message || "Impossible d'envoyer l'email.";
      }
    });

    document.getElementById("logoutBtn")?.addEventListener("click", async () => {
      await Store.signOut();
      state.session = null;
      document.getElementById("adminShell").hidden = true;
      document.getElementById("authScreen").hidden = false;
    });

    document.querySelectorAll(".nav-item").forEach((btn) =>
      btn.addEventListener("click", () => setView(btn.dataset.view))
    );

    document.getElementById("sidebarToggle")?.addEventListener("click", () => {
      document.getElementById("sidebar").classList.add("open");
      document.getElementById("sidebarOverlay").classList.add("open");
    });
    document.getElementById("sidebarOverlay")?.addEventListener("click", () => {
      document.getElementById("sidebar").classList.remove("open");
      document.getElementById("sidebarOverlay").classList.remove("open");
    });

    document.getElementById("editorCloseBtn")?.addEventListener("click", closeEditorModal);
    document.getElementById("editorBackdrop")?.addEventListener("click", closeEditorModal);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeEditorModal();
    });

    const existing = await Store.getSession();
    if (existing) {
      await enterDashboard(existing);
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
