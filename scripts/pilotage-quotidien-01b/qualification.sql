\set ON_ERROR_STOP on
-- NON EXÉCUTÉ : scénario préparé pour cluster jetable, sans réseau ni données réelles.
-- Connexion psql par socket DANS le futur conteneur isolé ; jamais Cloud/dev habituel.
-- Prérequis opérateur : PGOPTIONS='-c pilotage.qa_only=on', utilisateur postgres,
-- base planetls_pilotage_qa_fresh OU planetls_pilotage_qa_synthetic_existing.
-- La seconde est un témoin synthétique préexistant, PAS un clone représentatif acquis.
do $$ begin
  if current_database() not in ('planetls_pilotage_qa_fresh','planetls_pilotage_qa_synthetic_existing')
    or current_setting('pilotage.qa_only',true) is distinct from 'on'
    or inet_server_addr() is not null
    or to_regclass('public.profiles') is not null
    or to_regnamespace('pilotage_private') is not null then
    raise exception 'Refus : cible non jetable, réseau ou schéma déjà présent';
  end if;
end $$;

-- Toutes les identités sont synthétiques. Ne pas importer de secrets ni de dump réel.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table public.profiles(id uuid primary key,role text not null,status text not null);
insert into public.profiles values
 ('00000000-0000-4000-8000-000000000001','admin','active'),
 ('00000000-0000-4000-8000-000000000002','super_admin','active'),
 ('00000000-0000-4000-8000-000000000003','owner','active'),
 ('00000000-0000-4000-8000-000000000004','concierge','active'),
 ('00000000-0000-4000-8000-000000000005','provider','active');
create table public.qa_business_sentinel(id int primary key,value text not null);
insert into public.qa_business_sentinel values(1,'synthetic-existing-data');
create temp table baseline as select md5(jsonb_agg(to_jsonb(p) order by id)::text) digest from public.profiles p;

\ir ../../docs/sql-proposals/pilotage-quotidien-01b-v1.sql
insert into pilotage_private.workspaces(id,name) values
 ('10000000-0000-4000-8000-000000000001','A synthétique'),
 ('10000000-0000-4000-8000-000000000002','B synthétique');

-- ACL réellement exercées quand ce script sera exécuté, pas simplement inspectées.
begin;
set local role anon;
do $$ begin
  begin perform 1 from pilotage_private.tasks; raise exception 'anon SELECT accepté'; exception when insufficient_privilege then null; end;
  begin perform pilotage_private.authorize(null,null,null); raise exception 'anon EXECUTE accepté'; exception when insufficient_privilege then null; end;
end $$;
rollback;
begin;
set local role authenticated;
do $$ begin
  begin perform 1 from pilotage_private.tasks; raise exception 'authenticated SELECT accepté'; exception when insufficient_privilege then null; end;
  begin perform pilotage_private.authorize(null,null,null); raise exception 'authenticated EXECUTE accepté'; exception when insufficient_privilege then null; end;
end $$;
rollback;
begin;
set local role service_role;
do $$ begin
  begin perform 1 from pilotage_private.tasks; raise exception 'service direct accepté'; exception when insufficient_privilege then null; end;
  begin perform pilotage_private.authorize(null,null,null); raise exception 'service EXECUTE accepté'; exception when insufficient_privilege then null; end;
end $$;
rollback;

-- RLS testée indépendamment des ACL sur le rôle non-BYPASSRLS, grants annulés.
begin;
grant usage on schema pilotage_private to authenticated;
grant select,insert,update,delete on all tables in schema pilotage_private to authenticated;
set local role authenticated;
do $$ begin
  if exists(select 1 from pilotage_private.workspaces) then raise exception 'RLS SELECT fuit'; end if;
  begin insert into pilotage_private.workspaces(name) values('forbidden'); raise exception 'RLS INSERT accepté'; exception when insufficient_privilege then null; end;
  update pilotage_private.workspaces set name='forbidden';
  if found then raise exception 'RLS UPDATE accepté'; end if;
  delete from pilotage_private.workspaces;
  if found then raise exception 'RLS DELETE accepté'; end if;
end $$;
rollback;

insert into pilotage_private.members(workspace_id,principal_id,can_validate_summary)
 select '10000000-0000-4000-8000-000000000001',id,role='admin' from public.profiles;
-- Helper TEST UNIQUEMENT : le futur serveur fournira les versions lues par le client.
create function pg_temp.send(request jsonb) returns jsonb language sql as $$
 select pilotage_private.command('10000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',gen_random_uuid(),
 (select version from pilotage_private.workspaces where id='10000000-0000-4000-8000-000000000001'),
 request || jsonb_build_object('expectedDayVersion',coalesce((select version from pilotage_private.days where workspace_id='10000000-0000-4000-8000-000000000001' and work_date=(request->>'date')::date),0),
 'expectedTaskVersion',coalesce((select version from pilotage_private.day_tasks where workspace_id='10000000-0000-4000-8000-000000000001' and work_date=(request->>'date')::date and task_id=(request->>'taskId')::uuid),0)))
$$;
-- Sans registre MFA : fail closed, même pour postgres appelant le principal admin.
do $$ begin
 begin perform pg_temp.send('{"operation":"create_day","date":"2026-12-06"}'); raise exception 'MFA absente acceptée';
 exception when object_not_in_prerequisite_state then null; end;
end $$;
-- Doubles SQL MFA, explicitement distincts de vraies sessions Administration.
create table public.admin_mfa_grants(principal_id uuid,app_session_id uuid,supabase_session_id uuid,expires_at timestamptz,revoked_at timestamptz);
create table public.admin_mfa_closed_sessions(app_session_id uuid);
create function public.admin_mfa_supabase_session_active(uuid,uuid) returns boolean language sql as $$ select true $$;
insert into public.admin_mfa_grants values
 ('00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',gen_random_uuid(),clock_timestamp()+interval '1 hour',null);

do $$ declare role_id uuid; begin
 for role_id in select id from public.profiles where role not in ('admin','super_admin') loop
  begin perform pilotage_private.authorize('10000000-0000-4000-8000-000000000001',role_id,'20000000-0000-4000-8000-000000000001'); raise exception 'Rôle métier accepté'; exception when insufficient_privilege then null; end;
 end loop;
 begin perform pilotage_private.authorize('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'); raise exception 'Inter-workspace accepté'; exception when insufficient_privilege then null; end;
end $$;
select pg_temp.send('{"operation":"calendar","weekdays":[0,1,2,3,4,5,6],"exceptions":[]}');
select pg_temp.send('{"operation":"select_task","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000001","origin":"personal","title":"Alpha","priority":"P0"}');
select pg_temp.send('{"operation":"select_task","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","origin":"personal","title":"Beta","priority":"P1"}');
select pg_temp.send('{"operation":"assign","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000001","actor":"Codex","feature":"planning","scopes":[{"kind":"directory","path":"src/planning/"}]}');
select pg_temp.send('{"operation":"transition","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000001","status":"in_progress"}');
do $$ declare before_state jsonb; after_state jsonb; begin
 select jsonb_build_object('version',(select version from pilotage_private.workspaces where name='A synthétique'),'commands',(select count(*) from pilotage_private.commands),'events',(select count(*) from pilotage_private.events),'scopes',(select count(*) from pilotage_private.scopes)) into before_state;
 begin perform pg_temp.send('{"operation":"assign","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","actor":"Cline","scopes":[{"kind":"file","path":"src/planning/file.ts"}]}'); raise exception 'Conflit accepté'; exception when serialization_failure then null; end;
 begin perform pg_temp.send('{"operation":"assign","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","actor":"Cline","feature":"planning","scopes":[]}'); raise exception 'Conflit fonctionnel accepté'; exception when serialization_failure then null; end;
 select jsonb_build_object('version',(select version from pilotage_private.workspaces where name='A synthétique'),'commands',(select count(*) from pilotage_private.commands),'events',(select count(*) from pilotage_private.events),'scopes',(select count(*) from pilotage_private.scopes)) into after_state;
 if before_state<>after_state then raise exception 'Rollback incomplet'; end if;
 begin perform pg_temp.send('{"operation":"transition","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","status":"completed"}'); raise exception 'Transition acceptée'; exception when check_violation then null; end;
end $$;
select pg_temp.send('{"operation":"assign","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","actor":"Nat","scopes":[{"kind":"file","path":"docs/independent.md"}]}');
select pg_temp.send('{"operation":"dependencies","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","dependencies":["30000000-0000-4000-8000-000000000001"]}');
do $$ begin
 begin perform pg_temp.send('{"operation":"transition","date":"2026-12-06","taskId":"30000000-0000-4000-8000-000000000002","status":"in_progress"}'); raise exception 'Dépendance ouverte acceptée'; exception when check_violation then null; end;
end $$;
select pg_temp.send('{"operation":"prepare_summary","date":"2026-12-06"}');
select pg_temp.send('{"operation":"validate_summary","date":"2026-12-06","revision":1}');

-- Rejeu identique avant vérification version, puis clé/payload et version obsolète.
do $$ declare v bigint; c uuid:=gen_random_uuid(); request jsonb; a jsonb; b jsonb; before_rows jsonb; begin
 select version into v from pilotage_private.workspaces where name='A synthétique';
 request:=jsonb_build_object('operation','carry','date','2026-12-06','expectedDayVersion',(select version from pilotage_private.days where work_date='2026-12-06'),'targetDate','2026-12-07','expectedTargetVersion',0);
 select jsonb_agg(to_jsonb(d) order by task_id) into before_rows from pilotage_private.day_tasks d where work_date='2026-12-06';
 a:=pilotage_private.command('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',c,v,request);
 b:=pilotage_private.command('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',c,v,request);
 if a<>b or (select count(*) from pilotage_private.carries)<>2 then raise exception 'Report/rejeu incorrect'; end if;
 if before_rows is distinct from (select jsonb_agg(to_jsonb(d) order by task_id) from pilotage_private.day_tasks d where work_date='2026-12-06') then raise exception 'Source altérée'; end if;
 begin perform pilotage_private.command('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',c,v,request||'{"targetDate":"2026-12-08"}'); raise exception 'Clé réutilisée acceptée'; exception when serialization_failure then null; end;
 begin perform pilotage_private.command('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',gen_random_uuid(),v,request); raise exception 'Version obsolète acceptée'; exception when serialization_failure then null; end;
end $$;

-- Contrat de gouvernance projeté par le serveur de confiance.
begin;
do $$
declare
  w constant uuid := '10000000-0000-4000-8000-000000000001';
  official_task constant uuid := '30000000-0000-4000-8000-000000000003';
  actor_id constant uuid := '00000000-0000-4000-8000-000000000001';
  projection jsonb := jsonb_build_object('sha', repeat('a',40),
    'items', '{"PLS-QA":{"status":"READY","ready":false,"canComplete":false}}'::jsonb);
begin
  insert into pilotage_private.tasks(workspace_id,id,origin,master_plan_ref,created_by)
    values(w,official_task,'master_plan','PLS-QA',actor_id);
  begin
    perform pilotage_private.check_ready(w,'2026-12-06',official_task,projection,'in_progress');
    raise exception 'Qualification non prête acceptée';
  exception when check_violation then
    if sqlerrm <> 'PILOTAGE_OFFICIAL_BLOCKED' then raise; end if;
  end;
  projection := jsonb_set(projection,'{items,PLS-QA,ready}','true');
  perform pilotage_private.check_ready(w,'2026-12-06',official_task,projection,'review');
  begin
    perform pilotage_private.check_ready(w,'2026-12-06',official_task,projection,'completed');
    raise exception 'Clôture officielle sans preuve acceptée';
  exception when check_violation then
    if sqlerrm <> 'PILOTAGE_CLOSURE_UNVERIFIED' then raise; end if;
  end;
  projection := jsonb_set(projection,'{items,PLS-QA,canComplete}','true');
  perform pilotage_private.check_ready(w,'2026-12-06',official_task,projection,'completed');
  begin
    perform pilotage_private.check_ready(w,'2026-12-06','30000000-0000-4000-8000-000000000001','{}','completed');
    raise exception 'Clôture personnelle sans qualification acceptée';
  exception when check_violation then
    if sqlerrm <> 'PILOTAGE_CLOSURE_UNVERIFIED' then raise; end if;
  end;
end $$;
rollback;

do $$ begin
 if (select digest from baseline) <> (select md5(jsonb_agg(to_jsonb(p) order by id)::text) from public.profiles p)
  or (select value from public.qa_business_sentinel where id=1) <> 'synthetic-existing-data' then raise exception 'Données témoins modifiées'; end if;
end $$;
\echo 'SCÉNARIOS SÉQUENTIELS TERMINÉS (si aucune erreur). Concurrence et MFA réelles NON couvertes.'
