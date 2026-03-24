import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

function usage() {
  console.error("Uso: node scripts/html-to-pdf.mjs <input.html> <output.pdf>");
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium"
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

const [, , inputArg, outputArg] = process.argv;
if (!inputArg || !outputArg) {
  usage();
  process.exit(1);
}

const inputPath = path.resolve(inputArg);
const outputPath = path.resolve(outputArg);

if (!existsSync(inputPath)) {
  console.error(`No existe el HTML de entrada: ${inputPath}`);
  process.exit(1);
}

const chromePath = findChrome();
if (!chromePath) {
  console.error("No se encontró Chrome/Chromium. Define CHROME_PATH o instala Google Chrome.");
  process.exit(1);
}

mkdirSync(path.dirname(outputPath), { recursive: true });
rmSync(outputPath, { force: true });
const tempUserDataDir = path.join("/tmp", `magazinezip-chrome-${Date.now()}`);

const args = [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-crash-reporter",
  "--disable-background-networking",
  "--disable-component-update",
  "--metrics-recording-only",
  "--disable-sync",
  `--user-data-dir=${tempUserDataDir}`,
  "--no-pdf-header-footer",
  "--virtual-time-budget=12000",
  `--print-to-pdf=${outputPath}`,
  pathToFileURL(inputPath).href
];

const result = spawnSync(chromePath, args, {
  stdio: "inherit",
  timeout: 45000
});
const hasOutput = existsSync(outputPath) && statSync(outputPath).size > 0;
const timedOut = result.error?.code === "ETIMEDOUT" || result.error?.message?.includes("ETIMEDOUT");

if (!hasOutput) {
  if (result.error) {
    console.error(`Falló la conversión HTML -> PDF: ${result.error.message}`);
  } else {
    console.error(`Falló la conversión HTML -> PDF (status=${result.status}, signal=${result.signal}).`);
  }
  process.exit(result.status ?? 1);
}

if (timedOut) {
  console.warn("Chrome tardó más de lo esperado, pero el PDF se generó correctamente. Continuando.");
}

if (!existsSync(outputPath)) {
  console.error("Chrome no generó el PDF esperado.");
  process.exit(1);
}

rmSync(tempUserDataDir, { recursive: true, force: true });

console.log(`PDF generado: ${outputPath}`);
