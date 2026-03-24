import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const fixturesRoot = path.join(root, "fixtures");

const parseSchema = JSON.parse(fs.readFileSync(path.join(root, "schema", "parse-result.schema.json"), "utf8"));
const magazineSchema = JSON.parse(fs.readFileSync(path.join(root, "schema", "magazine.schema.json"), "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validateParseResult = ajv.compile(parseSchema);
const validateMagazine = ajv.compile(magazineSchema);

let failureCount = 0;

function listJsonRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const output: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "packages") {
        continue;
      }
      output.push(...listJsonRecursive(full));
      continue;
    }
    if (entry.name.endsWith(".json")) {
      output.push(full);
    }
  }

  return output.sort((a, b) => a.localeCompare(b));
}

function fail(file: string, message: string, details?: unknown): void {
  failureCount += 1;
  console.error(`FAIL ${path.relative(root, file)} :: ${message}`);
  if (details) {
    console.error(details);
  }
}

function validateSummaryAndSeverity(file: string, payload: any): void {
  const report = payload.validation;
  const errors = Array.isArray(report?.errors) ? report.errors : [];
  const warnings = Array.isArray(report?.warnings) ? report.warnings : [];

  if (report?.summary?.errorCount !== errors.length) {
    fail(file, `summary.errorCount=${report?.summary?.errorCount} != errors.length=${errors.length}`);
  }

  if (report?.summary?.warningCount !== warnings.length) {
    fail(file, `summary.warningCount=${report?.summary?.warningCount} != warnings.length=${warnings.length}`);
  }

  if (!errors.every((entry: any) => entry.severity === "error")) {
    fail(file, "validation.errors contiene severidad distinta de error");
  }

  if (!warnings.every((entry: any) => entry.severity === "warning")) {
    fail(file, "validation.warnings contiene severidad distinta de warning");
  }
}

function validateBusiness(file: string, payload: any, mustBeValid: boolean): void {
  const report = payload.validation;
  const errors = Array.isArray(report?.errors) ? report.errors : [];

  if (mustBeValid) {
    if (report?.isValid !== true) {
      fail(file, "fixture /valid debe tener validation.isValid=true");
    }
    if (report?.canRender !== true) {
      fail(file, "fixture /valid debe tener validation.canRender=true");
    }
    if (errors.length !== 0) {
      fail(file, "fixture /valid no debe incluir validation.errors");
    }
  } else {
    if (report?.isValid !== false) {
      fail(file, "fixture /invalid debe tener validation.isValid=false");
    }
    if (report?.canRender !== false) {
      fail(file, "fixture /invalid debe tener validation.canRender=false");
    }
    if (errors.length < 1) {
      fail(file, "fixture /invalid debe incluir al menos un error de negocio");
    }
  }
}

function validateJsonFixture(file: string, mustBeValid: boolean): void {
  const failuresBefore = failureCount;
  const payload = JSON.parse(fs.readFileSync(file, "utf8"));

  const parseOk = validateParseResult(payload);
  if (!parseOk) {
    fail(file, "No cumple parse-result.schema.json", validateParseResult.errors);
    return;
  }

  if (payload.magazine !== null) {
    const magazineOk = validateMagazine(payload.magazine);
    if (!magazineOk) {
      fail(file, "El nodo magazine no cumple magazine.schema.json", validateMagazine.errors);
    }
  }

  validateSummaryAndSeverity(file, payload);
  validateBusiness(file, payload, mustBeValid);

  if (failureCount === failuresBefore) {
    console.log(`PASS ${path.relative(root, file)}`);
  }
}

console.log("== Validate /fixtures/valid ==");
for (const file of listJsonRecursive(path.join(fixturesRoot, "valid"))) {
  validateJsonFixture(file, true);
}

console.log("\n== Validate /fixtures/invalid ==");
for (const file of listJsonRecursive(path.join(fixturesRoot, "invalid"))) {
  validateJsonFixture(file, false);
}

if (failureCount > 0) {
  process.exit(1);
}
