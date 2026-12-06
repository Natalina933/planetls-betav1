// Isolated browser bundle of the actual client components; no application
// server, authentication bypass, real credentials or remote data source.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const sass = require("sass");
const { execFileSync } = require("node:child_process");
const root = process.cwd();
exports.buildAdminUx = (before = false, daily = false) => {
  const modules = [], ids = new Map(), css = [];
  function resolve(base) {
    for (const file of [base, base + ".tsx", base + ".ts", base + ".js", base + ".cjs", path.join(base, "index.ts"), path.join(base, "index.tsx"), path.join(base, "index.js")]) {
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
    }
    throw new Error("Unresolved isolated browser dependency");
  }
  function add(file) {
    if (ids.has(file)) return ids.get(file);
    const id = modules.length;
    ids.set(file, id); modules.push("");
    if (file.endsWith(".scss")) {
      const source = fs.readFileSync(file, "utf8").replace(/@use\s+["'](?:\.\.\/)+styles\/mixins["']\s+as\s+\*;/g, fs.readFileSync("src/styles/_mixins.scss", "utf8"));
      const prefix = `ux${id}_`;
      const compiled = sass.compileString(source).css.replace(/\.([a-zA-Z_][\w-]*)(?=[\s{:.,>\[#)])/g, (_, key) => "." + prefix + key);
      css.push(compiled);
      modules[id] = `module.exports={__esModule:true,default:new Proxy({},{get:(_,k)=>${JSON.stringify(prefix)}+k})};`;
      return id;
    }
    let code = before && file === path.join(root, "src/app/dashboard/admin/page.tsx")
      ? execFileSync("git", ["show", "aaed9b8c:src/app/dashboard/admin/page.tsx"], { encoding: "utf8", maxBuffer: 2_000_000 })
      : fs.readFileSync(file, "utf8");
    if (/\.[tj]sx?$/.test(file)) code = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true, allowJs: true } }).outputText;
    code = code.replace(/require\(["']([^"']+)["']\)/g, (_, name) => {
      if (name === "next/link") return `({__esModule:true,default:({children,...p})=>__r(${add(require.resolve("react"))}).createElement('a',p,children)})`;
      if (name === "next/navigation") return `({useRouter:()=>({push:url=>{document.body.dataset.navigation=url}})})`;
      if (name === "@/components/ui") {
        return `Object.assign({},${["Badge", "Button", "Card"].map(component => `__r(${add(resolve(path.join(root, `src/components/ui/${component}/${component}`)))})`).join(",")})`;
      }
      const target = name.startsWith("@/") ? resolve(path.join(root, "src", name.slice(2))) : name.startsWith(".") ? resolve(path.resolve(path.dirname(file), name)) : require.resolve(name, { paths: [path.dirname(file)] });
      return `__r(${add(target)})`;
    });
    modules[id] = code;
    return id;
  }
  const react = add(require.resolve("react"));
  const dom = add(require.resolve("react-dom/client"));
  const component = add(resolve(path.join(root, daily ? "src/app/dashboard/admin/(product-tech)/developpement/DailyPilot.tsx" : before ? "src/app/dashboard/admin/page.tsx" : "src/app/dashboard/admin/AdminWorkspace.tsx")));
  let props = {};
  if (!before) {
    const helper = require("./daily-pilot-render.cjs");
    props = helper.dailyPilotFixture();
  }
  const script = `(function(){var process={env:{NODE_ENV:'production'}};var modules=[${modules.map(code => `function(module,exports,__r){${code}\n}`).join(",")}],cache={};function __r(id){if(cache[id])return cache[id].exports;var m=cache[id]={exports:{}};modules[id](m,m.exports,__r);return m.exports;}__r(${dom}).createRoot(document.getElementById('root')).render(__r(${react}).createElement(__r(${component}).${daily ? "DailyPilot" : before ? "default" : "AdminWorkspace"},Object.assign(${JSON.stringify(props)},${daily ? "{onOpen:()=>{}}" : "{}"})));})();`;
  return { script, html: `<!doctype html><html lang="fr"><meta charset="utf-8"><base href="http://planetls.test/"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fs.readFileSync("src/styles/tokens/tokens.css", "utf8")}body{margin:0;background:#f8f6f1;font-family:Arial,sans-serif}*{box-sizing:border-box}${css.join("\n")}</style><body><div id="root"></div></body></html>` };
};
