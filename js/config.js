/**
 * ============================================================================
 * CAJOU PASSION — Données Initiales (Repli local avant connexion Supabase)
 * ============================================================================
 * Dès que `js/supabase-config.js` est renseigné avec votre projet Supabase,
 * toutes les données (textes, produits, prix, promotions, zones de livraison,
 * commandes, paramètres Wave Business) sont chargées directement depuis Supabase.
 *
 * Sans Supabase configuré, ce fichier sert de base de démonstration locale
 * modifiable depuis la page `admin.html` (mode Aperçu local).
 */

window.CAJOU_DEFAULT_CONFIG = {
  brand: {
    name: "Cajou Passion",
    slogan: "Le cajou autrement !",
    description:
      "Amandes de cajou sélectionnées à la main, torréfiées avec soin en petits lots et sublimées par des épices naturelles.",
    announceText:
      "Torréfaction artisanale en petits lots • Paiement Wave, Orange Money & MTN MoMo • Livraison partout en Côte d'Ivoire",
    heroTitle: "L'amande de cajou <em>croquante</em>, sublimée au naturel.",
    heroLead:
      "Découvrez nos pochons kraft fraîcheur en <strong>50g</strong> et <strong>100g</strong> — Piment, Poivre, Curcuma, Torréfié &amp; à Petit Sel — ainsi que notre pâte et beurre d'amande préparés artisanalement.",
    currency: "FCFA",
    freeDeliveryThreshold: 15000, // Livraison offerte dès ce montant (0 = désactivé, configurable dans admin.html → Site & Wave)
    whatsappNumber: "2250700000000", // Numéro par défaut (à remplacer par votre vrai numéro dans admin.html → Site & Wave)
    whatsappMessage: "Bonjour Cajou Passion ! Je souhaite avoir des informations sur vos produits et passer commande.",
    displayPhone: "+225 07 00 00 00 00",
    email: "commandes@cajoupassion.ci",
    location: "Côte d'Ivoire",
    originNote: "Cajou récolté et transformé artisanalement en Côte d'Ivoire",
    facebookUrl: "", // Ex : "https://www.facebook.com/votrepage"
    tiktokUrl: "", // Ex : "https://www.tiktok.com/@votrecompte"
    instagramUrl: "" // Ex : "https://www.instagram.com/votrecompte"
  },

  wave: {
    enabled: true,
    mode: "merchant_link", // "merchant_link" (QR code statique/lien) ou "api" (Serveur Node)
    merchantName: "Cajou Passion",
    merchantLink: "", // Optionnel — Ex : "https://pay.wave.com/m/M_ci_VOTRE_ID/c/ci/"
    qrCodeUrl: "assets/images/wave-qr-cajou-passion.png", // QR code officiel Wave Business du propriétaire (modifiable dans admin.html)
    phoneNumber: "",
    apiEndpoint: "/api/wave/checkout",
    instructions:
      "Ouvrez votre application Wave, scannez le QR code ci-dessus et réglez le montant exact indiqué pour finaliser votre commande."
  },

  orange: {
    enabled: true,
    merchantName: "Cajou Passion",
    qrCodeUrl: "assets/images/orange-qr-cajou-passion.jpg", // QR code officiel Orange Money du propriétaire (modifiable dans admin.html)
    phoneNumber: "",
    instructions:
      "Ouvrez votre application Orange Money, scannez le QR code ci-dessus et réglez le montant exact indiqué pour finaliser votre commande."
  },

  mtn: {
    enabled: true,
    merchantName: "Cajou Passion",
    qrCodeUrl: "", // À ajouter depuis admin.html → Site & Paiements
    phoneNumber: "",
    instructions:
      "Ouvrez votre application MTN MoMo, scannez le QR code ci-dessus et réglez le montant exact indiqué pour finaliser votre commande."
  },

  // Zones couvrant toute la Côte d'Ivoire (tarifs & délais éditables depuis admin.html)
  deliveryZones: [
    { id: "abidjan-centre", label: "Abidjan — Cocody, Plateau, Marcory, Zone 4, Treichville, Adjamé", fee: 1500, delay: "Sous 24h", isActive: true, sortOrder: 1 },
    { id: "abidjan-periph", label: "Abidjan — Yopougon, Abobo, Koumassi, Port-Bouët, Bingerville, Anyama", fee: 2000, delay: "24h à 48h", isActive: true, sortOrder: 2 },
    { id: "grand-bassam-assinie", label: "Grand-Bassam, Bonoua, Assinie", fee: 2500, delay: "24h à 48h", isActive: true, sortOrder: 3 },
    { id: "yamoussoukro", label: "Yamoussoukro & Toumodi", fee: 2500, delay: "24h à 48h", isActive: true, sortOrder: 4 },
    { id: "bouake", label: "Bouaké & Tiébissou", fee: 3000, delay: "48h", isActive: true, sortOrder: 5 },
    { id: "san-pedro", label: "San-Pédro, Sassandra & Soubré", fee: 3500, delay: "48h à 72h", isActive: true, sortOrder: 6 },
    { id: "korhogo", label: "Korhogo, Ferkessédougou & Nord", fee: 3500, delay: "48h à 72h", isActive: true, sortOrder: 7 },
    { id: "daloa-gagnoa", label: "Daloa, Gagnoa, Issia & Centre-Ouest", fee: 3000, delay: "48h", isActive: true, sortOrder: 8 },
    { id: "man-ouest", label: "Man, Duékoué, Danané & Ouest", fee: 3500, delay: "48h à 72h", isActive: true, sortOrder: 9 },
    { id: "abengourou-est", label: "Abengourou, Bondoukou & Est", fee: 3500, delay: "48h à 72h", isActive: true, sortOrder: 10 },
    { id: "autres-villes-ci", label: "Autres villes & localités de Côte d'Ivoire (Expédition gare)", fee: 3500, delay: "48h à 72h", isActive: true, sortOrder: 11 },
    { id: "retrait-atelier", label: "Retrait à l'atelier (Sur rendez-vous)", fee: 0, delay: "Dès confirmation", isActive: true, sortOrder: 12 }
  ],

  // Promotions planifiées par période (désactivée par défaut jusqu'à activation dans admin.html)
  promotions: [
    {
      id: "promo-exemple-lancement",
      title: "Offre Découverte -15%",
      description: "Remise d'exemple sur tous les produits (activez-la depuis admin.html pour tester).",
      bannerText: "Offre spéciale : -15% sur toute la boutique pendant la période promo !",
      scope: "all",
      targetValue: null,
      discountType: "percent",
      discountValue: 15,
      startsAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
      isActive: false
    }
  ],

  products: [
    {
      id: "piment",
      category: "pochons",
      name: "Cajou au Piment",
      shortTag: "Épicé",
      badge: "Best-seller",
      accentColor: "#C8321F",
      intensity: 3,
      image: "assets/images/pochon-piment.jpg?v=2",
      description:
        "Amandes entières croquantes enrobées d'un piment rouge parfumé qui réveille le palais sans masquer la douceur de la noix.",
      ingredients: "Amandes de cajou entières, piment naturel, sel fin, épices douces.",
      isActive: true,
      sortOrder: 1,
      variants: [
        { id: "piment-50g", label: "Pochon 50g", weight: "50g", price: 800, inStock: true, popular: false, sortOrder: 1 },
        { id: "piment-100g", label: "Pochon 100g", weight: "100g", price: 1500, inStock: true, popular: true, sortOrder: 2 }
      ]
    },
    {
      id: "poivre",
      category: "pochons",
      name: "Cajou au Poivre",
      shortTag: "Poivré",
      badge: "Signature",
      accentColor: "#3D3129",
      intensity: 2,
      image: "assets/images/pochon-poivre.jpg?v=3",
      description:
        "Une torréfaction dorée rehaussée de poivre noir fraîchement concassé : aromatique, chaleureux et irrésistible à l'apéritif.",
      ingredients: "Amandes de cajou entières, poivre noir concassé, pincée de sel marin.",
      isActive: true,
      sortOrder: 2,
      variants: [
        { id: "poivre-50g", label: "Pochon 50g", weight: "50g", price: 800, inStock: true, popular: false, sortOrder: 1 },
        { id: "poivre-100g", label: "Pochon 100g", weight: "100g", price: 1500, inStock: true, popular: false, sortOrder: 2 }
      ]
    },
    {
      id: "curcuma",
      category: "pochons",
      name: "Cajou au Curcuma",
      shortTag: "Doré & Épicé",
      badge: "Bien-être",
      accentColor: "#D9910B",
      intensity: 1,
      image: "assets/images/pochon-curcuma.jpg?v=2",
      description:
        "Un voile solaire de curcuma pur aux notes terreuses et raffinées, parfait pour un encas sain, lumineux et savoureux.",
      ingredients: "Amandes de cajou entières, poudre de curcuma pur, pointe de sel.",
      isActive: true,
      sortOrder: 3,
      variants: [
        { id: "curcuma-50g", label: "Pochon 50g", weight: "50g", price: 800, inStock: true, popular: false, sortOrder: 1 },
        { id: "curcuma-100g", label: "Pochon 100g", weight: "100g", price: 1500, inStock: true, popular: false, sortOrder: 2 }
      ]
    },
    {
      id: "torrefie",
      category: "pochons",
      name: "Cajou Torréfié",
      shortTag: "Gourmand",
      badge: "Classique",
      accentColor: "#A8561A",
      intensity: 0,
      image: "assets/images/pochon-torrefie.jpg?v=2",
      description:
        "Lentement torréfiées au four pour révéler un croquant généreux et de riches arômes de noisette grillée.",
      ingredients: "Amandes de cajou entières torréfiées artisanalement, légère touche de sel.",
      isActive: true,
      sortOrder: 4,
      variants: [
        { id: "torrefie-50g", label: "Pochon 50g", weight: "50g", price: 700, inStock: true, popular: false, sortOrder: 1 },
        { id: "torrefie-100g", label: "Pochon 100g", weight: "100g", price: 1300, inStock: true, popular: true, sortOrder: 2 }
      ]
    },
    {
      id: "simple",
      category: "pochons",
      name: "Cajou à Petit Sel",
      shortTag: "Petit sel",
      badge: "Croquant",
      accentColor: "#3E7A20",
      intensity: 0,
      image: "assets/images/pochon-simple.jpg?v=3",
      description:
        "Des amandes de cajou entières finement salées pour un équilibre parfait entre douceur naturelle et croquant savoureux à l'apéritif.",
      ingredients: "Amandes de cajou entières, sel fin naturel, sans conservateur.",
      isActive: true,
      sortOrder: 5,
      variants: [
        { id: "simple-50g", label: "Pochon 50g", weight: "50g", price: 650, inStock: true, popular: false, sortOrder: 1 },
        { id: "simple-100g", label: "Pochon 100g", weight: "100g", price: 1200, inStock: true, popular: false, sortOrder: 2 }
      ]
    },
    {
      id: "pate-amande",
      category: "tartinables",
      name: "Pâte d'Amande de Cajou",
      shortTag: "Pâte artisanale",
      badge: "Gourmandise",
      accentColor: "#B36A1E",
      intensity: 0,
      image: "assets/images/pate-amande.jpg?v=2",
      description:
        "Texture dense et richement parfumée issue d'amandes torréfiées lentement broyées. Sublime en pâtisserie, smoothies ou à la cuillère.",
      ingredients: "Amandes de cajou torréfiées finement broyées, zéro huile ajoutée.",
      isActive: true,
      sortOrder: 6,
      variants: [
        { id: "pate-250g", label: "Pot 250g", weight: "250g", price: 3500, inStock: true, popular: false, sortOrder: 1 },
        { id: "pate-500g", label: "Pot 500g", weight: "500g", price: 6500, inStock: true, popular: true, sortOrder: 2 }
      ]
    },
    {
      id: "beurre-amande",
      category: "tartinables",
      name: "Beurre d'Amande de Cajou",
      shortTag: "Beurre onctueux",
      badge: "Nouveau",
      accentColor: "#E08B1F",
      intensity: 0,
      image: "assets/images/beurre-amande.jpg?v=2",
      description:
        "Un velouté crémeux et fondant obtenu par broyage lent à la meule. Parfait sur du pain chaud, des crêpes, yaourts ou porridges.",
      ingredients: "100% amandes de cajou sélectionnées, texture ultra-lisse sans additif.",
      isActive: true,
      sortOrder: 7,
      variants: [
        { id: "beurre-250g", label: "Pot 250g", weight: "250g", price: 4000, inStock: true, popular: false, sortOrder: 1 },
        { id: "beurre-500g", label: "Pot 500g", weight: "500g", price: 7500, inStock: true, popular: false, sortOrder: 2 }
      ]
    },
    {
      id: "coffret-5-saveurs",
      category: "coffrets",
      name: "Box Découverte 5 Saveurs",
      shortTag: "Coffret complet",
      badge: "Cadeau idéal",
      accentColor: "#D97706",
      intensity: 0,
      image: "assets/images/coffret-5-saveurs.jpg?v=2",
      description:
        "Réunissez nos 5 saveurs signature (Piment, Poivre, Curcuma, Torréfié & à Petit Sel) dans un coffret découverte prêt à partager ou offrir.",
      ingredients: "5 pochons kraft assortis : Piment, Poivre, Curcuma, Torréfié et à Petit Sel.",
      isActive: true,
      sortOrder: 8,
      variants: [
        { id: "coffret-5x50g", label: "Box 5 × 50g", weight: "250g total", price: 3500, inStock: true, popular: false, sortOrder: 1 },
        { id: "coffret-5x100g", label: "Box 5 × 100g", weight: "500g total", price: 6500, inStock: true, popular: true, sortOrder: 2 }
      ]
    },
    {
      id: "pack-gourmand",
      category: "coffrets",
      name: "Pack Gourmand Ultime",
      shortTag: "Pochons & Pots",
      badge: "Best Value",
      accentColor: "#8A3E14",
      intensity: 0,
      image: "assets/images/pack-gourmand.jpg?v=2",
      description:
        "L'expérience complète Cajou Passion : 3 pochons phares (Piment, Torréfié, Curcuma) accompagnés de nos 2 pots artisanaux Pâte & Beurre d'amande.",
      ingredients: "Pochons Piment, Torréfié & Curcuma + 1 pot Pâte d'amande + 1 pot Beurre d'amande.",
      isActive: true,
      sortOrder: 9,
      variants: [
        { id: "pack-gourmand-50", label: "3 × 50g + 2 × 250g", weight: "650g total", price: 9000, inStock: true, popular: false, sortOrder: 1 },
        { id: "pack-gourmand-duo", label: "3 × 100g + 2 × 250g", weight: "800g total", price: 11000, inStock: true, popular: true, sortOrder: 2 }
      ]
    }
  ],

  // Codes promo saisis par le client au moment de valider la commande
  coupons: [
    {
      id: "coupon-bienvenue10",
      code: "BIENVENUE10",
      description: "Code de bienvenue : -10% dès 5 000 FCFA d'achat (désactivé par défaut).",
      discountType: "percent",
      discountValue: 10,
      minOrderAmount: 5000,
      maxUses: 100,
      usesCount: 0,
      startsAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      isActive: false
    }
  ],

  faq: [
    {
      id: "faq-wave",
      q: "Comment fonctionne le paiement par Wave, Orange Money ou MTN MoMo ?",
      a: "Renseignez vos informations de livraison, choisissez votre moyen de paiement (Wave Business, Orange Money ou MTN MoMo) et validez votre commande : le QR code correspondant s'affiche immédiatement pour régler le montant exact.",
      isActive: true,
      sortOrder: 1
    },
    {
      id: "faq-livraison",
      q: "Livrez-vous partout en Côte d'Ivoire ?",
      a: "Oui ! Nous livrons dans toutes les communes d'Abidjan sous 24h à 48h ainsi que dans toutes les villes de l'intérieur de la Côte d'Ivoire (Yamoussoukro, Bouaké, Tiébissou, San-Pédro, Korhogo, Daloa, Man, Abengourou, Gagnoa, etc.) via nos partenaires de transport.",
      isActive: true,
      sortOrder: 2
    },
    {
      id: "faq-promos",
      q: "Comment fonctionnent vos promotions et codes promo ?",
      a: "Pendant nos périodes promotionnelles, les réductions s'appliquent automatiquement sur les pochons ou pots concernés : l'ancien prix barré et le nouveau prix remisé s'affichent directement. Vous pouvez aussi saisir un code promo au moment de valider votre commande.",
      isActive: true,
      sortOrder: 3
    },
    {
      id: "faq-difference",
      q: "Quelle est la différence entre la pâte et le beurre d'amande de cajou ?",
      a: "Notre pâte d'amande offre une texture plus corsée et rustique, idéale pour la cuisine, la pâtisserie et les sauces onctueuses. Notre beurre d'amande est broyé plus finement pour une texture lisse et fondante, parfaite à tartiner.",
      isActive: true,
      sortOrder: 4
    },
    {
      id: "faq-conservation",
      q: "Comment conserver mes pochons et mes pots ?",
      a: "Nos pochons kraft refermables par zip préservent tout le croquant jusqu'à 6 mois à l'abri de la chaleur et de l'humidité. Les pots de pâte et beurre se conservent à température ambiante (remuez naturellement avant usage).",
      isActive: true,
      sortOrder: 5
    }
  ],

  reviews: [
    {
      id: "rev-cocody",
      authorName: "Aya Kouassi",
      city: "Abidjan — Cocody",
      rating: 5,
      comment: "Le cajou au piment est devenu indispensable à nos apéros ! Les pochons kraft gardent vraiment le croquant et le paiement Wave est ultra rapide.",
      isVerified: true,
      isActive: true,
      sortOrder: 1
    },
    {
      id: "rev-bouake",
      authorName: "Jean-Marc Bamba",
      city: "Bouaké",
      rating: 5,
      comment: "J'ai commandé la Box Découverte 5 Saveurs pour goûter : coup de cœur pour le curcuma et le torréfié. Livraison reçue en 48h bien emballée.",
      isVerified: true,
      isActive: true,
      sortOrder: 2
    },
    {
      id: "rev-yakro",
      authorName: "Mariam Diabaté",
      city: "Yamoussoukro",
      rating: 5,
      comment: "Le beurre d'amande de cajou est super onctueux et 100% naturel, mes enfants l'adorent au petit-déjeuner sur du pain chaud !",
      isVerified: true,
      isActive: true,
      sortOrder: 3
    }
  ]
};
