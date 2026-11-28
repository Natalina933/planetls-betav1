param(
  [string]$DatabaseHost,
  [string]$DatabaseUser,
  [string]$CaCertificatePath = (Join-Path $env:USERPROFILE 'PlanetLS-prive/prod-ca-2021 (1).crt'),
  [switch]$CheckOnly
)
# Sauvegarde en lecture seule. Aucune restauration ni modification distante.
$ErrorActionPreference = 'Stop'
$stagingRef = 'rhvyvpuqnsgrgacbwwqf'
$dockerEndpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine'
$image = 'sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86'
function Assert-StagingConnection([string]$DbHost, [string]$DbUser) {
  $direct = $DbHost -ceq "db.$stagingRef.supabase.co" -and $DbUser -ceq 'postgres'
  $pooler = $DbHost -cmatch '^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$' -and $DbUser -ceq "postgres.$stagingRef"
  if (-not ($direct -or $pooler)) { throw 'Connexion refusée : utiliser uniquement Connect staging, connexion directe ou session pooler, port 5432.' }
}
if ($DatabaseHost -or $DatabaseUser) { Assert-StagingConnection $DatabaseHost $DatabaseUser }
$caRaw = & node scripts/diagnostics/dev-cloud-05c-tls.mjs inspect $CaCertificatePath
if ($LASTEXITCODE -ne 0) { throw 'CA non validée ou illisible : arrêt sans changement des permissions Windows. Relancer depuis votre terminal propriétaire.' }
$caMetadata = $caRaw | ConvertFrom-Json
$CaCertificatePath = [IO.Path]::GetFullPath($CaCertificatePath)
if ($CaCertificatePath.Contains(',') -or $CaCertificatePath.Contains("`n") -or $CaCertificatePath.Contains("`r")) { throw 'Chemin de montage CA non pris en charge.' }
$imageRaw = & docker --host $dockerEndpoint image inspect $image 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Image PostgreSQL 17.6 locale absente ou Docker indisponible. Aucun téléchargement automatique.' }
$imageInfo = @($imageRaw | ConvertFrom-Json)[0]
if ($imageInfo.Id -cne $image -or $imageInfo.Os -cne 'linux' -or ($imageInfo.Config.Volumes -and @($imageInfo.Config.Volumes.PSObject.Properties).Count -gt 0)) { throw 'Image Docker non conforme.' }
if ($CheckOnly) { Write-Output 'Prévol local réussi : CA valide, image épinglée présente ; aucun secret demandé, aucune connexion distante, aucun fichier privé créé.'; exit 0 }
if (-not $DatabaseHost) { $DatabaseHost = (Read-Host 'Dashboard staging > Connect : Host (pas la chaîne complète)').Trim() }
if (-not $DatabaseUser) { $DatabaseUser = (Read-Host 'User indiqué dans Connect').Trim() }
Assert-StagingConnection $DatabaseHost $DatabaseUser
& node scripts/diagnostics/dev-cloud-05c-tls.mjs verify $CaCertificatePath $DatabaseHost | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Vérification CA/DNS TLS refusée avant saisie du mot de passe. Ne pas dégrader verify-full.' }
Write-Output 'Chaîne TLS et nom DNS validés sans authentification. sslmode=verify-full reste imposé pour pg_dump.'
$privateRoot = Join-Path $env:USERPROFILE 'PlanetLS-prive'
if (-not (Test-Path -LiteralPath $privateRoot)) {
  New-Item -ItemType Directory -Path $privateRoot | Out-Null
  $newAcl = Get-Acl -LiteralPath $privateRoot
  $newAcl.SetAccessRuleProtection($true,$false)
  $ownerSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $newRule = New-Object Security.AccessControl.FileSystemAccessRule($ownerSid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
  $newAcl.SetAccessRule($newRule)
  Set-Acl -LiteralPath $privateRoot -AclObject $newAcl
}
$rootAcl = Get-Acl -LiteralPath $privateRoot
if (-not $rootAcl.AreAccessRulesProtected -or ((Get-Item -LiteralPath $privateRoot).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Racine privée non conforme.' }
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
foreach ($entry in $rootAcl.Access) {
  if ($entry.AccessControlType -eq 'Allow' -and $entry.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $sid) { throw 'La racine privée autorise un autre compte : revue manuelle nécessaire.' }
}
$folder = Join-Path $privateRoot ('database-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $folder | Out-Null
$utf8 = New-Object Text.UTF8Encoding($false)
$service = "[planetls_staging_backup]`nhost=$DatabaseHost`nport=5432`nuser=$DatabaseUser`ndbname=postgres`nsslmode=verify-full`nsslrootcert=/run/planetls-ca.crt`nconnect_timeout=15`n"
[IO.File]::WriteAllText((Join-Path $folder 'pg_service.conf'), $service, $utf8)
$pgpassPath = Join-Path $folder 'pgpass.conf'
$created = $false
$containerName = $null
try {
  $secure = Read-Host 'Mot de passe PostgreSQL STAGING (saisie masquée, jamais dans le chat)' -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrWhiteSpace($plain) -or $plain.Contains("`n") -or $plain.Contains("`r")) { throw 'Mot de passe absent ou format non pris en charge.' }
    $escaped = $plain.Replace('\','\\').Replace(':','\:')
    [IO.File]::WriteAllText($pgpassPath, "${DatabaseHost}:5432:postgres:${DatabaseUser}:$escaped`n", $utf8)
  } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $plain=$null; $escaped=$null; $secure=$null }
  $runId = [guid]::NewGuid().ToString()
  $containerName = "planetls-05c-backup-$runId"
  # Fichiers sensibles uniquement dans la racine privée ; aucun secret dans les arguments.
  # --network bridge est nécessaire à la lecture staging ; aucun port publié ni service DB lancé.
  $shell = 'umask 077; cp /backup/pgpass.conf /tmp/pgpass && chmod 600 /tmp/pgpass && export PGPASSFILE=/tmp/pgpass PGSERVICEFILE=/backup/pg_service.conf PGOPTIONS=''-c default_transaction_read_only=on -c statement_timeout=0'' && pg_dump --version > /backup/client-version.txt && pg_dump --dbname=service=planetls_staging_backup --format=custom --file=/backup/staging.dump 2>/backup/database.log && pg_dumpall --database=service=planetls_staging_backup --roles-only --no-role-passwords --file=/backup/roles-without-passwords.sql 2>/backup/roles.log && pg_restore --list /backup/staging.dump > /backup/toc.txt'
  & docker --host $dockerEndpoint create --pull=never --name $containerName --label "planetls.backup=$runId" --network bridge --read-only --user postgres --cap-drop=ALL --security-opt=no-new-privileges --memory=1g --cpus=2 --pids-limit=128 --tmpfs '/tmp:rw,nosuid,size=64m,mode=1777' --mount "type=bind,source=$folder,target=/backup" --mount "type=bind,source=$CaCertificatePath,target=/run/planetls-ca.crt,readonly" --entrypoint /bin/sh $image -c $shell | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Création du conteneur de sauvegarde impossible.' }
  $created = $true
  & docker --host $dockerEndpoint start --attach $containerName | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Export incomplet. Journaux privés à examiner ; ne pas dégrader TLS ni réinitialiser le mot de passe.' }
  $stateRaw = & docker --host $dockerEndpoint inspect $containerName
  if ($LASTEXITCODE -ne 0) { throw 'État final du conteneur indisponible.' }
  $state = @($stateRaw | ConvertFrom-Json)[0]
  if ($state.State.Running -or $state.State.ExitCode -ne 0 -or $state.State.OOMKilled) { throw 'Export Docker incomplet : ne pas déclarer S0.' }
  $summary = [ordered]@{ projectRef=$stagingRef; databaseExportCompleted=$true; restoreVerified=$false; storageFilesIncluded=$false; rolesPasswordsIncluded=$false; sha256=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $folder 'staging.dump')).Hash; createdAt=(Get-Date -Format o) }
  $summary['caFileSha256'] = $caMetadata.fileSha256
  [IO.File]::WriteAllText((Join-Path $folder 'manifest.json'), ($summary | ConvertTo-Json), $utf8)
  Write-Output "Export PostgreSQL privé terminé : $folder"
  Write-Output 'S0 NON VALIDÉ tant que la restauration isolée, les permissions et la complétude ne sont pas contrôlées.'
} finally {
  if (Test-Path -LiteralPath $pgpassPath) {
    try {
      $passInfo = Get-Item -LiteralPath $pgpassPath -Force
      if ($passInfo.PSIsContainer -or ($passInfo.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Fichier temporaire non conforme.' }
      Remove-Item -LiteralPath $pgpassPath -Force -ErrorAction Stop
      Write-Output 'Fichier temporaire pgpass.conf supprimé ; journaux conservés.'
    } catch { Write-Warning 'Nettoyage du pgpass temporaire non abouti : conserver les permissions privées et intervenir localement.' }
  }
  if ($created) {
    $inspectRaw = & docker --host $dockerEndpoint inspect $containerName 2>$null
    if ($LASTEXITCODE -eq 0) {
      $owned = @($inspectRaw | ConvertFrom-Json)[0]
      if ($owned.Image -ceq $image -and $owned.Config.Labels.'planetls.backup' -ceq $runId -and $owned.Name -ceq "/$containerName") {
        & docker --host $dockerEndpoint rm -f $containerName | Out-Null
      } else { Write-Warning 'Nettoyage refusé : conteneur non identifié.' }
    }
  }
}
