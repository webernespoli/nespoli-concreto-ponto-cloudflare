import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const root = new URL("./", import.meta.url);
const files = [
  ["/index.html", "index.html"],
  ["/empreitas.html", "empreitas.html"],
  ["/empreitas.css", "empreitas.css"],
  ["/empreitas.js", "empreitas.js"],
  ["/styles.css", "styles.css"],
  ["/logic.js", "logic.js"],
  ["/app.js", "app.js"],
  ["/users.js", "users.js"],
  ["/recovery.js", "recovery.js"],
  ["/logo-nespoli-concreto.png", "logo-nespoli-concreto.png"],
  ["/logo-nespoli-bi.svg", "logo-nespoli-bi.svg"]
];
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8"
};

const staticFiles = {};
for (const [route, file] of files) {
  const bytes = await readFile(new URL(file, root));
  staticFiles[route] = {
    contentType: contentTypes[extname(file)] || "application/octet-stream",
    body: bytes.toString("base64")
  };
}

const template = await readFile(new URL("worker.js", root), "utf8");
const marker = "/*__STATIC_FILES__*/ {}";
if (!template.includes(marker)) throw new Error("Marcador de arquivos estáticos não encontrado.");
const authCode = await readFile(new URL("auth-server.js", root), "utf8");
const empreitasCode = await readFile(new URL("empreitas-server.js", root), "utf8");
const output = template.replace("/*__EMPREITAS_CODE__*/", () => empreitasCode).replace("/*__AUTH_CODE__*/", () => authCode).replace(marker, () => JSON.stringify(staticFiles));
const projectRoot = resolve(new URL(root).pathname);
const target = resolve(projectRoot, "index.js");
const deployTarget = resolve(projectRoot, "dist/server/index.js");
await mkdir(resolve(projectRoot, "dist/server"), { recursive: true });
await Promise.all([writeFile(target, output), writeFile(deployTarget, output)]);
if (process.env.APP_PASSWORD) {
  await writeFile(
    resolve(projectRoot, ".cloudflare-runtime-secrets.json"),
    JSON.stringify({ APP_PASSWORD: process.env.APP_PASSWORD }),
    { mode: 0o600 }
  );
}
console.log(`Worker gerado com ${files.length} arquivos.`);

