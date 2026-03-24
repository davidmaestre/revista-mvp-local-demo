import { buildAssetMapFromZip, parseDocxPackage } from "@repo/docx-parser";
import { createAnalysis } from "@/lib/analysis-store";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return Response.json({ error: "Debes adjuntar un archivo ZIP." }, { status: 400 });
  }

  if (!file.name.toLowerCase().endsWith(".zip")) {
    return Response.json({ error: "Solo se permiten archivos .zip." }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const zipBuffer = Buffer.from(arrayBuffer);

  const parseResult = await parseDocxPackage({
    zipBuffer,
    originalFilename: file.name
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
}
