# Revista MVP Local (DOCX/ZIP -> ParseResult -> HTML)

MVP funcional de web app local para:

1. subir un ZIP de revista
2. validar paquete y contenido
3. parsear DOCX a contrato tipado
4. generar preview HTML
5. descargar salida final HTML

La arquitectura es content-driven, determinista y separa parser/validación/render.

## Requisitos

- Node.js 20+
- npm 10+

## Instalación

```bash
npm install
```

## Arrancar la app web local

```bash
npm run dev
```

Abrir: `http://localhost:3000`

## Deploy gratis (GitHub + Render) para demo con enlace público

Este proyecto ya incluye `render.yaml` para despliegue rápido.

1. Publica el repo en GitHub:

```bash
git init
git add .
git commit -m "chore: prepare deploy"
git branch -M main
```

2. Crea un repositorio vacío en GitHub (web) y enlázalo:

```bash
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

3. En Render:
- New + -> `Blueprint`
- Selecciona tu repo de GitHub
- Render detectará `render.yaml` y creará el servicio automáticamente
- Espera a que termine el primer build
- Copia la URL pública (`https://...onrender.com`)

Notas para demo:
- En plan free, Render puede dormir tras inactividad. Abre la URL 1-2 minutos antes de la reunión.
- Esta app no necesita DB ni variables de entorno para funcionar.

## Validación de fixtures (JSON + schemas)

```bash
npm run validate:fixtures
```

Valida:

- `schema/parse-result.schema.json`
- `schema/magazine.schema.json`
- consistencia de `validation.summary`
- expectativas de fixtures `valid` e `invalid`

## Smoke pipeline real sobre ZIPs

```bash
npm run smoke:pipeline
```

Ejecuta parser real sobre ZIPs de `fixtures/valid/packages` y `fixtures/invalid/packages`.
También comprueba determinismo (misma entrada -> misma salida).

## Tests unitarios

```bash
npm test
```

Incluye tests de:

- `@repo/input-validator`
- `@repo/docx-parser`
- `@repo/renderer`

## Gate único de calidad (tipo CI local)

```bash
npm run ci:check
```

Ejecuta en cadena:

- typecheck
- tests
- validación de fixtures
- smoke pipeline

## Cómo probar un ZIP manualmente en la UI

1. Abre `http://localhost:3000`
2. Sube un `.zip`
3. Revisa estado `idle/validating/invalid/valid/rendering/done`
4. Si `canRender=true`, pulsa **Generar revista**
5. Visualiza preview embebida y descarga HTML
6. Alternativa rápida: pulsa **Cargar demo** para analizar el fixture válido sin subir archivo manualmente

## División del sistema

```text
/apps
  /web                    # Next.js App Router (UI + APIs locales)

/packages
  /magazine-schema        # Tipos canónicos ParseResult/Magazine/Validation
  /input-validator        # Validación estructural ZIP (packaging)
  /docx-parser            # Parser DOCX + validación semántica + normalización
  /renderer               # Render HTML puro desde ParseResult normalizado
  /shared                 # Utilidades deterministas (slug, ids, paths, mime)

/docs
  /input-format           # Especificaciones de entrada y catálogo de errores
  /schemas                # Contrato y códigos de validación

/schema                   # JSON Schemas (parse-result + magazine)

/fixtures
  /valid                  # fixtures de negocio válidos
  /invalid                # fixtures de negocio inválidos
```

## Principios de arquitectura implementados

- El renderer no lee DOCX ni ZIP.
- Parser y validación resuelven toda semántica editorial.
- `validation` está separada de `magazine`.
- Compatibilidad dual de marcadores DOCX legacy/canónico.
- Sin DB, sin auth, sin cloud.

## Scripts disponibles

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run typecheck`
- `npm run test`
- `npm run validate:fixtures`
- `npm run smoke:pipeline`
- `npm run ci:check`

## Cierre / handoff

- Changelog corto: `CHANGELOG.md`
- Checklist de handoff: `docs/release/handoff-checklist.md`
