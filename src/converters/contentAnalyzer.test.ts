import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyContentType,
  detectLanguageLocal,
  enrichDocumentMetadata,
  extractCodeLanguages,
  extractEntities,
  extractKeyPoints,
  extractKeywords,
  extractOutline,
  extractSummary,
  extractTableSummaries,
} from './contentAnalyzer';
import { computeMarkdownStats } from './postProcess';

test('detectLanguageLocal detects Spanish and English prose accurately', () => {
  const esText =
    'Este documento describe la arquitectura del sistema para el procesamiento de archivos locales en Windows con soporte completo para tildes y eñes.';
  const enText =
    'This document describes the system architecture for local file processing with full support for tables and mathematical formulas.';

  assert.equal(detectLanguageLocal(esText), 'es');
  assert.equal(detectLanguageLocal(enText), 'en');
});

test('extractOutline collects explicit headings and falls back to bold/numbered headers', () => {
  const md = [
    '# Título principal',
    '',
    '## Sección de España',
    '',
    '```markdown',
    '# Comentario dentro de código',
    '```',
    '',
    '### Subsección técnica',
  ].join('\n');

  assert.deepEqual(extractOutline(md), [
    'Título principal',
    'Sección de España',
    'Subsección técnica',
  ]);

  const sparsePdfMd = [
    '# Memoria anual',
    '',
    '1.1 Contexto económico inicial',
    '',
    '**2. Plan de actuación**',
  ].join('\n');
  const sparseOutline = extractOutline(sparsePdfMd);
  assert.ok(sparseOutline.includes('1.1 Contexto económico inicial'));
  assert.ok(sparseOutline.includes('2. Plan de actuación'));
});

test('extractSummary produces long multi-zone descriptive summary across full document', () => {
  const longDoc = [
    '# Plan Estratégico de Seguridad Informática 2026',
    '',
    '## 1. Introducción y alcance',
    '',
    'El presente plan establece el marco corporativo para proteger la infraestructura crítica y los datos personales tratados en todas las sedes de la organización. El alcance abarca los sistemas internos, las redes corporativas y los proveedores tecnológicos homologados según la norma ISO 27001.',
    '',
    'La alta dirección impulsa este programa para reducir la superficie de exposición ante incidentes cibernéticos y garantizar la continuidad operativa ante fallos graves.',
    '',
    '## 2. Diagnóstico técnico y medidas de control',
    '',
    'Durante la auditoría inicial se evaluaron los controles de acceso, la segmentación de red y el cifrado de copias de respaldo en servidores locales. Los resultados muestran la necesidad de implantar autenticación multifactor obligatoria para todos los administradores de sistemas.',
    '',
    'Además, se define un catálogo de controles preventivos que obliga a revisar trimestralmente los permisos de usuario y las vulnerabilidades críticas en aplicaciones.',
    '',
    '### Matriz de controles prioritarios',
    '',
    '| Control | Prioridad | Responsable |',
    '| ------- | --------- | ----------- |',
    '| MFA     | Alta      | Seguridad   |',
    '',
    '## 3. Plan de respuesta ante incidentes',
    '',
    'Ante cualquier brecha de seguridad, el equipo de respuesta debe contener el incidente en menos de dos horas y documentar todas las evidencias digitales. Se establecen simulacros semestrales para validar la coordinación entre sistemas, asesoría jurídica y comunicación institucional.',
    '',
    '## 4. Conclusiones y seguimiento',
    '',
    'En conclusión, la ejecución escalonada de estas medidas permitirá alcanzar el cumplimiento íntegro del Esquema Nacional de Seguridad antes del cierre del ejercicio. El comité directivo evaluará mensualmente los indicadores de madurez y aprobará los ajustes presupuestarios necesarios.',
  ].join('\n');

  const outline = extractOutline(longDoc);
  const tables = extractTableSummaries(longDoc);
  const summary = extractSummary(longDoc, 'Plan Estratégico de Seguridad Informática 2026', outline, tables);

  assert.ok(summary, 'Summary should be generated');
  assert.ok(summary.length >= 450, `Expected long multi-sentence summary, got ${summary.length} chars`);
  assert.ok(summary.includes('\n\n'), 'Long summary should be structured in multiple paragraphs');
  assert.match(summary, /infraestructura crítica|ISO 27001/);
  assert.match(summary, /conclusión|Esquema Nacional de Seguridad|tablas/i);
});

test('extractKeyPoints extracts informative list findings without duplicating summary verbatim', () => {
  const md = [
    '# Requisitos',
    '',
    '- Implementar cifrado AES-256 en todas las bases de datos y copias de respaldo externas.',
    '- Exigir autenticación multifactor obligatoria para accesos remotos y cuentas privilegiadas.',
    '- Revisar trimestralmente los registros de auditoría de cumplimiento normativo.',
  ].join('\n');

  const points = extractKeyPoints(md, 'Documento general de arquitectura.', 5);
  assert.equal(points.length, 3);
  assert.ok(points[0].includes('cifrado') || points[0].includes('autenticación') || points[0].includes('registros'));
});

test('extractKeywords includes multi-word concepts alongside top terms', () => {
  const md = [
    '# Arquitectura de microservicios en Kubernetes',
    '',
    'La arquitectura de microservicios facilita el despliegue continuo sobre clústeres Kubernetes con observabilidad distribuida.',
    'La arquitectura de microservicios reduce acoplamiento y Kubernetes gestiona el escalado automático.',
  ].join('\n');

  const kws = extractKeywords(md, 'Guía de arquitectura de microservicios', ['Arquitectura de microservicios en Kubernetes'], 8);
  assert.ok(kws.some((k) => k.includes('arquitectura') || k.includes('microservicios')));
  assert.ok(kws.includes('kubernetes'));
  assert.ok(!kws.includes('para'));
});

test('extractEntities and extractTableSummaries detect norms, acronyms and table descriptions', () => {
  const md = [
    '# Informe de cumplimiento RGPD',
    '',
    'El sistema cumple con ISO 27001 y el RGPD en colaboración con el Ministerio de Economía.',
    'La auditoría ENS y la revisión ENS confirman la conformidad con RGPD.',
    '',
    '### Inventario de activos',
    '',
    '| Activo | Criticidad | Propietario |',
    '| ------ | ---------- | ----------- |',
    '| ERP    | Alta       | Sistemas    |',
  ].join('\n');

  const entities = extractEntities(md);
  const tables = extractTableSummaries(md);

  assert.ok(entities.includes('ISO 27001'));
  assert.ok(entities.includes('RGPD'));
  assert.equal(tables.length, 1);
  assert.equal(tables[0], 'Inventario de activos (columnas: Activo, Criticidad, Propietario)');
});

test('enrichDocumentMetadata populates rich semantic fields without technical telemetry dependencies', () => {
  const md = [
    '# Informe financiero de España',
    '',
    'Autor: Dirección de Análisis',
    'Fecha: 2026-03-15',
    '',
    'Los ingresos del trimestre crecieron un 18% gracias a la expansión en Madrid y Valencia durante el ejercicio fiscal. La estrategia comercial priorizó contratos recurrentes con clientes institucionales y redujo los costes operativos mediante automatización interna.',
    '',
    '- Consolidar la expansión regional en el corredor mediterráneo durante el segundo semestre.',
    '- Mantener la ratio de endeudamiento por debajo del umbral aprobado por el consejo.',
    '',
    '### Desglose por trimestre',
    '',
    '| Trimestre | Ingresos | Margen |',
    '| --------- | -------- | ------ |',
    '| T1        | 120000   | 24%    |',
    '',
    '```sql',
    'SELECT * FROM ventas;',
    '```',
  ].join('\n');

  const meta = enrichDocumentMetadata(
    md,
    {
      title: 'informe',
      sourceFile: 'informe.docx',
      sourceFormat: 'DOCX',
    },
    4096,
    true
  );

  assert.equal(meta.title, 'Informe financiero de España');
  assert.equal(meta.author, 'Dirección de Análisis');
  assert.equal(meta.created, '2026-03-15');
  assert.equal(meta.language, 'es');
  assert.equal(meta.contentType, 'documentación técnica');
  assert.ok(meta.subject?.includes('Informe financiero de España'));
  assert.ok((meta.summary?.length ?? 0) > 120);
  assert.ok((meta.keyPoints?.length ?? 0) >= 2);
  assert.ok((meta.tablesSummary?.length ?? 0) === 1);
  assert.deepEqual(meta.codeLanguages, ['sql']);
});

test('classifyContentType maps source formats cleanly', () => {
  const stats = computeMarkdownStats('# Slide\n\nTexto', 10);
  assert.equal(
    classifyContentType({ sourceFile: 'deck.pptx', sourceFormat: 'PPTX' }, stats, []),
    'presentación'
  );
  assert.equal(
    classifyContentType({ sourceFile: 'datos.csv', sourceFormat: 'CSV' }, stats, []),
    'datos tabulares'
  );
  assert.equal(
    classifyContentType({ sourceFile: 'deck.pptx', sourceFormat: 'PPTX' }, stats, [], '', 'en'),
    'presentation'
  );
  assert.equal(
    classifyContentType({ sourceFile: 'datos.csv', sourceFormat: 'CSV' }, stats, [], '', 'en'),
    'tabular data'
  );
  assert.deepEqual(extractCodeLanguages('```ts\nconst x = 1;\n```\n```bash\nls\n```'), ['ts', 'bash']);
});

test('enrichDocumentMetadata generates English YAML descriptors when uiLocale is en', () => {
  const md = [
    '# Quarterly Reliability Architecture Guide',
    '',
    'This document describes how distributed workers isolate document parsing pipelines and validate structural invariants before emitting Markdown.',
    '',
    '- Keep all execution offline with deterministic memory caps.',
    '- Validate recursive folder paths before writing converted outputs.',
    '',
    '### Service Inventory',
    '',
    '| Service | Status | Owner |',
    '| ------- | ------ | ----- |',
    '| Parser  | Ready  | Core  |',
  ].join('\n');

  const tablesEn = extractTableSummaries(md, 6, 'en');
  assert.equal(tablesEn[0], 'Service Inventory (columns: Service, Status, Owner)');

  const metaEn = enrichDocumentMetadata(
    md,
    {
      sourceFile: 'guide.docx',
      sourceFormat: 'DOCX',
    },
    2048,
    true,
    'en'
  );

  assert.equal(metaEn.contentType, 'guide or manual');
  assert.match(metaEn.subject ?? '', /Guide or manual focused on "Quarterly Reliability Architecture Guide"/);
  assert.match(metaEn.summary ?? '', /distributed workers/i);
  assert.equal(metaEn.tablesSummary?.[0], 'Service Inventory (columns: Service, Status, Owner)');
});

