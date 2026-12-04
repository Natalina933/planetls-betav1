-- WELCOME-02A. Appliquer uniquement après qualification et autorisation,
-- après la proposition WELCOME-01. Aucun rattachement repris automatiquement.
begin;

create table public.welcome_housing_authority (
  id uuid primary key default gen_random_uuid(),
  housing_id bigint not null references public.housing(id) on delete cascade
    check (housing_id between 1 and 9007199254740991),
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  tenant_profile_id uuid not null references public.profiles(id) on delete cascade,
  collaboration_id uuid references public.housing_collaborations(id) on delete cascade,
  contract_version_id uuid references public.services_contract_versions(id) on delete cascade,
  confirmed_by uuid not null references public.profiles(id) on delete restrict,
  confirmed_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (revoked_at is null or revoked_at >= confirmed_at),
  check (
    (tenant_profile_id = owner_profile_id and collaboration_id is null and contract_version_id is null)
    or (tenant_profile_id <> owner_profile_id and collaboration_id is not null and contract_version_id is not null)
  )
);
create unique index welcome_authority_current on public.welcome_housing_authority (tenant_profile_id, housing_id)
  where revoked_at is null;
alter table public.welcome_books add constraint welcome_housing_safe_id check (housing_id between 1 and 9007199254740991);
alter table public.welcome_housing_authority enable row level security;
create policy welcome_authority_no_browser_access on public.welcome_housing_authority
  as restrictive for all to anon, authenticated using (false) with check (false);
revoke all on public.welcome_housing_authority from public, anon, authenticated, service_role;
grant select on public.welcome_housing_authority to service_role;

commit;

-- Pas de fonction d’écriture ni de règle automatique d’amorçage dans ce lot.
-- Définir préalablement qui vérifie la provenance et par quel canal isolé.
-- Le contrat signé prouve les parties, mais le rattachement au logement doit
-- être attesté séparément : il dépend d’une collaboration historiquement mutable.
-- Vérifier sur deux profils de base : suppression, révocation, mandat déplacé,
-- signatures absentes, dates et suspension, ACL/RLS, quotas concurrents et commit
-- incertain. Un commit incertain ne doit pas être rejoué automatiquement.
-- Affecter au futur pool serveur un rôle dédié, borné aux lectures requises et
-- aux écritures Welcome de WELCOME-01. Ne pas utiliser PostgREST pour simuler
-- les transactions ni provisionner un rôle ou une clé dans ce lot.
-- Retour arrière autorisé : désactiver l’adaptateur, sauvegarder les attestations,
-- supprimer la table d’attestation puis la contrainte welcome_housing_safe_id.
