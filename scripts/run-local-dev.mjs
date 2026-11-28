import { runDev } from "./run-dev.mjs";

try { runDev("local"); }
catch (error) { console.error(error.message); process.exitCode = 1; }
