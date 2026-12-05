param(
  [switch]$Synthetic,
  [switch]$Execute,
  [string]$BackupFolder,
  [string]$ReviewFolder,
  [string]$WorkFolder
)
# À lancer uniquement dans PowerShell propriétaire indépendant pour les archives réelles.
# Aucun changement ACL, aucun nettoyage, aucune connexion distante.
$ErrorActionPreference = 'Stop'
$endpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine'
$image = 'sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86'
$name = 'planetls-s0-02c-' + [guid]::NewGuid().ToString('N')
$label = [guid]::NewGuid().ToString()
function Docker([string[]]$Arguments) {
  # Délai borné, environnement minimal identique au harnais 05B. Pas de shell imbriqué.
  $runner = @'
const {spawnSync}=require('node:child_process');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SystemRoot|WINDIR|TEMP|TMP|USERPROFILE|PROGRAMDATA|COMSPEC|PATHEXT)$/i.test(k)));
const r=spawnSync('docker',process.argv.slice(1),{env,encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024});
if(r.error||r.status!==0)process.exit(1);
process.stdout.write(r.stdout);
'@
  $result = & node -e $runner -- --host $endpoint @Arguments 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'Échec Docker/SQL : arrêt ; conserver la cible et examiner les journaux privés.' }
  return $result
}
function Hash([string]$File) { return (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() }
function PrivateTree([string]$Folder) {
  if (-not [IO.Path]::IsPathRooted($Folder) -or $Folder -match '[,\r\n]') { throw 'Chemin absolu de montage requis.' }
  $resolved = (Get-Item -LiteralPath $Folder).FullName
  $repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')).TrimEnd('\')
  if ($resolved -eq $repo -or $resolved.StartsWith($repo + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Archives et preuves obligatoirement hors dépôt.' }
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $items = @((Get-Item -LiteralPath $resolved)) + @(Get-ChildItem -LiteralPath $resolved -Force -Recurse)
  foreach ($item in $items) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Lien/reparse point refusé.' }
    $acl = Get-Acl -LiteralPath $item.FullName
    if ($item.FullName -eq $resolved -and -not $acl.AreAccessRulesProtected) { throw 'Racine privée non protégée.' }
    foreach ($rule in $acl.Access) {
      if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $sid) { throw 'Accès autre que propriétaire : arrêt sans correction ACL.' }
    }
  }
  return $resolved
}
function Owned {
  $c = @((Docker @('inspect',$name) | ConvertFrom-Json))[0]
  if ($c.Name -cne "/$name" -or $c.Image -cne $image -or $c.Config.Labels.'planetls.s0' -cne $label -or $c.HostConfig.NetworkMode -cne 'none' -or ($c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or -not $c.HostConfig.ReadonlyRootfs -or $c.Config.User -cne 'postgres' -or $c.HostConfig.Privileged) { throw 'Identité/isolation refusée.' }
  $expectedMounts = 0
  if (-not $Synthetic) { $expectedMounts = 3 }
  if (@($c.Mounts | Where-Object { $_.Type -eq 'bind' }).Count -ne $expectedMounts -or $c.HostConfig.CapDrop -notcontains 'ALL' -or $c.HostConfig.SecurityOpt -notcontains 'no-new-privileges') { throw 'Protections/montages non conformes.' }
  foreach ($mount in $c.Mounts) {
    if ($mount.Type -eq 'tmpfs' -and $mount.Destination -eq '/tmp') { continue }
    if ($mount.Type -ne 'bind' -or $mount.Destination -notin @('/backup','/review','/work')) { throw 'Montage inattendu.' }
    if ($mount.Destination -in @('/backup','/review') -and $mount.RW) { throw 'Archive/revue non RO.' }
  }
}
function Sql([string]$Query) {
  Owned
  return Docker @('exec',$name,'psql','-X','-qAt','-h','/tmp','-U','s0_restore_bootstrap','-d','postgres','-v','ON_ERROR_STOP=1','-c',$Query)
}
# Aucun chargement dotenv ni transmission de variables Cloud au conteneur.
$i = @((Docker @('image','inspect',$image) | ConvertFrom-Json))[0]
if ($i.Id -cne $image -or $i.Os -cne 'linux' -or ($i.Config.Volumes -and @($i.Config.Volumes.PSObject.Properties).Count -gt 0)) { throw 'Image locale non conforme ; téléchargement interdit.' }
$mounts = @()
if (-not $Synthetic) {
  $BackupFolder = PrivateTree $BackupFolder
  $ReviewFolder = PrivateTree $ReviewFolder
  $WorkFolder = PrivateTree $WorkFolder
  $folders = @($BackupFolder,$ReviewFolder,$WorkFolder)
  foreach ($a in $folders) { foreach ($b in $folders) { if ($a -ne $b -and $a.StartsWith($b.TrimEnd('\') + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Dossiers imbriqués refusés.' } } }
  if (@($folders | Select-Object -Unique).Count -ne 3 -or @(Get-ChildItem -LiteralPath $WorkFolder -Force).Count) { throw 'Trois dossiers distincts ; sortie vide requise.' }
  if (Test-Path -LiteralPath (Join-Path $BackupFolder 'pgpass.conf')) { throw 'Mot de passe temporaire encore présent.' }
  $manifest = Get-Content -LiteralPath (Join-Path $BackupFolder 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($manifest.projectRef -cne 'rhvyvpuqnsgrgacbwwqf' -or $manifest.databaseExportCompleted -ne $true -or (Hash (Join-Path $BackupFolder 'staging.dump')) -cne $manifest.sha256.ToLowerInvariant()) { throw 'Archive/manifeste refusé.' }
  $approval = Get-Content -LiteralPath (Join-Path $ReviewFolder 'approval.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($gate in @('rolesMappingReviewed','collisionsReviewed','membershipsReviewed','tocReviewed','extensionsReviewed','capacityReviewed','externalEffectsReviewed')) { if ($approval.$gate -ne $true) { throw "Revue privée manquante : $gate" } }
  foreach ($pair in @(@('dumpSha256',$BackupFolder,'staging.dump'),@('rolesSourceSha256',$BackupFolder,'roles-without-passwords.sql'),@('rolesReviewedSha256',$ReviewFolder,'roles-reviewed-isolated.sql'),@('tocSha256',$ReviewFolder,'toc-approved.list'),@('checksSha256',$ReviewFolder,'post-restore.sql'))) {
    if ($approval.($pair[0]) -cne (Hash (Join-Path $pair[1] $pair[2]))) { throw 'Empreinte de revue périmée.' }
  }
  $mounts = @('--mount',"type=bind,source=$BackupFolder,target=/backup,readonly",'--mount',"type=bind,source=$ReviewFolder,target=/review,readonly",'--mount',"type=bind,source=$WorkFolder,target=/work")
}
if (-not $Execute) { Write-Output 'Prévol PASS uniquement. Aucun conteneur créé, aucune restauration. -Execute est une action propriétaire distincte.'; return }
$start = 'PG_BIN=$(pg_config --bindir); "$PG_BIN/initdb" -D /tmp/pgdata -U s0_restore_bootstrap --auth-local=trust --auth-host=reject >/tmp/init.log 2>&1 && exec "$PG_BIN/postgres" -D /tmp/pgdata -c listen_addresses= -c unix_socket_directories=/tmp -c shared_preload_libraries=pg_stat_statements -c statement_timeout=120000 -c lock_timeout=5000'
Docker (@('run','-d','--pull=never','--name',$name,'--label',"planetls.s0=$label",'--network','none','--read-only','--user','postgres','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=2g','--cpus=2','--pids-limit=128','--tmpfs','/tmp:rw,nosuid,size=1536m,mode=1777') + $mounts + @('--entrypoint','/bin/sh',$image,'-c',$start)) | Out-Null
Write-Output "Cible conservée : $name (données temporaires : ne pas arrêter avant collecte des preuves)."
$ready = $false
for ($n=0; $n -lt 30; $n++) { try { $null = Sql 'SELECT 1'; $ready=$true; break } catch { Start-Sleep -Milliseconds 500 } }
if (-not $ready -or (Sql 'SHOW server_version;') -cne '17.6') { throw 'PostgreSQL 17.6 non prêt.' }
foreach ($extension in @(@('supabase_vault','0.3.1'),@('pg_stat_statements','1.11'),@('uuid-ossp','1.1'),@('pgcrypto','1.3'),@('plpgsql','1.0'))) {
  if ((Sql "SELECT count(*) FROM pg_available_extension_versions WHERE name='$($extension[0])' AND version='$($extension[1])';") -ne '1') { throw 'Extension/version indisponible.' }
}
Owned
if ($Synthetic) {
  $fixture = @'
CREATE ROLE s0_reader NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE TABLE public.s0_fixture(id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, tenant text NOT NULL CHECK(tenant <> ''));
INSERT INTO public.s0_fixture(tenant) VALUES ('a'),('b');
ALTER TABLE public.s0_fixture ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON public.s0_fixture TO s0_reader USING(tenant=current_setting('s0.tenant',true));
GRANT SELECT ON public.s0_fixture TO s0_reader;
'@
  $null = Sql $fixture
  Docker @('exec',$name,'/bin/sh','-c','pg_dump -h /tmp -U s0_restore_bootstrap -Fc -f /tmp/synthetic.dump postgres && createdb -h /tmp -U s0_restore_bootstrap s0_restored && pg_restore -h /tmp -U s0_restore_bootstrap -d s0_restored --exit-on-error --single-transaction /tmp/synthetic.dump') | Out-Null
  $check = "DO `$`$ BEGIN IF (SELECT count(*) FROM s0_fixture)<>2 OR has_table_privilege('s0_reader','s0_fixture','INSERT') THEN RAISE EXCEPTION 'data/ACL'; END IF; END `$`$; SET ROLE s0_reader; SET s0.tenant='a'; DO `$`$ BEGIN IF (SELECT count(*) FROM s0_fixture)<>1 THEN RAISE EXCEPTION 'RLS'; END IF; END `$`$; SET s0.tenant='absent'; DO `$`$ BEGIN IF EXISTS(SELECT FROM s0_fixture) THEN RAISE EXCEPTION 'tenant leak'; END IF; END `$`$;"
  Docker @('exec',$name,'psql','-X','-h','/tmp','-U','s0_restore_bootstrap','-d','s0_restored','-v','ON_ERROR_STOP=1','-c',$check) | Out-Null
  Write-Output 'PASS synthétique PG17.6 : dump custom, restauration, données, refus écriture ACL et isolation RLS. Aucune preuve S0 réelle.'
} else {
  # SQL revu : adapter explicitement les collisions bootstrap, jamais supprimer owners/ACL.
  Docker @('exec',$name,'/bin/sh','-c','psql -X -h /tmp -U s0_restore_bootstrap -d postgres -v ON_ERROR_STOP=1 --single-transaction -f /review/roles-reviewed-isolated.sql > /work/roles-restore.log 2>&1 && pg_restore -h /tmp -U s0_restore_bootstrap -d postgres --exit-on-error --single-transaction --use-list=/review/toc-approved.list /backup/staging.dump > /work/restore.log 2>&1 && psql -X -h /tmp -U s0_restore_bootstrap -d postgres -v ON_ERROR_STOP=1 -f /review/post-restore.sql > /work/post-restore.log 2>&1') | Out-Null
  Write-Output 'Import SQL terminé ; journaux privés à qualifier. S0 reste PARTIEL, aucun PASS Auth/Vault/Storage implicite.'
}
