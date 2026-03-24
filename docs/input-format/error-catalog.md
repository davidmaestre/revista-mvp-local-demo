# Error Catalog MVP

Cada issue se modela como:

- `code`
- `severity` (`error` | `warning`)
- `message`
- `path` opcional
- `entityId` opcional
- `details` opcional

## Packaging / ZIP

- `ZIP_EMPTY_PACKAGE` (error, bloqueante)
- `ZIP_MISSING_DOCX` (error, bloqueante)
- `ZIP_MULTIPLE_DOCX` (error, bloqueante)
- `ZIP_MISSING_IMAGES_FOLDER` (error, bloqueante)
- `ZIP_MULTIPLE_FOLDERS` (error, bloqueante)

## Assets

- `ASSET_IMAGE_NOT_FOUND` (error, normalmente bloqueante)
- `ASSET_IMAGE_DUPLICATE_NAME` (warning)
- `ASSET_IMAGE_UNSUPPORTED_FORMAT` (error)

## Revista

- `MAGAZINE_MISSING_COVER` (error)
- `MAGAZINE_EMPTY` (error, bloqueante)
- `SECTION_EMPTY` (warning)

## Artículos

- `ARTICLE_MISSING_TITLE` (error)
- `ARTICLE_EMPTY_BODY` (error)
- `ARTICLE_INVALID_BLOCK_SEQUENCE` (warning)
- `ARTICLE_HYPERLINK_INVALID` (warning)
- `ARTICLE_IMAGE_REF_INVALID` (error)
- `IMAGE_CAPTION_WITHOUT_IMAGE` (warning)

## Publicidad

- `AD_LAYOUT_INVALID` (error)
- `AD_ITEM_MISSING_IMAGE` (error)
- `AD_ITEM_MISSING_HREF` (error)
- `AD_ITEM_INVALID_HREF` (warning)

## DOCX / Markup

- `DOCX_MARKER_UNCLOSED` (error)
- `DOCX_MARKER_UNEXPECTED` (error)
- `DOCX_FIELD_MISSING_VALUE` (warning)
- `DOCX_BLOCK_ORDER_INVALID` (warning)

## Política de render

- warnings por sí solos pueden permitir `canRender=true`
- errores de negocio normalmente fuerzan `canRender=false`
- errores de packaging/markup grave permiten devolver parse parcial, pero pueden forzar `magazine=null`
