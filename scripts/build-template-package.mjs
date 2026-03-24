import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const templateDir = path.join(root, "assets", "templates", "Plantilla_MagazineZip");
const sourceHtml = path.join(templateDir, "Guia_Uso_Plantilla.source.html");
const outputPdf = path.join(templateDir, "Guia_Uso_Plantilla.pdf");
const sourceDocx = path.join(root, "assets", "templates", "plantilla-cliente-revista-v1.docx");
const targetDocx = path.join(templateDir, "Plantilla_Revista_MagazineZip.docx");
const outputZip = path.join(root, "apps", "web", "public", "downloads", "Plantilla_MagazineZip.zip");

mkdirSync(templateDir, { recursive: true });
mkdirSync(path.join(templateDir, "imagenes"), { recursive: true });
mkdirSync(path.dirname(outputZip), { recursive: true });

if (existsSync(sourceDocx)) {
  copyFileSync(sourceDocx, targetDocx);
}

if (!existsSync(sourceHtml)) {
  console.error(`No existe la guía fuente HTML: ${sourceHtml}`);
  process.exit(1);
}

const htmlToPdf = spawnSync("node", ["scripts/html-to-pdf.mjs", sourceHtml, outputPdf], {
  cwd: root,
  stdio: "inherit"
});
if (htmlToPdf.status !== 0) {
  process.exit(htmlToPdf.status ?? 1);
}

const tempBuildRoot = path.join(root, ".tmp", "Plantilla_MagazineZip");
const tempPackageDir = path.join(tempBuildRoot, "Plantilla_MagazineZip");
rmSync(tempBuildRoot, { recursive: true, force: true });
mkdirSync(path.join(tempPackageDir, "imagenes"), { recursive: true });
copyFileSync(targetDocx, path.join(tempPackageDir, "Plantilla_Revista_MagazineZip.docx"));
copyFileSync(outputPdf, path.join(tempPackageDir, "Guia_Uso_Plantilla.pdf"));

rmSync(outputZip, { force: true });
const zipResult = spawnSync("/usr/bin/zip", ["-X", "-r", outputZip, "Plantilla_MagazineZip"], {
  cwd: tempBuildRoot,
  stdio: "inherit"
});
if (zipResult.status !== 0) {
  process.exit(zipResult.status ?? 1);
}

rmSync(tempBuildRoot, { recursive: true, force: true });
console.log(`Plantilla generada: ${outputZip}`);
