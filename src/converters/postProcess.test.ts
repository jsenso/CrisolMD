import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanMarkdownTypography,
  computeMarkdownStats,
  finalizeMarkdownOutput,
  formatMarkdownTable,
  normalizeLatexDelimiters,
  serializeFrontmatter,
} from './postProcess';
import { DEFAULT_CONVERSION_OPTIONS } from '../types/converter';

test('serializeFrontmatter emits descriptive semantic metadata without technical counters', () => {
  const longSummary =
    'Primer párrafo descriptivo del documento que explica los objetivos estratégicos, el contexto normativo y las principales líneas de trabajo.\n\nSegundo párrafo centrado en las conclusiones operativas y el seguimiento previsto para el ejercicio.';

  const fm = serializeFrontmatter({
    title: 'Informe: Estado "Alpha" 2026',
    author: 'Ana López',
    created: '2026-05-01',
    language: 'es',
    contentType: 'informe o estudio',
    subject: 'Informe centrado en Estado Alpha y arquitectura de sistemas.',
    summary: longSummary,
    keyPoints: ['Consolidar estándares ISO 27001', 'Reducir tiempos de respuesta'],
    keywords: ['arquitectura de sistemas', 'españa'],
    outline: ['Introducción', 'Conclusiones: fase final'],
    entities: ['ISO 27001', 'RGPD'],
    tablesSummary: ['Resumen presupuestario (columnas: Partida, Importe)'],
    codeLanguages: ['typescript'],
    sourceFile: 'informe.pdf',
    sourceFormat: 'PDF',
  });

  assert.match(fm, /^---\n/);
  assert.match(fm, /title: "Informe: Estado \\"Alpha\\" 2026"/);
  assert.match(fm, /author: Ana López/);
  assert.match(fm, /created: 2026-05-01/);
  assert.match(fm, /language: es/);
  assert.match(fm, /content_type: informe o estudio/);
  assert.match(fm, /subject: Informe centrado en Estado Alpha/);
  assert.match(fm, /summary: \|\n {2}Primer párrafo descriptivo/);
  assert.match(fm, /\n\n {2}Segundo párrafo centrado/);
  assert.match(fm, /key_points:\n {2}- Consolidar estándares ISO 27001/);
  assert.match(fm, /keywords:\n {2}- arquitectura de sistemas\n {2}- españa/);
  assert.match(fm, /outline:\n {2}- Introducción\n {2}- "Conclusiones: fase final"/);
  assert.match(fm, /entities:\n {2}- ISO 27001\n {2}- RGPD/);
  assert.match(fm, /tables_summary:\n {2}- "Resumen presupuestario/);
  assert.match(fm, /code_languages:\n {2}- typescript/);
  assert.doesNotMatch(fm, /source_format:|source_size_bytes:|pages:|word_count:|char_count:|line_count:|reading_time_min:|headings_count:|tables_count:|code_blocks_count:|formulas_count:|links_count:|images_count:|list_items_count:|converted_at:/);
  assert.match(fm, /\n---$/);
});

test('normalizeLatexDelimiters converts \\( \\) and \\[ \\] outside code blocks', () => {
  const input = [
    'La fórmula \\(a^2 + b^2 = c^2\\) es clásica.',
    '',
    '\\[',
    'E = mc^2',
    '\\]',
    '',
    '```tex',
    '\\(no_tocar\\)',
    '```',
  ].join('\n');

  const out = normalizeLatexDelimiters(input);
  assert.match(out, /\$a\^2 \+ b\^2 = c\^2\$/);
  assert.match(out, /\$\$\nE = mc\^2\n\$\$/);
  assert.match(out, /```tex\n\\\(no_tocar\\\)\n```/);
});

test('cleanMarkdownTypography repairs hyphenated Spanish line breaks and collapses blank lines', () => {
  const input = 'La conver-\nsión local garantiza priva-\ncidad total.\n\n\n\nSiguiente párrafo.';
  const out = cleanMarkdownTypography(input);
  assert.equal(out, 'La conversión local garantiza privacidad total.\n\nSiguiente párrafo.\n');
});

test('formatMarkdownTable aligns columns and escapes pipes', () => {
  const table = formatMarkdownTable([
    ['Nombre', 'Nota'],
    ['A | B', '10'],
  ]);
  assert.match(table, /\| Nombre \| Nota \|/);
  assert.match(table, /\| A \\\| B \| 10   \|/);
});

test('computeMarkdownStats counts words, headings, tables, code blocks and formulas', () => {
  const md = finalizeMarkdownOutput(
    '# Título\n\nTexto con $x=1$ y tabla:\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```ts\nconst a = 1;\n```\n',
    { sourceFile: 'a.txt', sourceFormat: 'TXT' },
    { ...DEFAULT_CONVERSION_OPTIONS, includeFrontmatter: false }
  );
  const stats = computeMarkdownStats(md, 15);
  assert.equal(stats.headings, 1);
  assert.equal(stats.tables, 1);
  assert.equal(stats.codeBlocks, 1);
  assert.equal(stats.formulas, 1);
  assert.ok(stats.words >= 8);
});

test('finalizeMarkdownOutput applies export profiles and sanitizes unsafe links', () => {
  const sampleBody =
    '> **Nota:** Revisar anexo.\n\n<!-- Página 2 -->\n\n[Ir](javascript:alert(1)) y texto limpio.\n';
  const sampleMeta = {
    title: 'Nota Técnica',
    author: 'Jose A. Senso',
    tags: ['pkm', 'notas'],
    aliases: ['Nota Técnica'],
    keywords: ['pkm'],
    sourceFile: 'nota.md',
    sourceFormat: 'MD',
  };

  const obsidianOut = finalizeMarkdownOutput(sampleBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'obsidian',
  });
  assert.match(obsidianOut, /tags:\n {2}- pkm\n {2}- notas/);
  assert.match(obsidianOut, /aliases:\n {2}- Nota Técnica/);
  assert.match(obsidianOut, /> \[!note\] Nota\n> Revisar anexo\./);
  assert.match(obsidianOut, /\[Ir\]\(#enlace-bloqueado\)/);

  const ragOut = finalizeMarkdownOutput(sampleBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'rag',
  });
  assert.doesNotMatch(ragOut, /<!-- Página 2 -->/);
  assert.doesNotMatch(ragOut, /author:/);

  const githubOut = finalizeMarkdownOutput(sampleBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'github',
  });
  assert.match(githubOut, /> \[!NOTE\]\n> Revisar anexo\./);

  const minimalOut = finalizeMarkdownOutput(sampleBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'minimal',
  });
  assert.doesNotMatch(minimalOut, /^---\n/);

  const englishBody =
    '> **Speaker notes:** Highlight key Q4 metrics.\n\n<!-- Page 3 -->\n\nClean summary text.\n';
  const obsidianEn = finalizeMarkdownOutput(englishBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'obsidian',
    uiLocale: 'en',
  });
  assert.match(obsidianEn, /> \[!note\] Speaker notes\n> Highlight key Q4 metrics\./);

  const ragEn = finalizeMarkdownOutput(englishBody, sampleMeta, {
    ...DEFAULT_CONVERSION_OPTIONS,
    exportProfile: 'rag',
    uiLocale: 'en',
  });
  assert.doesNotMatch(ragEn, /<!-- Page 3 -->/);
});

