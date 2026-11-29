param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ApprovedSha256,
  [switch]$ApplyApprovedMigration
)
$ErrorActionPreference = 'Stop'
$planetStage = 'préconditions locales'
try {
  if ($env:NODE_ENV -eq 'production' -or $env:VERCEL) { throw 'Exécution hébergée interdite.' }
  $planetMigrationPath = Join-Path (Get-Location) 'supabase/migrations/20261129120000_profiles_authenticated_self_read.sql'
  $planetActualHash = (Get-FileHash -LiteralPath $planetMigrationPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($planetActualHash -cne $ApprovedSha256) { throw 'Empreinte différente de la migration autorisée.' }
  $planetProofDir = Join-Path (Get-Location) '.next-dev-cloud/p2-08f'
  $planetQualification = Get-Content -LiteralPath (Join-Path $planetProofDir 'local-validation.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($planetQualification.sha256 -cne $ApprovedSha256 -or $planetQualification.scenarios.Count -ne 2 -or
      @($planetQualification.scenarios | Where-Object { -not $_.passed -or -not $_.cleaned }).Count) { throw 'Qualification locale absente ou différente.' }
  $planetPrior = Get-Content -LiteralPath (Join-Path $planetProofDir 'catalog.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $planetPriorCatalog = @($planetPrior)[0].inspection
  $planetStage = 'validation cible et catalogue staging'
  # The inspector validates the Management API project id AND name, then reads only.
  . ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path (Get-Location) 'scripts/p2-08f/inspect-staging.ps1'), [Text.Encoding]::UTF8)))
  if ($stagingRef -cne 'rhvyvpuqnsgrgacbwwqf' -or $project.name -cne 'planetls-staging') { throw 'Cible staging différente.' }
  $planetCurrent = Get-Content -LiteralPath (Join-Path $planetProofDir 'catalog.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $planetCurrentCatalog = @($planetCurrent)[0].inspection
  foreach ($planetField in @('rls','force_rls','owner','acl','columns','policies','triggers','constraints','auth_uid_definition','authenticated_select','anon_select')) {
    if (($planetPriorCatalog.$planetField | ConvertTo-Json -Depth 40 -Compress) -cne ($planetCurrentCatalog.$planetField | ConvertTo-Json -Depth 40 -Compress)) { throw 'Catalogue différent du modèle qualifié.' }
  }
  if (-not $planetCurrentCatalog.rls -or -not $planetCurrentCatalog.authenticated_select -or $planetCurrentCatalog.policies.Count -ne 0) { throw 'Préconditions RLS différentes.' }
  $planetPreflightSql = @'
SELECT jsonb_build_object(
 'registered', (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='20261129120000'),
 'columns', (SELECT jsonb_agg(column_name) FROM information_schema.columns WHERE table_schema='supabase_migrations' AND table_name='schema_migrations'),
 'profiles_hash', (SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY id),'[]'::jsonb)::text) FROM public.profiles p),
 'profile_count', (SELECT count(*) FROM public.profiles)
) AS preflight;
'@
  $planetPreflightResponse = Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$stagingRef/database/query/read-only" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{query=$planetPreflightSql} | ConvertTo-Json) -TimeoutSec 45
  $planetPreflight = @($planetPreflightResponse)[0].preflight
  if ($planetPreflight.registered -ne 0 -or @('version','name','statements' | Where-Object { $_ -notin $planetPreflight.columns }).Count) { throw 'Registre de migration inattendu.' }
  if ($planetPreflight.profiles_hash -notmatch '^[a-f0-9]{32}$') { throw 'Empreinte des profils invalide.' }
  [IO.File]::WriteAllText((Join-Path $planetProofDir 'catalog-before-apply.json'), ($planetCurrent | ConvertTo-Json -Depth 40), (New-Object Text.UTF8Encoding($false)))
  if (-not $ApplyApprovedMigration) { Write-Output 'Prévisualisation validée, aucune écriture distante.'; return }
  $planetStage = 'application transactionnelle de la seule migration autorisée'
  $planetSource = [IO.File]::ReadAllText($planetMigrationPath, [Text.Encoding]::UTF8)
  if ($planetSource.Contains('$p208f_source$')) { throw 'Délimiteur SQL inattendu.' }
  $planetTransaction = [regex]::Replace($planetSource, 'COMMIT;\s*$', '')
  $planetTransaction += @'
DO $p208f_register$
BEGIN
  IF (SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY id),'[]'::jsonb)::text) FROM public.profiles p) <> '__PROFILE_HASH__' THEN
    RAISE EXCEPTION 'Profiles changed since preflight; transaction aborted';
  END IF;
END;
$p208f_register$;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements)
VALUES ('20261129120000','profiles_authenticated_self_read',ARRAY[$p208f_source$__MIGRATION_SOURCE__$p208f_source$]);
COMMIT;
SELECT jsonb_build_object('version','20261129120000','registered',true,'profiles_unchanged',true) AS applied;
'@
  $planetTransaction = $planetTransaction.Replace('__PROFILE_HASH__', $planetPreflight.profiles_hash).Replace('__MIGRATION_SOURCE__', $planetSource)
  $planetApplied = Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$stagingRef/database/query" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{query=$planetTransaction} | ConvertTo-Json -Depth 5) -TimeoutSec 45
  [IO.File]::WriteAllText((Join-Path $planetProofDir 'applied.json'), (@{target=$stagingRef;version='20261129120000';sha256=$ApprovedSha256;profileCount=$planetPreflight.profile_count;result=$planetApplied;date=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding($false)))
  Write-Output 'Staging confirmé : seule politique propre profil appliquée et version enregistrée ; profils inchangés.'
} catch {
  # Never print raw API errors, request bodies, tokens or profile fingerprints.
  Write-Output "Application interrompue à l'étape : $planetStage. Aucun détail sensible affiché ; vérifier l'état distant avant toute reprise."
  exit 1
}
