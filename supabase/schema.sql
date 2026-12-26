-- ============================================================================
-- CAJOU PASSION — Schéma Base de Données Supabase Complet
-- ============================================================================
-- Exécutez ce script entier dans l'éditeur SQL de votre projet Supabase
-- (Dashboard Supabase > SQL Editor > New Query > Coller > Run).
--
-- Après exécution :
--   1. Créez votre compte administrateur dans Authentication > Users > Add user
--      (ex: admin@cajoupassion.ci avec un mot de passe fort).
--   2. Ajoutez son UUID dans la table `admin_profiles` (instruction en bas du fichier).
--   3. Copiez votre URL Supabase et clé `anon public` dans `js/supabase-config.js`.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLE DES ADMINISTRATEURS (pour sécuriser RLS)
-- ----------------------------------------------------------------------------
create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null default 'Administrateur',
  role text not null default 'admin' check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

alter table public.admin_profiles enable row level security;

-- Fonction helper SECURITY DEFINER pour vérifier si l'utilisateur connecté est admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_profiles
    where user_id = auth.uid()
      and role in ('admin', 'staff')
  );
$$;

-- Trigger générique updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. PARAMÈTRES GÉNÉRAUX DU SITE & WAVE BUSINESS
-- ----------------------------------------------------------------------------
create table if not exists public.site_settings (
  id text primary key default 'default',
  brand_name text not null default 'Cajou Passion',
  slogan text not null default 'Le cajou autrement !',
  description text not null default 'Amandes de cajou sélectionnées à la main, torréfiées avec soin en petits lots et sublimées par des épices naturelles.',
  announce_text text not null default 'Torréfaction artisanale en petits lots • Paiement instantané Wave Business • Livraison partout en Côte d''Ivoire',
  hero_title text not null default 'L''amande de cajou croquante, sublimée au naturel.',
  hero_lead text not null default 'Découvrez nos pochons kraft fraîcheur en 50g et 100g — Piment, Poivre, Curcuma, Torréfié & Salé — ainsi que notre pâte et beurre d''amande préparés artisanalement.',
  currency text not null default 'FCFA',
  whatsapp_number text not null default '2250700000000',
  whatsapp_message text not null default 'Bonjour Cajou Passion ! Je souhaite avoir des informations sur vos produits et passer commande.',
  display_phone text not null default '+225 07 00 00 00 00',
  email text not null default 'commandes@cajoupassion.ci',
  location text not null default 'Côte d''Ivoire',
  facebook_url text not null default '',
  tiktok_url text not null default '',
  instagram_url text not null default '',
  wave_enabled boolean not null default true,
  wave_mode text not null default 'merchant_link' check (wave_mode in ('merchant_link', 'api')),
  wave_merchant_name text not null default 'Cajou Passion',
  wave_merchant_link text not null default '',
  wave_qr_url text not null default 'assets/images/wave-qr-cajou-passion.png',
  wave_phone text not null default '',
  wave_api_endpoint text not null default '/api/wave/checkout',
  wave_instructions text not null default 'Après validation de vos informations, scannez le QR code Wave Business avec votre application Wave pour régler le montant exact.',
  free_delivery_threshold integer not null default 0 check (free_delivery_threshold >= 0),
  updated_at timestamptz not null default now()
);

-- Migration idempotente si la table existe déjà
alter table public.site_settings add column if not exists wave_qr_url text not null default '';
alter table public.site_settings add column if not exists facebook_url text not null default '';
alter table public.site_settings add column if not exists tiktok_url text not null default '';
alter table public.site_settings add column if not exists instagram_url text not null default '';
alter table public.site_settings add column if not exists whatsapp_message text not null default 'Bonjour Cajou Passion ! Je souhaite avoir des informations sur vos produits et passer commande.';
alter table public.site_settings add column if not exists free_delivery_threshold integer not null default 0;

drop trigger if exists trg_site_settings_updated on public.site_settings;
create trigger trg_site_settings_updated
before update on public.site_settings
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. PRODUITS & VARIANTES (formats / poids / prix)
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id text primary key,
  category text not null default 'pochons',
  name text not null,
  short_tag text not null default '',
  badge text not null default '',
  accent_color text not null default '#E55B0D',
  intensity integer not null default 0 check (intensity between 0 and 3),
  image_url text not null default '',
  description text not null default '',
  ingredients text not null default '',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_products_updated on public.products;
create trigger trg_products_updated
before update on public.products
for each row execute function public.set_updated_at();

create table if not exists public.product_variants (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  label text not null,
  weight text not null default '',
  price integer not null default 0 check (price >= 0),
  in_stock boolean not null default true,
  stock_qty integer check (stock_qty is null or stock_qty >= 0),
  is_popular boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migration idempotente si la table existe déjà
alter table public.product_variants add column if not exists stock_qty integer;

create index if not exists idx_variants_product on public.product_variants(product_id);

drop trigger if exists trg_variants_updated on public.product_variants;
create trigger trg_variants_updated
before update on public.product_variants
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. PROMOTIONS PLANIFIÉES (prix de réduction par période)
-- ----------------------------------------------------------------------------
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  banner_text text not null default '',
  scope text not null default 'all' check (scope in ('all', 'category', 'product', 'variant')),
  target_value text,
  discount_type text not null default 'percent' check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_promo_dates check (ends_at > starts_at),
  constraint chk_promo_percent check (discount_type <> 'percent' or discount_value <= 90)
);

create index if not exists idx_promotions_window on public.promotions(is_active, starts_at, ends_at);

drop trigger if exists trg_promotions_updated on public.promotions;
create trigger trg_promotions_updated
before update on public.promotions
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. ZONES DE LIVRAISON (Partout en Côte d'Ivoire)
-- ----------------------------------------------------------------------------
create table if not exists public.delivery_zones (
  id text primary key,
  label text not null,
  fee integer not null default 0 check (fee >= 0),
  delay text not null default '',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_delivery_updated on public.delivery_zones;
create trigger trg_delivery_updated
before update on public.delivery_zones
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. COMMANDES CLIENTS
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text unique not null,
  customer_name text not null,
  customer_phone text not null,
  zone_id text,
  zone_label text not null,
  delivery_address text not null,
  delivery_note text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal integer not null default 0,
  discount_total integer not null default 0,
  coupon_code text not null default '',
  coupon_discount integer not null default 0,
  delivery_fee integer not null default 0,
  total integer not null default 0,
  wave_tx_ref text not null default '',
  payment_status text not null default 'en_attente' check (payment_status in ('en_attente', 'paye', 'echoue')),
  order_status text not null default 'nouvelle' check (order_status in ('nouvelle', 'confirmee', 'en_preparation', 'expediee', 'livree', 'annulee')),
  stock_decremented boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migration idempotente si la table orders existait déjà
alter table public.orders add column if not exists coupon_code text not null default '';
alter table public.orders add column if not exists coupon_discount integer not null default 0;
alter table public.orders add column if not exists stock_decremented boolean not null default false;

create index if not exists idx_orders_created on public.orders(created_at desc);

drop trigger if exists trg_orders_updated on public.orders;
create trigger trg_orders_updated
before update on public.orders
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6b. CODES PROMO (Coupons de réduction saisis au panier / commande)
-- ----------------------------------------------------------------------------
create table if not exists public.coupon_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  description text not null default '',
  discount_type text not null default 'percent' check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0),
  min_order_amount integer not null default 0 check (min_order_amount >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_coupon_dates check (ends_at > starts_at),
  constraint chk_coupon_percent check (discount_type <> 'percent' or discount_value <= 90)
);

create index if not exists idx_coupons_code on public.coupon_codes(upper(code));

drop trigger if exists trg_coupons_updated on public.coupon_codes;
create trigger trg_coupons_updated
before update on public.coupon_codes
for each row execute function public.set_updated_at();

-- Fonction atomique pour incrémenter l'utilisation d'un code promo à la commande
create or replace function public.increment_coupon_use(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.coupon_codes
  set uses_count = uses_count + 1
  where upper(code) = upper(trim(p_code))
    and is_active = true
    and (max_uses is null or uses_count < max_uses);
end;
$$;

-- Permet au client d'ajouter sa référence de paiement Wave juste après avoir scanné le QR code
create or replace function public.set_order_wave_ref(p_ref text, p_tx_ref text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if length(trim(coalesce(p_tx_ref, ''))) = 0 then
    return;
  end if;
  update public.orders
  set wave_tx_ref = left(trim(p_tx_ref), 80)
  where order_ref = trim(p_ref)
    and payment_status = 'en_attente'
    and coalesce(wave_tx_ref, '') = '';
end;
$$;

-- Suivi public sécurisé d'une commande par sa référence (sans exposer l'adresse ni le téléphone)
create or replace function public.track_order(p_ref text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.orders%rowtype;
begin
  select * into v_row
  from public.orders
  where upper(order_ref) = upper(trim(coalesce(p_ref, '')))
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'ref', v_row.order_ref,
    'createdAt', v_row.created_at,
    'orderStatus', v_row.order_status,
    'paymentStatus', v_row.payment_status,
    'zoneLabel', v_row.zone_label,
    'items', v_row.items,
    'subtotal', v_row.subtotal,
    'discountTotal', v_row.discount_total,
    'couponCode', v_row.coupon_code,
    'couponDiscount', v_row.coupon_discount,
    'deliveryFee', v_row.delivery_fee,
    'total', v_row.total,
    'waveTxRef', v_row.wave_tx_ref
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6c. QUESTIONS FRÉQUENTES (FAQ administrable)
-- ----------------------------------------------------------------------------
create table if not exists public.faq_items (
  id text primary key,
  question text not null,
  answer text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_faq_updated on public.faq_items;
create trigger trg_faq_updated
before update on public.faq_items
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6d. AVIS CLIENTS / TÉMOIGNAGES (administrables)
-- ----------------------------------------------------------------------------
create table if not exists public.customer_reviews (
  id text primary key,
  author_name text not null,
  city text not null default '',
  rating integer not null default 5 check (rating between 1 and 5),
  comment text not null,
  is_verified boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Décrémentation atomique et idempotente du stock à la commande / confirmation de paiement
create or replace function public.decrement_order_stock(p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_variant_id text;
  v_qty integer;
  v_prod_name text;
  v_variant_label text;
begin
  select * into v_order
  from public.orders
  where upper(order_ref) = upper(trim(coalesce(p_ref, '')))
  for update;

  if not found or v_order.stock_decremented then
    return false;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb))
  loop
    v_variant_id := nullif(trim(coalesce(v_item->>'variantId', '')), '');
    v_qty := greatest(0, coalesce((v_item->>'qty')::integer, 0));

    if v_qty = 0 then
      continue;
    end if;

    if v_variant_id is null then
      v_prod_name := trim(coalesce(v_item->>'name', ''));
      v_variant_label := trim(coalesce(v_item->>'variant', ''));
      select pv.id into v_variant_id
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
      where lower(p.name) = lower(v_prod_name)
        and lower(pv.label) = lower(v_variant_label)
      limit 1;
    end if;

    if v_variant_id is not null then
      update public.product_variants
      set stock_qty = case when stock_qty is null then null else greatest(0, stock_qty - v_qty) end,
          in_stock = case when stock_qty is not null and stock_qty - v_qty <= 0 then false else in_stock end
      where id = v_variant_id;
    end if;
  end loop;

  update public.orders
  set stock_decremented = true
  where id = v_order.id;

  return true;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
alter table public.site_settings enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.promotions enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.orders enable row level security;
alter table public.coupon_codes enable row level security;
alter table public.faq_items enable row level security;
alter table public.customer_reviews enable row level security;

-- admin_profiles
drop policy if exists "Admin reads own profile" on public.admin_profiles;
create policy "Admin reads own profile"
  on public.admin_profiles for select
  using (auth.uid() = user_id or public.is_admin());

-- site_settings
drop policy if exists "Public reads site settings" on public.site_settings;
create policy "Public reads site settings"
  on public.site_settings for select
  using (true);

drop policy if exists "Admin manages site settings" on public.site_settings;
create policy "Admin manages site settings"
  on public.site_settings for all
  using (public.is_admin())
  with check (public.is_admin());

-- products
drop policy if exists "Public reads active products" on public.products;
create policy "Public reads active products"
  on public.products for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages products" on public.products;
create policy "Admin manages products"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

-- product_variants
drop policy if exists "Public reads variants" on public.product_variants;
create policy "Public reads variants"
  on public.product_variants for select
  using (true);

drop policy if exists "Admin manages variants" on public.product_variants;
create policy "Admin manages variants"
  on public.product_variants for all
  using (public.is_admin())
  with check (public.is_admin());

-- promotions
drop policy if exists "Public reads active promotions" on public.promotions;
create policy "Public reads active promotions"
  on public.promotions for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages promotions" on public.promotions;
create policy "Admin manages promotions"
  on public.promotions for all
  using (public.is_admin())
  with check (public.is_admin());

-- delivery_zones
drop policy if exists "Public reads active delivery zones" on public.delivery_zones;
create policy "Public reads active delivery zones"
  on public.delivery_zones for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages delivery zones" on public.delivery_zones;
create policy "Admin manages delivery zones"
  on public.delivery_zones for all
  using (public.is_admin())
  with check (public.is_admin());

-- orders
drop policy if exists "Public inserts orders" on public.orders;
create policy "Public inserts orders"
  on public.orders for insert
  with check (true);

drop policy if exists "Admin manages orders" on public.orders;
create policy "Admin manages orders"
  on public.orders for all
  using (public.is_admin())
  with check (public.is_admin());

-- coupon_codes
drop policy if exists "Public reads active coupons" on public.coupon_codes;
create policy "Public reads active coupons"
  on public.coupon_codes for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages coupons" on public.coupon_codes;
create policy "Admin manages coupons"
  on public.coupon_codes for all
  using (public.is_admin())
  with check (public.is_admin());

-- faq_items
drop policy if exists "Public reads active faq" on public.faq_items;
create policy "Public reads active faq"
  on public.faq_items for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages faq" on public.faq_items;
create policy "Admin manages faq"
  on public.faq_items for all
  using (public.is_admin())
  with check (public.is_admin());

-- customer_reviews
drop policy if exists "Public reads active reviews" on public.customer_reviews;
create policy "Public reads active reviews"
  on public.customer_reviews for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admin manages reviews" on public.customer_reviews;
create policy "Admin manages reviews"
  on public.customer_reviews for all
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. BUCKET SUPABASE STORAGE (Photos des produits)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "Public reads product images" on storage.objects;
create policy "Public reads product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Admin uploads product images" on storage.objects;
create policy "Admin uploads product images"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admin updates product images" on storage.objects;
create policy "Admin updates product images"
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admin deletes product images" on storage.objects;
create policy "Admin deletes product images"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 9. DONNÉES INITIALES (Idempotentes)
-- ----------------------------------------------------------------------------
insert into public.site_settings (id)
values ('default')
on conflict (id) do nothing;

insert into public.products (id, category, name, short_tag, badge, accent_color, intensity, image_url, description, ingredients, is_active, sort_order) values
  ('piment', 'pochons', 'Cajou au Piment', 'Épicé', 'Best-seller', '#C8321F', 3, 'assets/images/pochon-piment.jpg', 'Amandes entières croquantes enrobées d''un piment rouge parfumé qui réveille le palais sans masquer la douceur de la noix.', 'Amandes de cajou entières, piment naturel, sel fin, épices douces.', true, 1),
  ('poivre', 'pochons', 'Cajou au Poivre', 'Poivré', 'Signature', '#3D3129', 2, 'assets/images/pochon-poivre.jpg', 'Une torréfaction dorée rehaussée de poivre noir fraîchement concassé : aromatique, chaleureux et irrésistible à l''apéritif.', 'Amandes de cajou entières, poivre noir concassé, pincée de sel marin.', true, 2),
  ('curcuma', 'pochons', 'Cajou au Curcuma', 'Doré & Épicé', 'Bien-être', '#D9910B', 1, 'assets/images/pochon-curcuma.jpg', 'Un voile solaire de curcuma pur aux notes terreuses et raffinées, parfait pour un encas sain, lumineux et savoureux.', 'Amandes de cajou entières, poudre de curcuma pur, pointe de sel.', true, 3),
  ('torrefie', 'pochons', 'Cajou Torréfié', 'Gourmand', 'Classique', '#A8561A', 0, 'assets/images/pochon-torrefie.jpg', 'Lentement torréfiées au four pour révéler un croquant généreux et de riches arômes de noisette grillée.', 'Amandes de cajou entières torréfiées artisanalement, légère touche de sel.', true, 4),
  ('simple', 'pochons', 'Cajou Salé', 'Salé', 'Croquant', '#3E7A20', 0, 'assets/images/pochon-simple.jpg', 'Des amandes de cajou entières finement salées pour un équilibre parfait entre douceur naturelle et croquant savoureux à l''apéritif.', 'Amandes de cajou entières, sel fin naturel, sans conservateur.', true, 5),
  ('pate-amande', 'tartinables', 'Pâte d''Amande de Cajou', 'Pâte artisanale', 'Gourmandise', '#B36A1E', 0, 'assets/images/pate-amande.jpg', 'Texture dense et richement parfumée issue d''amandes torréfiées lentement broyées. Sublime en pâtisserie, smoothies ou à la cuillère.', 'Amandes de cajou torréfiées finement broyées, zéro huile ajoutée.', true, 6),
  ('beurre-amande', 'tartinables', 'Beurre d''Amande de Cajou', 'Beurre onctueux', 'Nouveau', '#E08B1F', 0, 'assets/images/beurre-amande.jpg', 'Un velouté crémeux et fondant obtenu par broyage lent à la meule. Parfait sur du pain chaud, des crêpes, yaourts ou porridges.', '100% amandes de cajou sélectionnées, texture ultra-lisse sans additif.', true, 7),
  ('coffret-5-saveurs', 'coffrets', 'Box Découverte 5 Saveurs', 'Coffret complet', 'Cadeau idéal', '#D97706', 0, 'assets/images/coffret-5-saveurs.jpg', 'Réunissez nos 5 saveurs signature (Piment, Poivre, Curcuma, Torréfié & Salé) dans un coffret découverte prêt à partager ou offrir.', '5 pochons kraft assortis : Piment, Poivre, Curcuma, Torréfié et Salé.', true, 8),
  ('pack-gourmand', 'coffrets', 'Pack Gourmand Ultime', 'Pochons & Pots', 'Best Value', '#8A3E14', 0, 'assets/images/pack-gourmand.jpg', 'L''expérience complète Cajou Passion : 3 pochons phares (Piment, Torréfié, Curcuma) accompagnés de nos 2 pots artisanaux Pâte & Beurre d''amande.', 'Pochons Piment, Torréfié & Curcuma + 1 pot Pâte d''amande + 1 pot Beurre d''amande.', true, 9)
on conflict (id) do nothing;

insert into public.product_variants (id, product_id, label, weight, price, in_stock, is_popular, sort_order) values
  ('piment-50g', 'piment', 'Pochon 50g', '50g', 0, true, false, 1),
  ('piment-100g', 'piment', 'Pochon 100g', '100g', 0, true, true, 2),
  ('poivre-50g', 'poivre', 'Pochon 50g', '50g', 0, true, false, 1),
  ('poivre-100g', 'poivre', 'Pochon 100g', '100g', 0, true, false, 2),
  ('curcuma-50g', 'curcuma', 'Pochon 50g', '50g', 0, true, false, 1),
  ('curcuma-100g', 'curcuma', 'Pochon 100g', '100g', 0, true, false, 2),
  ('torrefie-50g', 'torrefie', 'Pochon 50g', '50g', 0, true, false, 1),
  ('torrefie-100g', 'torrefie', 'Pochon 100g', '100g', 0, true, true, 2),
  ('simple-50g', 'simple', 'Pochon 50g', '50g', 0, true, false, 1),
  ('simple-100g', 'simple', 'Pochon 100g', '100g', 0, true, false, 2),
  ('pate-250g', 'pate-amande', 'Pot 250g', '250g', 0, true, false, 1),
  ('pate-500g', 'pate-amande', 'Pot 500g', '500g', 0, true, true, 2),
  ('beurre-250g', 'beurre-amande', 'Pot 250g', '250g', 0, true, false, 1),
  ('beurre-500g', 'beurre-amande', 'Pot 500g', '500g', 0, true, false, 2),
  ('coffret-5x50g', 'coffret-5-saveurs', 'Box 5 × 50g', '250g total', 0, true, false, 1),
  ('coffret-5x100g', 'coffret-5-saveurs', 'Box 5 × 100g', '500g total', 0, true, true, 2),
  ('pack-gourmand-50', 'pack-gourmand', '3 × 50g + 2 × 250g', '650g total', 0, true, false, 1),
  ('pack-gourmand-duo', 'pack-gourmand', '3 × 100g + 2 × 250g', '800g total', 0, true, true, 2)
on conflict (id) do nothing;

-- Migrations idempotentes v13 (si votre base Supabase existait déjà avec "Simple" et "500g")
update public.products
set name = 'Cajou Salé',
    short_tag = 'Salé',
    badge = 'Croquant',
    description = 'Des amandes de cajou entières finement salées pour un équilibre parfait entre douceur naturelle et croquant savoureux à l''apéritif.',
    ingredients = 'Amandes de cajou entières, sel fin naturel, sans conservateur.'
where id = 'simple' and (name = 'Cajou Simple' or short_tag = 'Nature');

update public.product_variants
set label = 'Pochon 50g',
    weight = '50g'
where product_id in ('piment', 'poivre', 'curcuma', 'torrefie', 'simple')
  and (weight = '500g' or label = 'Pochon 500g');

update public.site_settings
set whatsapp_number = '2250700000000',
    display_phone = case when coalesce(display_phone, '') = '' then '+225 07 00 00 00 00' else display_phone end
where id = 'default' and coalesce(whatsapp_number, '') = '';

update public.site_settings
set hero_lead = 'Découvrez nos pochons kraft fraîcheur en 50g et 100g — Piment, Poivre, Curcuma, Torréfié & Salé — ainsi que notre pâte et beurre d''amande préparés artisanalement.'
where id = 'default' and (hero_lead ilike '%500g%' or hero_lead ilike '%Simple%');

-- Zones de livraison partout en Côte d'Ivoire (tarifs ajustables depuis l'admin)
insert into public.delivery_zones (id, label, fee, delay, is_active, sort_order) values
  ('abidjan-centre', 'Abidjan — Cocody, Plateau, Marcory, Zone 4, Treichville, Adjamé', 1500, 'Sous 24h', true, 1),
  ('abidjan-periph', 'Abidjan — Yopougon, Abobo, Koumassi, Port-Bouët, Bingerville, Anyama', 2000, '24h à 48h', true, 2),
  ('grand-bassam-assinie', 'Grand-Bassam, Bonoua, Assinie', 2500, '24h à 48h', true, 3),
  ('yamoussoukro', 'Yamoussoukro & Toumodi', 2500, '24h à 48h', true, 4),
  ('bouake', 'Bouaké & Tiébissou', 3000, '48h', true, 5),
  ('san-pedro', 'San-Pédro, Sassandra & Soubré', 3500, '48h à 72h', true, 6),
  ('korhogo', 'Korhogo, Ferkessédougou & Nord', 3500, '48h à 72h', true, 7),
  ('daloa-gagnoa', 'Daloa, Gagnoa, Issia & Centre-Ouest', 3000, '48h', true, 8),
  ('man-ouest', 'Man, Duékoué, Danané & Ouest', 3500, '48h à 72h', true, 9),
  ('abengourou-est', 'Abengourou, Bondoukou & Est', 3500, '48h à 72h', true, 10),
  ('autres-villes-ci', 'Autres villes & localités de Côte d''Ivoire (Expédition gare)', 3500, '48h à 72h', true, 11),
  ('retrait-atelier', 'Retrait à l''atelier (Sur rendez-vous)', 0, 'Dès confirmation', true, 12)
on conflict (id) do nothing;

insert into public.faq_items (id, question, answer, is_active, sort_order) values
  ('faq-wave', 'Comment fonctionne le paiement par Wave ?', 'Renseignez simplement vos informations de livraison et validez votre commande : le QR code Wave Business de notre boutique s''affiche immédiatement. Il vous suffit de le scanner depuis votre application Wave pour régler le montant exact.', true, 1),
  ('faq-livraison', 'Livrez-vous partout en Côte d''Ivoire ?', 'Oui ! Nous livrons dans toutes les communes d''Abidjan sous 24h à 48h ainsi que dans toutes les villes de l''intérieur de la Côte d''Ivoire (Yamoussoukro, Bouaké, Tiébissou, San-Pédro, Korhogo, Daloa, Man, Abengourou, Gagnoa, etc.) via nos partenaires de transport.', true, 2),
  ('faq-promos', 'Comment fonctionnent vos promotions et codes promo ?', 'Pendant nos périodes promotionnelles, les réductions s''appliquent automatiquement sur les pochons ou pots concernés. Vous pouvez également saisir un code promo au moment de valider votre commande.', true, 3),
  ('faq-difference', 'Quelle est la différence entre la pâte et le beurre d''amande de cajou ?', 'Notre pâte d''amande offre une texture plus corsée et rustique, idéale pour la cuisine, la pâtisserie et les sauces onctueuses. Notre beurre d''amande est broyé plus finement pour une texture lisse et fondante, parfaite à tartiner.', true, 4),
  ('faq-conservation', 'Comment conserver mes pochons et mes pots ?', 'Nos pochons kraft refermables par zip préservent tout le croquant jusqu''à 6 mois à l''abri de la chaleur et de l''humidité. Les pots de pâte et beurre se conservent à température ambiante (remuez naturellement avant usage).', true, 5)
on conflict (id) do nothing;

insert into public.customer_reviews (id, author_name, city, rating, comment, is_verified, is_active, sort_order) values
  ('rev-cocody', 'Aya Kouassi', 'Abidjan — Cocody', 5, 'Le cajou au piment est devenu indispensable à nos apéros ! Les pochons kraft gardent vraiment le croquant et le paiement Wave est ultra rapide.', true, true, 1),
  ('rev-bouake', 'Jean-Marc Bamba', 'Bouaké', 5, 'J''ai commandé la Box Découverte 5 Saveurs pour goûter : coup de cœur pour le curcuma et le torréfié. Livraison reçue en 48h bien emballée.', true, true, 2),
  ('rev-yakro', 'Mariam Diabaté', 'Yamoussoukro', 5, 'Le beurre d''amande de cajou est super onctueux et 100% naturel, mes enfants l''adorent au petit-déjeuner sur du pain chaud !', true, true, 3)
on conflict (id) do nothing;

-- ============================================================================
-- DERNIÈRE ÉTAPE APRÈS AVOIR CRÉÉ VOTRE COMPTE DANS AUTHENTICATION > USERS :
-- Décommentez et remplacez par votre email réel pour activer les droits admin :
-- ============================================================================
-- insert into public.admin_profiles (user_id, email, full_name, role)
-- select id, email, 'Administrateur Cajou Passion', 'admin'
-- from auth.users
-- where email = 'admin@cajoupassion.ci'
-- on conflict (user_id) do nothing;
