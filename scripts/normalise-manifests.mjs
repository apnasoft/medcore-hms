// Normalises manifests to BOM-free JSON/YAML once, so pnpm can parse them.
import fs from "node:fs";

const pkgPath = "package.json";
const raw = fs.readFileSync(pkgPath, "utf8").replace(/^\uFEFF/, "");
const pkg = JSON.parse(raw);
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");

const yaml = [
  "onlyBuiltDependencies:",
  "  - '@prisma/client'",
  "  - '@prisma/engines'",
  "  - prisma",
  "  - esbuild",
  "  - sharp",
  "",
].join("\n");
fs.writeFileSync("pnpm-workspace.yaml", yaml, "utf8");
console.log("manifests normalised");
