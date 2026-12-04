-- WELCOME-01 — Proposition à qualifier. Ce fichier est hors migrations.
-- Les tables n’ont aucun accès direct depuis le navigateur, même pour un éditeur.
-- Le service serveur vérifie le principal courant, le logement et la collaboration.

begin;

create table public.welcome_books (
  id uuid primary key default gen_random_uuid(),
  housing_id bigint not null references public.housing(id) on delete cascade,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  tenant_profile_id uuid not null references public.profiles(id) on delete cascade,
  collaboration_id uuid references public.housing_collaborations(id) on delete cascade,
  status text not null check (status in ('draft', 'published', 'unpublished', 'archived')),
  draft_version integer not null check (draft_version > 0),
  published_version integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((collaboration_id is null) = (tenant_profile_id = owner_profile_id)),
  check ((status = 'published') = (published_version is not null)),
  check (published_version is null or published_version between 1 and draft_version),
  check (updated_at >= created_at)
);

create table public.welcome_revisions (
  book_id uuid not null references public.welcome_books(id) on delete cascade,
  version integer not null check (version > 0),
  -- Langues, titres, identité visuelle et rubriques ordonnées. Peut être un brouillon.
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_at timestamptz not null default now(),
  primary key (book_id, version)
);

create table public.welcome_private_revisions (
  book_id uuid not null,
  version integer not null,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  primary key (book_id, version),
  foreign key (book_id, version) references public.welcome_revisions(book_id, version) on delete cascade
);

alter table public.welcome_books
  add constraint welcome_draft_fk foreign key (id, draft_version)
    references public.welcome_revisions(book_id, version) deferrable initially deferred,
  add constraint welcome_published_fk foreign key (id, published_version)
    references public.welcome_revisions(book_id, version) deferrable initially deferred;

create table public.welcome_share_links (
  token_digest text primary key check (token_digest ~ '^[0-9a-f]{64}$'),
  book_id uuid not null references public.welcome_books(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (revoked_at is null or revoked_at >= created_at)
);

create index welcome_books_tenant_idx on public.welcome_books (tenant_profile_id, status);
create index welcome_books_housing_idx on public.welcome_books (housing_id);
create index welcome_books_owner_idx on public.welcome_books (owner_profile_id);
create index welcome_books_collaboration_idx on public.welcome_books (collaboration_id) where collaboration_id is not null;
create index welcome_links_book_idx on public.welcome_share_links (book_id);
create unique index welcome_one_active_link on public.welcome_share_links (book_id) where revoked_at is null;

alter table public.welcome_books enable row level security;
alter table public.welcome_revisions enable row level security;
alter table public.welcome_private_revisions enable row level security;
alter table public.welcome_share_links enable row level security;

create policy welcome_books_no_browser_access on public.welcome_books
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy welcome_revisions_no_browser_access on public.welcome_revisions
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy welcome_private_no_browser_access on public.welcome_private_revisions
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy welcome_links_no_browser_access on public.welcome_share_links
  as restrictive for all to anon, authenticated using (false) with check (false);

revoke all on public.welcome_books, public.welcome_revisions, public.welcome_private_revisions,
  public.welcome_share_links from public, anon, authenticated, service_role;
grant select, insert on public.welcome_books, public.welcome_revisions, public.welcome_private_revisions,
  public.welcome_share_links to service_role;
grant update (status, draft_version, published_version, updated_at) on public.welcome_books to service_role;
grant update (revoked_at) on public.welcome_share_links to service_role;

commit;

-- Adaptateur à qualifier avant intégration :
-- 1. Une transaction SERIALIZABLE par service, y compris les lectures du rôle, du
--    logement, de la collaboration et du quota. Rejouer entièrement un conflit 40001,
--    ou le signaler. Ne pas simuler une transaction à l’aide de requêtes REST séparées.
-- 2. Écrire la révision publique et privée et le pointeur dans la même transaction.
--    La publication déplace le seul pointeur publié. Dépublication et archivage
--    retirent ce pointeur et révoquent le lien dans la même transaction.
-- 3. La lecture anonyme via serveur joint le hash non révoqué à un livret publié et
--    à sa révision publiée. Vérifier les droits courants dans le même instantané,
--    revalider la projection et répondre sans cache ni journal du jeton brut.
--    N’interroger ni la table privée ni l’historique des révisions pour cette lecture.
-- 4. Qualifier sur base fraîche puis existante représentative : propriétaires, grants
--    et RLS avec anon, authenticated et service_role, refus entre rôles/tenants côté
--    serveur, révision étrangère, quota et rotation concurrents, rollback, suppression
--    de logement/profil/collaboration, perte de droits et absence d’impact sur les
--    tables existantes. Vérifier séparément les permissions Storage avant toute image.
-- 5. Retour arrière sur cible autorisée : couper les futurs points d’entrée de
--    Welcome, sauvegarder les quatre tables et invalider les liens. Sur un lot vide
--    ou après validation de la sauvegarde, supprimer les deux FK de pointeurs puis
--    supprimer welcome_share_links, welcome_private_revisions, welcome_revisions,
--    welcome_books dans cet ordre. Prévisualiser les dépendances avant suppression.
