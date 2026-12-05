// Offline inventory against the private read-only catalogue; never executes SQL.
import fs from "node:fs";
import crypto from "node:crypto";
import assert from "node:assert/strict";

const root = "test-results/cloud-schema-01";
const envelope = JSON.parse(fs.readFileSync(`${root}/catalogue.json`, "utf8"));
assert.equal(envelope.project, "rhvyvpuqnsgrgacbwwqf");
assert.equal(envelope.mode, "read-only");
const catalogue = (envelope.result.value ?? envelope.result)[0]?.inspection;
assert.ok(Array.isArray(catalogue?.ledger) && catalogue.ledger.length > 0, "Catalogue incomplet");
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const files = fs.readdirSync("supabase/migrations").filter(name => /^\d{14}_.*\.sql$/.test(name)).sort();
const remote = new Map(catalogue.ledger.map(row => [row.version, row]));
const local = new Map(files.map(name => [name.slice(0, 14), name]));
const declarations = [
  ["table", /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/gi, catalogue.relations.filter(row => row.schema === "public").map(row => row.name)],
  ["function", /create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)/gi, catalogue.functions.map(row => row.name)],
  ["index", /create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?(\w+)/gi, catalogue.indexes.map(row => row.indexname)],
  ["trigger", /create\s+(?:or\s+replace\s+)?trigger\s+(\w+)/gi, catalogue.triggers.map(row => row.name)],
  ["policy", /create\s+policy\s+(\w+)/gi, catalogue.policies.map(row => row.policyname)],
];
// Lexical equality only: comments/spacing outside quoted bodies and delimiters
// are ignored; literals, dollar bodies and identifier case remain significant.
function tokens(sql) {
  const found = sql.replace(/\r\n/g, "\n").match(/--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$|'(?:''|[^'])*'|"(?:""|[^"])*"|[A-Za-z_][A-Za-z_0-9$]*|\d+(?:\.\d+)?|[^\s]/g) ?? [];
  return found.filter(token => !token.startsWith("--") && !token.startsWith("/*") && token !== ";");
}
const missing = files.filter(name => !remote.has(name.slice(0, 14))).map(name => {
  const source = fs.readFileSync(`supabase/migrations/${name}`);
  const sql = source.toString("utf8");
  const objects = declarations.flatMap(([kind, pattern, names]) => [...sql.matchAll(pattern)].map(match => ({
    kind, name: match[1], presentByName: names.includes(match[1]),
  })));
  return { version: name.slice(0, 14), file: name, sha256: hash(source), objects };
});
const remoteOnly = [...remote.values()].filter(row => !local.has(row.version)).map(row => {
  assert.ok(Array.isArray(row.statements) && row.statements.length, "Contenu distant manquant");
  const sql = row.statements.join(";\n");
  const matches = files.filter(name => JSON.stringify(tokens(fs.readFileSync(`supabase/migrations/${name}`, "utf8"))) === JSON.stringify(tokens(sql)));
  return { version: row.version, name: row.name, statementCount: row.statements.length,
    statementsJsonSha256: hash(JSON.stringify(row.statements)), localLexicalMatches: matches };
});
const commonContent = files.filter(name => remote.has(name.slice(0, 14))).map(name => {
  const statements = remote.get(name.slice(0, 14)).statements;
  return { version: name.slice(0, 14), file: name,
    lexicalMatch: Array.isArray(statements) && statements.length > 0 ?
      JSON.stringify(tokens(fs.readFileSync(`supabase/migrations/${name}`, "utf8"))) === JSON.stringify(tokens(statements.join(";\n"))) : null };
});
const summary = {
  capturedAt: catalogue.captured_at, postgresVersion: catalogue.postgres_version,
  catalogueSha256: hash(fs.readFileSync(`${root}/catalogue.json`)),
  localCount: files.length, remoteCount: remote.size, commonCount: files.length - missing.length,
  missing, remoteOnly, commonContent,
  profileColumns: catalogue.columns.filter(row => row.table_name === "profiles").map(row => row.column_name),
  profileTriggers: catalogue.triggers.filter(row => row.table === "profiles").map(row => row.name),
  profilePolicies: catalogue.policies.filter(row => row.tablename === "profiles"),
  limitations: ["Existence par nom, pas conformité de définition, signature ou autorisation effective.",
    "Aucun diagnostic de données métier ou preuve d’auteur/date d’un changement manuel.",
    "Égalité lexicale du registre, pas preuve d’exécution ni conformité actuelle des objets."],
};
fs.writeFileSync(`${root}/comparison.json`, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ local: summary.localCount, remote: summary.remoteCount, common: summary.commonCount,
  commonContentDifferences: commonContent.filter(row => row.lexicalMatch !== true),
  missing: missing.map(row => ({ version: row.version, present: row.objects.filter(object => object.presentByName).map(object => `${object.kind}:${object.name}`),
    absent: row.objects.filter(object => !object.presentByName).map(object => `${object.kind}:${object.name}`) })), remoteOnly }, null, 2));
