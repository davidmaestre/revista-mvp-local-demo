import type { AdBlock, Article, ParseResult, RichText } from "@repo/magazine-schema";

export type RenderInput = {
  parseResult: ParseResult;
  assetMap: Record<string, string>;
};

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderRichText(value: RichText | null | undefined): string {
  if (!value) {
    return "";
  }

  if (!value.spans.length) {
    return escapeHtml(value.rawText);
  }

  return value.spans
    .map((span) => {
      if (span.type === "text") {
        return escapeHtml(span.text);
      }
      return `<a href="${escapeHtml(span.href)}" target="_blank" rel="noreferrer noopener">${escapeHtml(span.text)}</a>`;
    })
    .join(" ");
}

function renderImage(assetMap: Record<string, string>, imageId: string, alt = ""): string {
  const src = assetMap[imageId];
  if (!src) {
    return `<div class="image-missing">Imagen no disponible (${escapeHtml(imageId)})</div>`;
  }
  return `<img src="${src}" alt="${escapeHtml(alt)}" loading="lazy" />`;
}

function renderArticle(article: Article, assetMap: Record<string, string>): string {
  const blocks = article.blocks
    .map((block) => {
      switch (block.type) {
        case "paragraph":
          return `<p>${renderRichText(block.content)}</p>`;
        case "heading":
          return `<h${block.level}>${renderRichText(block.content)}</h${block.level}>`;
        case "quote":
          return `<blockquote><p>${renderRichText(block.content)}</p>${
            block.attribution ? `<footer>${renderRichText(block.attribution)}</footer>` : ""
          }</blockquote>`;
        case "image":
          return `<figure>${renderImage(assetMap, block.imageId, block.caption?.rawText ?? "")}${
            block.caption ? `<figcaption>${renderRichText(block.caption)}</figcaption>` : ""
          }</figure>`;
        default:
          return "";
      }
    })
    .join("\n");

  return `<article class="article">
    <header>
      <h3>${renderRichText(article.title)}</h3>
      ${article.subtitle ? `<p class="subtitle">${renderRichText(article.subtitle)}</p>` : ""}
      ${article.author ? `<p class="author">${renderRichText(article.author)}</p>` : ""}
    </header>
    ${article.heroImageId ? `<div class="hero-image">${renderImage(assetMap, article.heroImageId, article.title.rawText)}</div>` : ""}
    <div class="article-body">${blocks}</div>
  </article>`;
}

function renderAdBlock(ad: AdBlock, assetMap: Record<string, string>): string {
  const columns = ad.layout === "ad-single" ? 1 : ad.layout === "ad-double" ? 2 : 3;
  return `<section class="ad-block ad-${ad.layout}">
    ${ad.title ? `<h4>${renderRichText(ad.title)}</h4>` : ""}
    <div class="ad-grid columns-${columns}">
      ${ad.items
        .map(
          (item) => `<a class="ad-item" href="${escapeHtml(item.href)}" target="_blank" rel="noreferrer noopener">
          ${renderImage(assetMap, item.imageId, item.label ?? "Publicidad")}
          ${item.label ? `<span>${escapeHtml(item.label)}</span>` : ""}
        </a>`
        )
        .join("\n")}
    </div>
  </section>`;
}

function renderMagazineBody(input: RenderInput): string {
  if (!input.parseResult.magazine) {
    return `<section class="empty"><h2>No se puede renderizar</h2><p>El ParseResult no contiene magazine renderizable.</p></section>`;
  }

  const { magazine } = input.parseResult;

  const cover = magazine.cover
    ? `<section class="cover">
      <div class="cover-bg">${magazine.cover.backgroundImageId ? renderImage(input.assetMap, magazine.cover.backgroundImageId, "Portada") : ""}</div>
      <div class="cover-content">
        ${magazine.cover.logoImageId ? `<div class="cover-logo">${renderImage(input.assetMap, magazine.cover.logoImageId, "Logo")}</div>` : ""}
        <h1>${renderRichText(magazine.cover.title ?? null)}</h1>
        ${magazine.cover.subtitle ? `<p>${renderRichText(magazine.cover.subtitle)}</p>` : ""}
      </div>
    </section>`
    : "";

  const sectionsHtml = magazine.sections
    .map((section) => {
      if (section.type === "articles") {
        return `<section class="mag-section articles">
          <header><h2>${escapeHtml(section.title)}</h2></header>
          <div class="articles-list">${section.items.map((article) => renderArticle(article, input.assetMap)).join("\n")}</div>
        </section>`;
      }

      return `<section class="mag-section advertising">
        <header><h2>${escapeHtml(section.title)}</h2></header>
        <div class="ads-list">${section.items.map((ad) => renderAdBlock(ad, input.assetMap)).join("\n")}</div>
      </section>`;
    })
    .join("\n");

  return `${cover}${sectionsHtml}`;
}

function baseStyles(): string {
  return `
:root {
  color-scheme: light;
  --bg: #f4f0e8;
  --ink: #212121;
  --muted: #5c5c5c;
  --card: #ffffff;
  --accent: #14532d;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: "Source Serif 4", "Georgia", serif;
  color: var(--ink);
  background: radial-gradient(circle at 20% 20%, #fff8e8, var(--bg));
}
main { max-width: 980px; margin: 0 auto; padding: 24px; }
.cover {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 16px;
  background: var(--card);
  border-radius: 14px;
  overflow: hidden;
  margin-bottom: 28px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.08);
}
.cover img { width: 100%; height: 100%; object-fit: cover; }
.cover-content { padding: 28px; display: grid; gap: 10px; align-content: center; }
.cover-content h1 { margin: 0; font-size: clamp(1.4rem, 3vw, 2.2rem); }
.cover-content p { margin: 0; color: var(--muted); }
.cover-logo img { width: 120px; height: auto; object-fit: contain; }
.mag-section { margin: 26px 0; }
.mag-section > header h2 { margin: 0 0 10px; font-size: 1.4rem; border-bottom: 2px solid #ddd; padding-bottom: 8px; }
.article {
  background: var(--card);
  border-radius: 12px;
  padding: 18px;
  margin-bottom: 16px;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.06);
}
.article header h3 { margin: 0; font-size: 1.3rem; }
.article .subtitle { margin: 8px 0 0; color: var(--muted); }
.article .author { margin: 6px 0 0; color: var(--accent); font-weight: 600; }
.article .hero-image { margin: 14px 0; }
.article .hero-image img,
.article figure img { width: 100%; border-radius: 8px; object-fit: cover; }
.article-body p { line-height: 1.6; }
.article-body blockquote {
  margin: 12px 0;
  border-left: 4px solid #d5ccb8;
  padding: 8px 14px;
  background: #faf7f1;
}
.article-body figcaption { font-size: 0.9rem; color: var(--muted); margin-top: 6px; }
.ad-grid { display: grid; gap: 12px; }
.ad-grid.columns-1 { grid-template-columns: 1fr; }
.ad-grid.columns-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ad-grid.columns-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ad-item {
  background: var(--card);
  padding: 10px;
  border-radius: 10px;
  text-decoration: none;
  color: inherit;
  box-shadow: 0 5px 12px rgba(0, 0, 0, 0.06);
}
.ad-item img { width: 100%; border-radius: 8px; object-fit: cover; }
.image-missing {
  border: 1px dashed #b91c1c;
  color: #991b1b;
  padding: 8px;
  font-size: 0.9rem;
}
@page {
  size: A4;
  margin: 14mm 12mm 16mm;
}
@media print {
  html, body {
    background: #fff !important;
  }
  main {
    max-width: none;
    padding: 0;
  }
  .cover,
  .article,
  .ad-item,
  .mag-section > header h2 {
    box-shadow: none;
  }
  .cover,
  .article,
  .ad-block,
  .ad-item,
  figure,
  blockquote {
    break-inside: avoid-page;
    page-break-inside: avoid;
  }
  .cover {
    break-after: page;
    page-break-after: always;
    margin-bottom: 0;
  }
  .mag-section {
    break-before: page;
    page-break-before: always;
    margin: 0;
    padding-top: 4mm;
  }
  .mag-section:first-of-type {
    break-before: auto;
    page-break-before: auto;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
}
@media (max-width: 860px) {
  main { padding: 12px; }
  .cover { grid-template-columns: 1fr; }
  .ad-grid.columns-2,
  .ad-grid.columns-3 { grid-template-columns: 1fr; }
}
`;
}

function buildHtmlDocument(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>${baseStyles()}</style>
</head>
<body>
  <main>
    ${bodyHtml}
  </main>
</body>
</html>`;
}

export function renderPreviewHtml(input: RenderInput): string {
  if (!input.parseResult.validation.canRender || !input.parseResult.magazine) {
    return buildHtmlDocument(
      "Preview no disponible",
      `<section class="empty"><h2>Preview no disponible</h2><p>La validación indica canRender=false.</p></section>`
    );
  }

  return buildHtmlDocument(input.parseResult.magazine.title, renderMagazineBody(input));
}

export function buildDownloadHtml(input: RenderInput): string {
  return renderPreviewHtml(input);
}
