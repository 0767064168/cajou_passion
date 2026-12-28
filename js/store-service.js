/**
 * ============================================================================
 * CAJOU PASSION — Couche de Données Unifiée (Supabase + Repli Local)
 *                  & Moteur de Promotions par Période
 * ============================================================================
 */
(() => {
  "use strict";

  const LOCAL_KEYS = {
    store: "cajou_passion_local_store_v2",
    orders: "cajou_passion_orders_v2",
    demoSession: "cajou_passion_admin_demo_v2",
    localAdmins: "cajou_passion_local_admins_v1"
  };

  const deepClone = (v) => JSON.parse(JSON.stringify(v));

  const slugify = (str = "") =>
    String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `item-${Date.now()}`;

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // Autorise uniquement <em>, <strong>, <br> pour les titres Hero (bloque tout script / attribut XSS)
  function sanitizeRichText(raw = "") {
    const escaped = String(raw)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
    return escaped
      .replace(/&lt;(\/?)(em|strong)&gt;/gi, "<$1$2>")
      .replace(/&lt;br\s*\/?&gt;/gi, "<br />");
  }

  function isSafeUrl(raw = "") {
    const val = String(raw || "").trim();
    if (!val) return false;
    if (/^https?:\/\//i.test(val)) return true;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val)) return true;
    if (/^(assets\/|\.?\/|#)/i.test(val)) return true;
    return false;
  }

  function generateSecureOrderRef() {
    const year = new Date().getFullYear();
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let suffix = "";
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % alphabet.length];
    return `CP-${year}-${suffix}`;
  }

  /* --------------------------------------------------------------------------
   * Initialisation Supabase Client
   * ------------------------------------------------------------------------ */
  const sbCfg = window.CAJOU_SUPABASE_CONFIG || {};
  const isSupabaseConfigured = Boolean(
    sbCfg.url &&
      sbCfg.anonKey &&
      /^https?:\/\//i.test(sbCfg.url) &&
      !sbCfg.url.includes("VOTRE_") &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
  );

  const client = isSupabaseConfigured
    ? window.supabase.createClient(sbCfg.url, sbCfg.anonKey)
    : null;

  /* --------------------------------------------------------------------------
   * Moteurs de Transformation Snake_case <-> CamelCase
   * ------------------------------------------------------------------------ */
  function mapSettingsFromDb(row) {
    const def = window.CAJOU_DEFAULT_CONFIG;
    if (!row) {
      return {
        brand: deepClone(def.brand),
        wave: deepClone(def.wave),
        orange: deepClone(def.orange),
        mtn: deepClone(def.mtn)
      };
    }
    return {
      brand: {
        name: row.brand_name || def.brand.name,
        slogan: row.slogan || def.brand.slogan,
        description: row.description || def.brand.description,
        announceText: row.announce_text || def.brand.announceText,
        heroTitle: row.hero_title || def.brand.heroTitle,
        heroLead: row.hero_lead || def.brand.heroLead,
        currency: row.currency || "FCFA",
        freeDeliveryThreshold: Math.max(0, Number(row.free_delivery_threshold) || 0),
        whatsappNumber: row.whatsapp_number || "",
        whatsappMessage: row.whatsapp_message || def.brand.whatsappMessage || "",
        displayPhone: row.display_phone || "",
        email: row.email || "",
        location: row.location || "Côte d'Ivoire",
        facebookUrl: row.facebook_url || "",
        tiktokUrl: row.tiktok_url || "",
        instagramUrl: row.instagram_url || ""
      },
      wave: {
        enabled: row.wave_enabled !== false,
        mode: row.wave_mode || "merchant_link",
        merchantName: row.wave_merchant_name || row.brand_name || "Cajou Passion",
        merchantLink: row.wave_merchant_link || "",
        qrCodeUrl: row.wave_qr_url || "",
        phoneNumber: row.wave_phone || "",
        apiEndpoint: row.wave_api_endpoint || "/api/wave/checkout",
        instructions: row.wave_instructions || def.wave.instructions
      },
      orange: {
        enabled: row.orange_enabled !== false,
        merchantName: row.orange_merchant_name || row.brand_name || "Cajou Passion",
        qrCodeUrl: row.orange_qr_url || "",
        phoneNumber: row.orange_phone || "",
        instructions: row.orange_instructions || def.orange.instructions
      },
      mtn: {
        enabled: row.mtn_enabled !== false,
        merchantName: row.mtn_merchant_name || row.brand_name || "Cajou Passion",
        qrCodeUrl: row.mtn_qr_url || "",
        phoneNumber: row.mtn_phone || "",
        instructions: row.mtn_instructions || def.mtn.instructions
      }
    };
  }

  function mapPromoFromDb(r) {
    return {
      id: r.id,
      title: r.title,
      description: r.description || "",
      bannerText: r.banner_text || "",
      scope: r.scope || "all",
      targetValue: r.target_value || null,
      discountType: r.discount_type || "percent",
      discountValue: Number(r.discount_value) || 0,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      isActive: Boolean(r.is_active)
    };
  }

  function mapCouponFromDb(r) {
    return {
      id: r.id,
      code: String(r.code || "").toUpperCase(),
      description: r.description || "",
      discountType: r.discount_type || "percent",
      discountValue: Number(r.discount_value) || 0,
      minOrderAmount: Number(r.min_order_amount) || 0,
      maxUses: r.max_uses === null || r.max_uses === undefined ? null : Number(r.max_uses),
      usesCount: Number(r.uses_count) || 0,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      isActive: Boolean(r.is_active)
    };
  }

  function mapFaqFromDb(r) {
    return {
      id: r.id,
      q: r.question || "",
      a: r.answer || "",
      isActive: r.is_active !== false,
      sortOrder: Number(r.sort_order) || 0
    };
  }

  function mapReviewFromDb(r) {
    return {
      id: r.id,
      authorName: r.author_name || "",
      city: r.city || "",
      rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
      comment: r.comment || "",
      isVerified: r.is_verified !== false,
      isActive: r.is_active !== false,
      sortOrder: Number(r.sort_order) || 0
    };
  }

  function mapZoneFromDb(r) {
    return {
      id: r.id,
      label: r.label,
      fee: Number(r.fee) || 0,
      delay: r.delay || "",
      isActive: r.is_active !== false,
      sortOrder: Number(r.sort_order) || 0
    };
  }

  function mapOrderFromDb(r) {
    return {
      id: r.id,
      ref: r.order_ref,
      createdAt: r.created_at,
      customer: {
        name: r.customer_name,
        phone: r.customer_phone,
        address: r.delivery_address,
        note: r.delivery_note || ""
      },
      zone: { id: r.zone_id || "", label: r.zone_label || "" },
      items: Array.isArray(r.items) ? r.items : [],
      subtotal: Number(r.subtotal) || 0,
      discountTotal: Number(r.discount_total) || 0,
      couponCode: r.coupon_code || "",
      couponDiscount: Number(r.coupon_discount) || 0,
      deliveryFee: Number(r.delivery_fee) || 0,
      total: Number(r.total) || 0,
      waveTxRef: r.wave_tx_ref || "",
      paymentMethod: r.payment_method || "wave",
      paymentStatus: r.payment_status || "en_attente",
      orderStatus: r.order_status || "nouvelle",
      stockDecremented: Boolean(r.stock_decremented),
    };
  }

  /* --------------------------------------------------------------------------
   * Local Store Fallback (pour tester & éditer sans attendre les clés Supabase)
   * ------------------------------------------------------------------------ */
  function readLocalStore() {
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.store);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.brand && Array.isArray(parsed.products)) {
          parsed.promotions = Array.isArray(parsed.promotions) ? parsed.promotions : [];
          parsed.coupons = Array.isArray(parsed.coupons)
            ? parsed.coupons
            : deepClone(window.CAJOU_DEFAULT_CONFIG.coupons || []);
          parsed.faq = Array.isArray(parsed.faq)
            ? parsed.faq
            : deepClone(window.CAJOU_DEFAULT_CONFIG.faq || []);
          parsed.reviews = Array.isArray(parsed.reviews)
            ? parsed.reviews
            : deepClone(window.CAJOU_DEFAULT_CONFIG.reviews || []);
          parsed.deliveryZones = Array.isArray(parsed.deliveryZones) ? parsed.deliveryZones : [];
          parsed.wave = {
            ...deepClone(window.CAJOU_DEFAULT_CONFIG.wave || {}),
            ...(parsed.wave || {})
          };
          parsed.orange = {
            ...deepClone(window.CAJOU_DEFAULT_CONFIG.orange || {}),
            ...(parsed.orange || {})
          };
          if (!parsed.orange.qrCodeUrl) {
            parsed.orange.qrCodeUrl = window.CAJOU_DEFAULT_CONFIG.orange.qrCodeUrl || "";
          }
          parsed.mtn = {
            ...deepClone(window.CAJOU_DEFAULT_CONFIG.mtn || {}),
            ...(parsed.mtn || {})
          };
          if (parsed.wave.qrCodeUrl === undefined || parsed.wave.qrCodeUrl === null) {
            parsed.wave.qrCodeUrl = window.CAJOU_DEFAULT_CONFIG.wave.qrCodeUrl || "";
          }
          // Ajoute une seule fois les 2 coffrets découverte aux aperçus locaux existants
          if (!parsed.packsSeeded) {
            const defaultPacks = (window.CAJOU_DEFAULT_CONFIG.products || []).filter(
              (p) => p.category === "coffrets"
            );
            defaultPacks.forEach((pack) => {
              if (!parsed.products.some((existing) => existing.id === pack.id)) {
                parsed.products.push(deepClone(pack));
              }
            });
            parsed.packsSeeded = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Migration v15 : supprime les doublons de format (pochons, coffrets, packs) et anciens formats 500g sur coffrets/packs
          if (!parsed.v16DedupeVariants) {
            const normText = (s = "") =>
              String(s || "").replace(/[×✕]/g, "x").replace(/\s+/g, " ").trim().toLowerCase();
            parsed.products = (parsed.products || []).map((p) => {
              const seen = new Map();
              (p.variants || []).forEach((v) => {
                if (
                  (p.id === "coffret-5-saveurs" || p.id === "pack-gourmand") &&
                  (/(?:5x500g|pack-gourmand-500$|-500g$)/i.test(String(v.id || "")) ||
                    /500\s*g/i.test(String(v.label || "")))
                ) {
                  return;
                }
                const key = normText(v.weight) || normText(v.label) || `__id_${v.id}`;
                const prev = seen.get(key);
                if (!prev) {
                  seen.set(key, v);
                  return;
                }
                const prevIsLegacy = /(-500g$|5x500g|pack-gourmand-500$)/i.test(String(prev.id || ""));
                const currIsLegacy = /(-500g$|5x500g|pack-gourmand-500$)/i.test(String(v.id || ""));
                const preferCurr =
                  (Number(v.price) > 0 && !(Number(prev.price) > 0)) ||
                  ((Number(v.price) > 0) === (Number(prev.price) > 0) && prevIsLegacy && !currIsLegacy);
                seen.set(key, preferCurr ? v : prev);
              });
              return { ...p, variants: Array.from(seen.values()) };
            });
            parsed.v16DedupeVariants = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Migration v14 : Cajou Salé -> Cajou à Petit Sel
          if (!parsed.v14PetitSelMigrated) {
            const defBrand = window.CAJOU_DEFAULT_CONFIG.brand;
            if (parsed.brand?.heroLead && /Salé|Simple/i.test(parsed.brand.heroLead)) {
              parsed.brand.heroLead = defBrand.heroLead;
            }
            const defaultById = {};
            (window.CAJOU_DEFAULT_CONFIG.products || []).forEach((dp) => {
              defaultById[dp.id] = dp;
            });
            parsed.products = (parsed.products || []).map((p) => {
              if (p.id === "simple") {
                const dp = defaultById.simple;
                return { ...dp, ...p, name: dp.name, shortTag: dp.shortTag };
              }
              if (p.id === "coffret-5-saveurs") {
                const dp = defaultById["coffret-5-saveurs"];
                return { ...p, description: dp.description, ingredients: dp.ingredients };
              }
              return p;
            });
            parsed.v14PetitSelMigrated = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Migration v13 : pochons 500g -> 50g, Cajou Simple -> Cajou à Petit Sel, coffrets v2 sans recadrage
          if (!parsed.v13FormatsMigrated) {
            const defBrand = window.CAJOU_DEFAULT_CONFIG.brand;
            if (parsed.brand?.heroLead && /500g|Simple/i.test(parsed.brand.heroLead)) {
              parsed.brand.heroLead = defBrand.heroLead;
            }
            const defaultById = {};
            (window.CAJOU_DEFAULT_CONFIG.products || []).forEach((dp) => {
              defaultById[dp.id] = dp;
            });
            parsed.products = (parsed.products || []).map((p) => {
              if (p.id === "sel fin") p.id = "simple";
              if (p.id === "simple") {
                const dp = defaultById.simple;
                return { ...dp, ...p, name: dp.name, shortTag: dp.shortTag, badge: dp.badge, description: dp.description, ingredients: dp.ingredients, variants: deepClone(dp.variants) };
              }
              if (p.category === "pochons") {
                const dp = defaultById[p.id];
                const newVars = (p.variants || []).map((v) => {
                  if (v.weight === "500g" || /500g/i.test(v.label || "") || /-500g$/i.test(v.id || "")) {
                    const match = dp?.variants?.find((dv) => dv.weight === "50g");
                    return {
                      ...v,
                      id: v.id ? v.id.replace(/-500g$/i, "-50g") : `${p.id}-50g`,
                      label: "Pochon 50g",
                      weight: "50g",
                      price: match ? match.price : v.price
                    };
                  }
                  return v;
                });
                return { ...p, variants: newVars };
              }
              if (p.id === "coffret-5-saveurs" || p.id === "pack-gourmand") {
                const dp = defaultById[p.id];
                return { ...p, image: dp.image, description: dp.description, ingredients: dp.ingredients, variants: deepClone(dp.variants) };
              }
              return p;
            });
            parsed.v13FormatsMigrated = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Migration v16 : active un numéro WhatsApp par défaut tant qu'aucun numéro réel n'est renseigné
          if (!parsed.v16WaSeeded) {
            const defBrand = window.CAJOU_DEFAULT_CONFIG.brand;
            if (!parsed.brand) parsed.brand = {};
            if (!parsed.brand.whatsappNumber) parsed.brand.whatsappNumber = defBrand.whatsappNumber;
            if (!parsed.brand.whatsappMessage) parsed.brand.whatsappMessage = defBrand.whatsappMessage;
            if (!parsed.brand.displayPhone) parsed.brand.displayPhone = defBrand.displayPhone;
            parsed.v16WaSeeded = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Sécurité v18 : garantit que les 2 coffrets par défaut existent si non supprimés manuellement
          if (!parsed.v18CoffretsChecked) {
            const defPacks = (window.CAJOU_DEFAULT_CONFIG.products || []).filter((p) => p.category === "coffrets");
            defPacks.forEach((pack) => {
              if (!parsed.products.some((existing) => existing.id === pack.id || existing.category === "coffrets" && existing.name === pack.name)) {
                parsed.products.push(deepClone(pack));
              }
            });
            parsed.v18CoffretsChecked = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          // Migration v19 : seuil livraison gratuite par défaut + avis clients d'exemple
          if (!parsed.v19Seeded) {
            if (!parsed.brand) parsed.brand = {};
            if (parsed.brand.freeDeliveryThreshold === undefined || parsed.brand.freeDeliveryThreshold === null) {
              parsed.brand.freeDeliveryThreshold = window.CAJOU_DEFAULT_CONFIG.brand.freeDeliveryThreshold ?? 15000;
            }
            if (!Array.isArray(parsed.reviews) || parsed.reviews.length === 0) {
              parsed.reviews = deepClone(window.CAJOU_DEFAULT_CONFIG.reviews || []);
            }
            parsed.v19Seeded = true;
            try {
              localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(parsed));
            } catch {}
          }
          return parsed;
        }
      }
    } catch {}
    return deepClone(window.CAJOU_DEFAULT_CONFIG);
  }

  function writeLocalStore(data) {
    try {
      localStorage.setItem(LOCAL_KEYS.store, JSON.stringify(data));
    } catch (e) {
      console.warn("Erreur sauvegarde locale:", e);
    }
  }

  function readLocalOrders() {
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.orders);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function writeLocalOrders(orders) {
    try {
      localStorage.setItem(LOCAL_KEYS.orders, JSON.stringify(orders.slice(0, 200)));
    } catch {}
  }

  /* --------------------------------------------------------------------------
   * Moteur de Promotions par Période
   * ------------------------------------------------------------------------ */
  function getPromoStatus(promo, now = new Date()) {
    if (!promo || !promo.isActive) return "inactive";
    const start = promo.startsAt ? new Date(promo.startsAt) : null;
    const end = promo.endsAt ? new Date(promo.endsAt) : null;
    if (start && now < start) return "scheduled";
    if (end && now > end) return "expired";
    return "active";
  }

  function getActivePromotions(promotions = [], now = new Date()) {
    return (promotions || []).filter((p) => getPromoStatus(p, now) === "active");
  }

  function doesPromoApply(promo, product, variant) {
    if (!promo) return false;
    if (promo.scope === "all") return true;
    if (promo.scope === "category") return product && product.category === promo.targetValue;
    if (promo.scope === "product") return product && product.id === promo.targetValue;
    if (promo.scope === "variant") return variant && variant.id === promo.targetValue;
    return false;
  }

  function computeDiscountedPrice(originalPrice, promo) {
    const base = Math.max(0, Number(originalPrice) || 0);
    if (base === 0 || !promo) return { finalPrice: base, savings: 0, label: "" };
    let savings = 0;
    let label = "";
    if (promo.discountType === "percent") {
      const pct = Math.min(90, Math.max(0, Number(promo.discountValue) || 0));
      savings = Math.round((base * pct) / 100);
      label = `-${pct}%`;
    } else {
      const fixed = Math.max(0, Number(promo.discountValue) || 0);
      savings = Math.min(base, fixed);
      label = `-${fixed.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} FCFA`;
    }
    return {
      finalPrice: Math.max(0, base - savings),
      savings,
      label
    };
  }

  function getBestVariantPromo(product, variant, promotions = [], now = new Date()) {
    const active = getActivePromotions(promotions, now);
    const base = Math.max(0, Number(variant?.price) || 0);
    if (base <= 0 || active.length === 0) {
      return { originalPrice: base, finalPrice: base, savings: 0, promo: null, label: "" };
    }
    let best = { originalPrice: base, finalPrice: base, savings: 0, promo: null, label: "" };
    for (const promo of active) {
      if (!doesPromoApply(promo, product, variant)) continue;
      const calc = computeDiscountedPrice(base, promo);
      if (calc.savings > best.savings) {
        best = {
          originalPrice: base,
          finalPrice: calc.finalPrice,
          savings: calc.savings,
          promo,
          label: calc.label
        };
      }
    }
    return best;
  }

  /* --------------------------------------------------------------------------
   * Moteur de Codes Promo (Coupons)
   * ------------------------------------------------------------------------ */
  function getCouponStatus(coupon, now = new Date()) {
    if (!coupon || !coupon.isActive) return "inactive";
    if (coupon.maxUses && Number(coupon.usesCount) >= Number(coupon.maxUses)) return "exhausted";
    const start = coupon.startsAt ? new Date(coupon.startsAt) : null;
    const end = coupon.endsAt ? new Date(coupon.endsAt) : null;
    if (start && now < start) return "scheduled";
    if (end && now > end) return "expired";
    return "active";
  }

  function validateCoupon(rawCode, cartSubtotal, coupons = [], now = new Date()) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return { valid: false, error: "Veuillez saisir un code promo." };
    const found = (coupons || []).find((c) => String(c.code || "").toUpperCase() === code);
    if (!found) return { valid: false, error: "Code promo introuvable ou inactif." };
    const st = getCouponStatus(found, now);
    if (st === "inactive") return { valid: false, error: "Ce code promo n'est pas actif." };
    if (st === "scheduled") return { valid: false, error: "Ce code promo n'est pas encore valable." };
    if (st === "expired") return { valid: false, error: "Ce code promo a expiré." };
    if (st === "exhausted") return { valid: false, error: "Ce code promo a atteint sa limite d'utilisations." };
    const minAmt = Number(found.minOrderAmount) || 0;
    if (cartSubtotal < minAmt) {
      return {
        valid: false,
        error: `Commande minimum requise : ${minAmt.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} FCFA.`
      };
    }
    const calc = computeDiscountedPrice(cartSubtotal, found);
    return {
      valid: true,
      coupon: found,
      discount: calc.savings,
      label: calc.label,
      finalAmount: calc.finalPrice
    };
  }

  /* --------------------------------------------------------------------------
   * Chargement Public / Admin
   * ------------------------------------------------------------------------ */
  async function loadStoreData({ includeInactive = false } = {}) {
    if (!client) {
      const local = readLocalStore();
      const rawFaq = local.faq || window.CAJOU_DEFAULT_CONFIG.faq || [];
      const rawReviews = local.reviews || window.CAJOU_DEFAULT_CONFIG.reviews || [];
      return {
        source: "local",
        brand: local.brand,
        wave: local.wave,
        orange: local.orange || deepClone(window.CAJOU_DEFAULT_CONFIG.orange),
        mtn: local.mtn || deepClone(window.CAJOU_DEFAULT_CONFIG.mtn),
        faq: (includeInactive ? rawFaq : rawFaq.filter((f) => f.isActive !== false))
          .slice()
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
        reviews: (includeInactive ? rawReviews : rawReviews.filter((r) => r.isActive !== false))
          .slice()
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
        coupons: includeInactive
          ? local.coupons || []
          : (local.coupons || []).filter((c) => c.isActive),
        deliveryZones: includeInactive
          ? local.deliveryZones
          : local.deliveryZones.filter((z) => z.isActive !== false),
        promotions: includeInactive
          ? local.promotions
          : local.promotions.filter((p) => p.isActive),
        products: (includeInactive
          ? local.products
          : local.products.filter((p) => p.isActive !== false)
        ).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      };
    }

    try {
      const [settingsRes, productsRes, variantsRes, promosRes, zonesRes, couponsRes, faqRes, reviewsRes] = await Promise.all([
        client.from("site_settings").select("*").eq("id", "default").maybeSingle(),
        client.from("products").select("*").order("sort_order", { ascending: true }),
        client.from("product_variants").select("*").order("sort_order", { ascending: true }),
        client.from("promotions").select("*").order("created_at", { ascending: false }),
        client.from("delivery_zones").select("*").order("sort_order", { ascending: true }),
        client.from("coupon_codes").select("*").order("created_at", { ascending: false }),
        client.from("faq_items").select("*").order("sort_order", { ascending: true }),
        client.from("customer_reviews").select("*").order("sort_order", { ascending: true })
      ]);

      if (productsRes.error) throw productsRes.error;
      if (variantsRes.error) throw variantsRes.error;

      const dedupeVariants = (list = []) => {
        const byKey = new Map();
        const isLegacyId = (id = "") =>
          /(?:^(?:piment|poivre|curcuma|torrefie|simple)-500g$|5x500g|pack-gourmand-500$)/i.test(String(id || ""));
        const isObsoletePack500g = (productId, v) =>
          (productId === "coffret-5-saveurs" || productId === "pack-gourmand") &&
          (/(?:5x500g|pack-gourmand-500$|-500g$)/i.test(String(v.id || "")) ||
            /500\s*g/i.test(String(v.label || "")));
        const normalizeText = (s = "") =>
          String(s || "").replace(/[×✕]/g, "x").replace(/\s+/g, " ").trim().toLowerCase();

        list.forEach((v) => {
          if (isObsoletePack500g(v.productId || "", v)) return;
          const normWeight = normalizeText(v.weight);
          const normLabel = normalizeText(v.label);
          // Regroupe par poids normalisé (si présent), sinon par libellé normalisé
          const key = normWeight || normLabel || `__id_${v.id}`;
          const prev = byKey.get(key);
          if (!prev) {
            byKey.set(key, v);
            return;
          }
          const prevIsLegacy = isLegacyId(prev.id);
          const currIsLegacy = isLegacyId(v.id);
          // Préfère un prix renseigné (> 0), puis l'ID canonique non obsolète
          const preferCurr =
            (v.price > 0 && !(prev.price > 0)) ||
            ((v.price > 0) === (prev.price > 0) && prevIsLegacy && !currIsLegacy);
          if (preferCurr) {
            byKey.set(key, {
              ...v,
              stockQty: v.stockQty !== null && v.stockQty !== undefined ? v.stockQty : prev.stockQty
            });
          } else if (prev.stockQty === null || prev.stockQty === undefined) {
            byKey.set(key, { ...prev, stockQty: v.stockQty });
          }
        });
        return Array.from(byKey.values());
      };

      const { brand, wave, orange, mtn } = mapSettingsFromDb(settingsRes.data);
      const variantsByProd = {};
      (variantsRes.data || []).forEach((v) => {
        if (!variantsByProd[v.product_id]) variantsByProd[v.product_id] = [];
        variantsByProd[v.product_id].push({
          id: v.id,
          productId: v.product_id,
          label: v.label,
          weight: v.weight || "",
          price: Number(v.price) || 0,
          inStock: v.in_stock !== false,
          stockQty: v.stock_qty === null || v.stock_qty === undefined ? null : Math.max(0, Number(v.stock_qty)),
          popular: Boolean(v.is_popular),
          sortOrder: Number(v.sort_order) || 0
        });
      });
      Object.keys(variantsByProd).forEach((pid) => {
        variantsByProd[pid] = dedupeVariants(variantsByProd[pid]);
      });

      let products = (productsRes.data || []).map((p) => ({
        id: p.id,
        category: p.category || "pochons",
        name: p.name,
        shortTag: p.short_tag || "",
        badge: p.badge || "",
        accentColor: p.accent_color || "#E55B0D",
        intensity: Number(p.intensity) || 0,
        image: p.image_url || "assets/images/pochon-torrefie.jpg",
        description: p.description || "",
        ingredients: p.ingredients || "",
        isActive: p.is_active !== false,
        sortOrder: Number(p.sort_order) || 0,
        variants: variantsByProd[p.id] || []
      }));
      if (!includeInactive) products = products.filter((p) => p.isActive);

      let promotions = (promosRes.data || []).map(mapPromoFromDb);
      if (!includeInactive) promotions = promotions.filter((p) => p.isActive);

      let deliveryZones = (zonesRes.data || []).map(mapZoneFromDb);
      if (!includeInactive) deliveryZones = deliveryZones.filter((z) => z.isActive);

      let coupons = couponsRes.error ? [] : (couponsRes.data || []).map(mapCouponFromDb);
      if (!includeInactive) coupons = coupons.filter((c) => c.isActive);

      let faq = faqRes.error || !faqRes.data?.length
        ? deepClone(window.CAJOU_DEFAULT_CONFIG.faq)
        : faqRes.data.map(mapFaqFromDb);
      if (!includeInactive) faq = faq.filter((f) => f.isActive !== false);

      let reviews = reviewsRes.error || !reviewsRes.data?.length
        ? deepClone(window.CAJOU_DEFAULT_CONFIG.reviews || [])
        : reviewsRes.data.map(mapReviewFromDb);
      if (!includeInactive) reviews = reviews.filter((r) => r.isActive !== false);

      return {
        source: "supabase",
        brand,
        wave,
        orange,
        mtn,
        faq,
        reviews,
        coupons,
        deliveryZones,
        promotions,
        products
      };
    } catch (err) {
      console.error("Erreur lecture Supabase, bascule locale :", err);
      const local = readLocalStore();
      return {
        source: "local-fallback",
        error: err.message,
        brand: local.brand,
        wave: local.wave,
        orange: local.orange || deepClone(window.CAJOU_DEFAULT_CONFIG.orange),
        mtn: local.mtn || deepClone(window.CAJOU_DEFAULT_CONFIG.mtn),
        faq: (local.faq || window.CAJOU_DEFAULT_CONFIG.faq).filter((f) => includeInactive || f.isActive !== false),
        reviews: (local.reviews || window.CAJOU_DEFAULT_CONFIG.reviews || []).filter((r) => includeInactive || r.isActive !== false),
        coupons: (local.coupons || []).filter((c) => includeInactive || c.isActive),
        deliveryZones: local.deliveryZones.filter((z) => includeInactive || z.isActive !== false),
        promotions: local.promotions.filter((p) => includeInactive || p.isActive),
        products: local.products.filter((p) => includeInactive || p.isActive !== false)
      };
    }
  }

  /* --------------------------------------------------------------------------
   * Commandes (Création publique + Gestion admin)
   * ------------------------------------------------------------------------ */
  async function decrementOrderStock(orderOrRef) {
    const ref = typeof orderOrRef === "string" ? orderOrRef.trim() : String(orderOrRef?.ref || "").trim();
    if (!ref) return false;
    if (client) {
      try {
        const { data, error } = await client.rpc("decrement_order_stock", { p_ref: ref });
        if (error) {
          console.warn("Décrémentation stock Supabase ignorée :", error.message || error);
          return false;
        }
        return Boolean(data);
      } catch (err) {
        console.warn("Décrémentation stock Supabase échouée :", err);
        return false;
      }
    }

    const orders = readLocalOrders();
    const oIdx = orders.findIndex((o) => String(o.ref || "").toUpperCase() === ref.toUpperCase());
    const targetOrder = oIdx !== -1 ? orders[oIdx] : (typeof orderOrRef === "object" ? orderOrRef : null);
    if (!targetOrder || targetOrder.stockDecremented) return false;

    const store = readLocalStore();
    let changed = false;
    (targetOrder.items || []).forEach((it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      if (!qty) return;
      for (const p of store.products || []) {
        const v = (p.variants || []).find(
          (vr) =>
            (it.variantId && vr.id === it.variantId) ||
            (!it.variantId && p.name === it.name && vr.label === it.variant)
        );
        if (v && v.stockQty !== null && v.stockQty !== undefined) {
          const next = Math.max(0, Number(v.stockQty) - qty);
          v.stockQty = next;
          if (next === 0) v.inStock = false;
          changed = true;
          break;
        }
      }
    });
    if (changed) writeLocalStore(store);

    if (oIdx !== -1) {
      orders[oIdx] = { ...orders[oIdx], stockDecremented: true };
      writeLocalOrders(orders);
    }
    return true;
  }

  async function restoreOrderStock(orderOrRef) {
    const ref = typeof orderOrRef === "string" ? orderOrRef.trim() : String(orderOrRef?.ref || "").trim();
    if (!ref) return false;
    if (client) {
      const { data, error } = await client.rpc("restore_order_stock", { p_ref: ref });
      if (error) throw error;
      return Boolean(data);
    }

    const orders = readLocalOrders();
    const oIdx = orders.findIndex((o) => String(o.ref || "").toUpperCase() === ref.toUpperCase());
    const targetOrder = oIdx !== -1 ? orders[oIdx] : (typeof orderOrRef === "object" ? orderOrRef : null);
    if (!targetOrder || !targetOrder.stockDecremented) return false;

    const store = readLocalStore();
    let changed = false;
    (targetOrder.items || []).forEach((it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      if (!qty) return;
      for (const p of store.products || []) {
        const v = (p.variants || []).find(
          (vr) =>
            (it.variantId && vr.id === it.variantId) ||
            (!it.variantId && p.name === it.name && vr.label === it.variant)
        );
        if (v && v.stockQty !== null && v.stockQty !== undefined) {
          v.stockQty = Math.max(0, Number(v.stockQty) + qty);
          v.inStock = true;
          changed = true;
          break;
        }
      }
    });
    if (changed) writeLocalStore(store);

    if (oIdx !== -1) {
      orders[oIdx] = { ...orders[oIdx], stockDecremented: false };
      writeLocalOrders(orders);
    }
    return true;
  }

  async function ensureLoyaltyMember({ name = "", phone = "", referralCode = "" } = {}) {
    if (client) {
      const { data, error } = await client.rpc("ensure_loyalty_member", {
        p_name: String(name).trim(),
        p_phone: String(phone).trim(),
        p_referral_code: String(referralCode).trim()
      });
      if (error) throw error;
      return data || null;
    }
    const store = readLocalStore();
    store.loyaltyMembers = store.loyaltyMembers || [];
    const cleanPhone = String(phone).replace(/\D/g, "");
    let member = store.loyaltyMembers.find((m) => m.phone === cleanPhone);
    if (!member) {
      const codeSeed = `${cleanPhone}-${Date.now()}`;
      member = {
        id: slugify(codeSeed),
        name: String(name).trim(),
        phone: cleanPhone,
        referralCode: `CP-${slugify(cleanPhone).replace(/[^A-Z0-9]/gi, "").slice(-6).toUpperCase()}`,
        pointsBalance: 0,
        lifetimePoints: 0,
        referredBy: String(referralCode).trim().toUpperCase() || null,
        isActive: true
      };
      store.loyaltyMembers.push(member);
      writeLocalStore(store);
    }
    return member;
  }

  async function redeemLoyaltyPoints({ phone = "", points = 0, orderRef = "" } = {}) {
    if (client) {
      const { data, error } = await client.rpc("redeem_loyalty_points", {
        p_phone: String(phone).trim(),
        p_points: Number(points) || 0,
        p_order_ref: String(orderRef).trim()
      });
      if (error) throw error;
      return Number(data) || 0;
    }
    const store = readLocalStore();
    store.loyaltyMembers = store.loyaltyMembers || [];
    const cleanPhone = String(phone).replace(/\D/g, "");
    const member = store.loyaltyMembers.find((m) => m.phone === cleanPhone);
    const requested = Math.max(0, Number(points) || 0);
    if (!member || requested < 100 || member.pointsBalance < requested) return 0;
    member.pointsBalance -= requested;
    writeLocalStore(store);
    return requested;
  }

  async function createOrder(order) {
    if (client) {
      // Passe exclusivement par la RPC sécurisée (recalcul serveur des prix, promos, coupon, livraison & stock)
      const payload = {
        customer: {
          name: order.customer?.name || "",
          phone: order.customer?.phone || "",
          address: order.customer?.address || "",
          note: order.customer?.note || ""
        },
        zoneId: order.zone?.id || "",
        couponCode: order.couponCode || "",
        waveTxRef: order.waveTxRef || "",
        loyaltyPhone: order.loyaltyPhone || "",
        paymentMethod: ["wave", "orange", "mtn"].includes(order.paymentMethod) ? order.paymentMethod : "wave",
        items: (order.items || []).map((it) => ({
          variantId: it.variantId || "",
          qty: Number(it.qty) || 0
        }))
      };
      const { data, error } = await client.rpc("create_order_secure", { p_payload: payload });
      if (error || !data) {
        const msg = error?.message || "Impossible d'enregistrer votre commande sur le serveur.";
        throw new Error(msg);
      }
      const savedOrder = {
        ...order,
        ...data,
        zone: data.zone || order.zone,
        customer: data.customer || order.customer
      };
      const history = readLocalOrders();
      history.unshift(savedOrder);
      writeLocalOrders(history);
      return savedOrder;
    }

    // Mode aperçu local : vérifie & décrémente le stock + consomme le coupon localement
    const localOrder = {
      ...order,
      ref: order.ref && String(order.ref).length >= 10 ? order.ref : generateSecureOrderRef(),
      paymentMethod: ["wave", "orange", "mtn"].includes(order.paymentMethod) ? order.paymentMethod : "wave",
      paymentStatus: "en_attente",
      orderStatus: "nouvelle",
      stockDecremented: false
    };
    if (localOrder.couponCode) {
      const store = readLocalStore();
      const cIdx = (store.coupons || []).findIndex(
        (c) => String(c.code || "").toUpperCase() === String(localOrder.couponCode).toUpperCase()
      );
      if (cIdx !== -1) {
        store.coupons[cIdx].usesCount = (Number(store.coupons[cIdx].usesCount) || 0) + 1;
        writeLocalStore(store);
      }
    }
    const history = readLocalOrders();
    history.unshift(localOrder);
    writeLocalOrders(history);
    await decrementOrderStock(localOrder.ref);
    return localOrder;
  }

  async function listOrders({ maxRows = 2000 } = {}) {
    if (client) {
      const pageSize = 500;
      const all = [];
      let from = 0;
      while (all.length < maxRows) {
        const to = from + pageSize - 1;
        const { data, error } = await client
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, to);
        if (error) throw error;
        const batch = data || [];
        all.push(...batch.map(mapOrderFromDb));
        if (batch.length < pageSize) break;
        from += pageSize;
      }
      return all.slice(0, maxRows);
    }
    return readLocalOrders();
  }

  async function updateOrderStatus(orderRefOrId, patch) {
    const key = String(orderRefOrId || "").trim();
    if (!key) throw new Error("Identifiant de commande manquant.");
    if (client) {
      const dbPatch = {};
      if (patch.orderStatus) dbPatch.order_status = patch.orderStatus;
      if (patch.paymentStatus) dbPatch.payment_status = patch.paymentStatus;
      const col = UUID_RE.test(key) ? "id" : "order_ref";
      const { error } = await client
        .from("orders")
        .update(dbPatch)
        .eq(col, key);
      if (error) throw error;
      return;
    }
    const orders = readLocalOrders();
    const idx = orders.findIndex((o) => o.id === key || o.ref === key);
    if (idx !== -1) {
      orders[idx] = { ...orders[idx], ...patch };
      writeLocalOrders(orders);
    }
  }

  async function updateOrderWaveRef(orderRef, waveTxRef) {
    const cleanRef = String(orderRef || "").trim();
    const cleanTx = String(waveTxRef || "").trim().slice(0, 80);
    if (!cleanRef || !cleanTx) return;
    if (client) {
      const { error } = await client.rpc("set_order_wave_ref", {
        p_ref: cleanRef,
        p_tx_ref: cleanTx
      });
      if (error) console.warn("Impossible d'enregistrer la réf. Wave :", error);
      return;
    }
    const orders = readLocalOrders();
    const idx = orders.findIndex((o) => o.ref === cleanRef);
    if (idx !== -1) {
      orders[idx] = { ...orders[idx], waveTxRef: cleanTx };
      writeLocalOrders(orders);
    }
  }

  async function trackOrder(orderRef) {
    const cleanRef = String(orderRef || "").trim().toUpperCase();
    if (!cleanRef) return null;
    if (client) {
      const { data, error } = await client.rpc("track_order", { p_ref: cleanRef });
      if (error) throw error;
      return data || null;
    }
    const orders = readLocalOrders();
    const found = orders.find((o) => String(o.ref || "").toUpperCase() === cleanRef);
    if (!found) return null;
    return {
      ref: found.ref,
      createdAt: found.createdAt,
      orderStatus: found.orderStatus || "nouvelle",
      paymentMethod: found.paymentMethod || "wave",
      paymentStatus: found.paymentStatus || "en_attente",
      zoneLabel: found.zone?.label || "Côte d'Ivoire",
      items: found.items || [],
      subtotal: Number(found.subtotal) || 0,
      discountTotal: Number(found.discountTotal) || 0,
      couponCode: found.couponCode || "",
      couponDiscount: Number(found.couponDiscount) || 0,
      deliveryFee: Number(found.deliveryFee) || 0,
      total: Number(found.total) || 0,
      waveTxRef: found.waveTxRef || ""
    };
  }

  /* --------------------------------------------------------------------------
   * Auth Admin (Supabase Auth ou Mode Aperçu local)
   * ------------------------------------------------------------------------ */
  async function getSession() {
    if (!client) {
      const demo = localStorage.getItem(LOCAL_KEYS.demoSession);
      return demo ? { mode: "local", email: "apercu@cajoupassion.ci" } : null;
    }
    const { data } = await client.auth.getSession();
    if (!data?.session?.user) return null;
    return {
      mode: "supabase",
      user: data.session.user,
      email: data.session.user.email
    };
  }

  async function signIn(email, password) {
    if (!client) throw new Error("Supabase n'est pas encore configuré dans js/supabase-config.js");
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    // Vérifie si l'utilisateur est bien enregistré comme admin dans admin_profiles
    const { data: profile, error: profErr } = await client
      .from("admin_profiles")
      .select("role, full_name")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (profErr || !profile) {
      await client.auth.signOut();
      throw new Error(
        "Ce compte n'est pas encore autorisé comme administrateur. Ajoutez son UUID dans la table `admin_profiles` (voir supabase/schema.sql)."
      );
    }
    return { mode: "supabase", user: data.user, email: data.user.email, profile };
  }

  function enterLocalDemo() {
    localStorage.setItem(LOCAL_KEYS.demoSession, "1");
    return { mode: "local", email: "apercu@cajoupassion.ci" };
  }

  async function signOut() {
    localStorage.removeItem(LOCAL_KEYS.demoSession);
    if (client) await client.auth.signOut();
  }

  async function requestPasswordReset(email) {
    if (!client) throw new Error("Connexion au serveur non disponible en mode Aperçu local.");
    const cleanEmail = String(email || "").trim();
    if (!cleanEmail) throw new Error("Veuillez saisir votre email administrateur.");
    const redirectTo =
      typeof window !== "undefined" && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : undefined;
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, redirectTo ? { redirectTo } : undefined);
    if (error) throw error;
  }

  async function changePassword(newPassword) {
    const pwd = String(newPassword || "");
    if (pwd.length < 8) {
      throw new Error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
    }
    if (!client) {
      return { mode: "local", message: "Mot de passe mis à jour en mode local (créez votre compte en ligne pour la synchronisation)." };
    }
    const { error } = await client.auth.updateUser({ password: pwd });
    if (error) throw error;
    return { mode: "supabase", message: "Votre mot de passe a été modifié avec succès." };
  }

  function readLocalAdmins() {
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.localAdmins);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        user_id: "local-owner",
        email: "apercu@cajoupassion.ci",
        full_name: "Administrateur principal",
        role: "admin",
        created_at: new Date().toISOString()
      }
    ];
  }

  function writeLocalAdmins(list) {
    try {
      localStorage.setItem(LOCAL_KEYS.localAdmins, JSON.stringify(list));
    } catch {}
  }

  async function listAdmins() {
    if (!client) {
      return { active: readLocalAdmins(), pending: [] };
    }
    const [activeRes, pendingRes] = await Promise.all([
      client.from("admin_profiles").select("user_id, email, full_name, role, created_at").order("created_at", { ascending: true }),
      client.from("pending_admins").select("email, full_name, role, created_at").order("created_at", { ascending: false })
    ]);
    if (activeRes.error) throw activeRes.error;
    return {
      active: activeRes.data || [],
      pending: pendingRes.error ? [] : (pendingRes.data || [])
    };
  }

  async function createAdminAccount({ email, fullName, role = "admin", password = "" }) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanName = String(fullName || "Administrateur").trim() || "Administrateur";
    const cleanRole = role === "staff" ? "staff" : "admin";
    const cleanPwd = String(password || "");

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Veuillez saisir une adresse email valide.");
    }
    if (cleanPwd && cleanPwd.length < 8) {
      throw new Error("Le mot de passe provisoire doit contenir au moins 8 caractères.");
    }

    if (!client) {
      const list = readLocalAdmins();
      const exists = list.find((a) => a.email.toLowerCase() === cleanEmail);
      if (exists) {
        exists.full_name = cleanName;
        exists.role = cleanRole;
      } else {
        list.push({
          user_id: `local-${Date.now()}`,
          email: cleanEmail,
          full_name: cleanName,
          role: cleanRole,
          created_at: new Date().toISOString()
        });
      }
      writeLocalAdmins(list);
      return { status: "active", email: cleanEmail, full_name: cleanName, role: cleanRole, mode: "local" };
    }

    // 1. Pré-autorise l'email dans pending_admins (ou active directement s'il existe déjà dans auth.users)
    const { data: preData, error: preErr } = await client.rpc("add_admin_by_email", {
      p_email: cleanEmail,
      p_full_name: cleanName,
      p_role: cleanRole
    });
    if (preErr) throw preErr;
    if (preData?.status === "active") {
      return { ...preData, alreadyExisted: true };
    }

    // 2. Si un mot de passe provisoire est fourni, crée le compte via un client temporaire sans déconnecter l'admin actuel
    if (cleanPwd) {
      const tempClient = window.supabase.createClient(sbCfg.url, sbCfg.anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: "cajou_temp_signup_ignore"
        }
      });
      const { error: signErr } = await tempClient.auth.signUp({
        email: cleanEmail,
        password: cleanPwd,
        options: { data: { full_name: cleanName } }
      });
      if (signErr) {
        // L'invitation reste enregistrée dans pending_admins
        throw new Error(`Invitation enregistrée, mais création du compte refusée : ${signErr.message}`);
      }
      // Promotion immédiate si la confirmation email n'est pas bloquante
      const { data: postData } = await client.rpc("add_admin_by_email", {
        p_email: cleanEmail,
        p_full_name: cleanName,
        p_role: cleanRole
      });
      if (postData?.status === "active") {
        return { ...postData, createdNow: true };
      }
      return { status: "pending", email: cleanEmail, full_name: cleanName, role: cleanRole, needsEmailConfirm: true };
    }

    return { status: "pending", email: cleanEmail, full_name: cleanName, role: cleanRole };
  }

  async function removeAdmin({ userId = "", email = "", isPending = false }) {
    if (!client) {
      const list = readLocalAdmins().filter((a) => a.user_id !== userId && a.email !== email);
      writeLocalAdmins(list);
      return;
    }
    if (isPending) {
      const { error } = await client.rpc("delete_pending_admin", { p_email: email });
      if (error) throw error;
    } else {
      const { error } = await client.rpc("delete_admin_profile", { p_user_id: userId });
      if (error) throw error;
    }
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Produits & Variantes
   * ------------------------------------------------------------------------ */
  async function saveProduct(product) {
    const cleanId = product.id ? slugify(product.id) : slugify(product.name);
    const normalized = {
      ...product,
      id: cleanId,
      variants: (product.variants || []).map((v, idx) => {
        const hasStockQty = v.stockQty !== "" && v.stockQty !== null && v.stockQty !== undefined && !isNaN(Number(v.stockQty));
        const stockQty = hasStockQty ? Math.max(0, Math.round(Number(v.stockQty))) : null;
        return {
          id: v.id ? slugify(v.id) : `${cleanId}-${slugify(v.weight || v.label || idx)}`,
          label: v.label || `Format ${v.weight || idx + 1}`,
          weight: v.weight || "",
          price: Math.max(0, Math.round(Number(v.price) || 0)),
          inStock: stockQty === 0 ? false : v.inStock !== false,
          stockQty,
          popular: Boolean(v.popular),
          sortOrder: idx + 1
        };
      })
    };

    if (client) {
      const { error: prodErr } = await client.from("products").upsert({
        id: normalized.id,
        category: normalized.category || "pochons",
        name: normalized.name,
        short_tag: normalized.shortTag || "",
        badge: normalized.badge || "",
        accent_color: normalized.accentColor || "#E55B0D",
        intensity: Number(normalized.intensity) || 0,
        image_url: normalized.image || "",
        description: normalized.description || "",
        ingredients: normalized.ingredients || "",
        is_active: normalized.isActive !== false,
        sort_order: Number(normalized.sortOrder) || 0
      });
      if (prodErr) throw prodErr;

      // Sync variants : supprime ceux retirés puis upsert les restants
      const { data: existing } = await client
        .from("product_variants")
        .select("id")
        .eq("product_id", normalized.id);
      const keepIds = new Set(normalized.variants.map((v) => v.id));
      const toDelete = (existing || []).map((e) => e.id).filter((id) => !keepIds.has(id));
      if (toDelete.length > 0) {
        await client.from("product_variants").delete().in("id", toDelete);
      }

      if (normalized.variants.length > 0) {
        const { error: varErr } = await client.from("product_variants").upsert(
          normalized.variants.map((v) => ({
            id: v.id,
            product_id: normalized.id,
            label: v.label,
            weight: v.weight,
            price: v.price,
            in_stock: v.inStock,
            stock_qty: v.stockQty,
            is_popular: v.popular,
            sort_order: v.sortOrder
          }))
        );
        if (varErr) throw varErr;
      }
      return normalized;
    }

    const store = readLocalStore();
    const idx = store.products.findIndex((p) => p.id === normalized.id);
    if (idx === -1) store.products.push(normalized);
    else store.products[idx] = normalized;
    writeLocalStore(store);
    return normalized;
  }

  async function deleteProduct(productId) {
    if (client) {
      const { error } = await client.from("products").delete().eq("id", productId);
      if (error) throw error;
      return;
    }
    const store = readLocalStore();
    store.products = store.products.filter((p) => p.id !== productId);
    writeLocalStore(store);
  }

  async function uploadProductImage(file) {
    if (!file) throw new Error("Aucun fichier sélectionné");
    if (client) {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const fileName = `${Date.now()}-${slugify(file.name.replace(/\.[^.]+$/, ""))}.${ext}`;
      const bucket = sbCfg.storageBucket || "product-images";
      const { error } = await client.storage.from(bucket).upload(fileName, file, {
        cacheControl: "3600",
        upsert: false
      });
      if (error) throw error;
      const { data } = client.storage.from(bucket).getPublicUrl(fileName);
      return data.publicUrl;
    }
    // En mode aperçu local : convertit en data URL compressé pour prévisualisation instantanée
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Impossible de lire l'image"));
      reader.readAsDataURL(file);
    });
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Promotions
   * ------------------------------------------------------------------------ */
  async function savePromotion(promo) {
    const payload = {
      id: promo.id || undefined,
      title: promo.title,
      description: promo.description || "",
      bannerText: promo.bannerText || "",
      scope: promo.scope || "all",
      targetValue: promo.scope === "all" ? null : promo.targetValue || null,
      discountType: promo.discountType || "percent",
      discountValue: Math.max(1, Math.round(Number(promo.discountValue) || 0)),
      startsAt: new Date(promo.startsAt).toISOString(),
      endsAt: new Date(promo.endsAt).toISOString(),
      isActive: promo.isActive !== false
    };

    if (client) {
      const row = {
        title: payload.title,
        description: payload.description,
        banner_text: payload.bannerText,
        scope: payload.scope,
        target_value: payload.targetValue,
        discount_type: payload.discountType,
        discount_value: payload.discountValue,
        starts_at: payload.startsAt,
        ends_at: payload.endsAt,
        is_active: payload.isActive
      };
      if (payload.id && /^[0-9a-f-]{36}$/i.test(payload.id)) {
        const { data, error } = await client
          .from("promotions")
          .update(row)
          .eq("id", payload.id)
          .select()
          .single();
        if (error) throw error;
        return mapPromoFromDb(data);
      }
      const { data, error } = await client.from("promotions").insert(row).select().single();
      if (error) throw error;
      return mapPromoFromDb(data);
    }

    const store = readLocalStore();
    store.promotions = Array.isArray(store.promotions) ? store.promotions : [];
    const finalId = payload.id || `promo-${Date.now()}`;
    const saved = { ...payload, id: finalId };
    const idx = store.promotions.findIndex((p) => p.id === finalId);
    if (idx === -1) store.promotions.unshift(saved);
    else store.promotions[idx] = saved;
    writeLocalStore(store);
    return saved;
  }

  async function deletePromotion(promoId) {
    if (client) {
      const { error } = await client.from("promotions").delete().eq("id", promoId);
      if (error) throw error;
      return;
    }
    const store = readLocalStore();
    store.promotions = (store.promotions || []).filter((p) => p.id !== promoId);
    writeLocalStore(store);
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Zones de livraison
   * ------------------------------------------------------------------------ */
  async function saveDeliveryZones(zones) {
    const cleaned = zones.map((z, idx) => ({
      id: z.id ? slugify(z.id) : slugify(z.label || `zone-${idx + 1}`),
      label: z.label,
      fee: Math.max(0, Math.round(Number(z.fee) || 0)),
      delay: z.delay || "",
      isActive: z.isActive !== false,
      sortOrder: idx + 1
    }));

    if (client) {
      const { data: existing } = await client.from("delivery_zones").select("id");
      const keep = new Set(cleaned.map((z) => z.id));
      const toDelete = (existing || []).map((e) => e.id).filter((id) => !keep.has(id));
      if (toDelete.length > 0) {
        await client.from("delivery_zones").delete().in("id", toDelete);
      }
      if (cleaned.length > 0) {
        const { error } = await client.from("delivery_zones").upsert(
          cleaned.map((z) => ({
            id: z.id,
            label: z.label,
            fee: z.fee,
            delay: z.delay,
            is_active: z.isActive,
            sort_order: z.sortOrder
          }))
        );
        if (error) throw error;
      }
      return cleaned;
    }

    const store = readLocalStore();
    store.deliveryZones = cleaned;
    writeLocalStore(store);
    return cleaned;
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Paramètres Généraux du Site & Wave Business
   * ------------------------------------------------------------------------ */
  async function saveSettings(brand, wave, extras = {}) {
    const orange = extras?.orange || null;
    const mtn = extras?.mtn || null;
    if (client) {
      const payload = {
        id: "default",
        brand_name: brand.name,
        slogan: brand.slogan,
        description: brand.description,
        announce_text: brand.announceText || "",
        hero_title: brand.heroTitle || "",
        hero_lead: brand.heroLead || "",
        currency: brand.currency || "FCFA",
        free_delivery_threshold: Math.max(0, Math.round(Number(brand.freeDeliveryThreshold) || 0)),
        whatsapp_number: brand.whatsappNumber || "",
        whatsapp_message: brand.whatsappMessage || "",
        display_phone: brand.displayPhone || "",
        email: brand.email || "",
        location: brand.location || "Côte d'Ivoire",
        facebook_url: brand.facebookUrl || "",
        tiktok_url: brand.tiktokUrl || "",
        instagram_url: brand.instagramUrl || "",
        wave_enabled: wave.enabled !== false,
        wave_mode: wave.mode || "merchant_link",
        wave_merchant_name: wave.merchantName || brand.name,
        wave_merchant_link: wave.merchantLink || "",
        wave_qr_url: wave.qrCodeUrl || "",
        wave_phone: wave.phoneNumber || "",
        wave_api_endpoint: wave.apiEndpoint || "/api/wave/checkout",
        wave_instructions: wave.instructions || ""
      };
      if (orange) {
        payload.orange_enabled = orange.enabled !== false;
        payload.orange_merchant_name = orange.merchantName || brand.name;
        payload.orange_phone = orange.phoneNumber || "";
        payload.orange_qr_url = orange.qrCodeUrl || "";
        payload.orange_instructions = orange.instructions || "";
      }
      if (mtn) {
        payload.mtn_enabled = mtn.enabled !== false;
        payload.mtn_merchant_name = mtn.merchantName || brand.name;
        payload.mtn_phone = mtn.phoneNumber || "";
        payload.mtn_qr_url = mtn.qrCodeUrl || "";
        payload.mtn_instructions = mtn.instructions || "";
      }
      const { error } = await client.from("site_settings").upsert(payload);
      if (error) throw error;
      return;
    }

    const store = readLocalStore();
    store.brand = { ...store.brand, ...brand };
    store.wave = { ...store.wave, ...wave };
    if (orange) store.orange = { ...(store.orange || {}), ...orange };
    if (mtn) store.mtn = { ...(store.mtn || {}), ...mtn };
    writeLocalStore(store);
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Codes Promo (Coupons)
   * ------------------------------------------------------------------------ */
  async function saveCoupon(coupon) {
    const cleanCode = String(coupon.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!cleanCode) throw new Error("Le code promo est obligatoire.");

    const payload = {
      id: coupon.id || undefined,
      code: cleanCode,
      description: coupon.description || "",
      discountType: coupon.discountType || "percent",
      discountValue: Math.max(1, Math.round(Number(coupon.discountValue) || 0)),
      minOrderAmount: Math.max(0, Math.round(Number(coupon.minOrderAmount) || 0)),
      maxUses:
        coupon.maxUses === "" || coupon.maxUses === null || coupon.maxUses === undefined
          ? null
          : Math.max(1, Math.round(Number(coupon.maxUses))),
      usesCount: Math.max(0, Math.round(Number(coupon.usesCount) || 0)),
      startsAt: new Date(coupon.startsAt).toISOString(),
      endsAt: new Date(coupon.endsAt).toISOString(),
      isActive: coupon.isActive !== false
    };

    if (client) {
      const row = {
        code: payload.code,
        description: payload.description,
        discount_type: payload.discountType,
        discount_value: payload.discountValue,
        min_order_amount: payload.minOrderAmount,
        max_uses: payload.maxUses,
        starts_at: payload.startsAt,
        ends_at: payload.endsAt,
        is_active: payload.isActive
      };
      if (payload.id && /^[0-9a-f-]{36}$/i.test(payload.id)) {
        const { data, error } = await client
          .from("coupon_codes")
          .update(row)
          .eq("id", payload.id)
          .select()
          .single();
        if (error) throw error;
        return mapCouponFromDb(data);
      }
      const { data, error } = await client.from("coupon_codes").insert(row).select().single();
      if (error) throw error;
      return mapCouponFromDb(data);
    }

    const store = readLocalStore();
    store.coupons = Array.isArray(store.coupons) ? store.coupons : [];
    const finalId = payload.id || `coupon-${Date.now()}`;
    const dup = store.coupons.find(
      (c) => c.code.toUpperCase() === cleanCode && c.id !== finalId
    );
    if (dup) throw new Error(`Le code promo « ${cleanCode} » existe déjà.`);
    const saved = { ...payload, id: finalId };
    const idx = store.coupons.findIndex((c) => c.id === finalId);
    if (idx === -1) store.coupons.unshift(saved);
    else store.coupons[idx] = saved;
    writeLocalStore(store);
    return saved;
  }

  async function deleteCoupon(couponId) {
    if (client) {
      const { error } = await client.from("coupon_codes").delete().eq("id", couponId);
      if (error) throw error;
      return;
    }
    const store = readLocalStore();
    store.coupons = (store.coupons || []).filter((c) => c.id !== couponId);
    writeLocalStore(store);
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — FAQ
   * ------------------------------------------------------------------------ */
  async function saveFaqItems(items) {
    const cleaned = (items || [])
      .filter((f) => String(f.q || "").trim() && String(f.a || "").trim())
      .map((f, idx) => ({
        id: f.id ? slugify(f.id) : `faq-${Date.now()}-${idx + 1}`,
        q: String(f.q).trim(),
        a: String(f.a).trim(),
        isActive: f.isActive !== false,
        sortOrder: idx + 1
      }));

    if (client) {
      const { data: existing } = await client.from("faq_items").select("id");
      const keep = new Set(cleaned.map((f) => f.id));
      const toDelete = (existing || []).map((e) => e.id).filter((id) => !keep.has(id));
      if (toDelete.length > 0) {
        await client.from("faq_items").delete().in("id", toDelete);
      }
      if (cleaned.length > 0) {
        const { error } = await client.from("faq_items").upsert(
          cleaned.map((f) => ({
            id: f.id,
            question: f.q,
            answer: f.a,
            is_active: f.isActive,
            sort_order: f.sortOrder
          }))
        );
        if (error) throw error;
      }
      return cleaned;
    }

    const store = readLocalStore();
    store.faq = cleaned;
    writeLocalStore(store);
    return cleaned;
  }

  /* --------------------------------------------------------------------------
   * CRUD Admin — Avis Clients (Témoignages)
   * ------------------------------------------------------------------------ */
  async function saveReviews(items) {
    const cleaned = (items || [])
      .filter((r) => String(r.authorName || "").trim() && String(r.comment || "").trim())
      .map((r, idx) => ({
        id: r.id ? slugify(r.id) : `rev-${Date.now()}-${idx + 1}`,
        authorName: String(r.authorName).trim(),
        city: String(r.city || "").trim(),
        rating: Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5))),
        comment: String(r.comment).trim(),
        isVerified: r.isVerified !== false,
        isActive: r.isActive !== false,
        sortOrder: idx + 1
      }));

    if (client) {
      const { data: existing } = await client.from("customer_reviews").select("id");
      const keep = new Set(cleaned.map((r) => r.id));
      const toDelete = (existing || []).map((e) => e.id).filter((id) => !keep.has(id));
      if (toDelete.length > 0) {
        await client.from("customer_reviews").delete().in("id", toDelete);
      }
      if (cleaned.length > 0) {
        const { error } = await client.from("customer_reviews").upsert(
          cleaned.map((r) => ({
            id: r.id,
            author_name: r.authorName,
            city: r.city,
            rating: r.rating,
            comment: r.comment,
            is_verified: r.isVerified,
            is_active: r.isActive,
            sort_order: r.sortOrder
          }))
        );
        if (error) throw error;
      }
      return cleaned;
    }

    const store = readLocalStore();
    store.reviews = cleaned;
    writeLocalStore(store);
    return cleaned;
  }

  async function submitPublicReview(review) {
    const authorName = String(review?.authorName || "").trim().slice(0, 80);
    const city = String(review?.city || "").trim().slice(0, 80);
    const rating = Math.min(5, Math.max(1, Math.round(Number(review?.rating) || 5)));
    const comment = String(review?.comment || "").trim().slice(0, 600);
    if (authorName.length < 2 || comment.length < 8) {
      throw new Error("Veuillez indiquer votre nom et un avis d'au moins 8 caractères.");
    }

    if (client) {
      const { data, error } = await client.rpc("submit_customer_review", {
        p_author_name: authorName,
        p_city: city,
        p_rating: rating,
        p_comment: comment
      });
      if (error) throw error;
      return data;
    }

    const store = readLocalStore();
    store.reviews = Array.isArray(store.reviews) ? store.reviews : [];
    const newId = `rev-${Date.now()}`;
    store.reviews.push({
      id: newId,
      authorName,
      city,
      rating,
      comment,
      isVerified: false,
      isActive: false, // En attente de modération admin
      sortOrder: store.reviews.length + 1
    });
    writeLocalStore(store);
    return newId;
  }

  window.CajouStore = {
    isSupabaseConfigured,
    client,
    slugify,
    sanitizeRichText,
    isSafeUrl,
    generateSecureOrderRef,
    loadStoreData,
    ensureLoyaltyMember,
    redeemLoyaltyPoints,
    createOrder,
    decrementOrderStock,
    restoreOrderStock,
    listOrders,
    updateOrderStatus,
    updateOrderWaveRef,
    trackOrder,
    getSession,
    signIn,
    requestPasswordReset,
    changePassword,
    listAdmins,
    createAdminAccount,
    removeAdmin,
    enterLocalDemo,
    signOut,
    saveProduct,
    deleteProduct,
    uploadProductImage,
    savePromotion,
    deletePromotion,
    saveCoupon,
    deleteCoupon,
    saveFaqItems,
    saveReviews,
    submitPublicReview,
    saveDeliveryZones,
    saveSettings,
    // Promo & Coupon Engine
    getPromoStatus,
    getActivePromotions,
    getBestVariantPromo,
    getCouponStatus,
    validateCoupon,
    computeDiscountedPrice
  };
})();
