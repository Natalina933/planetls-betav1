// Render the real read-only component and shared UI without starting a server
// or contacting Auth/Supabase. No production authentication bypass is added.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sass = require("sass");
const root = path.join(process.cwd(), "src/app/dashboard/admin/(product-tech)/developpement");
const styles = new Map();
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const exports = {};
  const local = name => {
    if (name.endsWith(".scss")) {
      const target = path.resolve(path.dirname(file), name);
      const source = fs.readFileSync(target, "utf8").replace('@use "../../../styles/mixins" as *;', fs.readFileSync("src/styles/_mixins.scss", "utf8"));
      styles.set(target, sass.compileString(source).css);
      return { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) };
    }
    if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
    if (name === "@/components/ui") return Object.assign({}, ...["Card", "Button", "Badge"].map(component => load(path.join(process.cwd(), `src/components/ui/${component}/${component}.tsx`))));
    if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name.endsWith(".ts") ? name : name + ".ts"));
    return require(name);
  };
  new Function("require", "exports", code)(local, exports);
  cache.set(file, exports);
  return exports;
}
exports.dailyPilotFixture = () => {
  const { parseMasterPlan } = load(path.join(root, "masterPlan.ts"));
  const now = "2026-12-06T08:00:00Z";
  const plan = parseMasterPlan(fs.readFileSync("docs/master-plan-planetls.md", "utf8"), now, new Date(now));
  return { plan, commits: [], prompts: null, reference: { observedAt: now, branch: "test-synthetique", sha: "12345678", synchronization: null, environment: null } };
};
exports.renderDailyPilot = () => {
  const { DailyPilot } = load(path.join(root, "DailyPilot.tsx"));
  const html = renderToStaticMarkup(React.createElement(DailyPilot, { ...exports.dailyPilotFixture(), onOpen: () => {} }));
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fs.readFileSync("src/styles/tokens/tokens.css", "utf8")}body{margin:0;background:#f8f6f1;font-family:Arial,sans-serif}*{box-sizing:border-box}${[...styles.values()].join("\n")}</style><body>${html}</body></html>`;
};
