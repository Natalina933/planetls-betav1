$ErrorActionPreference = 'Stop'
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path (Get-Location) 'scripts/p2-08f/inspect-staging.ps1'), [Text.Encoding]::UTF8)))
$planetSource = [IO.File]::ReadAllText((Join-Path (Get-Location) 'supabase/migrations/20261129120000_profiles_authenticated_self_read.sql'), [Text.Encoding]::UTF8)
if ($planetSource.Contains('$p208f_source$')) { throw 'Délimiteur SQL inattendu.' }
$planetVerifySql = @'
SELECT jsonb_build_object(
 'version_registered_exactly', EXISTS(SELECT FROM supabase_migrations.schema_migrations
   WHERE version='20261129120000' AND name='profiles_authenticated_self_read'
   AND statements=ARRAY[$p208f_source$__SOURCE__$p208f_source$]),
 'only_expected_policy', (SELECT count(*)=1 AND bool_and(policyname='p208f_profiles_select_own'
   AND roles=ARRAY['authenticated'::name] AND cmd='SELECT' AND qual='(id = auth.uid())')
   FROM pg_policies WHERE schemaname='public' AND tablename='profiles'),
 'rls_enabled', (SELECT relrowsecurity FROM pg_class WHERE oid='public.profiles'::regclass),
 'six_profiles_preserved', (SELECT count(*)=6 FROM public.profiles)
) AS verification;
'@
$planetVerifySql = $planetVerifySql.Replace('__SOURCE__', $planetSource)
$planetResponse = Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$stagingRef/database/query/read-only" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{query=$planetVerifySql} | ConvertTo-Json) -TimeoutSec 45
$planetVerification = @($planetResponse)[0].verification
[IO.File]::WriteAllText((Join-Path (Get-Location) '.next-dev-cloud/p2-08f/postflight.json'), ($planetVerification | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))
if (-not $planetVerification.version_registered_exactly -or -not $planetVerification.only_expected_policy -or
    -not $planetVerification.rls_enabled -or -not $planetVerification.six_profiles_preserved) { throw 'Vérification staging incomplète.' }
Write-Output 'Version exacte enregistrée, seule politique attendue présente, RLS actif, six profils conservés.'
