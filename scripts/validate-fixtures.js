#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const Ajv2020 = require("ajv/dist/2020");
const addFormats = require("ajv-formats");

const repoRoot = path.resolve(__dirname, "..");
const schemaPath = path.join(repoRoot, "schema", "parse-result.schema.json");
const fixturesRoot = path.join(repoRoot, "fixtures");

const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validate = ajv.compile(schema);

function listJsonFiles(dir) {
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => path.join(dir, name));
}

const validDir = path.join(fixturesRoot, "valid");
const invalidDir = path.join(fixturesRoot, "invalid");

const expectedValid = fs.existsSync(validDir) ? listJsonFiles(validDir) : [];
const expectedInvalid = fs.existsSync(invalidDir) ? listJsonFiles(invalidDir) : [];

let hasUnexpectedFailure = false;

function reportFailure(file, message, extra) {
  hasUnexpectedFailure = true;
  console.log(`FAIL ${path.relative(repoRoot, file)} :: ${message}`);
  if (extra) {
    console.log(extra);
  }
}

function validateSchema(file, payload) {
  const ok = validate(payload);
  if (!ok) {
    reportFailure(file, "No cumple JSON Schema", validate.errors);
  }
  return ok;
}

function checkSummaryConsistency(file, report) {
  let ok = true;
  const errors = Array.isArray(report.errors) ? report.errors : [];
  const warnings = Array.isArray(report.warnings) ? report.warnings : [];
  const expectedErrorCount = errors.length;
  const expectedWarningCount = warnings.length;
  const summary = report.summary || {};

  if (summary.errorCount !== expectedErrorCount) {
    ok = false;
    reportFailure(
      file,
      `validation.summary.errorCount=${summary.errorCount} no coincide con errors.length=${expectedErrorCount}`
    );
  }

  if (summary.warningCount !== expectedWarningCount) {
    ok = false;
    reportFailure(
      file,
      `validation.summary.warningCount=${summary.warningCount} no coincide con warnings.length=${expectedWarningCount}`
    );
  }

  if (!errors.every((issue) => issue.severity === "error")) {
    ok = false;
    reportFailure(file, "validation.errors contiene issues con severity distinto de 'error'");
  }

  if (!warnings.every((issue) => issue.severity === "warning")) {
    ok = false;
    reportFailure(file, "validation.warnings contiene issues con severity distinto de 'warning'");
  }

  return ok;
}

function checkBusinessReport(file, payload, shouldBeBusinessValid) {
  const report = payload.validation || {};
  const errors = Array.isArray(report.errors) ? report.errors : [];

  let ok = checkSummaryConsistency(file, report);

  if (shouldBeBusinessValid) {
    if (report.isValid !== true) {
      ok = false;
      reportFailure(file, "fixture en /valid debe tener validation.isValid=true");
    }
    if (report.canRender !== true) {
      ok = false;
      reportFailure(file, "fixture en /valid debe tener validation.canRender=true");
    }
    if (errors.length !== 0) {
      ok = false;
      reportFailure(file, "fixture en /valid no debe contener validation.errors");
    }
  } else {
    if (report.isValid !== false) {
      ok = false;
      reportFailure(file, "fixture en /invalid debe tener validation.isValid=false");
    }
    if (report.canRender !== false) {
      ok = false;
      reportFailure(file, "fixture en /invalid debe tener validation.canRender=false");
    }
    if (errors.length < 1) {
      ok = false;
      reportFailure(file, "fixture en /invalid debe contener al menos un error de negocio");
    }
  }

  return ok;
}

console.log("== Valid fixtures ==");
for (const file of expectedValid) {
  const payload = JSON.parse(fs.readFileSync(file, "utf8"));
  const schemaOk = validateSchema(file, payload);
  const businessOk = schemaOk ? checkBusinessReport(file, payload, true) : false;

  if (schemaOk && businessOk) {
    console.log(`PASS ${path.relative(repoRoot, file)}`);
  }
}

console.log("\n== Invalid business fixtures ==");
for (const file of expectedInvalid) {
  const payload = JSON.parse(fs.readFileSync(file, "utf8"));
  const schemaOk = validateSchema(file, payload);
  const businessOk = schemaOk ? checkBusinessReport(file, payload, false) : false;

  if (schemaOk && businessOk) {
    console.log(`PASS ${path.relative(repoRoot, file)} (inválido a nivel negocio, válido por schema)`);
  }
}

if (hasUnexpectedFailure) {
  process.exit(1);
}
