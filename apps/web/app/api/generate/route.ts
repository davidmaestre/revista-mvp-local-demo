import { buildDownloadHtml, renderPreviewHtml } from "@repo/renderer";
import { getAnalysis } from "@/lib/analysis-store";

export const runtime = "nodejs";

function slugify(input: string): string {
  const normalized = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "revista";
}

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as { analysisId?: string };

  if (!body.analysisId) {
    return Response.json({ error: "analysisId es obligatorio." }, { status: 400 });
  }

  const analysis = getAnalysis(body.analysisId);
  if (!analysis) {
    return Response.json({ error: "Análisis no encontrado." }, { status: 404 });
  }

  if (!analysis.parseResult.validation.canRender || !analysis.parseResult.magazine) {
    return Response.json({ error: "La validación actual no permite renderizar." }, { status: 400 });
  }

  const renderInput = {
    parseResult: analysis.parseResult,
    assetMap: analysis.assetMap
  };

  const previewHtml = renderPreviewHtml(renderInput);
  const downloadHtml = buildDownloadHtml(renderInput);
  const filename = `${slugify(analysis.parseResult.magazine.title)}.html`;

  return Response.json({
    analysisId: analysis.id,
    previewHtml,
    downloadHtml,
    filename
  });
}
