import JSZip from "jszip";
import { validateZipPackage } from "@repo/input-validator";
import type {
  AdBlock,
  AdItem,
  Article,
  ArticleBlock,
  AssetRegistry,
  CoverBlock,
  HyperlinkRef,
  ImageAsset,
  ImageBlock,
  Magazine,
  ParseResult,
  RichText,
  RichTextSpan,
  Section,
  ValidationCode,
  ValidationIssue,
  ValidationReport
} from "@repo/magazine-schema";
import {
  basename,
  compactText,
  createStableIdFactory,
  isSupportedImageFilename,
  isValidHref,
  mimeFromFilename,
  normalizeZipPath,
  slugify,
  toDataUri
} from "@repo/shared";

const SCHEMA_VERSION = "1.0" as const;
const PARSER_VERSION = "0.2.0";

type ParseDocxPackageInput = {
  zipBuffer: Buffer;
  originalFilename?: string;
};

type ParseContext = "article-title" | "article-body" | "caption" | "ad";

type Marker = {
  name: string;
  attrs: Record<string, string>;
};

type DraftArticle = {
  id: string;
  type: "article";
  title?: RichText;
  subtitle?: RichText | null;
  author?: RichText | null;
  summary?: RichText | null;
  heroImageId?: string | null;
  blocks: ArticleBlock[];
  imageRefs: string[];
  hyperlinkRefs: HyperlinkRef[];
  meta: {
    order: number;
    estimatedReadingMinutes?: number | null;
  };
};

type OpenImageBlock = {
  srcFilename?: string;
  caption?: RichText | null;
};

const ZIP_BLOCKING_CODES = new Set<ValidationCode>([
  "ZIP_EMPTY_PACKAGE",
  "ZIP_MISSING_DOCX",
  "ZIP_MULTIPLE_DOCX",
  "ZIP_MISSING_IMAGES_FOLDER",
  "ZIP_MULTIPLE_FOLDERS"
]);

function decodeXmlEntities(input: string): string {
  return input
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&#xA;", "\n");
}

function issue(
  code: ValidationCode,
  severity: ValidationIssue["severity"],
  message: string,
  path?: string,
  entityId?: string | null,
  details?: Record<string, unknown>
): ValidationIssue {
  return {
    code,
    severity,
    message,
    path: path ?? null,
    entityId: entityId ?? null,
    details: details ?? null
  };
}

function splitValidation(issues: ValidationIssue[], canRender: boolean): ValidationReport {
  const errors = issues.filter((entry) => entry.severity === "error");
  const warnings = issues.filter((entry) => entry.severity === "warning");

  return {
    isValid: errors.length === 0,
    canRender,
    summary: {
      errorCount: errors.length,
      warningCount: warnings.length
    },
    errors,
    warnings
  };
}

function parseMarkerAttributes(segment: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_][A-Za-z0-9_-]*)="([^"]*)"/g;
  let match = regex.exec(segment);
  while (match) {
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined) {
      attrs[key] = value;
    }
    match = regex.exec(segment);
  }
  return attrs;
}

function parseOpenMarker(line: string): Marker | null {
  const match = line.match(/^\[([A-Z_]+)(\s[^\]]*)?\]$/);
  if (!match) {
    return null;
  }
  const name = match[1];
  if (!name) {
    return null;
  }
  return {
    name,
    attrs: parseMarkerAttributes(match[2] ?? "")
  };
}

function parseInlineField(line: string, markerNames: string[]): { marker: string; value: string; attrs: Record<string, string> } | null {
  for (const marker of markerNames) {
    const regex = new RegExp(`^\\[${marker}([^\\]]*)\\]\\s*([\\s\\S]*?)\\s*\\[${marker}\\/\\]$`);
    const match = line.match(regex);
    if (match) {
      return {
        marker,
        attrs: parseMarkerAttributes(match[1] ?? ""),
        value: compactText(decodeXmlEntities(match[2] ?? ""))
      };
    }
  }
  return null;
}

function parseWrappedBlock(line: string, marker: string): string | null {
  const regex = new RegExp(`^\\[${marker}\\]\\s*([\\s\\S]*?)\\s*\\[${marker}\\/\\]$`);
  const match = line.match(regex);
  if (!match) {
    return null;
  }
  return decodeXmlEntities(match[1] ?? "");
}

function extractParagraphLines(documentXml: string): string[] {
  const paragraphRegex = /<w:p\b[\s\S]*?<\/w:p>/g;
  const textRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;

  const paragraphs = documentXml.match(paragraphRegex) ?? [];
  return paragraphs.map((paragraph) => {
    const parts: string[] = [];
    let textMatch = textRegex.exec(paragraph);
    while (textMatch) {
      parts.push(decodeXmlEntities(textMatch[1] ?? ""));
      textMatch = textRegex.exec(paragraph);
    }
    return parts.join("").replace(/\u00A0/g, " ");
  });
}

function pushSpan(spans: RichTextSpan[], span: RichTextSpan): void {
  const last = spans[spans.length - 1];
  if (span.type === "text" && last && last.type === "text") {
    last.text += span.text;
    return;
  }
  spans.push(span);
}

function buildRichTextFromPlain(input: string): RichText {
  const text = compactText(decodeXmlEntities(input));
  return {
    rawText: text,
    spans: text ? [{ type: "text", text }] : []
  };
}

function parseRichText(
  input: string,
  context: ParseContext,
  path: string,
  issues: ValidationIssue[],
  hyperlinkRefs: HyperlinkRef[]
): RichText {
  const text = decodeXmlEntities(input);
  const tokenRegex = /\[LINK[^\]]*\]|\[LINK\/\]/g;
  const spans: RichTextSpan[] = [];
  let cursor = 0;
  let tokenMatch = tokenRegex.exec(text);

  while (tokenMatch) {
    const token = tokenMatch[0];
    const start = tokenMatch.index;

    if (start > cursor) {
      pushSpan(spans, { type: "text", text: text.slice(cursor, start) });
    }

    if (token === "[LINK/]") {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "[LINK/] encontrado sin marcador de apertura.", path));
      cursor = start + token.length;
      tokenMatch = tokenRegex.exec(text);
      continue;
    }

    const attrs = parseMarkerAttributes(token.slice("[LINK".length, -1));
    const href = attrs.href;

    if (!href) {
      issues.push(issue("DOCX_FIELD_MISSING_VALUE", "warning", "LINK sin atributo href.", path));
      cursor = start + token.length;
      tokenMatch = tokenRegex.exec(text);
      continue;
    }

    if (attrs.text) {
      if (!isValidHref(href)) {
        issues.push(issue("ARTICLE_HYPERLINK_INVALID", "warning", "Hiperenlace inline inválido.", path, null, { href }));
        pushSpan(spans, { type: "text", text: attrs.text });
      } else {
        pushSpan(spans, { type: "link", text: attrs.text, href });
        hyperlinkRefs.push({ href, context });
      }
      cursor = start + token.length;
      tokenMatch = tokenRegex.exec(text);
      continue;
    }

    const closeIndex = text.indexOf("[LINK/]", start + token.length);
    if (closeIndex < 0) {
      issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "LINK sin cierre [LINK/].", path));
      cursor = start + token.length;
      tokenMatch = tokenRegex.exec(text);
      continue;
    }

    const linkText = text.slice(start + token.length, closeIndex);
    if (!isValidHref(href)) {
      issues.push(issue("ARTICLE_HYPERLINK_INVALID", "warning", "Hiperenlace inline inválido.", path, null, { href }));
      pushSpan(spans, { type: "text", text: linkText });
    } else {
      pushSpan(spans, { type: "link", text: compactText(linkText), href });
      hyperlinkRefs.push({ href, context });
    }

    cursor = closeIndex + "[LINK/]".length;
    tokenRegex.lastIndex = cursor;
    tokenMatch = tokenRegex.exec(text);
  }

  if (cursor < text.length) {
    pushSpan(spans, { type: "text", text: text.slice(cursor) });
  }

  const normalizedSpans = spans
    .map((span) => ({ ...span, text: span.type === "text" ? span.text : span.text }))
    .filter((span) => span.text.length > 0)
    .map((span) => {
      if (span.type === "text") {
        return { type: "text", text: compactText(span.text) } as RichTextSpan;
      }
      return { type: "link", text: compactText(span.text), href: span.href } as RichTextSpan;
    })
    .filter((span) => span.text.length > 0);

  const rawText = compactText(normalizedSpans.map((span) => span.text).join(" "));

  if (normalizedSpans.length === 0 && rawText.length > 0) {
    return {
      rawText,
      spans: [{ type: "text", text: rawText }]
    };
  }

  return {
    rawText,
    spans: normalizedSpans
  };
}

function expectedAdCardinality(layout: AdBlock["layout"]): number {
  switch (layout) {
    case "ad-single":
      return 1;
    case "ad-double":
      return 2;
    case "ad-triple":
      return 3;
  }
}

function estimateReadingMinutes(article: DraftArticle): number | null {
  const text = article.blocks
    .map((block) => {
      if (block.type === "image") {
        return "";
      }
      return block.type === "quote" ? block.content.rawText : block.content.rawText;
    })
    .join(" ");
  const words = compactText(text).split(" ").filter(Boolean).length;
  if (words === 0) {
    return null;
  }
  return Math.max(1, Math.ceil(words / 220));
}

function buildAssetRegistry(
  zip: JSZip,
  imagesFolderEntry: string | null,
  issues: ValidationIssue[]
): { assets: AssetRegistry; filenameToAssetId: Map<string, string> } {
  const imageFactory = createStableIdFactory("img");
  const assets: Record<string, ImageAsset> = {};
  const filenameToAssetId = new Map<string, string>();

  if (!imagesFolderEntry) {
    return {
      assets: { images: assets },
      filenameToAssetId
    };
  }

  const normalizedFolder = normalizeZipPath(imagesFolderEntry);
  const files = Object.values(zip.files)
    .filter((entry) => !entry.dir)
    .map((entry) => normalizeZipPath(entry.name))
    .filter((path) => path.startsWith(normalizedFolder))
    .sort((a, b) => a.localeCompare(b));

  for (const relativePath of files) {
    const fileName = basename(relativePath);
    const lookupKey = fileName.toLowerCase();

    if (!isSupportedImageFilename(fileName)) {
      issues.push(
        issue(
          "ASSET_IMAGE_UNSUPPORTED_FORMAT",
          "error",
          `Formato de imagen no soportado para ${fileName}.`,
          "magazine.assets.images",
          fileName,
          { relativePath }
        )
      );
      continue;
    }

    if (filenameToAssetId.has(lookupKey)) {
      issues.push(
        issue(
          "ASSET_IMAGE_DUPLICATE_NAME",
          "warning",
          `Nombre de imagen duplicado: ${fileName}. Se conserva la primera ocurrencia.`,
          "magazine.assets.images",
          fileName,
          { relativePath }
        )
      );
      continue;
    }

    const imageId = imageFactory(fileName.replace(/\.[^.]+$/, ""));
    filenameToAssetId.set(lookupKey, imageId);
    assets[imageId] = {
      id: imageId,
      originalFilename: fileName,
      relativePath,
      mimeType: mimeFromFilename(fileName),
      width: null,
      height: null,
      roleHints: ["unknown"],
      source: "zip_folder"
    };
  }

  return {
    assets: { images: assets },
    filenameToAssetId
  };
}

function resolveImageRef(
  filename: string,
  filenameToAssetId: Map<string, string>,
  issues: ValidationIssue[],
  path: string,
  fallbackCode: ValidationCode = "ASSET_IMAGE_NOT_FOUND"
): string | null {
  const key = filename.trim().toLowerCase();
  const assetId = filenameToAssetId.get(key);
  if (!assetId) {
    issues.push(
      issue(
        fallbackCode,
        "error",
        `No se encuentra la imagen referenciada: ${filename}.`,
        path,
        filename,
        { filename }
      )
    );
    return null;
  }
  return assetId;
}

function setRoleHint(assets: AssetRegistry, imageId: string | null, role: ImageAsset["roleHints"][number]): void {
  if (!imageId) {
    return;
  }
  const asset = assets.images[imageId];
  if (!asset) {
    return;
  }
  if (!asset.roleHints.includes(role)) {
    asset.roleHints = [...asset.roleHints.filter((entry) => entry !== "unknown"), role];
  }
}

function finalizeArticle(
  draft: DraftArticle,
  issues: ValidationIssue[],
  assets: AssetRegistry,
  articleIndex: number
): Article {
  if (!draft.title || draft.title.rawText.length === 0) {
    issues.push(
      issue(
        "ARTICLE_MISSING_TITLE",
        "error",
        "El artículo no tiene título.",
        `magazine.sections[${articleIndex}].items[${draft.meta.order - 1}].title`,
        draft.id
      )
    );
    draft.title = buildRichTextFromPlain("Artículo sin título");
  }

  if (draft.blocks.length === 0) {
    issues.push(
      issue(
        "ARTICLE_EMPTY_BODY",
        "error",
        "El artículo no contiene bloques de contenido.",
        `magazine.sections[${articleIndex}].items[${draft.meta.order - 1}].blocks`,
        draft.id
      )
    );
  }

  if (draft.blocks[0] && draft.blocks[0].type === "image") {
    issues.push(
      issue(
        "ARTICLE_INVALID_BLOCK_SEQUENCE",
        "warning",
        "El primer bloque del artículo es una imagen; se recomienda iniciar con texto o heading.",
        `magazine.sections[${articleIndex}].items[${draft.meta.order - 1}].blocks[0]`,
        draft.id
      )
    );
  }

  for (const imageId of draft.imageRefs) {
    if (!assets.images[imageId]) {
      issues.push(
        issue(
          "ARTICLE_IMAGE_REF_INVALID",
          "error",
          "El artículo referencia una imagen inexistente en AssetRegistry.",
          `magazine.sections[${articleIndex}].items[${draft.meta.order - 1}].imageRefs`,
          imageId
        )
      );
    }
  }

  draft.meta.estimatedReadingMinutes = estimateReadingMinutes(draft);

  return {
    id: draft.id,
    type: "article",
    title: draft.title,
    subtitle: draft.subtitle ?? null,
    author: draft.author ?? null,
    summary: draft.summary ?? null,
    heroImageId: draft.heroImageId ?? null,
    blocks: draft.blocks,
    imageRefs: draft.imageRefs,
    hyperlinkRefs: draft.hyperlinkRefs,
    meta: draft.meta
  };
}

export async function buildAssetMapFromZip(
  zipBuffer: Buffer,
  magazine: Magazine
): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const map: Record<string, string> = {};

  for (const [assetId, image] of Object.entries(magazine.assets.images)) {
    const file = zip.file(normalizeZipPath(image.relativePath));
    if (!file) {
      continue;
    }
    const mimeType = image.mimeType ?? mimeFromFilename(image.originalFilename) ?? "application/octet-stream";
    const buffer = await file.async("nodebuffer");
    map[assetId] = toDataUri(buffer, mimeType);
  }

  return map;
}

export async function parseDocxPackage(input: ParseDocxPackageInput): Promise<ParseResult> {
  const validationResult = await validateZipPackage(input.zipBuffer, input.originalFilename);
  const issues: ValidationIssue[] = [...validationResult.issues];

  const hasBlockingZipError = issues.some((entry) => entry.severity === "error" && ZIP_BLOCKING_CODES.has(entry.code));
  if (hasBlockingZipError) {
    return {
      schemaVersion: SCHEMA_VERSION,
      parserVersion: PARSER_VERSION,
      source: validationResult.source,
      magazine: null,
      validation: splitValidation(issues, false)
    };
  }

  const zip = await JSZip.loadAsync(input.zipBuffer);
  const { assets, filenameToAssetId } = buildAssetRegistry(zip, validationResult.imagesFolderEntry, issues);

  const docxFile = validationResult.docxEntry ? zip.file(normalizeZipPath(validationResult.docxEntry)) : null;
  if (!docxFile) {
    issues.push(issue("ZIP_MISSING_DOCX", "error", "No se pudo abrir el archivo DOCX principal.", "source.docxEntry"));
    return {
      schemaVersion: SCHEMA_VERSION,
      parserVersion: PARSER_VERSION,
      source: validationResult.source,
      magazine: null,
      validation: splitValidation(issues, false)
    };
  }

  const docxBuffer = await docxFile.async("nodebuffer");
  const docxZip = await JSZip.loadAsync(docxBuffer);
  const documentXmlFile = docxZip.file("word/document.xml");
  if (!documentXmlFile) {
    issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "El DOCX no contiene word/document.xml.", "source.docxEntry"));
    return {
      schemaVersion: SCHEMA_VERSION,
      parserVersion: PARSER_VERSION,
      source: validationResult.source,
      magazine: null,
      validation: splitValidation(issues, false)
    };
  }

  const documentXml = await documentXmlFile.async("string");
  const lines = extractParagraphLines(documentXml);

  const sectionIdFactory = createStableIdFactory("sec");
  const articleIdFactory = createStableIdFactory("art");
  const blockIdFactory = createStableIdFactory("blk");
  const adIdFactory = createStableIdFactory("ad");
  const adItemIdFactory = createStableIdFactory("ad_item");

  let inMagazine = false;
  let inCover = false;
  let currentSection: Section | null = null;
  let currentArticle: DraftArticle | null = null;
  let currentAdBlock: AdBlock | null = null;
  let currentAdItem: AdItem | null = null;
  let openParagraphBuffer: string[] | null = null;
  let openQuoteBuffer: string[] | null = null;
  let openQuoteAttribution: RichText | null = null;
  let openImageBlock: OpenImageBlock | null = null;
  let lastImageBlock: ImageBlock | null = null;

  const sections: Section[] = [];
  let articleOrder = 0;

  let magazineTitle: RichText | null = null;
  let magazineIssue: string | null = null;
  let magazineLanguage: string | null = "es";

  const cover: CoverBlock = {
    type: "cover",
    title: null,
    subtitle: null,
    logoImageId: null,
    backgroundImageId: null
  };

  function ensureCurrentArticle(path: string): DraftArticle | null {
    if (!currentArticle) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Marcador de bloque encontrado fuera de [ARTICULO].", path));
      return null;
    }
    return currentArticle;
  }

  function pushArticleBlock(block: ArticleBlock): void {
    if (!currentArticle) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Bloque de artículo sin [ARTICULO] activo.", "magazine.sections"));
      return;
    }
    currentArticle.blocks.push(block);
  }

  function finalizeParagraph(path: string): void {
    if (!openParagraphBuffer) {
      return;
    }
    const article = ensureCurrentArticle(path);
    const content = openParagraphBuffer.join(" ");
    openParagraphBuffer = null;
    if (!article) {
      return;
    }
    const rich = parseRichText(content, "article-body", path, issues, article.hyperlinkRefs);
    pushArticleBlock({
      id: blockIdFactory("paragraph"),
      type: "paragraph",
      content: rich
    });
  }

  function finalizeQuote(path: string): void {
    if (!openQuoteBuffer) {
      return;
    }
    const article = ensureCurrentArticle(path);
    const content = openQuoteBuffer.join(" ");
    openQuoteBuffer = null;
    if (!article) {
      openQuoteAttribution = null;
      return;
    }

    const quoteRich = parseRichText(content, "article-body", path, issues, article.hyperlinkRefs);

    pushArticleBlock({
      id: blockIdFactory("quote"),
      type: "quote",
      content: quoteRich,
      attribution: openQuoteAttribution
    });
    openQuoteAttribution = null;
  }

  function finalizeImage(path: string): void {
    if (!openImageBlock) {
      return;
    }

    const article = ensureCurrentArticle(path);
    const local = openImageBlock;
    openImageBlock = null;

    if (!article) {
      return;
    }

    if (!local.srcFilename) {
      issues.push(issue("DOCX_FIELD_MISSING_VALUE", "warning", "Bloque IMAGEN sin IMAGEN_SRC válido.", path));
      return;
    }

    const imageId = resolveImageRef(local.srcFilename, filenameToAssetId, issues, path, "ARTICLE_IMAGE_REF_INVALID");
    if (!imageId) {
      return;
    }

    setRoleHint(assets, imageId, "article-image");
    article.imageRefs.push(imageId);

    const block: ImageBlock = {
      id: blockIdFactory("image"),
      type: "image",
      imageId,
      caption: local.caption ?? null,
      altText: null
    };
    pushArticleBlock(block);
    lastImageBlock = block;
  }

  function startArticle(): void {
    articleOrder += 1;
    currentArticle = {
      id: articleIdFactory(`article_${articleOrder}`),
      type: "article",
      blocks: [],
      imageRefs: [],
      hyperlinkRefs: [],
      meta: {
        order: articleOrder
      }
    };
    lastImageBlock = null;
  }

  function finishArticle(path: string): void {
    finalizeParagraph(path);
    finalizeQuote(path);
    finalizeImage(path);

    if (!currentArticle) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Se cerró [ARTICULO/] sin artículo activo.", path));
      return;
    }

    if (!currentSection || currentSection.type !== "articles") {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "[ARTICULO/] fuera de sección de artículos.", path));
      currentArticle = null;
      return;
    }

    const articleIndex = sections.findIndex((section) => section.id === currentSection?.id);
    const normalized = finalizeArticle(currentArticle, issues, assets, articleIndex >= 0 ? articleIndex : 0);

    currentSection.items.push(normalized);
    currentArticle = null;
  }

  function startSection(type: Section["type"], title: string, slug: string): void {
    const sectionId = sectionIdFactory(slug || title || type);
    if (type === "articles") {
      currentSection = {
        id: sectionId,
        type,
        title: title || "Artículos",
        slug: slug || slugify(title || "articulos"),
        items: []
      };
    } else {
      currentSection = {
        id: sectionId,
        type,
        title: title || "Publicidad",
        slug: slug || slugify(title || "publicidad"),
        items: []
      };
    }
    sections.push(currentSection);
  }

  function closeSection(path: string): void {
    if (!currentSection) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Sección cerrada sin sección activa.", path));
      return;
    }

    if (currentSection.items.length === 0) {
      issues.push(
        issue(
          "SECTION_EMPTY",
          "warning",
          "La sección existe pero no contiene items.",
          `magazine.sections[${sections.length - 1}]`,
          currentSection.id
        )
      );
    }

    currentSection = null;
  }

  function closeAdBlock(path: string): void {
    if (!currentAdBlock) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "[PUBLICIDAD/] sin bloque PUBLICIDAD activo.", path));
      return;
    }

    if (currentAdItem) {
      issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "AD_ITEM sin cierre antes de cerrar PUBLICIDAD.", path));
      currentAdItem = null;
    }

    if (currentAdBlock.layout === "ad-single" || currentAdBlock.layout === "ad-double" || currentAdBlock.layout === "ad-triple") {
      const expected = expectedAdCardinality(currentAdBlock.layout);
      if (currentAdBlock.items.length !== expected) {
        issues.push(
          issue(
            "AD_LAYOUT_INVALID",
            "error",
            `El layout ${currentAdBlock.layout} exige ${expected} items y se detectaron ${currentAdBlock.items.length}.`,
            "magazine.sections[].items[].items",
            currentAdBlock.id,
            { expected, current: currentAdBlock.items.length }
          )
        );
      }
    }

    if (!currentSection || currentSection.type !== "advertising") {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "PUBLICIDAD fuera de sección advertising.", path));
      currentAdBlock = null;
      return;
    }

    currentSection.items.push(currentAdBlock);
    currentAdBlock = null;
  }

  function closeAdItem(path: string): void {
    if (!currentAdItem) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Cierre de AD_ITEM sin item activo.", path));
      return;
    }

    if (!currentAdItem.imageId) {
      issues.push(issue("AD_ITEM_MISSING_IMAGE", "error", "El item publicitario no tiene imagen.", path, currentAdItem.id));
    }

    if (!currentAdItem.href) {
      issues.push(issue("AD_ITEM_MISSING_HREF", "error", "El item publicitario no tiene href.", path, currentAdItem.id));
    } else if (!isValidHref(currentAdItem.href)) {
      issues.push(
        issue(
          "AD_ITEM_INVALID_HREF",
          "warning",
          "El href publicitario no tiene formato válido.",
          path,
          currentAdItem.id,
          { href: currentAdItem.href }
        )
      );
    }

    if (currentAdBlock) {
      currentAdBlock.items.push(currentAdItem);
    }

    currentAdItem = null;
  }

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index] ?? "";
    const line = rawLine.trim();
    const linePath = `source.docx.lines[${index + 1}]`;

    if (line.length === 0) {
      continue;
    }

    if (openParagraphBuffer) {
      if (line === "[PARRAFO/]") {
        finalizeParagraph(linePath);
        continue;
      }
      openParagraphBuffer.push(line);
      continue;
    }

    if (openQuoteBuffer) {
      const quoteAuthor = parseInlineField(line, ["CITA_AUTOR"]);
      if (quoteAuthor) {
        openQuoteAttribution = buildRichTextFromPlain(quoteAuthor.value);
        continue;
      }
      if (line === "[CITA/]") {
        finalizeQuote(linePath);
        continue;
      }
      openQuoteBuffer.push(line);
      continue;
    }

    if (openImageBlock) {
      const imageSrc = parseInlineField(line, ["IMAGEN_SRC"]);
      if (imageSrc) {
        openImageBlock.srcFilename = imageSrc.value;
        continue;
      }

      const imageCaption = parseInlineField(line, ["IMAGEN_PIE", "PIE_FOTO"]);
      if (imageCaption) {
        const article = ensureCurrentArticle(linePath);
        if (article) {
          openImageBlock.caption = parseRichText(imageCaption.value, "caption", linePath, issues, article.hyperlinkRefs);
        } else {
          openImageBlock.caption = buildRichTextFromPlain(imageCaption.value);
        }
        continue;
      }

      if (line === "[IMAGEN/]") {
        finalizeImage(linePath);
        continue;
      }

      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "Contenido no esperado dentro de [IMAGEN].", linePath));
      continue;
    }

    if (line === "[REVISTA]") {
      inMagazine = true;
      continue;
    }

    if (line === "[REVISTA/]") {
      inMagazine = false;
      continue;
    }

    if (!inMagazine && line.startsWith("[")) {
      // Compatibilidad con plantillas legacy que no incluyen [REVISTA] explícito.
      inMagazine = true;
    }

    if (line === "[PORTADA]") {
      inCover = true;
      continue;
    }

    if (line === "[PORTADA/]") {
      inCover = false;
      continue;
    }

    const magazineTitleField = parseInlineField(line, ["REVISTA_TITULO", "PORTADA_TITULO"]);
    if (magazineTitleField) {
      magazineTitle = parseRichText(magazineTitleField.value, "article-title", linePath, issues, []);
      cover.title = magazineTitle;
      continue;
    }

    const issueField = parseInlineField(line, ["REVISTA_ISSUE"]);
    if (issueField) {
      magazineIssue = issueField.value || null;
      continue;
    }

    const languageField = parseInlineField(line, ["REVISTA_IDIOMA"]);
    if (languageField) {
      magazineLanguage = languageField.value || null;
      continue;
    }

    const coverSubtitleField = parseInlineField(line, ["PORTADA_SUBTITULO"]);
    if (coverSubtitleField) {
      cover.subtitle = parseRichText(coverSubtitleField.value, "article-title", linePath, issues, []);
      continue;
    }

    const coverLogoField = parseInlineField(line, ["PORTADA_LOGO"]);
    if (coverLogoField) {
      const logoId = resolveImageRef(coverLogoField.value, filenameToAssetId, issues, linePath);
      cover.logoImageId = logoId;
      setRoleHint(assets, logoId, "cover-logo");
      continue;
    }

    const coverImageField = parseInlineField(line, ["PORTADA_IMAGEN"]);
    if (coverImageField) {
      const bgId = resolveImageRef(coverImageField.value, filenameToAssetId, issues, linePath);
      cover.backgroundImageId = bgId;
      setRoleHint(assets, bgId, "cover-background");
      continue;
    }

    const genericSectionOpen = parseOpenMarker(line);
    if (genericSectionOpen && genericSectionOpen.name === "SECCION") {
      const sectionTypeRaw = genericSectionOpen.attrs.type;
      if (sectionTypeRaw !== "articles" && sectionTypeRaw !== "advertising") {
        issues.push(
          issue(
            "DOCX_FIELD_MISSING_VALUE",
            "warning",
            "SECCION sin type válido. Se asume 'articles'.",
            linePath,
            null,
            { received: sectionTypeRaw }
          )
        );
      }
      const sectionType = sectionTypeRaw === "advertising" ? "advertising" : "articles";
      const title = genericSectionOpen.attrs.title ?? (sectionType === "articles" ? "Artículos" : "Publicidad");
      const slug = genericSectionOpen.attrs.slug ?? slugify(title);
      startSection(sectionType, title, slug);
      continue;
    }

    if (line === "[SECCION_ARTICULOS]") {
      startSection("articles", "Artículos", "articulos");
      continue;
    }

    if (line === "[SECCION_PUBLICIDAD]") {
      startSection("advertising", "Publicidad", "publicidad");
      continue;
    }

    const sectionTitleField = parseInlineField(line, ["SECCION_TITULO"]);
    if (sectionTitleField && currentSection !== null) {
      const activeSection = currentSection as Section;
      activeSection.title = sectionTitleField.value || activeSection.title;
      activeSection.slug = slugify(activeSection.title);
      continue;
    }

    if (line === "[SECCION/]" || line === "[SECCION_ARTICULOS/]" || line === "[SECCION_PUBLICIDAD/]") {
      closeSection(linePath);
      continue;
    }

    if (line === "[ARTICULO]") {
      startArticle();
      continue;
    }

    if (line === "[ARTICULO/]") {
      finishArticle(linePath);
      continue;
    }

    const articleTitleField = parseInlineField(line, ["ARTICULO_TITULO"]);
    if (articleTitleField) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        article.title = parseRichText(articleTitleField.value, "article-title", linePath, issues, article.hyperlinkRefs);
        if (!article.id.includes("art_")) {
          article.id = articleIdFactory(article.title.rawText);
        }
      }
      continue;
    }

    const articleSubtitleField = parseInlineField(line, ["ARTICULO_SUBTITULO"]);
    if (articleSubtitleField) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        article.subtitle = parseRichText(articleSubtitleField.value, "article-title", linePath, issues, article.hyperlinkRefs);
      }
      continue;
    }

    const articleAuthorField = parseInlineField(line, ["ARTICULO_AUTOR"]);
    if (articleAuthorField) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        article.author = buildRichTextFromPlain(articleAuthorField.value);
      }
      continue;
    }

    const articleSummaryField = parseInlineField(line, ["ARTICULO_RESUMEN"]);
    if (articleSummaryField) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        article.summary = parseRichText(articleSummaryField.value, "article-body", linePath, issues, article.hyperlinkRefs);
      }
      continue;
    }

    const articleHeroField = parseInlineField(line, ["ARTICULO_HERO"]);
    if (articleHeroField) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        const heroId = resolveImageRef(articleHeroField.value, filenameToAssetId, issues, linePath, "ARTICLE_IMAGE_REF_INVALID");
        article.heroImageId = heroId;
        if (heroId) {
          article.imageRefs.push(heroId);
          setRoleHint(assets, heroId, "article-image");
        }
      }
      continue;
    }

    const paragraphInline = parseWrappedBlock(line, "PARRAFO");
    if (paragraphInline !== null) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        const content = parseRichText(paragraphInline, "article-body", linePath, issues, article.hyperlinkRefs);
        pushArticleBlock({
          id: blockIdFactory("paragraph"),
          type: "paragraph",
          content
        });
      }
      continue;
    }

    if (line === "[PARRAFO]") {
      ensureCurrentArticle(linePath);
      openParagraphBuffer = [];
      continue;
    }

    if (line === "[PARRAFO/]") {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "[PARRAFO/] sin [PARRAFO] abierto.", linePath));
      continue;
    }

    const headingInline = parseWrappedBlock(line, "INTERTITULO");
    if (headingInline !== null) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        const content = parseRichText(headingInline, "article-body", linePath, issues, article.hyperlinkRefs);
        pushArticleBlock({
          id: blockIdFactory("heading"),
          type: "heading",
          level: 2,
          content
        });
      }
      continue;
    }

    const quoteInline = parseWrappedBlock(line, "CITA");
    if (quoteInline !== null) {
      const article = ensureCurrentArticle(linePath);
      if (article) {
        const content = parseRichText(quoteInline, "article-body", linePath, issues, article.hyperlinkRefs);
        pushArticleBlock({
          id: blockIdFactory("quote"),
          type: "quote",
          content,
          attribution: null
        });
      }
      continue;
    }

    if (line === "[CITA]") {
      ensureCurrentArticle(linePath);
      openQuoteBuffer = [];
      openQuoteAttribution = null;
      continue;
    }

    if (line === "[CITA/]") {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "[CITA/] sin [CITA] abierto.", linePath));
      continue;
    }

    const imageInline = parseWrappedBlock(line, "IMAGEN");
    if (imageInline !== null) {
      const article = ensureCurrentArticle(linePath);
      if (!article) {
        continue;
      }
      const imageId = resolveImageRef(imageInline, filenameToAssetId, issues, linePath, "ARTICLE_IMAGE_REF_INVALID");
      if (!imageId) {
        continue;
      }
      setRoleHint(assets, imageId, "article-image");
      article.imageRefs.push(imageId);
      const block: ImageBlock = {
        id: blockIdFactory("image"),
        type: "image",
        imageId,
        caption: null,
        altText: null
      };
      pushArticleBlock(block);
      lastImageBlock = block;
      continue;
    }

    if (line === "[IMAGEN]") {
      ensureCurrentArticle(linePath);
      openImageBlock = {};
      continue;
    }

    const imageCaptionInline = parseInlineField(line, ["IMAGEN_PIE", "PIE_FOTO"]);
    if (imageCaptionInline) {
      if (!lastImageBlock) {
        issues.push(issue("IMAGE_CAPTION_WITHOUT_IMAGE", "warning", "Pie de foto sin imagen inmediatamente anterior.", linePath));
        continue;
      }
      const article = ensureCurrentArticle(linePath);
      if (!article) {
        continue;
      }
      lastImageBlock.caption = parseRichText(imageCaptionInline.value, "caption", linePath, issues, article.hyperlinkRefs);
      continue;
    }

    const adOpen = parseOpenMarker(line);
    if (adOpen && adOpen.name === "PUBLICIDAD") {
      const layout = adOpen.attrs.layout as AdBlock["layout"] | undefined;
      if (layout !== "ad-single" && layout !== "ad-double" && layout !== "ad-triple") {
        issues.push(
          issue(
            "AD_LAYOUT_INVALID",
            "error",
            "Layout de publicidad inválido. Se espera ad-single|ad-double|ad-triple.",
            linePath,
            null,
            { layout }
          )
        );
      }
      currentAdBlock = {
        id: adIdFactory(layout ?? "ad"),
        type: "ad",
        layout: layout ?? "ad-single",
        title: null,
        items: []
      };
      continue;
    }

    if (line === "[PUBLICIDAD/]") {
      closeAdBlock(linePath);
      continue;
    }

    if (line === "[AD_ITEM]" || line === "[ANUNCIO_ITEM]") {
      currentAdItem = {
        id: adItemIdFactory("item"),
        imageId: "",
        href: "",
        label: null
      };
      continue;
    }

    if (line === "[AD_ITEM/]" || line === "[ANUNCIO_ITEM/]") {
      closeAdItem(linePath);
      continue;
    }

    const adImageField = parseInlineField(line, ["AD_IMAGEN", "ANUNCIO_IMAGEN"]);
    if (adImageField) {
      if (!currentAdItem) {
        issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "AD_IMAGEN fuera de AD_ITEM.", linePath));
        continue;
      }
      const imageId = resolveImageRef(adImageField.value, filenameToAssetId, issues, linePath);
      if (imageId) {
        currentAdItem.imageId = imageId;
        setRoleHint(assets, imageId, "ad-image");
      }
      continue;
    }

    const adHrefField = parseInlineField(line, ["AD_LINK", "ANUNCIO_HREF"]);
    if (adHrefField) {
      if (!currentAdItem) {
        issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", "AD_LINK fuera de AD_ITEM.", linePath));
        continue;
      }
      currentAdItem.href = adHrefField.value;
      continue;
    }

    if (line.startsWith("[") && line.endsWith("]")) {
      issues.push(issue("DOCX_MARKER_UNEXPECTED", "error", `Marcador no soportado en MVP: ${line}`, linePath));
      continue;
    }

    if (inCover) {
      if (!cover.title && line.length > 0) {
        cover.title = buildRichTextFromPlain(line);
      }
      continue;
    }

    if (currentArticle) {
      // TODO: Podríamos aceptar texto suelto como párrafos implícitos en iteraciones posteriores.
      issues.push(issue("DOCX_BLOCK_ORDER_INVALID", "warning", "Texto fuera de bloque explícito dentro del artículo.", linePath));
      continue;
    }
  }

  if (openParagraphBuffer) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[PARRAFO] sin cierre.", "source.docx"));
    finalizeParagraph("source.docx");
  }

  if (openQuoteBuffer) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[CITA] sin cierre.", "source.docx"));
    finalizeQuote("source.docx");
  }

  if (openImageBlock) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[IMAGEN] sin cierre.", "source.docx"));
    finalizeImage("source.docx");
  }

  if (currentArticle) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[ARTICULO] sin cierre.", "source.docx"));
    finishArticle("source.docx");
  }

  if (currentAdItem) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[AD_ITEM] sin cierre.", "source.docx"));
    closeAdItem("source.docx");
  }

  if (currentAdBlock) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[PUBLICIDAD] sin cierre.", "source.docx"));
    closeAdBlock("source.docx");
  }

  if (currentSection) {
    issues.push(issue("DOCX_MARKER_UNCLOSED", "error", "[SECCION] sin cierre.", "source.docx"));
    closeSection("source.docx");
  }

  if (!cover.title && !cover.backgroundImageId && !cover.logoImageId) {
    issues.push(issue("MAGAZINE_MISSING_COVER", "error", "No se pudo resolver una portada válida.", "magazine.cover"));
  }

  if (sections.length === 0) {
    issues.push(issue("MAGAZINE_EMPTY", "error", "No se detectaron secciones en la revista.", "magazine.sections"));
  }

  const title = magazineTitle?.rawText || cover.title?.rawText || slugify(input.originalFilename ?? "revista");
  const magazineId = `mag_${slugify(title)}`;
  const magazineSlug = slugify(title);

  const articleCount = sections
    .filter((section): section is Extract<Section, { type: "articles" }> => section.type === "articles")
    .reduce((sum, section) => sum + section.items.length, 0);

  const adCount = sections
    .filter((section): section is Extract<Section, { type: "advertising" }> => section.type === "advertising")
    .reduce((sum, section) => sum + section.items.length, 0);

  const magazine: Magazine = {
    id: magazineId,
    slug: magazineSlug,
    title,
    issue: magazineIssue,
    language: magazineLanguage,
    cover,
    sections,
    assets,
    meta: {
      articleCount,
      sectionCount: sections.length,
      adCount,
      imageCount: Object.keys(assets.images).length,
      generatedFrom: "docx_zip"
    }
  };

  const errors = issues.filter((entry) => entry.severity === "error");
  const hasFatalError = errors.some((entry) =>
    ["ZIP_EMPTY_PACKAGE", "ZIP_MISSING_DOCX", "ZIP_MULTIPLE_DOCX", "ZIP_MISSING_IMAGES_FOLDER", "ZIP_MULTIPLE_FOLDERS", "DOCX_MARKER_UNEXPECTED", "DOCX_MARKER_UNCLOSED", "MAGAZINE_EMPTY"].includes(entry.code)
  );

  const magazineOutput = hasFatalError ? null : magazine;
  const canRender = errors.length === 0 && magazineOutput !== null;

  return {
    schemaVersion: SCHEMA_VERSION,
    parserVersion: PARSER_VERSION,
    source: validationResult.source,
    magazine: magazineOutput,
    validation: splitValidation(issues, canRender)
  };
}
