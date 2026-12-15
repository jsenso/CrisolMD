import JSZip from 'jszip';
import type { AppLocale } from '../types/converter';

export interface SampleFileSpec {
  id: string;
  label: string;
  description: string;
  filename: string;
  createBuffer: () => Promise<ArrayBuffer>;
}

const SAMPLE_HTML_ES = `<!DOCTYPE html>
<html lang="es">
<head>
  <title>Guía de Arquitectura Offline y Fórmulas LaTeX</title>
  <meta name="author" content="Equipo de Documentación" />
  <meta name="date" content="2026-12-01" />
</head>
<body>
  <h1>Guía de Arquitectura Offline</h1>
  <p>Este documento demuestra la conversión de <strong>HTML complejo</strong> a Markdown con tablas GFM, bloques de código y ecuaciones matemáticas.</p>
  <h2>1. Rendimiento del motor</h2>
  <table>
    <thead>
      <tr><th>Formato</th><th>Motor</th><th>Privacidad</th></tr>
    </thead>
    <tbody>
      <tr><td>PDF</td><td>Análisis geométrico</td><td>100% local</td></tr>
      <tr><td>DOCX / PPTX</td><td>Parser XML nativo</td><td>100% local</td></tr>
      <tr><td>XLSX / CSV</td><td>Tablas GFM</td><td>100% local</td></tr>
    </tbody>
  </table>
  <h2>2. Fórmulas y código</h2>
  <p>La relación de compresión se expresa como \\( R = \\frac{T_{\\text{orig}}}{T_{\\text{md}}} \\) y la energía total cumple:</p>
  <p>\\[ E = \\sum_{i=1}^{n} w_i \\cdot \\log_2(1 + x_i) \\]</p>
  <pre><code class="language-typescript">export function convertirLocal(nombre: string): string {
  return \`Documento \${nombre} procesado sin conexión\`;
}</code></pre>
</body>
</html>`;

const SAMPLE_HTML_EN = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Offline Architecture Guide and LaTeX Formulas</title>
  <meta name="author" content="Documentation Team" />
  <meta name="date" content="2026-12-01" />
</head>
<body>
  <h1>Offline Architecture Guide</h1>
  <p>This document demonstrates converting <strong>complex HTML</strong> into Markdown with GFM tables, syntax-tagged code blocks, and math equations.</p>
  <h2>1. Engine throughput</h2>
  <table>
    <thead>
      <tr><th>Format</th><th>Engine</th><th>Privacy</th></tr>
    </thead>
    <tbody>
      <tr><td>PDF</td><td>Geometric layout analysis</td><td>100% local</td></tr>
      <tr><td>DOCX / PPTX</td><td>Native XML parser</td><td>100% local</td></tr>
      <tr><td>XLSX / CSV</td><td>GFM tables</td><td>100% local</td></tr>
    </tbody>
  </table>
  <h2>2. Formulas and code</h2>
  <p>The compression ratio is expressed as \\( R = \\frac{T_{\\text{orig}}}{T_{\\text{md}}} \\) and total energy satisfies:</p>
  <p>\\[ E = \\sum_{i=1}^{n} w_i \\cdot \\log_2(1 + x_i) \\]</p>
  <pre><code class="language-typescript">export function convertLocally(name: string): string {
  return \`Document \${name} processed completely offline\`;
}</code></pre>
</body>
</html>`;

const SAMPLE_CSV_ES = `Departamento;Trimestre;Ingresos_EUR;Crecimiento;Estado
Ingeniería;Q1;142500;+12,4%;Óptimo
Producto;Q2;168900;+18,5%;Óptimo
Operaciones;Q3;154200;+9,1%;Estable
Investigación;Q4;193400;+25,4%;Sobresaliente`;

const SAMPLE_CSV_EN = `Department;Quarter;Revenue_EUR;Growth;Status
Engineering;Q1;142500;+12.4%;Optimal
Product;Q2;168900;+18.5%;Optimal
Operations;Q3;154200;+9.1%;Stable
Research;Q4;193400;+25.4%;Outstanding`;

const SAMPLE_RTF_ES = String.raw`{\rtf1\ansi\deff0
{\fonttbl{\f0 Segoe UI;}}
\fs28\b Informe Técnico de Migración Portable\b0\par
\fs22 Este documento RTF incluye caracteres acentuados (\'e1, \'e9, \'ed, \'f3, \'fa, \'f1), formato \b en negrita\b0, \i en cursiva\i0  y lista de verificación:\par
\bullet Sin dependencias externas ni conexión a internet.\par
\bullet Compatible con memorias USB en Windows 11.\par
\bullet Exportación limpia con metadatos YAML.\par
}`;

const SAMPLE_RTF_EN = String.raw`{\rtf1\ansi\deff0
{\fonttbl{\f0 Segoe UI;}}
\fs28\b Portable Migration Technical Report\b0\par
\fs22 This RTF document demonstrates extended Unicode accents (\'e1, \'e9, \'f1), \b bold formatting\b0, \i italics\i0 , and verification bullets:\par
\bullet Zero external dependencies or internet connection required.\par
\bullet Runs directly from USB drives on Windows 11.\par
\bullet Clean export enriched with YAML metadata.\par
}`;

export function getBuiltinSamples(locale: AppLocale = 'es'): SampleFileSpec[] {
  const en = locale === 'en';
  return [
    {
      id: 'sample-html',
      label: en ? 'HTML + LaTeX Article' : 'Artículo HTML + LaTeX',
      description: en
        ? 'Tables, code blocks, and mathematical formulas'
        : 'Tablas, bloques de código y fórmulas matemáticas',
      filename: en ? 'offline-architecture.html' : 'arquitectura-offline.html',
      createBuffer: async () =>
        new TextEncoder().encode(en ? SAMPLE_HTML_EN : SAMPLE_HTML_ES).buffer,
    },
    {
      id: 'sample-xlsx',
      label: en ? 'Excel Workbook (.xlsx)' : 'Libro Excel (.xlsx)',
      description: en
        ? 'Two real spreadsheets generated in memory'
        : 'Dos hojas de cálculo reales generadas en memoria',
      filename: en ? 'quarterly-metrics.xlsx' : 'metricas-trimestrales.xlsx',
      createBuffer: async () => {
        const { buildSampleXlsxBuffer } = await import('./spreadsheetParser');
        if (en) {
          return buildSampleXlsxBuffer([
            {
              name: 'Deliverables',
              rows: [
                ['Module', 'Owner', 'Hours', 'Progress'],
                ['PDF Parser', 'Clara Ruiz', 24, '100%'],
                ['DOCX Engine', 'Mateo Vega', 18, '100%'],
                ['Win11 Packager', 'Elena Solís', 12, '100%'],
              ],
            },
            {
              name: 'Throughput',
              rows: [
                ['Metric', 'Value', 'Target'],
                ['Median latency', '18 ms', '< 50 ms'],
                ['Outbound traffic', '0 bytes', '0 bytes'],
              ],
            },
          ]);
        }
        return buildSampleXlsxBuffer([
          {
            name: 'Entregables',
            rows: [
              ['Módulo', 'Responsable', 'Horas', 'Progreso'],
              ['Parser PDF', 'Clara Ruiz', 24, '100%'],
              ['Motor DOCX', 'Mateo Vega', 18, '100%'],
              ['Empaquetador Win11', 'Elena Solís', 12, '100%'],
            ],
          },
          {
            name: 'Rendimiento',
            rows: [
              ['Indicador', 'Valor', 'Objetivo'],
              ['Latencia media', '18 ms', '< 50 ms'],
              ['Envíos externos', '0 bytes', '0 bytes'],
            ],
          },
        ]);
      },
    },
    {
      id: 'sample-pptx',
      label: en ? 'Presentation (.pptx)' : 'Presentación (.pptx)',
      description: en
        ? 'Slides with nested bullets, table, and speaker notes'
        : 'Diapositivas con viñetas, tabla y notas del orador',
      filename: en ? 'team-presentation.pptx' : 'presentacion-equipo.pptx',
      createBuffer: async () => {
        const zip = new JSZip();
        zip.file(
          'docProps/core.xml',
          `<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${en ? 'CrisolMD Executive Summary' : 'Resumen Ejecutivo CrisolMD'}</dc:title>
  <dc:creator>${en ? 'Local Team' : 'Equipo Local'}</dc:creator>
</cp:coreProperties>`
        );
        zip.file(
          'ppt/slides/slide1.xml',
          `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp><p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${
      en ? 'Offline Document Conversion' : 'Conversión Documental Sin Conexión'
    }</a:t></a:r></a:p></p:txBody></p:sp>
    <p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody>
      <a:p><a:pPr lvl="0"><a:buChar char="•"/></a:pPr><a:r><a:t>${
        en ? 'Complete privacy on Windows 11' : 'Privacidad absoluta en Windows 11'
      }</a:t></a:r></a:p>
      <a:p><a:pPr lvl="1"><a:buChar char="•"/></a:pPr><a:r><a:t>${
        en ? 'Zero external APIs or telemetry' : 'Sin APIs externas ni telemetría'
      }</a:t></a:r></a:p>
    </p:txBody></p:sp>
  </p:spTree></p:cSld>
</p:sld>`
        );
        zip.file(
          'ppt/notesSlides/notesSlide1.xml',
          `<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${
    en
      ? 'Highlight that the portable bundle runs directly from any USB drive.'
      : 'Recalcar que el paquete portable funciona desde cualquier USB.'
  }</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:notes>`
        );
        return zip.generateAsync({ type: 'arraybuffer' });
      },
    },
    {
      id: 'sample-csv',
      label: en ? 'Delimited CSV Table' : 'Tabla CSV europea',
      description: en
        ? 'Semicolon-delimited table converted to GFM'
        : 'Separador punto y coma convertido a GFM',
      filename: en ? 'annual-results.csv' : 'resultados-anuales.csv',
      createBuffer: async () =>
        new TextEncoder().encode(en ? SAMPLE_CSV_EN : SAMPLE_CSV_ES).buffer,
    },
    {
      id: 'sample-rtf',
      label: en ? 'RTF Document' : 'Documento RTF',
      description: en
        ? 'Rich text with accents and bulleted list'
        : 'Texto enriquecido con acentos y viñetas',
      filename: en ? 'migration-report.rtf' : 'informe-migracion.rtf',
      createBuffer: async () =>
        new TextEncoder().encode(en ? SAMPLE_RTF_EN : SAMPLE_RTF_ES).buffer,
    },
  ];
}

export const BUILTIN_SAMPLES: SampleFileSpec[] = getBuiltinSamples('es');
