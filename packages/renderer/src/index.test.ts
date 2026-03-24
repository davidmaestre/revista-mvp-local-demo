import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildAssetMapFromZip, parseDocxPackage } from "@repo/docx-parser";
import { renderPreviewHtml } from "./index";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");

describe("renderer", () => {
  it("es determinista para el mismo ParseResult + assetMap", async () => {
    const zipBuffer = readFileSync(path.join(ROOT, "fixtures/valid/revista-basica-v1.zip"));
    const parseResult = await parseDocxPackage({
      zipBuffer,
      originalFilename: "revista-basica-v1.zip"
    });

    if (!parseResult.magazine) {
      throw new Error("fixture válida debería producir magazine");
    }

    const assetMap = await buildAssetMapFromZip(zipBuffer, parseResult.magazine);

    const first = renderPreviewHtml({ parseResult, assetMap });
    const second = renderPreviewHtml({ parseResult, assetMap });

    expect(first).toEqual(second);
    expect(first).toContain("<!doctype html>");
    expect(first).toContain(parseResult.magazine.title);
  });
});
