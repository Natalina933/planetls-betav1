import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { budget, limits, preflight, sourceDigest } from './plan.mjs';
export function main(args = process.argv.slice(2)) {
  if (args.length === 2 && args[0] === '--preflight') {
    const result = preflight(JSON.parse(readFileSync(args[1], 'utf8')));
    return { mode: 'OFFLINE PREFLIGHT ONLY', ...result, executionEnabled: false };
  }
  if (args.length !== 1 || args[0] !== '--plan') throw new Error('Campagne désactivée : utiliser --plan ou --preflight <mesures.json>.');
  return { mode: 'PREPARED ONLY', executionEnabled: false, sqlSha256: sourceDigest(), budget, limits,
    targets: ['fresh', 'existing: copie désidentifiée autorisée, restauration prouvée'],
    status: 'NOT RUN', blockers: ['bootstrap Supabase 17.11/Auth revu', 'transport SQL/Auth et barrières à raccorder',
      'copie représentative et restauration', 'prévol récent et autorisation humaine'] };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { const result = main(); console.log(JSON.stringify(result, null, 2)); if (result.ready === false) process.exitCode = 1; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
