import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseDocxPackage } from "./index";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");

function fixturePath(relativePath: string): string {
  return path.join(ROOT, relativePath);
}

describe("parseDocxPackage", () => {
  it("parsea fixture válida con canRender=true", async () => {
    const zipBuffer = readFileSync(fixturePath("fixtures/valid/revista-basica-v1.zip"));
    const result = await parseDocxPackage({
      zipBuffer,
      originalFilename: "revista-basica-v1.zip"
    });

    expect(result.validation.canRender).toBe(true);
    expect(result.validation.isValid).toBe(true);
    expect(result.magazine).not.toBeNull();

    if (!result.magazine) {
      throw new Error("magazine no debería ser null");
    }

    expect(result.magazine.sections.some((section) => section.type === "articles")).toBe(true);
    expect(result.magazine.sections.some((section) => section.type === "advertising")).toBe(true);
    expect(result.magazine.meta.articleCount).toBeGreaterThan(0);
  });

  it("devuelve magazine null si falta DOCX", async () => {
    const zipBuffer = readFileSync(fixturePath("fixtures/invalid/packages/missing-docx.zip"));
    const result = await parseDocxPackage({
      zipBuffer,
      originalFilename: "missing-docx.zip"
    });

    expect(result.magazine).toBeNull();
    expect(result.validation.canRender).toBe(false);
    expect(result.validation.errors.some((issue) => issue.code === "ZIP_MISSING_DOCX")).toBe(true);
  });
});
