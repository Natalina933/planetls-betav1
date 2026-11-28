# Lecture ciblée des seules métadonnées de sauvegarde staging. Aucun secret affiché.
$ErrorActionPreference = 'Stop'
$stagingRef = 'rhvyvpuqnsgrgacbwwqf'
$endpoint = "https://api.supabase.com/v1/projects/$stagingRef/database/backups"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PlanetLS05CCredential {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct Credential {
    public uint Flags, Type; public string TargetName, Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize; public IntPtr CredentialBlob;
    public uint Persist, AttributeCount; public IntPtr Attributes;
    public string TargetAlias, UserName;
  }
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool Read(string target, uint type, uint flags, out IntPtr credential);
  [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr credential);
}
'@
$token = $null
try {
  $dbPointer = [IntPtr]::Zero
  $dbCredentialPresent = [PlanetLS05CCredential]::Read("Supabase CLI:$stagingRef", 1, 0, [ref]$dbPointer)
  if ($dbCredentialPresent) { [PlanetLS05CCredential]::CredFree($dbPointer) }
  # Cibles exactes du namespace officiel Supabase CLI ; aucune énumération du coffre.
  foreach ($target in @('Supabase CLI:supabase', 'Supabase CLI:access-token')) {
    $ptr = [IntPtr]::Zero
    if ([PlanetLS05CCredential]::Read($target, 1, 0, [ref]$ptr)) {
      try {
        $cred = [Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [type][PlanetLS05CCredential+Credential])
        $bytes = New-Object byte[] $cred.CredentialBlobSize
        [Runtime.InteropServices.Marshal]::Copy($cred.CredentialBlob, $bytes, 0, $bytes.Length)
        $candidate = [Text.Encoding]::UTF8.GetString($bytes)
        if ($candidate -match '^sbp_(oauth_)?[a-f0-9]{40}$') { $token = $candidate }
        [Array]::Clear($bytes, 0, $bytes.Length)
        $candidate = $null
      } finally { [PlanetLS05CCredential]::CredFree($ptr) }
    }
    if ($token) { break }
  }
  if (-not $token) { Write-Output 'Session Management API indisponible dans les deux cibles CLI standard. Vérification Dashboard nécessaire.'; exit 2 }
  try {
    $response = Invoke-WebRequest -Uri $endpoint -Method Get -Headers @{Authorization="Bearer $token"} -MaximumRedirection 0 -TimeoutSec 25 -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    $summary = [ordered]@{
      projectRef = $stagingRef
      endpoint = 'GET /database/backups'
      httpStatus = [int]$response.StatusCode
      pitrEnabled = $data.pitr_enabled
      physicalBackupEnabled = $data.physical_backup_data.physical_backup_enabled
      backupCount = @($data.backups).Count
      backupStatuses = @($data.backups | ForEach-Object { $_.status } | Select-Object -Unique)
      planVerified = $false
      restorableS0Verified = $false
      stagingDatabaseCredentialStored = $dbCredentialPresent
    }
    $dir = Join-Path (Get-Location).Path 'test-results/dev-cloud-05c'
    [IO.Directory]::CreateDirectory($dir) | Out-Null
    [IO.File]::WriteAllText((Join-Path $dir 'backup-status.json'), ($summary | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding($false)))
    $summary | ConvertTo-Json -Depth 5
  } catch {
    # Ne jamais restituer les corps/réponses/headers susceptibles de contenir des secrets.
    $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'transport' }
    Write-Output "Lecture backups staging non aboutie ($status). Vérification Dashboard nécessaire."
    exit 3
  }
} finally { $token = $null; $cred = $null; $response = $null; $data = $null }
