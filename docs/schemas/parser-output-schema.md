# Parser Output Schema (MVP)

## Contrato raíz

```ts
type ParseResult = {
  schemaVersion: "1.0";
  parserVersion: string;
  source: SourcePackage;
  magazine: Magazine | null;
  validation: ValidationReport;
};
```

## Principios

- `validation` separado del árbol de contenido.
- parser produce contrato normalizado; renderer consume solo contrato.
- pipeline determinista.

## Nodos clave

- `SourcePackage`
  - `docxEntry`
  - `imagesFolderEntry`
  - `discoveredFiles`

- `Magazine`
  - `cover`
  - `sections`
  - `assets` (`AssetRegistry`)
  - `meta`

- `Section.type` MVP
  - `articles`
  - `advertising`

- `ArticleBlock` MVP
  - `paragraph`
  - `heading`
  - `quote`
  - `image`

- `AdBlock.layout` MVP
  - `ad-single`
  - `ad-double`
  - `ad-triple`

- `RichText`
  - `rawText`
  - `spans` (`text` | `link`)

## Schemas canónicos

- `schema/parse-result.schema.json`
- `schema/magazine.schema.json`

## Reglas operativas

- con warnings, `magazine` puede existir
- con errores graves, `magazine` puede ser `null`
- `canRender` puede ser `false` aunque haya parse parcial
