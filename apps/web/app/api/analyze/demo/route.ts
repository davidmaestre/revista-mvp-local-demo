import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildAssetMapFromZip, parseDocxPackage } from "@repo/docx-parser";
import { createAnalysis } from "@/lib/analysis-store";

export const runtime = "nodejs";

function resolveDemoZipPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "../../fixtures/valid/packages/revista-basica-v1.zip"),
    path.resolve(process.cwd(), "fixtures/valid/packages/revista-basica-v1.zip")
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error("No se encontró fixture demo en /fixtures/valid/packages/revista-basica-v1.zip");
}

export async function POST(): Promise<Response> {
  try {
    const zipPath = resolveDemoZipPath();
    const zipBuffer = readFileSync(zipPath);

    const parseResult = await parseDocxPackage({
      zipBuffer,
      originalFilename: "revista-basica-v1.zip"
    });

    const assetMap = parseResult.magazine ? await buildAssetMapFromZip(zipBuffer, parseResult.magazine) : {};
    const record = createAnalysis(parseResult, assetMap);

    const stats = parseResult.magazine
      ? {
          imageCount: parseResult.magazine.meta.imageCount,
          sectionCount: parseResult.magazine.meta.sectionCount,
          articleCount: parseResult.magazine.meta.articleCount,
          adCount: parseResult.magazine.meta.adCount
        }
      : {
          imageCount: 0,
          sectionCount: 0,
          articleCount: 0,
          adCount: 0
        };

    return Response.json({
      analysisId: record.id,
      parseResult,
      stats
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "No se pudo cargar la demo." },
      { status: 500 }
    );
  }
}
