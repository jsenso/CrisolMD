import type {
  AppLocale,
  ConversionOptions,
  ConversionStats,
  DocumentMetadata,
} from '../types/converter';
import { sanitizeMarkdownUrls } from './security';

function yamlEscape(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ').trim();
  if (/[:#{}[\],&*!|>'"%@`]/.test(cleaned) || /^\s|\s$/.test(cleaned) || /^- /.test(cleaned)) {
    return `"${cleaned.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return cleaned;
}

function pushYamlBlockOrScalar(lines: string[], key: string, value?: string) {
  if (!value) return;
  const trimmed = value.trim();
  if (!trimmed) return;

  if (trimmed.includes('\n') || trimmed.length > 160) {
    lines.push(`${key}: |`);
    const paragraphs = trimmed.split(/\r?\n/);
    for (const para of paragraphs) {
      lines.push(para.length > 0 ? `  ${para}` : '');
    }
  } else {
    lines.push(`${key}: ${yamlEscape(trimmed)}`);
  }
}

function pushYamlList(lines: string[], key: string, values?: string[]) {
  if (!values || values.length === 0) return;
  lines.push(`${key}:`);
  for (const val of values) {
    lines.push(`  - ${yamlEscape(val)}`);
  }
}

export function serializeFrontmatter(
  meta: DocumentMetadata,
  profile: ConversionOptions['exportProfile'] = 'standard'
): string {
  if (profile === 'minimal') return '';

  const lines: string[] = ['---'];
  if (meta.title) lines.push(`title: ${yamlEscape(meta.title)}`);
  if (meta.subtitle) lines.push(`subtitle: ${yamlEscape(meta.subtitle)}`);
  if (meta.author && profile !== 'rag') lines.push(`author: ${yamlEscape(meta.author)}`);
  if (meta.created && profile !== 'rag') lines.push(`created: ${yamlEscape(meta.created)}`);
  if (meta.language) lines.push(`language: ${yamlEscape(meta.language)}`);
  if (meta.contentType) lines.push(`content_type: ${yamlEscape(meta.contentType)}`);
  if (meta.subject) lines.push(`subject: ${yamlEscape(meta.subject)}`);
  pushYamlBlockOrScalar(lines, 'summary', meta.summary);

  if (profile !== 'rag') {
    pushYamlList(lines, 'key_points', meta.keyPoints);
  }

  pushYamlList(lines, 'keywords', meta.keywords);

  if (profile === 'obsidian') {
    pushYamlList(lines, 'tags', meta.tags);
    pushYamlList(lines, 'aliases', meta.aliases);
  } else if (meta.tags && meta.tags.length > 0) {
    pushYamlList(lines, 'tags', meta.tags);
  }

  if (profile === 'standard' || profile === 'obsidian') {
    pushYamlList(lines, 'outline', meta.outline);
  }

  pushYamlList(lines, 'entities', meta.entities);

  if (profile !== 'rag') {
    pushYamlList(lines, 'tables_summary', meta.tablesSummary);
    pushYamlList(lines, 'code_languages', meta.codeLanguages);
    pushYamlList(lines, 'references', meta.references);
  }

  if (lines.length === 1) return '';
  lines.push('---');
  return lines.join('\n');
}

export function normalizeLatexDelimiters(markdown: string): string {
  const segments = splitByCodeFences(markdown);
  return segments
    .map((seg) => {
      if (seg.isCode) return seg.content;
      let text = seg.content;
      text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => {
        const trimmed = inner.trim();
        return `\n$$\n${trimmed}\n$$\n`;
      });
      text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => {
        return `$${inner.trim()}$`;
      });
      text = text.replace(/\$\$\s*([^\n$]+?)\s*\$\$/g, (_m, inner: string) => {
        return `\n$$\n${inner.trim()}\n$$\n`;
      });
      return text;
    })
    .join('');
}

export function cleanMarkdownTypography(markdown: string): string {
  const segments = splitByCodeFences(markdown);
  const cleaned = segments
    .map((seg) => {
      if (seg.isCode) return seg.content;
      let text = seg.content.replace(/\r\n/g, '\n').replace(/\u00A0/g, ' ');
      text = text.replace(/([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ])-\n([a-záéíóúüñ])/g, '$1$2');
      text = text
        .split('\n')
        .map((line) => (line.endsWith('  ') ? line.trimEnd() + '  ' : line.trimEnd()))
        .join('\n');
      text = text.replace(/\n{3,}/g, '\n\n');
      return text;
    })
    .join('');

  return cleaned.trim() + '\n';
}

function applyProfileFormatting(markdown: string, profile: ConversionOptions['exportProfile']): string {
  if (profile === 'obsidian') {
    return markdown.replace(
      /^>\s*\*\*(Notas del orador|Speaker notes|Nota|Note|Aviso|Notice):\*\*\s*/gm,
      '> [!note] $1\n> '
    );
  }
  if (profile === 'github') {
    return markdown.replace(
      /^>\s*\*\*(Notas del orador|Speaker notes|Nota|Note|Aviso|Notice):\*\*\s*/gm,
      '> [!NOTE]\n> '
    );
  }
  if (profile === 'rag') {
    return markdown
      .replace(/^<!--\s*(?:Página|Page)\s+\d+\s*-->\s*\n?/gm, '')
      .replace(/\n{3,}/g, '\n\n');
  }
  return markdown;
}

export function formatMarkdownTable(
  rows: string[][],
  hasHeader = true,
  uiLocale: AppLocale = 'es'
): string {
  if (!rows.length) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return '';

  const normalized = rows.map((row) => {
    const padded: string[] = [];
    for (let i = 0; i < colCount; i++) {
      const cell = (row[i] ?? '')
        .replace(/\r?\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim();
      padded.push(cell);
    }
    return padded;
  });

  const colWidths = Array.from({ length: colCount }, (_, colIdx) => {
    return Math.max(
      3,
      ...normalized.map((r) => r[colIdx].length)
    );
  });

  const formatRow = (cells: string[]) =>
    '| ' +
    cells.map((cell, i) => cell.padEnd(colWidths[i], ' ')).join(' | ') +
    ' |';

  const header = hasHeader
    ? normalized[0]
    : Array.from({ length: colCount }, (_, i) =>
        uiLocale === 'en' ? `Column ${i + 1}` : `Columna ${i + 1}`
      );
  const body = hasHeader ? normalized.slice(1) : normalized;
  const separator =
    '| ' + colWidths.map((w) => '-'.repeat(w)).join(' | ') + ' |';

  return [formatRow(header), separator, ...body.map(formatRow)].join('\n');
}

export function computeMarkdownStats(markdown: string, durationMs: number): ConversionStats {
  const withoutFrontmatter = markdown.replace(/^---\n[\s\S]*?\n---\n*/, '');
  const lines = markdown ? markdown.split(/\r?\n/).length : 0;
  const characters = markdown.length;
  const wordsMatch = withoutFrontmatter.trim().match(/\S+/g);
  const words = wordsMatch ? wordsMatch.length : 0;

  const headings = (withoutFrontmatter.match(/^#{1,6}\s+.+/gm) ?? []).length;
  const codeBlocks = Math.floor((withoutFrontmatter.match(/^```/gm) ?? []).length / 2);
  const tables = (withoutFrontmatter.match(/^\|(?:\s*:?-{1,}:?\s*\|)+$/gm) ?? []).length;

  const nonCode = splitByCodeFences(withoutFrontmatter)
    .filter((s) => !s.isCode)
    .map((s) => s.content)
    .join('\n');
  const displayFormulas = (nonCode.match(/\$\$[\s\S]+?\$\$/g) ?? []).length;
  const withoutDisplay = nonCode.replace(/\$\$[\s\S]+?\$\$/g, '');
  const inlineFormulas = (withoutDisplay.match(/(?<!\\)\$[^$\n]+?(?<!\\)\$/g) ?? []).length;

  return {
    words,
    lines,
    characters,
    tables,
    headings,
    codeBlocks,
    formulas: displayFormulas + inlineFormulas,
    durationMs: Math.max(1, Math.round(durationMs)),
  };
}

export function finalizeMarkdownOutput(
  rawBody: string,
  meta: DocumentMetadata,
  options: ConversionOptions
): string {
  let result = sanitizeMarkdownUrls(rawBody);
  if (options.normalizeLatex) {
    result = normalizeLatexDelimiters(result);
  }
  result = applyProfileFormatting(result, options.exportProfile);
  if (options.cleanTypography) {
    result = cleanMarkdownTypography(result);
  } else {
    result = result.trim() + '\n';
  }
  if (options.includeFrontmatter && options.exportProfile !== 'minimal') {
    const fm = serializeFrontmatter(meta, options.exportProfile);
    if (fm) {
      return `${fm}\n\n${result}`;
    }
  }
  return result;
}

interface FenceSegment {
  isCode: boolean;
  content: string;
}

export function splitByCodeFences(markdown: string): FenceSegment[] {
  const lines = markdown.split('\n');
  const segments: FenceSegment[] = [];
  let buffer: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isFenceToggle = /^\s*```/.test(line);
    if (isFenceToggle) {
      if (!inFence) {
        if (buffer.length > 0) {
          segments.push({ isCode: false, content: buffer.join('\n') + '\n' });
          buffer = [];
        }
        inFence = true;
        buffer.push(line);
      } else {
        buffer.push(line);
        segments.push({ isCode: true, content: buffer.join('\n') + (i < lines.length - 1 ? '\n' : '') });
        buffer = [];
        inFence = false;
      }
    } else {
      buffer.push(line);
    }
  }

  if (buffer.length > 0) {
    segments.push({ isCode: inFence, content: buffer.join('\n') });
  }

  return segments;
}

export function formatBytes(bytes: number, uiLocale: AppLocale = 'es'): string {
  if (bytes < 1024) return `${bytes} B`;
  const dec = uiLocale === 'en' ? '.' : ',';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', dec)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', dec)} MB`;
}
