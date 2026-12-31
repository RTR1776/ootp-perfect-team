// Puts the solver's WebAssembly where the browser can fetch it (src/lib/highs-load.ts). Run by dev and build.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

mkdirSync("public", { recursive: true });
copyFileSync(createRequire(import.meta.url).resolve("highs/runtime"), "public/highs.wasm");
