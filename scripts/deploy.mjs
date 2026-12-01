/**
 * One-command production deploy. Requires `vercel login` first (or VERCEL_TOKEN).
 * Links the project, ensures AUTH_SECRET exists, deploys to production and
 * prints the URL.
 *
 *   node scripts/deploy.mjs
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const cli = "node_modules/vercel/dist/vc.js";
const run = (args, input) =>
  spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    input,
    env: process.env,
  });

const who = run(["whoami"]);
if (who.status !== 0) {
  console.error("[deploy] not logged in — run:  npx vercel login");
  process.exit(1);
}
console.log(`[deploy] ${who.stdout.trim().split("\n").pop()}`);

console.log("[deploy] linking project…");
const link = run(["link", "--yes", "--project", "medcore-hms"]);
process.stdout.write(link.stdout ?? "");

const envs = run(["env", "ls", "production"]);
const envText = `${envs.stdout ?? ""}${envs.stderr ?? ""}`;
if (!envText.includes("AUTH_SECRET")) {
  const secret = randomBytes(32).toString("hex");
  console.log("[deploy] adding AUTH_SECRET to production");
  const added = run(["env", "add", "AUTH_SECRET", "production"], `${secret}\n`);
  if (added.status !== 0) {
    console.error(added.stderr ?? "");
    console.error("[deploy] could not set AUTH_SECRET — add it in the Vercel dashboard.");
  }
}

console.log("[deploy] deploying to production (this runs the remote build)…");
const deploy = spawnSync(process.execPath, [cli, "--prod", "--yes"], {
  encoding: "utf8",
  env: process.env,
  stdio: ["ignore", "pipe", "pipe"],
});
process.stdout.write(deploy.stdout ?? "");
process.stderr.write(deploy.stderr ?? "");

const url = `${deploy.stdout ?? ""}${deploy.stderr ?? ""}`.match(/https:\/\/[a-z0-9.-]+\.vercel\.app/g);
if (url?.length) console.log(`\n[deploy] production URL: ${url[url.length - 1]}`);
process.exit(deploy.status ?? 0);
