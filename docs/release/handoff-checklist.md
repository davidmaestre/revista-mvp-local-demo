# Handoff Checklist (MVP Local)

## 1. Entorno

- Node.js 20+ instalado.
- `npm install` ejecutado sin errores.

## 2. Gates técnicos

- `npm run typecheck` en verde.
- `npm run test` en verde.
- `npm run validate:fixtures` en verde.
- `npm run smoke:pipeline` en verde.
- Alternativa rápida: `npm run ci:check`.

## 3. Verificación manual UI

- `npm run dev -- --hostname localhost --port 3000`.
- Subida ZIP válido -> estado `valid` -> botón `Generar revista` habilitado.
- Generación -> estado `done` + preview visible + descarga HTML disponible.
- Subida ZIP inválido -> estado `invalid` + errores visibles + botón de generar deshabilitado.

## 4. Contrato y docs

- Schemas actualizados:
  - `schema/parse-result.schema.json`
  - `schema/magazine.schema.json`
- Docs clave presentes:
  - `docs/input-format/docx-format-spec-v2.md`
  - `docs/input-format/zip-package-spec.md`
  - `docs/input-format/error-catalog.md`
  - `docs/schemas/parser-output-schema.md`
  - `docs/schemas/validation-codes.md`

## 5. Riesgos abiertos (MVP)

- Parser DOCX soporta MVP + dual markers; no cubre todos los edge-cases editoriales fuera de especificación.
- Asset map actual en memoria, sin persistencia ni almacenamiento externo.
- Download final es HTML (no PDF) por decisión explícita de alcance MVP.
