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

  /* --------------------------------------------------------------------------
   * Auth & Bootstrap
   * ------------------------------------------------------------------------ */
  function renderAuthBanner() {
    const box = document.getElementById("supabaseStatusBanner");
    const submitBtn = document.getElementById("loginSubmitBtn");
    const form = document.getElementById("loginForm");
    if (!box) return;

    if (Store.isSupabaseConfigured) {
      box.innerHTML = `<div class="notice-box ok">✓ <strong>Supabase connecté.</strong> Connectez-vous avec votre compte administrateur.</div>`;
      if (submitBtn) submitBtn.disabled = false;
      if (form) form.style.display = "flex";
    } else {
      box.innerHTML = `
        <div class="notice-box warn">
          <strong>Configuration Supabase en attente :</strong><br/>
          1. Exécutez <code>supabase/schema.sql</code> dans votre projet Supabase.<br/>
          2. Renseignez <code>url</code> et <code>anonKey</code> dans <code>js/supabase-config.js</code>.<br/>
          En attendant, utilisez le bouton <strong>Aperçu local</strong> ci-dessous pour tout tester.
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
  }

  /* --------------------------------------------------------------------------
   * Navigation & View Router
   * ------------------------------------------------------------------------ */
  const VIEW_TITLES = {
    dashboard: "Tableau de bord & Statistiques",
    products: "Produits & Formats",
    promotions: "Promotions & Périodes",
    coupons: "Codes promo",
    orders: "Commandes clients",
    delivery: "Livraisons (Côte d'Ivoire)",
    faq: "Gestion de la FAQ",
    settings: "Contenu du site & Wave Business"
  };

  function setView(view) {
    state.view = view;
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
    else if (state.view === "promotions") renderPromotions(content);
    else if (state.view === "coupons") renderCoupons(content);
    else if (state.view === "orders") renderOrders(content);
    else if (state.view === "delivery") renderDelivery(content);
    else if (state.view === "faq") renderFaqAdmin(content);
    else if (state.view === "settings") renderSettings(content);
  }

  /* --------------------------------------------------------------------------
   * 1. Dashboard Overview + Statistiques
   * ------------------------------------------------------------------------ */
  function buildAnalytics() {
    const validOrders = state.orders.filter((o) => o.orderStatus !== "annulee");
    const revenue = validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const avgBasket = validOrders.length ? Math.round(revenue / validOrders.length) : 0;
    const paidCount = validOrders.filter((o) => o.paymentStatus === "paye").length;

    // 7 derniers jours
    const days = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" }).format(d);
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

    return { validOrders, revenue, avgBasket, paidCount, days, maxDayRev, topProducts, maxProdQty, topZones, maxZoneCount };
  }

  function renderDashboard(el) {
    const activeProducts = state.data.products.filter((p) => p.isActive).length;
    const activePromos = Store.getActivePromotions(state.data.promotions).length;
    const activeCoupons = (state.data.coupons || []).filter((c) => Store.getCouponStatus(c) === "active").length;
    const stats = buildAnalytics();
    const recent = state.orders.slice(0, 5);

    el.innerHTML = `
      ${
        state.session.mode !== "supabase"
          ? `<div class="notice-box warn" style="margin-bottom:1.25rem;">
               <strong>Mode Aperçu local actif :</strong> vos modifications sont sauvegardées dans ce navigateur et visibles immédiatement sur <a href="index.html" target="_blank" style="text-decoration:underline;font-weight:700;">la boutique publique</a>. Dès que vous connecterez Supabase dans <code>js/supabase-config.js</code>, elles seront synchronisées en ligne pour tous vos clients.
             </div>`
          : ""
      }

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Chiffre d'affaires</div>
          <div class="kpi-value tabular" style="font-size:1.52rem;">${fmtPrice(stats.revenue)}</div>
          <div class="kpi-sub">Panier moyen : ${fmtPrice(stats.avgBasket)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Commandes</div>
          <div class="kpi-value tabular">${state.orders.length}</div>
          <div class="kpi-sub">${stats.paidCount} payée(s) via Wave</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Produits actifs</div>
          <div class="kpi-value tabular">${activeProducts}</div>
          <div class="kpi-sub">sur ${state.data.products.length} au catalogue</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Promos &amp; Codes</div>
          <div class="kpi-value tabular">${activePromos + activeCoupons}</div>
          <div class="kpi-sub">${activePromos} promo(s) • ${activeCoupons} code(s)</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <h3>Revenus — 7 derniers jours</h3>
            <span class="hint">${stats.validOrders.length} commande(s) valide(s)</span>
          </div>
          <div class="chart-bars">
            ${stats.days
              .map((d) => {
                const pct = d.revenue > 0 ? Math.max(8, Math.round((d.revenue / stats.maxDayRev) * 100)) : 0;
                return `
                  <div class="chart-col" title="${esc(d.label)} : ${fmtPrice(d.revenue)} (${d.count} cmd)">
                    <span class="chart-val tabular">${d.revenue > 0 ? (d.revenue >= 1000 ? `${Math.round(d.revenue / 1000)}k` : d.revenue) : ""}</span>
                    <div class="chart-bar-track">
                      <div class="chart-bar-fill ${d.revenue === 0 ? "zero" : ""}" style="height:${pct}%;"></div>
                    </div>
                  </div>`;
              })
              .join("")}
          </div>
          <div class="chart-axis">
            ${stats.days.map((d) => `<span>${esc(d.label)}</span>`).join("")}
          </div>
        </div>

        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head">
            <h3>Top produits vendus</h3>
          </div>
          ${
            stats.topProducts.length === 0
              ? `<p class="hint" style="margin:0;">Les produits les plus commandés apparaîtront ici dès vos premières ventes.</p>`
              : `<div class="hbar-list">
                   ${stats.topProducts
                     .map(
                       (p) => `
                       <div class="hbar-item">
                         <div class="hbar-head">
                           <strong>${esc(p.name)}</strong>
                           <span class="tabular">${p.qty} unité(s) • ${fmtPrice(p.revenue)}</span>
                         </div>
                         <div class="hbar-track"><div class="hbar-fill" style="width:${Math.round((p.qty / stats.maxProdQty) * 100)}%;"></div></div>
                       </div>`
                     )
                     .join("")}
                 </div>`
          }
        </div>
      </div>

      <div class="stats-grid">
        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head"><h3>Actions rapides</h3></div>
          <div class="toolbar">
            <button type="button" class="btn btn-primary" id="qaAddProduct">+ Ajouter un produit</button>
            <button type="button" class="btn btn-dark" id="qaAddPromo">+ Promotion</button>
            <button type="button" class="btn btn-outline" id="qaAddCoupon">+ Code promo</button>
            <button type="button" class="btn btn-outline" id="qaEditFaq">Modifier FAQ</button>
            <button type="button" class="btn btn-outline" id="qaExportCsv">Exporter CSV</button>
          </div>
        </div>

        <div class="panel" style="margin-bottom:0;">
          <div class="panel-head"><h3>Villes / Zones les plus livrées</h3></div>
          ${
            stats.topZones.length === 0
              ? `<p class="hint" style="margin:0;">Répartition géographique des livraisons en Côte d'Ivoire.</p>`
              : `<div class="hbar-list">
                   ${stats.topZones
                     .map(
                       (z) => `
                       <div class="hbar-item">
                         <div class="hbar-head">
                           <strong>${esc(z.label)}</strong>
                           <span class="tabular">${z.count} cmd • ${fmtPrice(z.revenue)}</span>
                         </div>
                         <div class="hbar-track"><div class="hbar-fill green" style="width:${Math.round((z.count / stats.maxZoneCount) * 100)}%;"></div></div>
                       </div>`
                     )
                     .join("")}
                 </div>`
          }
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Dernières commandes</h3>
          <button type="button" class="btn btn-outline btn-sm" id="qaSeeOrders">Voir tout</button>
        </div>
        ${
          recent.length === 0
            ? `<p style="color:var(--ink-muted);margin:0;">Aucune commande enregistrée pour le moment. Les commandes passées sur la boutique apparaîtront ici automatiquement.</p>`
            : `<div class="table-wrap">
                 <table>
                   <thead><tr><th>Réf.</th><th>Client</th><th>Destination</th><th>Total</th><th>Statut</th></tr></thead>
                   <tbody>
                     ${recent
                       .map(
                         (o) => `
                         <tr>
                           <td><strong class="tabular">${esc(o.ref)}</strong></td>
                           <td>${esc(o.customer?.name || "")}<br/><small style="color:var(--ink-muted);">${esc(o.customer?.phone || "")}</small></td>
                           <td>${esc(o.zone?.label || "")}</td>
                           <td><strong class="tabular">${fmtPrice(o.total)}</strong></td>
                           <td><span class="badge ${esc(o.orderStatus)}">${esc(o.orderStatus)}</span></td>
                         </tr>`
                       )
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    `;

    document.getElementById("qaAddProduct")?.addEventListener("click", () => openProductModal(null));
    document.getElementById("qaAddPromo")?.addEventListener("click", () => openPromoModal(null));
    document.getElementById("qaAddCoupon")?.addEventListener("click", () => openCouponModal(null));
    document.getElementById("qaEditFaq")?.addEventListener("click", () => setView("faq"));
    document.getElementById("qaExportCsv")?.addEventListener("click", () => exportOrdersCsv(state.orders));
    document.getElementById("qaSeeOrders")?.addEventListener("click", () => setView("orders"));
  }

  /* --------------------------------------------------------------------------
   * 2. Produits & Formats (Full CRUD + Upload Image)
   * ------------------------------------------------------------------------ */
  function renderProducts(el) {
    const q = state.productSearch.toLowerCase().trim();
    const cat = state.productCategoryFilter;

    const filtered = state.data.products.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (q && !`${p.name} ${p.shortTag} ${p.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    el.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <h3>Catalogue complet (${filtered.length})</h3>
          <div class="toolbar">
            <input type="search" class="input" id="prodSearchInput" placeholder="Rechercher un produit..." value="${esc(state.productSearch)}" style="width:220px;" />
            <select class="select" id="prodCatSelect" style="width:auto;">
              <option value="all" ${cat === "all" ? "selected" : ""}>Toutes catégories</option>
              <option value="pochons" ${cat === "pochons" ? "selected" : ""}>Pochons</option>
              <option value="tartinables" ${cat === "tartinables" ? "selected" : ""}>Pâte &amp; Beurre</option>
              <option value="autres" ${cat === "autres" ? "selected" : ""}>Autres</option>
            </select>
            <button type="button" class="btn btn-primary" id="newProductBtn">+ Nouveau produit</button>
          </div>
        </div>

        <div class="admin-products-grid">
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
                  return `
                    <div class="ap-var-row">
                      <span>${esc(v.label)} ${!v.inStock ? '<span class="badge inactive">Rupture</span>' : ""}</span>
                      <span class="tabular">${priceLabel}</span>
                    </div>`;
                })
                .join("");

              return `
                <article class="ap-card ${p.isActive ? "" : "is-hidden"}">
                  <div class="ap-top">
                    <img src="${esc(p.image || "assets/images/pochon-torrefie.jpg")}" alt="${esc(p.name)}" class="ap-img" />
                    <div class="ap-info">
                      <h4 class="ap-title">${esc(p.name)}</h4>
                      <div class="ap-meta">
                        <span class="badge ${p.isActive ? "active" : "inactive"}">${p.isActive ? "Visible" : "Masqué"}</span>
                        <span>${esc(p.category)}</span>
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
        </div>
      </div>
    `;

    document.getElementById("prodSearchInput")?.addEventListener("input", (e) => {
      state.productSearch = e.target.value;
      renderProducts(el);
    });
    document.getElementById("prodCatSelect")?.addEventListener("change", (e) => {
      state.productCategoryFilter = e.target.value;
      renderProducts(el);
    });
    document.getElementById("newProductBtn")?.addEventListener("click", () => openProductModal(null));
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

  function openProductModal(product) {
    const isNew = !product;
    const p = product
      ? JSON.parse(JSON.stringify(product))
      : {
          id: "",
          category: "pochons",
          name: "",
          shortTag: "",
          badge: "",
          accentColor: "#E55B0D",
          intensity: 0,
          image: "assets/images/pochon-torrefie.jpg",
          description: "",
          ingredients: "",
          isActive: true,
          sortOrder: state.data.products.length + 1,
          variants: [
            { id: "", label: "Pochon 100g", weight: "100g", price: 0, inStock: true, popular: false },
            { id: "", label: "Pochon 500g", weight: "500g", price: 0, inStock: true, popular: false }
          ]
        };

    const drawModal = () => {
      openEditorModal(
        isNew ? "Ajouter un produit" : `Modifier — ${p.name}`,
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
                  <label class="check-inline"><input type="checkbox" data-vf="inStock" ${v.inStock ? "checked" : ""} /> Stock</label>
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
        p.variants = [...document.querySelectorAll("#variantsEditorList .variant-editor-row")].map((row, idx) => ({
          id: p.variants[idx]?.id || "",
          label: row.querySelector('[data-vf="label"]').value.trim(),
          weight: row.querySelector('[data-vf="weight"]').value.trim(),
          price: Math.max(0, Number(row.querySelector('[data-vf="price"]').value) || 0),
          inStock: row.querySelector('[data-vf="inStock"]').checked,
          popular: row.querySelector('[data-vf="popular"]').checked
        }));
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
            <input class="input" id="prBanner" value="${esc(p.bannerText || "")}" placeholder="Ex : Profitez de -20% sur nos pochons 500g jusqu'au 31 décembre !" />
          </div>
          <div class="field">
            <label for="prScope">Appliquer à</label>
            <select class="select" id="prScope">
              <option value="all" ${p.scope === "all" ? "selected" : ""}>Toute la boutique</option>
              <option value="category" ${p.scope === "category" ? "selected" : ""}>Une catégorie</option>
              <option value="product" ${p.scope === "product" ? "selected" : ""}>Un produit précis</option>
              <option value="variant" ${p.scope === "variant" ? "selected" : ""}>Un format précis (ex : 500g)</option>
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
      "Ref Wave",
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
                   <thead><tr><th>Réf.</th><th>Date</th><th>Client</th><th>Total</th><th>Paiement Wave</th><th>Statut</th><th>Détail</th></tr></thead>
                   <tbody>
                     ${rows
                       .map(
                         (o) => `
                         <tr>
                           <td><strong class="tabular">${esc(o.ref)}</strong></td>
                           <td style="font-size:0.78rem;">${fmtDate(o.createdAt)}</td>
                           <td>${esc(o.customer?.name || "")}<br/><small style="color:var(--ink-muted);">${esc(o.customer?.phone || "")}</small></td>
                           <td><strong class="tabular">${fmtPrice(o.total)}</strong>${o.discountTotal > 0 ? `<br/><small style="color:var(--red);">Promo -${fmtPrice(o.discountTotal)}</small>` : ""}</td>
                           <td>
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
                           <td><button type="button" class="btn btn-outline btn-sm" data-view-ord="${esc(o.ref)}">Voir</button></td>
                         </tr>`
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
          await refreshData();
          toast("Paiement mis à jour");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );

    el.querySelectorAll("[data-ord-sel]").forEach((sel) =>
      sel.addEventListener("change", async () => {
        try {
          await Store.updateOrderStatus(sel.dataset.ordSel, { orderStatus: sel.value });
          await refreshData();
          toast("Statut mis à jour");
        } catch (err) {
          toast("Erreur : " + err.message);
        }
      })
    );

    el.querySelectorAll("[data-view-ord]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const o = state.orders.find((x) => x.ref === btn.dataset.viewOrd);
        if (!o) return;
        openEditorModal(
          `Commande ${o.ref}`,
          `
          <div style="display:flex;flex-direction:column;gap:0.55rem;font-size:0.9rem;">
            <div><strong>Client :</strong> ${esc(o.customer?.name)} (${esc(o.customer?.phone)})</div>
            <div><strong>Zone :</strong> ${esc(o.zone?.label)}</div>
            <div><strong>Adresse :</strong> ${esc(o.customer?.address)}</div>
            ${o.customer?.note ? `<div><strong>Note :</strong> ${esc(o.customer.note)}</div>` : ""}
            ${o.waveTxRef ? `<div><strong>Réf. Wave :</strong> ${esc(o.waveTxRef)}</div>` : ""}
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
            <div style="display:flex;justify-content:space-between;"><span>Livraison</span><strong>${fmtPrice(o.deliveryFee)}</strong></div>
            <div style="display:flex;justify-content:space-between;font-size:1.1rem;"><strong>Total</strong><strong class="tabular">${fmtPrice(o.total)}</strong></div>
          </div>`
        );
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
   * 6. Contenu du site & Wave Business
   * ------------------------------------------------------------------------ */
  function renderSettings(el) {
    const { brand, wave } = state.data;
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
            <div class="field"><label for="stWa">Numéro WhatsApp (format 22507... — optionnel)</label><input class="input" id="stWa" value="${esc(brand.whatsappNumber || "")}" placeholder="Laissez vide tant que non prêt" /></div>
            <div class="field"><label for="stPhone">Téléphone affiché</label><input class="input" id="stPhone" value="${esc(brand.displayPhone || "")}" placeholder="+225 ..." /></div>
            <div class="field"><label for="stEmail">Email de contact</label><input class="input" id="stEmail" value="${esc(brand.email || "")}" /></div>
            <div class="field"><label for="stLocation">Localisation</label><input class="input" id="stLocation" value="${esc(brand.location || "Côte d'Ivoire")}" /></div>
            <div class="field"><label for="stCurrency">Devise</label><input class="input" id="stCurrency" value="${esc(brand.currency || "FCFA")}" /></div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Paiement Wave Business</h3></div>
          <div class="form-grid">
            <div class="field"><label for="stWaveName">Nom du compte marchand</label><input class="input" id="stWaveName" value="${esc(wave.merchantName || "")}" /></div>
            <div class="field"><label for="stWavePhone">Numéro Wave Business</label><input class="input" id="stWavePhone" value="${esc(wave.phoneNumber || "")}" placeholder="+225 ..." /></div>
            <div class="field full"><label for="stWaveLink">Lien marchand Wave Business (pay.wave.com/m/...)</label><input class="input" id="stWaveLink" value="${esc(wave.merchantLink || "")}" placeholder="https://pay.wave.com/m/M_ci_.../c/ci/" /></div>
            <div class="field">
              <label for="stWaveMode">Mode Wave</label>
              <select class="select" id="stWaveMode">
                <option value="merchant_link" ${wave.mode === "merchant_link" ? "selected" : ""}>Lien marchand direct (Sans serveur)</option>
                <option value="api" ${wave.mode === "api" ? "selected" : ""}>API Wave Checkout v1 (Serveur Node)</option>
              </select>
            </div>
            <div class="field"><label for="stWaveApi">Endpoint API serveur</label><input class="input" id="stWaveApi" value="${esc(wave.apiEndpoint || "/api/wave/checkout")}" /></div>
            <div class="field full"><label for="stWaveInst">Instructions affichées au client</label><textarea class="textarea" id="stWaveInst" rows="2">${esc(wave.instructions || "")}</textarea></div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Enregistrer tous les paramètres</button>
        </div>
      </form>
    `;

    document.getElementById("settingsForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.saveSettings(
          {
            name: document.getElementById("stName").value.trim(),
            slogan: document.getElementById("stSlogan").value.trim(),
            announceText: document.getElementById("stAnnounce").value.trim(),
            heroTitle: document.getElementById("stHeroTitle").value.trim(),
            heroLead: document.getElementById("stHeroLead").value.trim(),
            description: document.getElementById("stDesc").value.trim(),
            whatsappNumber: document.getElementById("stWa").value.trim(),
            displayPhone: document.getElementById("stPhone").value.trim(),
            email: document.getElementById("stEmail").value.trim(),
            location: document.getElementById("stLocation").value.trim(),
            currency: document.getElementById("stCurrency").value.trim() || "FCFA"
          },
          {
            enabled: true,
            merchantName: document.getElementById("stWaveName").value.trim(),
            phoneNumber: document.getElementById("stWavePhone").value.trim(),
            merchantLink: document.getElementById("stWaveLink").value.trim(),
            mode: document.getElementById("stWaveMode").value,
            apiEndpoint: document.getElementById("stWaveApi").value.trim(),
            instructions: document.getElementById("stWaveInst").value.trim()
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
