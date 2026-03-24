import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocxPackage } from "@repo/docx-parser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function listZips(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".zip"))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => path.join(dir, name));
}

function relative(file: string): string {
  return path.relative(root, file);
}

async function runCase(file: string, expectedCanRender: boolean): Promise<void> {
  const buffer = fs.readFileSync(file);

  const first = await parseDocxPackage({
    zipBuffer: buffer,
    originalFilename: path.basename(file)
  });

  const second = await parseDocxPackage({
    zipBuffer: buffer,
    originalFilename: path.basename(file)
  });

  const deterministic = JSON.stringify(first) === JSON.stringify(second);
  if (!deterministic) {
    throw new Error(`${relative(file)} no es determinista`);
  }

  if (first.validation.canRender !== expectedCanRender) {
    throw new Error(
      `${relative(file)} esperaba canRender=${String(expectedCanRender)} y recibió ${String(first.validation.canRender)}`
    );
  }

  if (expectedCanRender && first.validation.errors.length > 0) {
    throw new Error(`${relative(file)} debería ser renderizable sin errores`);
  }

  if (!expectedCanRender && first.validation.errors.length < 1) {
    throw new Error(`${relative(file)} debería incluir errores cuando canRender=false`);
  }

  console.log(`PASS ${relative(file)} :: canRender=${String(first.validation.canRender)} :: errors=${first.validation.errors.length}`);
}

async function main(): Promise<void> {
  const validZips = listZips(path.join(root, "fixtures", "valid", "packages"));
  const invalidZips = listZips(path.join(root, "fixtures", "invalid", "packages"));

  console.log("== Smoke valid packages ==");
  for (const file of validZips) {
    await runCase(file, true);
  }

  console.log("\n== Smoke invalid packages ==");
  for (const file of invalidZips) {
    await runCase(file, false);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
