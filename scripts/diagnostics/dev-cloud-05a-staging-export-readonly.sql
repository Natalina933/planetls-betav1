-- DEV-CLOUD-05A : export complémentaire MANUEL, une ligne JSON, lecture seule.
-- Vérifier dans SQL Editor : planetls-staging / rhvyvpuqnsgrgacbwwqf.
-- INTERDIT : planetls-beta-v2 / dyqlixssykeecvtqmcxh.
-- Le nom "postgres" ne prouve pas le projet ; la référence de contexte peut être NULL.
-- Ce script ne lance aucune migration/RPC métier et ne modifie aucun objet.
-- Une seule instruction WITH ... SELECT : exporter la cellule diagnostic en JSON.
-- Aucun mot de passe/JWT/objet Storage lu ; pas de ligne métier sélectionnée.
-- Les expressions de politiques peuvent contenir des littéraux : export privé.
-- Non exécuté sur staging. Syntaxe/forme validées sur Supabase local en transaction READ ONLY.
-- Si un privilège manque, conserver l'erreur ; ne pas modifier les droits pour contourner.
WITH
expected(ordinal, version, filename, source_sha256) AS (
  VALUES
    (1, '20260219120000', '20260219120000_bootstrap_legacy_core_schema.sql', '84b4ac6eaa21065b7f54f189353b8153388f8d394dbbbc4a5f4a671ae69f0603'),
    (2, '20260220100000', '20260220100000_services_packages_contract_templates.sql', '8097d5d2db089b99e6daaead64cfb09b0665f157eff516325a4eb37f05db3133'),
    (3, '20260222120000', '20260222120000_missions_core.sql', '127165398179b4934a5de85e759f66cc0eada6538caf5fc76663a771a5361ee8'),
    (4, '20260223191000', '20260223191000_concierge_matching_onboarding.sql', '50e5601f96088b142aae4478137063fae9ea40bd15144bd0319658ab84d6b492'),
    (5, '20260223192000', '20260223192000_enable_rls_missions_and_matches.sql', '9432a664fb1907ed5db740bd2e6059136d0ea7d7102aeea990c01561460dc24c'),
    (6, '20260223193000', '20260223193000_contact_conversations_core.sql', '1ea73fb57903cef86d32244f6802d56730f0ad094ed7d135c2c15ff90a3cda4d'),
    (7, '20260223194000', '20260223194000_quotes_invoices_core.sql', '7b8a9672732f5f5a4af581f34eeb8f9adad4cbcce2de10ed5947566a3c625d01'),
    (8, '20260223195500', '20260223195500_add_missions_concierge_profile_id.sql', 'c77c0aa8a714a473b7b3f2d99a989ffa21cbe448cc2faf376c6457c825f34db3'),
    (9, '20260223200500', '20260223200500_add_missions_owner_profile_id.sql', '1655761ac3dc5bf4e6d0873d8126cfd0b5cb14f457feb6b95f52271aab9ce6c2'),
    (10, '20260227173000', '20260227173000_add_pricing_segments_and_property_rules.sql', 'e4575097ceaf6d621e09e771244186ba4841bd8672297a64ef0b0b591dad5689'),
    (11, '20260227190000', '20260227190000_add_pricing_strategy_scenarios.sql', '25ee3f16c464403ed0f0aa8cdf4975a44db6bdf83c48ed1f19aa4f2f0c53d145'),
    (12, '20260228183000', '20260228183000_create_stripe_events.sql', '57baf9e31c2c143e8e0b84310ab6204e66c6bbf2e90ef094d1a1385ba91071f7'),
    (13, '20260301103000', '20260301103000_provider_workspace_core.sql', 'd003cc7c73edb51ed2e820c188c9f0e4cf81c3332ddca02534865a14ff0d44fb'),
    (14, '20260307110000', '20260307110000_service_requests_core.sql', '37ce2af70c72f96024f6b43b9d9a807db3cb1579296e1e2730b6b41cf13dcf26'),
    (15, '20260307120000', '20260307120000_enable_rls_provider_workspace.sql', '7690ba09efe61e3dc38ec8427092b54b874bdf6e29af8b0312db34c16f680962'),
    (16, '20260307123000', '20260307123000_harden_functions_and_mission_policies.sql', 'c74f68e2a1fbbf7381813afd289b27b90b79a366f0e09b4771554084469252e4'),
    (17, '20260307153000', '20260307153000_normalize_mission_profile_ids.sql', '121565dcfe889e4b89c1720a0cfb521f6059672c918d10e5fb3c37b41c9c3a0b'),
    (18, '20260322103000', '20260322103000_owner_invitations_and_links.sql', '411a54f24de9862095bbb3311df7f6647e52b9aea4a4416ebe4df984b835632a'),
    (19, '20260322164000', '20260322164000_extend_services_pricing_fields.sql', '8b4a5090fd27356bdf02a3816c3ad5e51ad6380d6f9958044f78f2216de98143'),
    (20, '20260401183000', '20260401183000_add_workflow_statuses.sql', '4f6b25b216b147cbf7dcf256235e54eeac537db186ff7964e2337f1e86996644'),
    (21, '20260404113000', '20260404113000_harden_remaining_public_tables.sql', '3fc959a923ff2fb00c810d174b5e730e1d1a59c62da4855c5ffd1101cee5c850'),
    (22, '20260404123000', '20260404123000_resolve_remaining_security_advisors.sql', '566f05a72edf8ede44db4b8a4bbd1641beff13b74c98b1d75f04ff67b68c840b'),
    (23, '20260503120000', '20260503120000_create_onboarding_events.sql', '4bda05cb840d929adebfdeb3d98bff651c5cbfba402beb1084f9e30ca780d243'),
    (24, '20260503133000', '20260503133000_concierge_daily_checklist_and_zone_lock.sql', '1fb510b0bdaf674e0317b33db5ea0920a5f698b627d902dd9055a474dc2a9f5d'),
    (25, '20260504113000', '20260504113000_create_concierge_absences.sql', '0d7d8ba266016e0a1b76cd95be0461e92ea41f21fc8e70e85a723b69123ef4b4'),
    (26, '20260509000000', '20260509000000_optimized_routes.sql', '5c563baa0608c81644e3276a20f4f93bc47199432a1aeb5040ca6e6d5d65e01b'),
    (27, '20260510143000', '20260510143000_add_missions_metadata.sql', '43af5c5a220d4bcd93180a3e1b482374c1c1fd5c80915d74d91c5767274e2b30'),
    (28, '20260510144500', '20260510144500_add_missions_description.sql', '50732e8348f6f23a6e866ff58058ceaa5f9b4050e6df2c337c8f56e78f4a51dc'),
    (29, '20260510212500', '20260510212500_consolidate_missions_columns.sql', '4bf29e3e51ab127d551f61f0db1678fd7438c2a002835162fc8b507bbf2defc7'),
    (30, '20260514153000', '20260514153000_services_packages_accent.sql', 'ee0d58a0be08fb6b78d47e8619e9458361f8ceda5d654df43366e53da4212e3b'),
    (31, '20260517133000', '20260517133000_profiles_public_card_image.sql', 'fc7b19b3545911634794b825153dcc62ca1bd0463f76076b6f00c53b559caa54'),
    (32, '20260517140500', '20260517140500_categories_generated_hero_images.sql', '3053aafaf075c21b057386643e932259d07f872655f7a84ca6cf39fa8a643369'),
    (33, '20260517150000', '20260517150000_restore_category_original_images.sql', '52f3a19a160d04827fc9528db400fc264a6e85270d9dd366b20cb5eefcf16f6d'),
    (34, '20260517153000', '20260517153000_categories_private_original_images.sql', '9a021dd437a6b4073f6ac37d4cead3dd8bcdac72c427b64804dd28fe95b08ef6'),
    (35, '20260517154500', '20260517154500_categories_private_trade_images.sql', '9d23e0a30e8ee5be83c739ba5a1b4d7bc4b8210b0db3054573d2a4836c01603e'),
    (36, '20260605000100', '20260605000100_service_requests_area_fields.sql', 'ab28a0e1d85d9142880b69c02d4a415379f35bc4999a1f3333a449fd5d1e0d4f'),
    (37, '20260605000200', '20260605000200_service_requests_mission_id.sql', '38f24144e2aadfd0ae4c40cbdc53fe335d4ca1bd4f95a9b605224e3cc9239e6b'),
    (38, '20260605000300', '20260605000300_service_request_brief_statuses.sql', '237ad46f5679c0f4b62b9d92f7c57cc372d70399f475252dc53e4e652a5e98f3'),
    (39, '20260605000400', '20260605000400_service_request_recipient_info_date.sql', '6c3b2e9c9786970d29838737266600b7ea9c9b38ff6c1d32456300d0c9f2e3fe'),
    (40, '20260605000500', '20260605000500_mission_planning_statuses.sql', '0f0acb92426174eb03df0c8c22de68a0af4b1bc4d4cafe760aaad0e6fca38f6f'),
    (41, '20260605000600', '20260605000600_quotes_service_request_links.sql', '56467a8d63f329ac486d73f9e65c9135c4b77a9ca83b5025191a0727b4490ffb'),
    (42, '20260605000700', '20260605000700_workflow_events_core.sql', '87cad34decc9178293b2f959fc982943c0cbbce590388bdea88b1bebcc4c34ad'),
    (43, '20260606000100', '20260606000100_mission_validation_payment_statuses.sql', '0687dc220d1a2ede4de8048b7601a411059b70cd52e23a35f38b020f9d750c4a'),
    (44, '20260606000200', '20260606000200_rename_service_catalog_owner_categories.sql', '9ffef384ad67103cc0b040378822cb7b7423a023ec5f81b494a83ae15cd85aa9'),
    (45, '20260606000300', '20260606000300_services_catalog_shared_cleanup.sql', 'f29d55df00ed37b4a4e8e45f0369d8ea074c199b1da18d58670104c67277e610'),
    (46, '20260621000100', '20260621000100_housing_collaborations.sql', '085013ac74e366aab451010c5f0bd6adbbc47933fe1294e6087576517341e294'),
    (47, '20260718090000', '20260718090000_decoration_ai_reports.sql', 'e6bc673e3add9407e11672c792bac964112dc167c27445c7233ba00e7e963839'),
    (48, '20260718180000', '20260718180000_concierge_team_members.sql', '62ce0ce5c32ef75786872d6173a10bc44e81b909c8c8d51b37e18037b287b32b'),
    (49, '20260719100000', '20260719100000_maintenance_incidents.sql', '90a2ac331658346202390daaf25b5400ad85ae52fb611e85a3867bf8d1eac5e4'),
    (50, '20260719120000', '20260719120000_maintenance_incident_media.sql', 'be8c1013299d7cc68e8ea89c9a569b023b9ec5097b307583660c83b1ac310626'),
    (51, '20260719140000', '20260719140000_provider_profile_documents.sql', 'd132d5f50bb3d7a16d40a3bb337b92bfa428ac75c131a26b018bd1506de1695e'),
    (52, '20260729153000', '20260729153000_reservations_core.sql', '9c88ae203d999dcdc06bbb0d4d7a1714408ecd2f58664942e64d1de6570c70be'),
    (53, '20260729190000', '20260729190000_link_missions_to_reservations.sql', '02fde1bf7e17216d333bef07e74f4768cb7af410e4351032fb98892377e3d3ea'),
    (54, '20260729193000', '20260729193000_link_provider_interventions_to_reservations.sql', '0fa1f0a1d8a5a7b8b2164e9c338cd9c07068d0ac229c1c44370c945c7676bbe5'),
    (55, '20260729194500', '20260729194500_link_workflow_events_to_reservations.sql', 'b44d9ffae1959513d889c5ee2a8978ca17934fb8845d6f98bd390a91c31521af'),
    (56, '20260824110000', '20260824110000_admin_problems_lot1.sql', '3df977410a994788f4a3c9f9ca22715fc8e57bd73af4eb72f1e551f7b0bfbc3c'),
    (57, '20260829150000', '20260829150000_mission_checklist_items.sql', 'ba1ac09632a514ee3f1946b46263b73a04b18b91f8fd37df59b118ed7c3cf343'),
    (58, '20260829162000', '20260829162000_provider_intervention_reports.sql', '05b09013f3bf0431af8a682a5ddd4e999d7a91c55b137a27724a9cfeea39f6fc'),
    (59, '20260902113000', '20260902113000_private_housing_photos.sql', '291db45ae5fd00f24e589fa392bc0ba1ed07e43b94d729d53d8faf33fbf98e7c'),
    (60, '20260912193000', '20260912193000_checkout_inspections_disputes_core.sql', 'c1d104dd8a08d660a4bc410f484a4ac0b55468d79984845a16852e83e00b764d'),
    (61, '20260920120000', '20260920120000_collaboration_contract_drafts.sql', 'caaecdd9d10000442c2c031986c4cc6d0134751cb2bf768b6710ac43cdc84a72'),
    (62, '20260920130000', '20260920130000_contract_conditions_agreement.sql', '190df8b43b2f70cecb12c315937a3e92823dc0cd2564da2478d334d1fb526f44'),
    (63, '20260920140000', '20260920140000_service_request_quote_award.sql', '7e9fbae383218eb1157c0f42fff145f09c1897af496e57b9f81dcf39a907114a'),
    (64, '20260921120000', '20260921120000_allow_multi_housing_collaborations.sql', 'fae2eb168740042449c32c765753133b16b1ea275af76f5fcd74b6f00c7063b1'),
    (65, '20260921130000', '20260921130000_contract_internal_signatures.sql', 'e29f4dae89462bde4a7ef6364a5a8ef73d2e7193ef20c055d4caa9e365d44abd'),
    (66, '20260922120000', '20260922120000_add_profiles_service_mode.sql', 'd471d661334eb5e8ef0b71ef2a594cfb3507ea37757375992dcce6c2506b1ed9'),
    (67, '20261005120000', '20261005120000_service_request_stay_context.sql', 'c0272c9714479482d8db24189e5e491be8542efd005adbad34bf1b82d0209ea9'),
    (68, '20261005130000', '20261005130000_service_requests_stay_reservation_guard.sql', 'a4f8a4aa450feb8b6fdaac8f56c5197c59e74fae646932d0da7fc1f671b76655'),
    (69, '20261005143000', '20261005143000_profiles_geocoding_fields.sql', 'aa06d106b00153036e179fc6df4d8e77b9b4088ff6472140a530123befec3b81'),
    (70, '20261016100000', '20261016100000_profiles_authorization_guard.sql', '0e00abb363acbf4b4a0142a642292b35d38d07644342c3715ba20b0d616b6370'),
    (71, '20261026120000', '20261026120000_concierge_static_compatibility.sql', 'de9fd93394cf9246741ecb5ed4d8b29c020795dfe92234a36a12c0d7b095c4be'),
    (72, '20261112120000', '20261112120000_mission_provider_assignments.sql', '0f3db645750bc6e9a6092d4fdec239ebabecc0e673f7a0a1744b6f83be26de89'),
    (73, '20261112121000', '20261112121000_mission_provider_assignment_functions.sql', 'c5181cca17b0f0fa517ddddd799abf5ad0b18ec29fc4201b71dd4922f9e7668d'),
    (74, '20261117120000', '20261117120000_provider_solicitations.sql', '6cb9de73d3d0d3317b2beb226650a0065ab60f51ae06d141a1cc41e25db063f4'),
    (75, '20261117121000', '20261117121000_provider_solicitation_replay_lookup.sql', '506600fccfbbbb46639c4d0651af206f2d02293d446868fe69297c842d40b9de')
),
ledger_source AS (
  SELECT to_regclass('supabase_migrations.schema_migrations') AS relation,
    CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
      THEN query_to_xml(
        'SELECT version::text AS version, coalesce(to_jsonb(m)->>''name'','''') AS name
           FROM supabase_migrations.schema_migrations m ORDER BY version', true,false,'')
      ELSE '<table/>'::xml END AS document
),
actual AS (
  SELECT x.version,x.name FROM ledger_source l,
    XMLTABLE('/table/row' PASSING l.document
      COLUMNS version text PATH 'version', name text PATH 'name') x
),
scoped_relations AS (
  SELECT c.*,n.nspname AS schema_name
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','storage','auth','supabase_migrations')
    AND c.relkind IN ('r','p','v','m')
),
functions AS (
  SELECT p.*,n.nspname AS schema_name
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind IN ('f','p')
)
SELECT jsonb_build_object(
  'format','planetls-staging-reconciliation-v1',
  'context',jsonb_build_object(
    'captured_at',statement_timestamp(),
    'expected_project_ref','rhvyvpuqnsgrgacbwwqf',
    'project_must_be_verified_in_dashboard',true,
    'optional_project_setting',current_setting('supabase.project_ref',true),
    'database',current_database(),'sql_role',current_user,
    'postgres_version',current_setting('server_version'),
    'transaction_read_only',current_setting('transaction_read_only'),
    'query_contains_only_reads',true
  ),
  'migration_summary',jsonb_build_object(
    'ledger_exists',(SELECT relation IS NOT NULL FROM ledger_source),
    'local_count',(SELECT count(*) FROM expected),
    'visible_remote_count',CASE WHEN (SELECT relation FROM ledger_source) IS NOT NULL THEN (SELECT count(*) FROM actual) ELSE NULL END,
    'distinct_remote_versions',CASE WHEN (SELECT relation FROM ledger_source) IS NOT NULL THEN (SELECT count(DISTINCT version) FROM actual) ELSE NULL END,
    'max_remote_version',(SELECT max(version) FROM actual),
    'common_count',CASE WHEN (SELECT relation FROM ledger_source) IS NOT NULL THEN (SELECT count(*) FROM expected e JOIN actual a USING(version)) ELSE NULL END,
    'local_only_count',CASE WHEN (SELECT relation FROM ledger_source) IS NOT NULL THEN (SELECT count(*) FROM expected e WHERE NOT EXISTS(SELECT 1 FROM actual a WHERE a.version=e.version)) ELSE NULL END,
    'remote_only_count',CASE WHEN (SELECT relation FROM ledger_source) IS NOT NULL THEN (SELECT count(*) FROM actual a WHERE NOT EXISTS(SELECT 1 FROM expected e WHERE e.version=a.version)) ELSE NULL END,
    'ledger_owner',(SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid=(SELECT relation FROM ledger_source)),
    'ledger_rls',(SELECT c.relrowsecurity FROM pg_class c WHERE c.oid=(SELECT relation FROM ledger_source))
  ),
  'local_migrations',(
    SELECT jsonb_agg(jsonb_build_object(
      'ordinal',e.ordinal,'version',e.version,'filename',e.filename,'source_sha256',e.source_sha256,
      'remote_registered',CASE WHEN l.relation IS NULL THEN NULL ELSE EXISTS(SELECT 1 FROM actual a WHERE a.version=e.version) END,
      'classification',CASE WHEN l.relation IS NULL THEN 'Non vérifiable'
        WHEN EXISTS(SELECT 1 FROM actual a WHERE a.version=e.version) THEN 'Enregistrée mais potentiellement divergente'
        ELSE 'Absente du registre' END,
      'schema_conformity','À comparer aux colonnes, contraintes, politiques, triggers et fonctions ; jamais déduite du registre seul'
    ) ORDER BY e.ordinal) FROM expected e CROSS JOIN ledger_source l
  ),
  'remote_migrations',coalesce((SELECT jsonb_agg(jsonb_build_object('version',version,'name',name) ORDER BY version) FROM actual),'[]'::jsonb),
  'remote_only_migrations',coalesce((SELECT jsonb_agg(jsonb_build_object('version',a.version,'name',a.name) ORDER BY a.version)
    FROM actual a WHERE NOT EXISTS(SELECT 1 FROM expected e WHERE e.version=a.version)),'[]'::jsonb),
  'relations',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',schema_name,'name',relname,'kind',relkind,'owner',pg_get_userbyid(relowner),
    'rls_enabled',relrowsecurity,'rls_forced',relforcerowsecurity
  ) ORDER BY schema_name,relname) FROM scoped_relations),'[]'::jsonb),
  'columns',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'table',table_name,'column',column_name,'position',ordinal_position,
    'data_type',data_type,'udt_schema',udt_schema,'udt_name',udt_name,'nullable',is_nullable,
    'character_maximum_length',character_maximum_length,'numeric_precision',numeric_precision,'numeric_scale',numeric_scale
  ) ORDER BY table_name,ordinal_position) FROM information_schema.columns WHERE table_schema='public'),'[]'::jsonb),
  'constraints',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,'name',k.conname,'type',k.contype,
    'validated',k.convalidated,'deferrable',k.condeferrable,'deferred',k.condeferred,
    'definition',pg_get_constraintdef(k.oid,true)
  ) ORDER BY r.schema_name,r.relname,k.conname)
    FROM pg_constraint k JOIN scoped_relations r ON r.oid=k.conrelid
    WHERE r.schema_name IN ('public','storage')),'[]'::jsonb),
  'indexes',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',schemaname,'table',tablename,'name',indexname,'definition',indexdef
  ) ORDER BY schemaname,tablename,indexname) FROM pg_indexes WHERE schemaname IN ('public','storage')),'[]'::jsonb),
  'policies_by_table',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,'rls_enabled',r.relrowsecurity,
    'policies',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name',p.policyname,'permissive',p.permissive,'roles',p.roles,'command',p.cmd,
      'using',p.qual,'with_check',p.with_check) ORDER BY p.policyname)
      FROM pg_policies p WHERE p.schemaname=r.schema_name AND p.tablename=r.relname),'[]'::jsonb)
  ) ORDER BY r.schema_name,r.relname) FROM scoped_relations r
    WHERE r.schema_name IN ('public','storage') AND r.relkind IN ('r','p')),'[]'::jsonb),
  'table_grants',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,
    'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
    'privilege',a.privilege_type,'grantable',a.is_grantable)
    ORDER BY r.schema_name,r.relname,a.grantee,a.privilege_type)
    FROM scoped_relations r CROSS JOIN LATERAL aclexplode(coalesce(r.relacl,acldefault('r',r.relowner))) a
    WHERE r.schema_name IN ('public','storage')),'[]'::jsonb),
  'column_grants',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,'column',c.attname,
    'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
    'privilege',a.privilege_type,'grantable',a.is_grantable)
    ORDER BY r.schema_name,r.relname,c.attnum,a.grantee,a.privilege_type)
    FROM scoped_relations r JOIN pg_attribute c ON c.attrelid=r.oid AND c.attnum>0 AND NOT c.attisdropped
    CROSS JOIN LATERAL aclexplode(c.attacl) a
    WHERE r.schema_name IN ('public','storage')),'[]'::jsonb),
  'triggers',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,'name',t.tgname,'enabled',t.tgenabled,
    'function',t.tgfoid::regprocedure::text,'definition',pg_get_triggerdef(t.oid,true))
    ORDER BY r.schema_name,r.relname,t.tgname)
    FROM pg_trigger t JOIN scoped_relations r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal),'[]'::jsonb),
  'targeted_column_dependencies',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'schema',r.schema_name,'table',r.relname,'column',a.attname,
    'dependent_object',pg_describe_object(d.classid,d.objid,d.objsubid),'dependency_type',d.deptype)
    ORDER BY r.relname,a.attname,d.classid,d.objid)
    FROM scoped_relations r JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped
    JOIN pg_depend d ON d.refclassid='pg_class'::regclass AND d.refobjid=r.oid AND d.refobjsubid=a.attnum
    WHERE r.schema_name='public' AND ((r.relname='profiles' AND a.attname IN ('password','id','role','category','status'))
      OR (r.relname='missions' AND a.attname IN ('status','service_label'))
      OR (r.relname='services_contracts' AND a.attname='collaboration_id'))),'[]'::jsonb),
  'default_privileges',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'owner',pg_get_userbyid(d.defaclrole),'schema',n.nspname,'object_type',d.defaclobjtype,
    'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
    'privilege',a.privilege_type,'grantable',a.is_grantable)
    ORDER BY d.defaclrole,d.defaclnamespace,d.defaclobjtype,a.grantee,a.privilege_type)
    FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a),'[]'::jsonb),
  'functions',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'name',p.proname,'signature',p.oid::regprocedure::text,'owner',pg_get_userbyid(p.proowner),
    'argument_names',p.proargnames,'default_argument_count',p.pronargdefaults,
    'result',pg_get_function_result(p.oid),'security_definer',p.prosecdef,'volatility',p.provolatile,
    'safe_config',ARRAY(SELECT setting FROM unnest(p.proconfig) AS setting
       WHERE setting LIKE 'search_path=%' OR setting LIKE 'TimeZone=%' OR setting LIKE 'timezone=%'),
    'definition_md5',md5(pg_get_functiondef(p.oid)),
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'service_role_execute',has_function_privilege('service_role',p.oid,'EXECUTE'),
    'acl',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
      'privilege',a.privilege_type,'grantable',a.is_grantable) ORDER BY a.grantee,a.privilege_type)
      FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),'[]'::jsonb)
  ) ORDER BY p.proname,p.oid) FROM functions p),'[]'::jsonb),
  'roles',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'name',rolname,'superuser',rolsuper,'bypass_rls',rolbypassrls,'create_role',rolcreaterole,
    'inherit',rolinherit,'public_usage',has_schema_privilege(oid,'public','USAGE'),
    'public_create',has_schema_privilege(oid,'public','CREATE')) ORDER BY rolname)
    FROM pg_roles),'[]'::jsonb),
  'role_memberships',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'member',pg_get_userbyid(m.member),'role',pg_get_userbyid(m.roleid),'admin_option',m.admin_option)
    ORDER BY m.member,m.roleid) FROM pg_auth_members m),'[]'::jsonb),
  'storage_buckets_xml',CASE WHEN to_regclass('storage.buckets') IS NOT NULL THEN query_to_xml(
    'SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets ORDER BY id',true,false,'')::text ELSE NULL END,
  'limitations',jsonb_build_array(
    'Le registre et les catalogues sont limités par les privilèges du rôle SQL courant.',
    'Enregistrement dans le ledger ne signifie pas conformité du schéma ni des permissions.',
    'Une empreinte de définition ne prouve pas sa provenance ni son équivalence sémantique.',
    'Les refus entre utilisateurs et les parcours NextAuth/MFA nécessitent une recette ultérieure autorisée.'
  )
) AS diagnostic;
