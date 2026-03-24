# Changelog

## 0.2.1 - 2026-03-24

### Added
- Script `npm run ci:check` para ejecutar los gates mínimos de calidad en una sola pasada.
- Mejora UX en upload:
  - dropzone clicable (abre selector de archivo),
  - soporte de carpeta con múltiples ZIPs (selección determinista por orden alfabético + aviso),
  - indicador visual de proceso en estados `validating` y `rendering`.
- Documentación de release/handoff en `docs/release/handoff-checklist.md`.

### Fixed
- Ajustes de robustez en flujo de drag & drop para mantener comportamiento consistente entre archivo directo y carpeta.
