# Cajou Passion — Boutique E-Commerce Premium, Admin CMS & Supabase

Site e-commerce complet pour **Cajou Passion** (*« Le cajou autrement ! »*) avec :
- **Boutique publique** (`index.html`) — 5 saveurs de pochons (100g & 500g), Pâte & Beurre d'amande (250g & 500g), boutons **`−` / `+`** directs sur chaque format, promotions automatiques avec prix barré, livraison **partout en Côte d'Ivoire** et **Wave Business**.
- **Espace Administrateur complet** (`admin.html`) — Gestion complète des **produits & photos**, **formats & prix**, **promotions planifiées par période**, **commandes clients**, **zones de livraison (Côte d'Ivoire)**, **textes du site**, **WhatsApp** et **Wave Business**.
- **Base de données Supabase** (`supabase/schema.sql`) — Tables sécurisées par **Row Level Security (RLS)**, authentification admin réelle et bucket Storage **`product-images`**.

---

## Démarrer Supabase en 3 étapes

1. **Créer la base de données**
   - Ouvrez votre projet Supabase → **SQL Editor** → **New Query**.
   - Copiez-collez tout le contenu de [`supabase/schema.sql`](supabase/schema.sql) et cliquez sur **Run**.
   - Cela crée les tables (`site_settings`, `products`, `product_variants`, `promotions`, `delivery_zones`, `orders`, `admin_profiles`), les politiques de sécurité RLS, le bucket photo `product-images` et vos données de départ (toutes les zones de Côte d'Ivoire + les 7 produits).

2. **Créer votre compte administrateur**
   - Dans Supabase → **Authentication** → **Users** → **Add user** (créez votre email + mot de passe admin).
   - Ensuite dans **SQL Editor**, donnez-lui le rôle admin :
     ```sql
     insert into public.admin_profiles (user_id, email, full_name, role)
     select id, email, 'Administrateur Cajou Passion', 'admin'
     from auth.users
     where email = 'votre-email@cajoupassion.ci'
     on conflict (user_id) do nothing;
     ```

3. **Connecter le site à Supabase**
   - Dans Supabase → **Project Settings** → **API**, copiez l'**URL du projet** et la clé publique **`anon`**.
   - Collez-les dans [`js/supabase-config.js`](js/supabase-config.js).
   - Connectez-vous sur **`admin.html`** : toutes vos modifications s'affichent immédiatement sur la boutique publique !

> Tant que `js/supabase-config.js` est vide, vous pouvez déjà tester **100 % du site et de l'admin** grâce au bouton **« Ouvrir en mode Aperçu local »** sur `admin.html`.

---

## Promotions par période
Depuis **`admin.html` → Promotions & Périodes**, vous pouvez planifier une réduction :
- En **pourcentage (`%`)** ou en **montant fixe (`FCFA`)**
- Sur **toute la boutique**, **une catégorie**, **un produit** ou **un format précis** (ex : tous les pochons 500g)
- Avec **date & heure de début et de fin**
- Pendant la période active, la boutique affiche automatiquement la **bannière promo**, le **badge `PROMO`**, l'**ancien prix barré**, le **nouveau prix remisé**, et calcule l'économie totale dans le panier et la commande !

---

## Wave Business (2 modes)
- **Lien marchand direct (sans serveur)** : renseignez votre lien `https://pay.wave.com/m/...` et numéro Wave Business dans **`admin.html` → Site & Wave**.
- **API Wave Checkout v1 (avec serveur)** : copiez `server/.env.example` vers `server/.env`, ajoutez `WAVE_API_KEY`, lancez `npm start`, et choisissez le mode *API Wave Checkout v1* dans l'admin.
