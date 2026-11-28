// Windows PowerShell 5.1 lit mal les .ps1 UTF-8 sans BOM via -File.
// Encodage explicite en mémoire : sources et accents restent en UTF-8 sans BOM.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
const [mode, ...args] = process.argv.slice(2);
let check = false;
let caPath = path.join(os.homedir(), 'PlanetLS-prive', 'prod-ca-2021 (1).crt');
try {
  if (!['status', 'backup', 'tls', 'cleanup'].includes(mode)) throw Error();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check' && mode === 'backup' && !check) check = true;
    else if (args[i] === '--ca' && ['backup', 'tls'].includes(mode) && args[i + 1]) caPath = args[++i];
    else throw Error();
  }
} catch {
  console.error('Usage : dev-cloud-05c.mjs backup [--check] [--ca "chemin"] | tls [--ca "chemin"] | cleanup | status');
  process.exit(2);
}
if (process.platform !== 'win32') throw Error('Lanceur PowerShell Windows uniquement.');
const root = fileURLToPath(new URL('../../', import.meta.url));
if (['tls', 'cleanup'].includes(mode)) {
  const argumentsList = mode === 'tls' ? ['verify', caPath, 'aws-1-eu-west-3.pooler.supabase.com'] : ['cleanup'];
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('dev-cloud-05c-tls.mjs', import.meta.url)), ...argumentsList], { cwd: root, stdio: 'inherit', windowsHide: true });
  process.exit(result.status ?? 1);
}
const name = mode === 'status' ? 'dev-cloud-05c-backup-status.ps1' : 'dev-cloud-05c-database-backup.ps1';
const source = fs.readFileSync(new URL(name, import.meta.url));
if (source.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) throw Error('BOM interdit.');
new TextDecoder('utf-8', { fatal: true }).decode(source);
const quote = (value) => `'${value.replaceAll("'", "''")}'`;
const parameters = mode === 'backup' ? `-CaCertificatePath ${quote(caPath)} ${check ? '-CheckOnly' : ''}` : '';
// Bootstrap court : évite la limite Windows de ligne de commande avec -EncodedCommand.
const command = `$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false); & ([scriptblock]::Create([IO.File]::ReadAllText(${quote(fileURLToPath(new URL(name, import.meta.url)))}, [Text.Encoding]::UTF8))) ${parameters}`;
const result = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
  cwd: root, stdio: 'inherit', windowsHide: true,
});
if (result.error) console.error('PowerShell indisponible.');
process.exitCode = result.status ?? 1;
