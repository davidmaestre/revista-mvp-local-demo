import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { validateZipPackage } from "./index";

async function zipFromEntries(entries: Array<{ path: string; content?: string }>): Promise<Buffer> {
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.path.endsWith("/")) {
      zip.folder(entry.path.replace(/\/$/, ""));
      continue;
    }
    zip.file(entry.path, entry.content ?? "x");
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("validateZipPackage", () => {
  it("detecta paquete válido con un docx y una carpeta", async () => {
    const zip = await zipFromEntries([
      { path: "contenido.docx", content: "fake" },
      { path: "imagenes/" },
      { path: "imagenes/portada.jpg", content: "img" }
    ]);

    const result = await validateZipPackage(zip, "demo.zip");
    expect(result.docxEntry).toBe("contenido.docx");
    expect(result.imagesFolderEntry).toBe("imagenes/");
    expect(result.issues).toHaveLength(0);
  });

  it("reporta ZIP_MISSING_DOCX", async () => {
    const zip = await zipFromEntries([{ path: "imagenes/a.jpg" }]);
    const result = await validateZipPackage(zip, "missing-docx.zip");
    expect(result.issues.some((issue) => issue.code === "ZIP_MISSING_DOCX")).toBe(true);
  });

  it("reporta ZIP_MULTIPLE_DOCX", async () => {
    const zip = await zipFromEntries([
      { path: "a.docx" },
      { path: "b.docx" },
      { path: "imagenes/a.jpg" }
    ]);
    const result = await validateZipPackage(zip, "multiple-docx.zip");
    expect(result.issues.some((issue) => issue.code === "ZIP_MULTIPLE_DOCX")).toBe(true);
  });

  it("reporta ZIP_MISSING_IMAGES_FOLDER", async () => {
    const zip = await zipFromEntries([{ path: "contenido.docx" }]);
    const result = await validateZipPackage(zip, "missing-folder.zip");
    expect(result.issues.some((issue) => issue.code === "ZIP_MISSING_IMAGES_FOLDER")).toBe(true);
  });

  it("reporta ZIP_MULTIPLE_FOLDERS", async () => {
    const zip = await zipFromEntries([
      { path: "contenido.docx" },
      { path: "imagenes/a.jpg" },
      { path: "extra/b.jpg" }
    ]);
    const result = await validateZipPackage(zip, "multiple-folders.zip");
    expect(result.issues.some((issue) => issue.code === "ZIP_MULTIPLE_FOLDERS")).toBe(true);
  });

  it("reporta ZIP_EMPTY_PACKAGE", async () => {
    const zip = await zipFromEntries([]);
    const result = await validateZipPackage(zip, "empty.zip");
    expect(result.issues.some((issue) => issue.code === "ZIP_EMPTY_PACKAGE")).toBe(true);
  });
});
