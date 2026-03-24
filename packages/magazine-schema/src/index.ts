export const VALIDATION_CODES = [
  "ZIP_EMPTY_PACKAGE",
  "ZIP_MISSING_DOCX",
  "ZIP_MULTIPLE_DOCX",
  "ZIP_MISSING_IMAGES_FOLDER",
  "ZIP_MULTIPLE_FOLDERS",
  "ASSET_IMAGE_NOT_FOUND",
  "ASSET_IMAGE_DUPLICATE_NAME",
  "ASSET_IMAGE_UNSUPPORTED_FORMAT",
  "MAGAZINE_MISSING_COVER",
  "MAGAZINE_EMPTY",
  "SECTION_EMPTY",
  "ARTICLE_MISSING_TITLE",
  "ARTICLE_EMPTY_BODY",
  "ARTICLE_INVALID_BLOCK_SEQUENCE",
  "ARTICLE_HYPERLINK_INVALID",
  "ARTICLE_IMAGE_REF_INVALID",
  "IMAGE_CAPTION_WITHOUT_IMAGE",
  "AD_LAYOUT_INVALID",
  "AD_ITEM_MISSING_IMAGE",
  "AD_ITEM_MISSING_HREF",
  "AD_ITEM_INVALID_HREF",
  "DOCX_MARKER_UNCLOSED",
  "DOCX_MARKER_UNEXPECTED",
  "DOCX_FIELD_MISSING_VALUE",
  "DOCX_BLOCK_ORDER_INVALID"
] as const;

export type ValidationCode = (typeof VALIDATION_CODES)[number];
export type ValidationSeverity = "error" | "warning";

export type DiscoveredFile = {
  path: string;
  kind: "docx" | "image" | "folder" | "unknown";
  exists: boolean;
};

export type SourcePackage = {
  inputType: "docx_zip";
  originalFilename?: string;
  docxEntry: string | null;
  imagesFolderEntry: string | null;
  discoveredFiles: DiscoveredFile[];
};

export type TextSpan = {
  type: "text";
  text: string;
};

export type LinkSpan = {
  type: "link";
  text: string;
  href: string;
};

export type RichTextSpan = TextSpan | LinkSpan;

export type RichText = {
  rawText: string;
  spans: RichTextSpan[];
};

export type HyperlinkRef = {
  href: string;
  context: "article-title" | "article-body" | "caption" | "ad";
};

export type CoverBlock = {
  type: "cover";
  title?: RichText | null;
  subtitle?: RichText | null;
  logoImageId?: string | null;
  backgroundImageId?: string | null;
};

export type ParagraphBlock = {
  id: string;
  type: "paragraph";
  content: RichText;
};

export type HeadingBlock = {
  id: string;
  type: "heading";
  level: 2 | 3;
  content: RichText;
};

export type QuoteBlock = {
  id: string;
  type: "quote";
  content: RichText;
  attribution?: RichText | null;
};

export type ImageBlock = {
  id: string;
  type: "image";
  imageId: string;
  caption?: RichText | null;
  altText?: string | null;
};

export type ArticleBlock = ParagraphBlock | HeadingBlock | QuoteBlock | ImageBlock;

export type Article = {
  id: string;
  type: "article";
  title: RichText;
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

export type AdItem = {
  id: string;
  imageId: string;
  href: string;
  label?: string | null;
};

export type AdBlock = {
  id: string;
  type: "ad";
  layout: "ad-single" | "ad-double" | "ad-triple";
  title?: RichText | null;
  items: AdItem[];
};

export type ArticlesSection = {
  id: string;
  type: "articles";
  title: string;
  slug: string;
  items: Article[];
};

export type AdvertisingSection = {
  id: string;
  type: "advertising";
  title: string;
  slug: string;
  items: AdBlock[];
};

export type Section = ArticlesSection | AdvertisingSection;

export type ImageRoleHint =
  | "cover-logo"
  | "cover-background"
  | "article-image"
  | "ad-image"
  | "unknown";

export type ImageAsset = {
  id: string;
  originalFilename: string;
  relativePath: string;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  roleHints: ImageRoleHint[];
  source: "zip_folder";
};

export type AssetRegistry = {
  images: Record<string, ImageAsset>;
};

export type Magazine = {
  id: string;
  slug: string;
  title: string;
  issue?: string | null;
  language?: string | null;
  cover: CoverBlock | null;
  sections: Section[];
  assets: AssetRegistry;
  meta: {
    articleCount: number;
    sectionCount: number;
    adCount: number;
    imageCount: number;
    generatedFrom: "docx_zip";
  };
};

export type ValidationIssue = {
  code: ValidationCode;
  severity: ValidationSeverity;
  message: string;
  path?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown> | null;
};

export type ValidationReport = {
  isValid: boolean;
  canRender: boolean;
  summary: {
    errorCount: number;
    warningCount: number;
  };
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};

export type ParseResult = {
  schemaVersion: "1.0";
  parserVersion: string;
  source: SourcePackage;
  magazine: Magazine | null;
  validation: ValidationReport;
};

export function isValidationCode(value: string): value is ValidationCode {
  return (VALIDATION_CODES as readonly string[]).includes(value);
}

export function isRenderable(result: ParseResult): boolean {
  return result.validation.canRender === true && result.magazine !== null;
}
