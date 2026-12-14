-- PILOTAGE-QUOTIDIEN-01B / v1 / 2026-12-06
-- PROPOSITION NON APPLIQUÉE. Hors supabase/migrations, aucun exécuteur associé.
-- Fondation fermée : aucun accès navigateur ni opération serveur livrée.
-- PostgreSQL cible à qualifier sur bases fraîche ET existante représentative.
-- Ne pas exécuter sur Cloud. Voir contrat et matrice de recette dans le Master Plan.
begin;
create schema pilotage_private;
revoke all on schema pilotage_private from public, anon, authenticated, service_role;

create table pilotage_private.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now()
);
-- Identité = public.profiles.id, pas auth.users.id ni auth.uid().
-- L'existence et le type uuid de profiles.id restent un prérequis à vérifier.
create table pilotage_private.members (
  workspace_id uuid not null references pilotage_private.workspaces(id),
  principal_id uuid not null references public.profiles(id),
  enabled boolean not null default true,
  can_validate_summary boolean not null default false,
  primary key (workspace_id, principal_id)
);
create table pilotage_private.calendars (
  workspace_id uuid primary key references pilotage_private.workspaces(id),
  weekdays smallint[] not null check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  version bigint not null default 1 check (version > 0)
);
create table pilotage_private.calendar_exceptions (
  workspace_id uuid not null references pilotage_private.calendars(workspace_id),
  work_date date not null,
  is_workday boolean not null,
  primary key (workspace_id, work_date)
);
create table pilotage_private.tasks (
  workspace_id uuid not null references pilotage_private.workspaces(id),
  id uuid not null default gen_random_uuid(),
  origin text not null check (origin in ('master_plan','personal','brief')),
  master_plan_ref text,
  brief_ref text,
  -- Les titres/priorités officiels sont lus depuis le registre, pas copiés ici.
  local_title text,
  version bigint not null default 1 check (version > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id,id),
  foreign key (workspace_id,created_by) references pilotage_private.members(workspace_id,principal_id),
  check ((origin = 'master_plan' and master_plan_ref is not null and length(btrim(master_plan_ref)) > 0 and local_title is null and brief_ref is null)
    or (origin = 'personal' and master_plan_ref is null and brief_ref is null and length(btrim(local_title)) > 0 and local_title is not null)
    or (origin = 'brief' and master_plan_ref is null and brief_ref is not null and length(btrim(brief_ref)) > 0 and local_title is not null and length(btrim(local_title)) > 0))
);
create unique index tasks_official_ref on pilotage_private.tasks(workspace_id,master_plan_ref) where master_plan_ref is not null;
create table pilotage_private.days (
  workspace_id uuid not null references pilotage_private.workspaces(id),
  work_date date not null,
  time_zone text not null default 'Europe/Paris' check (time_zone = 'Europe/Paris'),
  version bigint not null default 1 check (version > 0),
  primary key (workspace_id,work_date)
);
create table pilotage_private.day_tasks (
  workspace_id uuid not null,
  work_date date not null,
  task_id uuid not null,
  status text not null default 'todo' check (status in ('todo','in_progress','review','completed','blocked','deferred','cancelled')),
  -- Priorité de travail quotidienne uniquement ; jamais priorité officielle.
  daily_priority text not null check (daily_priority in ('P0','P1','P2','P3')),
  actor text check (actor in ('Codex','Cline','Ollama','ChatGPT/Doty','Nat')),
  feature text check (length(btrim(feature)) between 1 and 200),
  blocked_reason text,
  notes text not null default '',
  version bigint not null default 1 check (version > 0),
  primary key (workspace_id,work_date,task_id),
  foreign key (workspace_id,work_date) references pilotage_private.days(workspace_id,work_date),
  foreign key (workspace_id,task_id) references pilotage_private.tasks(workspace_id,id),
  check (status <> 'blocked' or (blocked_reason is not null and length(btrim(blocked_reason)) > 0)),
  check (status not in ('in_progress','review') or actor is not null)
);
create table pilotage_private.scopes (
  workspace_id uuid not null,
  work_date date not null,
  task_id uuid not null,
  kind text not null check (kind in ('file','directory')),
  path text not null,
  primary key (workspace_id,work_date,task_id,path),
  foreign key (workspace_id,work_date,task_id) references pilotage_private.day_tasks(workspace_id,work_date,task_id),
  -- Canonique : minuscules, /, pas de slash terminal, glob, segment vide ou traversée.
  check (path = lower(path) and length(path) > 0 and path !~ '[\\:*?\[\]]'
    and path !~ '(^/|/$|//|(^|/)\.{1,2}(/|$))')
);
-- Dépendances locales additionnelles ; celles du Master Plan restent dans Git.
create table pilotage_private.dependencies (
  workspace_id uuid not null,
  task_id uuid not null,
  depends_on_id uuid not null,
  primary key (workspace_id,task_id,depends_on_id),
  foreign key (workspace_id,task_id) references pilotage_private.tasks(workspace_id,id),
  foreign key (workspace_id,depends_on_id) references pilotage_private.tasks(workspace_id,id),
  check (task_id <> depends_on_id)
);
create table pilotage_private.commands (
  workspace_id uuid not null references pilotage_private.workspaces(id),
  id uuid not null, -- clé d'idempotence créée avant le premier envoi
  principal_id uuid not null,
  payload_digest text not null check (payload_digest ~ '^[0-9a-f]{64}$'),
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id,id),
  foreign key (workspace_id,principal_id) references pilotage_private.members(workspace_id,principal_id)
);
create table pilotage_private.events (
  workspace_id uuid not null,
  id uuid not null default gen_random_uuid(),
  work_date date not null,
  task_id uuid not null,
  command_id uuid not null,
  by_principal uuid not null,
  event_type text not null check (event_type in ('selected','assigned','transitioned','carried','evidence_added','updated','dependencies_changed')),
  from_status text check (from_status in ('todo','in_progress','review','completed','blocked','deferred','cancelled')),
  to_status text not null check (to_status in ('todo','in_progress','review','completed','blocked','deferred','cancelled')),
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  at timestamptz not null default now(),
  primary key (workspace_id,id),
  foreign key (workspace_id,work_date,task_id) references pilotage_private.day_tasks(workspace_id,work_date,task_id),
  foreign key (workspace_id,command_id) references pilotage_private.commands(workspace_id,id),
  foreign key (workspace_id,by_principal) references pilotage_private.members(workspace_id,principal_id)
);
create table pilotage_private.carries (
  workspace_id uuid not null,
  task_id uuid not null,
  source_date date not null,
  target_date date not null check (target_date > source_date),
  command_id uuid not null,
  primary key (workspace_id,task_id,source_date,target_date),
  -- Une occurrence source ne doit pas engendrer deux cibles différentes.
  unique (workspace_id,task_id,source_date),
  foreign key (workspace_id,source_date,task_id) references pilotage_private.day_tasks(workspace_id,work_date,task_id),
  foreign key (workspace_id,target_date,task_id) references pilotage_private.day_tasks(workspace_id,work_date,task_id),
  foreign key (workspace_id,command_id) references pilotage_private.commands(workspace_id,id)
);
create table pilotage_private.evidence (
  workspace_id uuid not null,
  id uuid not null default gen_random_uuid(),
  work_date date not null,
  task_id uuid not null,
  kind text not null check (kind in ('test','commit')),
  command text,
  result text check (result in ('pass','fail','not_run')),
  commit_sha text,
  source text not null check (length(btrim(source)) > 0),
  observed_at timestamptz not null,
  recorded_by uuid not null,
  primary key (workspace_id,id),
  foreign key (workspace_id,work_date,task_id) references pilotage_private.day_tasks(workspace_id,work_date,task_id),
  foreign key (workspace_id,recorded_by) references pilotage_private.members(workspace_id,principal_id),
  check ((kind = 'test' and command is not null and length(btrim(command)) > 0 and result is not null and commit_sha is null)
    or (kind = 'commit' and command is null and result is null and commit_sha is not null and commit_sha ~ '^[0-9a-f]{40}$'))
);
create table pilotage_private.summaries (
  workspace_id uuid not null,
  work_date date not null,
  revision bigint not null check (revision > 0),
  day_version bigint not null check (day_version > 0),
  prepared_by uuid not null,
  prepared_at timestamptz not null default now(),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  validated_by uuid,
  validated_at timestamptz,
  primary key (workspace_id,work_date,revision),
  foreign key (workspace_id,work_date) references pilotage_private.days(workspace_id,work_date),
  foreign key (workspace_id,prepared_by) references pilotage_private.members(workspace_id,principal_id),
  foreign key (workspace_id,validated_by) references pilotage_private.members(workspace_id,principal_id),
  check ((validated_by is null and validated_at is null) or (validated_by is not null and validated_at is not null and validated_at >= prepared_at))
);

-- Défense fermée par défaut : aucune policy positive, aucun GRANT utilisateur.
-- FORCE ne bloque PAS superuser/BYPASSRLS ; service_role ne représente pas un utilisateur.
-- Fonctions privées ci-dessous : aucune ouverture RPC ou API dans cette proposition.
do $$
declare relation record;
begin
  for relation in select tablename from pg_tables where schemaname = 'pilotage_private' loop
    execute format('alter table pilotage_private.%I enable row level security', relation.tablename);
    execute format('alter table pilotage_private.%I force row level security', relation.tablename);
    execute format('revoke all on table pilotage_private.%I from public, anon, authenticated, service_role', relation.tablename);
  end loop;
end $$;
alter default privileges in schema pilotage_private revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema pilotage_private revoke execute on functions from public;

-- Révision transactionnelle 2026-12-06 : NON EXÉCUTÉE, moteur local indisponible.
-- Le propriétaire d'installation doit être un rôle de confiance BYPASSRLS
-- (postgres sur le cluster jetable). Aucun GRANT d'exécution n'est livré.
create function pilotage_private.authorize(p_workspace uuid, p_principal uuid, p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare valid boolean;
begin
  if p_principal is null or p_session is null then raise exception 'PILOTAGE_UNAUTHENTICATED' using errcode = '28000'; end if;
  -- Même verrou de session que SEC-MFA-01B : fermeture et commande sérialisées.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_session::text,601));
  perform 1 from pilotage_private.workspaces where id = p_workspace for update;
  if not found then raise exception 'PILOTAGE_NOT_FOUND' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = p_principal and status = 'active' and role in ('admin','super_admin') for share;
  if not found then raise exception 'PILOTAGE_FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from pilotage_private.members where workspace_id = p_workspace and principal_id = p_principal and enabled for share;
  if not found then raise exception 'PILOTAGE_NOT_FOUND' using errcode = '42501'; end if;
  if pg_catalog.to_regclass('public.admin_mfa_grants') is null
    or pg_catalog.to_regclass('public.admin_mfa_closed_sessions') is null
    or pg_catalog.to_regprocedure('public.admin_mfa_supabase_session_active(uuid,uuid)') is null then
    raise exception 'PILOTAGE_MFA_UNAVAILABLE' using errcode = '55000';
  end if;
  -- L'API Auth.js devra préalablement authentifier principal/session ; aucune
  -- identité obtenue depuis auth.uid(), JWT client ou paramètre HTTP non vérifié.
  execute 'select exists(select 1 from public.admin_mfa_grants g
    where g.principal_id=$1 and g.app_session_id=$2 and g.revoked_at is null
    and g.expires_at > clock_timestamp()
    and not exists(select 1 from public.admin_mfa_closed_sessions c where c.app_session_id=$2)
    and public.admin_mfa_supabase_session_active($1,g.supabase_session_id))'
    into valid using p_principal,p_session;
  if valid is distinct from true then raise exception 'PILOTAGE_MFA_REQUIRED' using errcode = '42501'; end if;
end $$;

create function pilotage_private.immutable_record() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'PILOTAGE_HISTORY_IMMUTABLE' using errcode = '42501'; end $$;
create trigger events_immutable before update or delete on pilotage_private.events for each row execute function pilotage_private.immutable_record();
create trigger carries_immutable before update or delete on pilotage_private.carries for each row execute function pilotage_private.immutable_record();
create trigger evidence_immutable before update or delete on pilotage_private.evidence for each row execute function pilotage_private.immutable_record();
create trigger summaries_immutable before update or delete on pilotage_private.summaries for each row execute function pilotage_private.immutable_record();
create trigger commands_immutable before update or delete on pilotage_private.commands for each row execute function pilotage_private.immutable_record();

create function pilotage_private.transition_allowed(p_from text,p_to text) returns boolean
language sql immutable set search_path = '' as $$
select coalesce(case p_from
  when 'todo' then p_to in ('in_progress','blocked','deferred','cancelled')
  when 'in_progress' then p_to in ('review','blocked','deferred','cancelled')
  when 'review' then p_to in ('in_progress','completed','blocked','deferred','cancelled')
  when 'blocked' then p_to in ('todo','in_progress','deferred','cancelled')
  else false end,false)
$$;

create function pilotage_private.normalize_path(p_path text) returns text
language plpgsql immutable set search_path = '' as $$
declare normalized text;
begin
  normalized := pg_catalog.lower(pg_catalog.replace(p_path, E'\\', '/'));
  normalized := pg_catalog.regexp_replace(normalized,'^\./','');
  normalized := pg_catalog.regexp_replace(normalized,'/+$','');
  if normalized is null or normalized = '' or normalized ~ '[:*?\[\]]|(^/|//|(^|/)\.{1,2}(/|$))' then
    raise exception 'PILOTAGE_INVALID_SCOPE' using errcode = '22023';
  end if;
  return normalized;
end $$;

create function pilotage_private.check_conflicts(p_workspace uuid,p_date date,p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare conflicts uuid[];
begin
  -- Appel uniquement après verrou workspace, couvre aussi les jours précédents.
  select array_agg(distinct other.task_id) into conflicts
  from pilotage_private.scopes candidate
  join pilotage_private.scopes other on other.workspace_id=candidate.workspace_id
  join pilotage_private.day_tasks active on active.workspace_id=other.workspace_id and active.work_date=other.work_date and active.task_id=other.task_id
  where candidate.workspace_id=p_workspace and candidate.work_date=p_date and candidate.task_id=p_task
    and (other.work_date,other.task_id) <> (p_date,p_task)
    and active.status in ('in_progress','review')
    and (candidate.path=other.path
      or (candidate.kind='directory' and pg_catalog.starts_with(other.path,candidate.path||'/'))
      or (other.kind='directory' and pg_catalog.starts_with(candidate.path,other.path||'/')));
  if conflicts is not null or exists (
    select 1 from pilotage_private.day_tasks candidate
    join pilotage_private.day_tasks active on active.workspace_id=candidate.workspace_id and active.feature=candidate.feature
    where candidate.workspace_id=p_workspace and candidate.work_date=p_date and candidate.task_id=p_task
      and (active.work_date,active.task_id) <> (p_date,p_task)
      and active.status in ('in_progress','review')
  ) then raise exception 'PILOTAGE_SCOPE_CONFLICT' using errcode='40001'; end if;
end $$;

create function pilotage_private.check_ready(p_workspace uuid,p_date date,p_task uuid,p_registry jsonb,p_target_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare task pilotage_private.tasks; official jsonb;
begin
  select * into strict task from pilotage_private.tasks where workspace_id=p_workspace and id=p_task;
  if exists(select 1 from pilotage_private.dependencies d where d.workspace_id=p_workspace and d.task_id=p_task
    and not exists(select 1 from pilotage_private.day_tasks done where done.workspace_id=p_workspace and done.work_date=p_date and done.task_id=d.depends_on_id and done.status='completed')) then
    raise exception 'PILOTAGE_DEPENDENCY_OPEN' using errcode='23514';
  end if;
  if task.origin <> 'master_plan' then
    -- La qualification des tâches personnelles n'est pas encore persistée.
    if p_target_status='completed' then raise exception 'PILOTAGE_CLOSURE_UNVERIFIED' using errcode='23514'; end if;
    return;
  end if;
  official := p_registry->'items'->task.master_plan_ref;
  if official is null or pg_catalog.jsonb_typeof(official->'ready') is distinct from 'boolean'
    or (p_registry->>'sha') !~ '^[0-9a-f]{40}$' or p_registry->>'sha' is null then
    raise exception 'PILOTAGE_REGISTRY_UNAVAILABLE' using errcode='55000';
  end if;
  if official->'ready' is distinct from 'true'::jsonb
    or coalesce(official->>'status','') not in ('IDEA','TO_PLAN','READY','IN_PROGRESS','TO_VERIFY','COMPLETED') then
    raise exception 'PILOTAGE_OFFICIAL_BLOCKED' using errcode='23514';
  end if;
  if p_target_status='completed' and official->'canComplete' is distinct from 'true'::jsonb then
    raise exception 'PILOTAGE_CLOSURE_UNVERIFIED' using errcode='23514';
  end if;
  if official->>'status'='COMPLETED' and p_target_status<>'completed' then
    raise exception 'PILOTAGE_OFFICIAL_BLOCKED' using errcode='23514';
  end if;
end $$;

create function pilotage_private.next_workday(p_workspace uuid,p_date date) returns date
language plpgsql security definer set search_path = '' as $$
declare weekdays smallint[]; result date; override boolean;
begin
  select c.weekdays into weekdays from pilotage_private.calendars c where c.workspace_id=p_workspace;
  if not found then raise exception 'PILOTAGE_CALENDAR_MISSING' using errcode='23514'; end if;
  for offset_days in 1..3660 loop
    result := p_date + offset_days;
    select e.is_workday into override from pilotage_private.calendar_exceptions e where e.workspace_id=p_workspace and e.work_date=result;
    if coalesce(override,extract(dow from result)::smallint=any(weekdays)) then return result; end if;
  end loop;
  raise exception 'PILOTAGE_NO_WORKDAY' using errcode='23514';
end $$;

-- Un seul point de mutation, privé et non accordé à service_role.
-- expected_workspace_version sérialise conservativement toutes les mutations.
-- p_registry est une projection canonique fournie par le futur serveur de confiance,
-- jamais un document accepté depuis le navigateur ; son SHA entre au reçu.
create function pilotage_private.command(
  p_workspace uuid,p_principal uuid,p_session uuid,p_command uuid,
  p_expected_version bigint,p_request jsonb,p_registry jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  operation text := p_request->>'operation';
  workdate date := (p_request->>'date')::date;
  taskid uuid := (p_request->>'taskId')::uuid;
  old pilotage_private.day_tasks;
  task pilotage_private.tasks;
  previous pilotage_private.commands;
  workspace_version bigint;
  digest text;
  receipt jsonb;
  eventdetails jsonb := '{}'::jsonb;
  eventtype text;
  eventfrom text;
  eventto text;
  scope jsonb;
  dep uuid;
  target date;
  source_row pilotage_private.day_tasks;
  target_row pilotage_private.day_tasks;
  carried_count integer := 0;
  revision_number bigint;
  existing_summary pilotage_private.summaries;
  source_version bigint;
begin
  if p_command is null or p_expected_version is null or p_expected_version < 1
    or jsonb_typeof(p_request) is distinct from 'object' or octet_length(p_request::text)>65536 then
    raise exception 'PILOTAGE_BAD_REQUEST' using errcode='22023';
  end if;
  perform set_config('lock_timeout','3s',true);
  perform pilotage_private.authorize(p_workspace,p_principal,p_session);
  -- Un déploiement du registre entre succès et rejeu ne change pas la commande.
  digest := encode(sha256(convert_to(jsonb_build_object('request',p_request,'version',p_expected_version)::text,'UTF8')),'hex');
  select * into previous from pilotage_private.commands where workspace_id=p_workspace and id=p_command;
  if found then
    if previous.principal_id<>p_principal or previous.payload_digest<>digest then raise exception 'PILOTAGE_IDEMPOTENCY_CONFLICT' using errcode='40001'; end if;
    return previous.response; -- Avant le refus de version, après autorisation actuelle.
  end if;
  select version into workspace_version from pilotage_private.workspaces where id=p_workspace;
  if workspace_version<>p_expected_version then raise exception 'PILOTAGE_STALE_VERSION' using errcode='40001'; end if;
  if operation is null or operation not in ('create_day','select_task','assign','transition','update_task','dependencies','calendar','carry','evidence','prepare_summary','validate_summary') then
    raise exception 'PILOTAGE_BAD_OPERATION' using errcode='22023';
  end if;
  if operation <> 'calendar' and workdate is null then raise exception 'PILOTAGE_DATE_REQUIRED' using errcode='22023'; end if;
  if operation <> 'calendar' then
    select d.version into source_version from pilotage_private.days d where d.workspace_id=p_workspace and d.work_date=workdate;
    if coalesce(source_version,0) <> coalesce((p_request->>'expectedDayVersion')::bigint,-1) then
      raise exception 'PILOTAGE_STALE_DAY' using errcode='40001';
    end if;
    if source_version is null and operation not in ('create_day','select_task') then raise exception 'PILOTAGE_DAY_MISSING' using errcode='23514'; end if;
  end if;
  -- Reçu immuable inséré avant les événements référencés, dans la même transaction.
  -- On connaît déjà la version finale sous le verrou workspace.
  receipt := jsonb_build_object('commandId',p_command,'workspaceId',p_workspace,'version',workspace_version+1,'operation',operation,'date',workdate,'taskId',taskid,'targetDate',p_request->>'targetDate','registrySha',p_registry->>'sha','confirmed',true);
  insert into pilotage_private.commands(workspace_id,id,principal_id,payload_digest,response) values(p_workspace,p_command,p_principal,digest,receipt);
  if operation in ('create_day','select_task') then
    insert into pilotage_private.days(workspace_id,work_date) values(p_workspace,workdate) on conflict do nothing;
  end if;
  if operation='select_task' then
    if taskid is null then raise exception 'PILOTAGE_TASK_ID_REQUIRED' using errcode='22023'; end if;
    select * into task from pilotage_private.tasks where workspace_id=p_workspace and id=taskid;
    if not found then
      if p_request->>'origin'='master_plan' then
        if p_registry->'items'->(p_request->>'masterPlanRef') is null or coalesce(p_registry->>'sha','') !~ '^[0-9a-f]{40}$' then raise exception 'PILOTAGE_REGISTRY_UNAVAILABLE' using errcode='55000'; end if;
      end if;
      insert into pilotage_private.tasks(workspace_id,id,origin,master_plan_ref,brief_ref,local_title,created_by)
        values(p_workspace,taskid,p_request->>'origin',p_request->>'masterPlanRef',p_request->>'briefRef',p_request->>'title',p_principal);
    elsif task.origin is distinct from p_request->>'origin' or task.master_plan_ref is distinct from p_request->>'masterPlanRef'
      or task.brief_ref is distinct from p_request->>'briefRef' or task.local_title is distinct from p_request->>'title' then
      raise exception 'PILOTAGE_TASK_ID_CONFLICT' using errcode='23514';
    end if;
    insert into pilotage_private.day_tasks(workspace_id,work_date,task_id,daily_priority,feature)
      values(p_workspace,workdate,taskid,p_request->>'priority',p_request->>'masterPlanRef');
    eventtype:='selected'; eventto:='todo';
  elsif operation in ('assign','transition','update_task','dependencies','evidence') then
    select * into strict old from pilotage_private.day_tasks where workspace_id=p_workspace and work_date=workdate and task_id=taskid;
    if old.version <> coalesce((p_request->>'expectedTaskVersion')::bigint,-1) then raise exception 'PILOTAGE_STALE_TASK' using errcode='40001'; end if;
    eventfrom:=old.status; eventto:=old.status;
    if operation='assign' then
      if old.status in ('completed','deferred','cancelled') then raise exception 'PILOTAGE_TERMINAL' using errcode='23514'; end if;
      if jsonb_typeof(p_request->'scopes') is distinct from 'array' or p_request->>'actor' is null then raise exception 'PILOTAGE_BAD_ASSIGNMENT' using errcode='22023'; end if;
      delete from pilotage_private.scopes where workspace_id=p_workspace and work_date=workdate and task_id=taskid;
      for scope in select value from jsonb_array_elements(p_request->'scopes') loop
        insert into pilotage_private.scopes(workspace_id,work_date,task_id,kind,path)
          values(p_workspace,workdate,taskid,scope->>'kind',pilotage_private.normalize_path(scope->>'path'));
      end loop;
      update pilotage_private.day_tasks set actor=p_request->>'actor',
        feature=coalesce(nullif(btrim(p_request->>'feature'),''),feature)
        where workspace_id=p_workspace and work_date=workdate and task_id=taskid returning feature into old.feature;
      perform pilotage_private.check_conflicts(p_workspace,workdate,taskid);
      eventtype:='assigned'; eventdetails:=jsonb_build_object('actor',p_request->>'actor','scopes',p_request->'scopes','feature',old.feature);
    elsif operation='transition' then
      eventto:=p_request->>'status';
      if not pilotage_private.transition_allowed(old.status,eventto) then raise exception 'PILOTAGE_TRANSITION_DENIED' using errcode='23514'; end if;
      if eventto in ('in_progress','review','completed') then perform pilotage_private.check_ready(p_workspace,workdate,taskid,p_registry,eventto); end if;
      if eventto in ('in_progress','review') then perform pilotage_private.check_conflicts(p_workspace,workdate,taskid); end if;
      update pilotage_private.day_tasks set status=eventto,blocked_reason=case when eventto='blocked' then p_request->>'reason' else null end
        where workspace_id=p_workspace and work_date=workdate and task_id=taskid;
      eventtype:='transitioned'; eventdetails:=jsonb_build_object('reason',p_request->>'reason');
    elsif operation='update_task' then
      if old.status in ('completed','deferred','cancelled') then raise exception 'PILOTAGE_TERMINAL' using errcode='23514'; end if;
      update pilotage_private.day_tasks set daily_priority=coalesce(p_request->>'priority',daily_priority),notes=coalesce(p_request->>'notes',notes)
        where workspace_id=p_workspace and work_date=workdate and task_id=taskid;
      if p_request ? 'title' then
        if exists(select 1 from pilotage_private.day_tasks where workspace_id=p_workspace and task_id=taskid and work_date<>workdate) then
          raise exception 'PILOTAGE_TITLE_HISTORY_FROZEN' using errcode='23514';
        end if;
        update pilotage_private.tasks set local_title=p_request->>'title',version=version+1 where workspace_id=p_workspace and id=taskid and origin<>'master_plan';
        if not found then raise exception 'PILOTAGE_OFFICIAL_READ_ONLY' using errcode='23514'; end if;
      end if;
      eventtype:='updated'; eventdetails:=p_request-'expectedDayVersion'-'expectedTaskVersion';
    elsif operation='dependencies' then
      if exists(select 1 from pilotage_private.day_tasks where workspace_id=p_workspace and task_id=taskid and status in ('in_progress','review','completed')) then
        raise exception 'PILOTAGE_DEPENDENCIES_FROZEN' using errcode='23514';
      end if;
      if jsonb_typeof(p_request->'dependencies') is distinct from 'array' then raise exception 'PILOTAGE_BAD_DEPENDENCIES' using errcode='22023'; end if;
      delete from pilotage_private.dependencies where workspace_id=p_workspace and task_id=taskid;
      for dep in select value::uuid from jsonb_array_elements_text(p_request->'dependencies') loop
        insert into pilotage_private.dependencies(workspace_id,task_id,depends_on_id) values(p_workspace,taskid,dep);
      end loop;
      if exists(with recursive chain(id) as (
        select depends_on_id from pilotage_private.dependencies where workspace_id=p_workspace and task_id=taskid
        union select d.depends_on_id from pilotage_private.dependencies d join chain c on d.task_id=c.id where d.workspace_id=p_workspace
      ) select 1 from chain where id=taskid) then raise exception 'PILOTAGE_DEPENDENCY_CYCLE' using errcode='23514'; end if;
      update pilotage_private.tasks set version=version+1 where workspace_id=p_workspace and id=taskid;
      eventtype:='dependencies_changed'; eventdetails:=jsonb_build_object('dependencies',p_request->'dependencies');
    else
      insert into pilotage_private.evidence(workspace_id,work_date,task_id,kind,command,result,commit_sha,source,observed_at,recorded_by)
        values(p_workspace,workdate,taskid,p_request->>'kind',p_request->>'command',p_request->>'result',p_request->>'sha',p_request->>'source',(p_request->>'observedAt')::timestamptz,p_principal);
      eventtype:='evidence_added';
    end if;
    update pilotage_private.day_tasks set version=version+1 where workspace_id=p_workspace and work_date=workdate and task_id=taskid;
  elsif operation='calendar' then
    if jsonb_typeof(p_request->'weekdays') is distinct from 'array' or jsonb_typeof(p_request->'exceptions') is distinct from 'array' then raise exception 'PILOTAGE_BAD_CALENDAR' using errcode='22023'; end if;
    insert into pilotage_private.calendars(workspace_id,weekdays) values(p_workspace,array(select value::smallint from jsonb_array_elements_text(p_request->'weekdays')))
      on conflict (workspace_id) do update set weekdays=excluded.weekdays,version=pilotage_private.calendars.version+1;
    delete from pilotage_private.calendar_exceptions where workspace_id=p_workspace;
    insert into pilotage_private.calendar_exceptions(workspace_id,work_date,is_workday)
      select p_workspace,(value->>'date')::date,(value->>'isWorkday')::boolean from jsonb_array_elements(p_request->'exceptions');
  elsif operation='carry' then
    target:=pilotage_private.next_workday(p_workspace,workdate);
    if target is distinct from (p_request->>'targetDate')::date then raise exception 'PILOTAGE_CALENDAR_CHANGED' using errcode='40001'; end if;
    if coalesce((select version from pilotage_private.days where workspace_id=p_workspace and work_date=target),0)
      <> coalesce((p_request->>'expectedTargetVersion')::bigint,-1) then raise exception 'PILOTAGE_STALE_TARGET' using errcode='40001'; end if;
    insert into pilotage_private.days(workspace_id,work_date) values(p_workspace,target) on conflict do nothing;
    for source_row in select * from pilotage_private.day_tasks where workspace_id=p_workspace and work_date=workdate and status not in ('completed','cancelled') order by task_id loop
      if exists(select 1 from pilotage_private.carries where workspace_id=p_workspace and task_id=source_row.task_id and source_date=workdate and target_date<>target) then raise exception 'PILOTAGE_CARRY_ALREADY_TARGETED' using errcode='40001'; end if;
      if exists(select 1 from pilotage_private.carries where workspace_id=p_workspace and task_id=source_row.task_id and source_date=workdate and target_date=target) then continue; end if;
      select * into target_row from pilotage_private.day_tasks where workspace_id=p_workspace and work_date=target and task_id=source_row.task_id;
      if found then
        -- Ne pas fusionner ou remplacer une occurrence existante non issue du report.
        raise exception 'PILOTAGE_CARRY_TARGET_EXISTS' using errcode='40001';
      end if;
      insert into pilotage_private.day_tasks(workspace_id,work_date,task_id,status,daily_priority,actor,blocked_reason,feature)
        values(p_workspace,target,source_row.task_id,case when source_row.status='blocked' then 'blocked' else 'todo' end,source_row.daily_priority,source_row.actor,source_row.blocked_reason,source_row.feature);
      insert into pilotage_private.scopes(workspace_id,work_date,task_id,kind,path)
        select workspace_id,target,task_id,kind,path from pilotage_private.scopes where workspace_id=p_workspace and work_date=workdate and task_id=source_row.task_id;
      insert into pilotage_private.carries(workspace_id,task_id,source_date,target_date,command_id) values(p_workspace,source_row.task_id,workdate,target,p_command);
      insert into pilotage_private.events(workspace_id,work_date,task_id,command_id,by_principal,event_type,from_status,to_status,details)
        values(p_workspace,target,source_row.task_id,p_command,p_principal,'carried',source_row.status,case when source_row.status='blocked' then 'blocked' else 'todo' end,jsonb_build_object('sourceDate',workdate,'targetDate',target));
      carried_count:=carried_count+1;
    end loop;
    update pilotage_private.days set version=version+1 where workspace_id=p_workspace and work_date=target;
    -- Source occurrence, version de journée et preuves inchangées.
  elsif operation in ('prepare_summary','validate_summary') then
    select coalesce(max(revision),0)+1 into revision_number from pilotage_private.summaries where workspace_id=p_workspace and work_date=workdate;
    if operation='prepare_summary' then
      insert into pilotage_private.summaries(workspace_id,work_date,revision,day_version,prepared_by,snapshot)
      values(p_workspace,workdate,revision_number,source_version,p_principal,jsonb_build_object('entries',coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('evidence',coalesce((select jsonb_agg(to_jsonb(e)) from pilotage_private.evidence e where e.workspace_id=p_workspace and e.work_date=workdate and e.task_id=d.task_id),'[]'::jsonb))) from pilotage_private.day_tasks d where d.workspace_id=p_workspace and d.work_date=workdate),'[]'::jsonb)));
    else
      if not exists(select 1 from pilotage_private.members where workspace_id=p_workspace and principal_id=p_principal and enabled and can_validate_summary) then raise exception 'PILOTAGE_VALIDATOR_REQUIRED' using errcode='42501'; end if;
      select * into strict existing_summary from pilotage_private.summaries where workspace_id=p_workspace and work_date=workdate and revision=(p_request->>'revision')::bigint;
      if existing_summary.revision<>revision_number-1 or existing_summary.day_version<>source_version or existing_summary.validated_at is not null then raise exception 'PILOTAGE_SUMMARY_STALE' using errcode='40001'; end if;
      insert into pilotage_private.summaries(workspace_id,work_date,revision,day_version,prepared_by,prepared_at,snapshot,validated_by,validated_at)
        values(p_workspace,workdate,revision_number,source_version,existing_summary.prepared_by,existing_summary.prepared_at,existing_summary.snapshot,p_principal,clock_timestamp());
    end if;
  end if;
  if eventtype is not null then
    insert into pilotage_private.events(workspace_id,work_date,task_id,command_id,by_principal,event_type,from_status,to_status,details)
      values(p_workspace,workdate,taskid,p_command,p_principal,eventtype,eventfrom,eventto,eventdetails);
  end if;
  -- Les résumés n'altèrent pas la version de contenu du jour qu'ils valident.
  if operation not in ('calendar','carry','prepare_summary','validate_summary') then
    update pilotage_private.days set version=version+1 where workspace_id=p_workspace and work_date=workdate;
  end if;
  update pilotage_private.workspaces set version=version+1 where id=p_workspace;
  -- Expiration pendant le travail : tout annuler, aucun reçu confirmé prématuré.
  perform pilotage_private.authorize(p_workspace,p_principal,p_session);
  return receipt;
end $$;

-- Aucun accès direct, aucun EXECUTE pour les clients ou service_role en v1.
-- Une future ouverture exige wrapper public + garde Auth.js/MFA réellement qualifié.
create function pilotage_private.read_day(p_workspace uuid,p_principal uuid,p_session uuid,p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare snapshot jsonb;
begin
  if p_date is null then raise exception 'PILOTAGE_DATE_REQUIRED' using errcode='22023'; end if;
  perform set_config('lock_timeout','3s',true);
  perform pilotage_private.authorize(p_workspace,p_principal,p_session);
  select jsonb_build_object(
    'workspaceVersion',w.version,'date',p_date,'timeZone','Europe/Paris',
    'dayVersion',coalesce((select version from pilotage_private.days where workspace_id=p_workspace and work_date=p_date),0),
    'entries',coalesce((select jsonb_agg(to_jsonb(d)||jsonb_build_object(
      'task',to_jsonb(t),'scopes',coalesce((select jsonb_agg(to_jsonb(s)) from pilotage_private.scopes s where s.workspace_id=p_workspace and s.work_date=p_date and s.task_id=d.task_id),'[]'::jsonb),
      'evidence',coalesce((select jsonb_agg(to_jsonb(e)) from pilotage_private.evidence e where e.workspace_id=p_workspace and e.work_date=p_date and e.task_id=d.task_id),'[]'::jsonb)))
      from pilotage_private.day_tasks d join pilotage_private.tasks t on t.workspace_id=d.workspace_id and t.id=d.task_id where d.workspace_id=p_workspace and d.work_date=p_date),'[]'::jsonb),
    'summaries',coalesce((select jsonb_agg(to_jsonb(s) order by revision) from pilotage_private.summaries s where s.workspace_id=p_workspace and s.work_date=p_date),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by at,id) from pilotage_private.events e where e.workspace_id=p_workspace and e.work_date=p_date),'[]'::jsonb)
  ) into snapshot from pilotage_private.workspaces w where w.id=p_workspace;
  perform pilotage_private.authorize(p_workspace,p_principal,p_session);
  return snapshot;
end $$;

revoke all on all functions in schema pilotage_private from public,anon,authenticated,service_role;
commit;
-- Rollback de qualification : cluster jetable exclusivement ; ne jamais supprimer
-- un schéma existant sur une base habituelle. Pas d'installation Cloud autorisée.
