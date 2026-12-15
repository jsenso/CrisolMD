import type { AppLocale, ConversionOptions, DocumentMetadata } from '../types/converter';
import { formatMarkdownTable } from './postProcess';

const CODE_EXTENSIONS: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  rb: 'ruby',
  php: 'php',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  bat: 'bat',
  cmd: 'bat',
  css: 'css',
  scss: 'scss',
  less: 'less',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  ini: 'ini',
  xml: 'xml',
  svg: 'xml',
  dockerfile: 'dockerfile',
  graphql: 'graphql',
  r: 'r',
  tex: 'latex',
};

export function detectDelimiter(sample: string): string {
  const firstLines = sample.split(/\r?\n/).slice(0, 8).filter((l) => l.trim().length > 0);
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = firstLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      return count;
    });
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    if (min > 0) {
      const consistency = min === max ? min * 2 : min;
      if (consistency > bestScore) {
        bestScore = consistency;
        best = delim;
      }
    }
  }
  return best;
}

export function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function csvToMarkdown(
  text: string,
  ext: string,
  filename: string,
  uiLocale: AppLocale = 'es'
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const delimiter = ext === 'tsv' ? '\t' : detectDelimiter(text);
  const rows = parseCsvRows(text, delimiter);
  const baseTitle = filename.replace(/\.[^.]+$/, '');
  const en = uiLocale === 'en';
  if (rows.length === 0) {
    return {
      markdown: `# ${baseTitle}\n\n${en ? '*Empty file.*' : '*Archivo vacío.*'}\n`,
      meta: { title: baseTitle },
    };
  }
  const table = formatMarkdownTable(rows, true, uiLocale);
  const dataCount = Math.max(0, rows.length - 1);
  return {
    markdown: `# ${baseTitle}\n\n${table}\n\n${
      en
        ? `*${dataCount} rows · ${rows[0].length} columns*`
        : `*${dataCount} filas · ${rows[0].length} columnas*`
    }\n`,
    meta: { title: baseTitle },
  };
}

export function jsonToMarkdown(
  text: string,
  filename: string,
  uiLocale: AppLocale = 'es'
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const baseTitle = filename.replace(/\.[^.]+$/, '');
  const en = uiLocale === 'en';
  try {
    const parsed: unknown = JSON.parse(text);
    const parts: string[] = [`# ${baseTitle}`];

    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
      const keySet = new Set<string>();
      for (const item of parsed.slice(0, 100)) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          Object.keys(item as Record<string, unknown>).forEach((k) => keySet.add(k));
        }
      }
      const headers = Array.from(keySet);
      if (headers.length > 0 && headers.length <= 12) {
        const rows = [
          headers,
          ...parsed.map((item) =>
            headers.map((h) => {
              const val = (item as Record<string, unknown>)[h];
              if (val === null || val === undefined) return '';
              if (typeof val === 'object') return JSON.stringify(val);
              return String(val);
            })
          ),
        ];
        parts.push(
          '',
          en ? `## Records (${parsed.length})` : `## Registros (${parsed.length})`,
          '',
          formatMarkdownTable(rows, true, uiLocale)
        );
      }
    } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed as Record<string, unknown>);
      const scalarRows: string[][] = [en ? ['Key', 'Value'] : ['Clave', 'Valor']];
      const nestedSections: string[] = [];

      for (const [key, val] of entries) {
        if (val === null || typeof val !== 'object') {
          scalarRows.push([key, val === null ? 'null' : String(val)]);
        } else {
          nestedSections.push(`## ${key}\n\n\`\`\`json\n${JSON.stringify(val, null, 2)}\n\`\`\``);
        }
      }
      if (scalarRows.length > 1) {
        parts.push(
          '',
          en ? '## Key properties' : '## Propiedades principales',
          '',
          formatMarkdownTable(scalarRows, true, uiLocale)
        );
      }
      if (nestedSections.length > 0) {
        parts.push('', ...nestedSections);
      }
    }

    parts.push(
      '',
      en ? '## JSON source' : '## Fuente JSON',
      '',
      `\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``
    );
    return {
      markdown: parts.join('\n') + '\n',
      meta: { title: baseTitle },
    };
  } catch {
    return {
      markdown: `# ${baseTitle}\n\n\`\`\`json\n${text.trim()}\n\`\`\`\n`,
      meta: { title: baseTitle },
    };
  }
}

const WIN1252_EXTRA: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
  0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

function decodeRtfHexBytes(bytes: number[], codepage: number): string {
  if (bytes.length === 0) return '';
  const arr = new Uint8Array(bytes);
  if (codepage === 65001) {
    return new TextDecoder('utf-8', { fatal: false }).decode(arr);
  }
  if (codepage === 10000) {
    try {
      return new TextDecoder('macintosh').decode(arr);
    } catch {
      // fallback below
    }
  }
  // If sequence is valid multi-byte UTF-8 (common when RTF omits \ansicpg65001), prefer UTF-8
  if (bytes.some((b) => b >= 0xc2)) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(arr);
    } catch {
      // Not UTF-8, fall back to Windows-1252
    }
  }
  let res = '';
  for (const code of bytes) {
    res += WIN1252_EXTRA[code] ?? String.fromCharCode(code);
  }
  return res;
}

export function rtfToMarkdown(
  rtf: string,
  filename: string
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const baseTitle = filename.replace(/\.[^.]+$/, '');
  const skipDestinations = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer',
    'headerl', 'headerr', 'headerf', 'footerl', 'footerr', 'footerf', 'fldinst', 'themedata',
    'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'listtable', 'listoverridetable',
  ]);

  interface RtfState {
    bold: boolean;
    italic: boolean;
    fs: number;
    uc: number;
    skip: boolean;
  }

  const stack: RtfState[] = [{ bold: false, italic: false, fs: 24, uc: 1, skip: false }];
  let current: RtfState = { ...stack[0] };
  let codepage = 1252;
  let out = '';
  let skipChars = 0;
  let pendingHexBytes: number[] = [];

  const flushHex = () => {
    if (pendingHexBytes.length > 0) {
      out += decodeRtfHexBytes(pendingHexBytes, codepage);
      pendingHexBytes = [];
    }
  };

  const setStyle = (targetBold: boolean, targetItalic: boolean) => {
    flushHex();
    if (current.italic && !targetItalic) out += '*';
    if (current.bold && !targetBold) out += '**';
    if (!current.bold && targetBold) out += '**';
    if (!current.italic && targetItalic) out += '*';
  };

  let i = 0;
  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === '{') {
      flushHex();
      stack.push({ ...current });
      i++;
      continue;
    }
    if (ch === '}') {
      flushHex();
      const prev = stack.pop();
      if (prev) {
        if (!current.skip) {
          setStyle(prev.bold, prev.italic);
        }
        current = prev;
      }
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      const next = rtf[i + 1];
      if (!next) break;
      if (next === '\\' || next === '{' || next === '}') {
        flushHex();
        if (!current.skip) {
          if (skipChars > 0) skipChars--;
          else out += next;
        }
        i += 2;
        continue;
      }
      if (next === '*') {
        flushHex();
        // Keep {\*\ud ...} Unicode destination inside {\*\upr ...}; skip other ignorable destinations
        const ahead = rtf.slice(i + 2, i + 12);
        if (/^\\ud(?![a-zA-Z])/.test(ahead)) {
          current.skip = false;
        } else {
          current.skip = true;
        }
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4);
        const code = parseInt(hex, 16);
        if (!Number.isNaN(code) && !current.skip) {
          if (skipChars > 0) {
            skipChars--;
          } else {
            pendingHexBytes.push(code);
          }
        }
        i += 4;
        continue;
      }
      flushHex();
      if (next === '~') {
        if (!current.skip) out += ' ';
        i += 2;
        continue;
      }
      if (next === '-' || next === '_') {
        if (!current.skip) out += '-';
        i += 2;
        continue;
      }
      const match = rtf.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (match) {
        const word = match[1];
        const param = match[2] !== undefined ? parseInt(match[2], 10) : undefined;
        i += 1 + match[0].length;

        if (word === 'ansicpg' && param !== undefined) {
          codepage = param;
          continue;
        }
        if (word === 'mac') {
          codepage = 10000;
          continue;
        }
        if (word === 'upr') {
          // Inside \upr{ANSI}{\*\ud{UNICODE}}, skip the ANSI part and render \ud
          continue;
        }
        if (skipDestinations.has(word)) {
          current.skip = true;
          continue;
        }
        if (current.skip) continue;

        if (word === 'u' && param !== undefined) {
          const codePoint = param < 0 ? param + 65536 : param;
          out += String.fromCharCode(codePoint);
          skipChars = current.uc;
        } else if (word === 'uc' && param !== undefined) {
          current.uc = param;
        } else if (word === 'par' || word === 'line') {
          if (current.italic) { out += '*'; current.italic = false; }
          if (current.bold) { out += '**'; current.bold = false; }
          out += word === 'par' ? '\n\n' : '  \n';
        } else if (word === 'tab') {
          out += '\t';
        } else if (word === 'b') {
          const nextBold = param !== 0;
          setStyle(nextBold, current.italic);
          current.bold = nextBold;
        } else if (word === 'i') {
          const nextItalic = param !== 0;
          setStyle(current.bold, nextItalic);
          current.italic = nextItalic;
        } else if (word === 'fs' && param !== undefined) {
          current.fs = param;
        } else if (word === 'emdash') {
          out += '—';
        } else if (word === 'endash') {
          out += '–';
        } else if (word === 'bullet') {
          out += '- ';
        }
        continue;
      }
      i += 2;
      continue;
    }

    flushHex();
    if (!current.skip) {
      if (skipChars > 0) {
        skipChars--;
      } else {
        out += ch;
      }
    }
    i++;
  }

  flushHex();

  const cleaned = out
    .replace(/\*{4}/g, '')
    .replace(/\*\*\s+\*\*/g, ' ')
    .replace(/(?<!\*)\*\s+\*(?!\*)/g, ' ')
    .replace(/^[•·]\s*/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .normalize('NFC');

  return {
    markdown: `# ${baseTitle}\n\n${cleaned}\n`.normalize('NFC'),
    meta: { title: baseTitle.normalize('NFC') },
  };
}

export function plainTextToMarkdown(
  text: string,
  ext: string,
  filename: string,
  options: ConversionOptions
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const baseTitle = filename.replace(/\.[^.]+$/, '');
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

  if (ext === 'md' || ext === 'markdown') {
    const firstH1 = clean.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return {
      markdown: clean,
      meta: { title: firstH1 || baseTitle },
    };
  }

  const codeLang = CODE_EXTENSIONS[ext];
  if (codeLang) {
    return {
      markdown: `# ${filename}\n\n\`\`\`${codeLang}\n${clean.trimEnd()}\n\`\`\`\n`,
      meta: { title: filename },
    };
  }

  // Plain text / log intelligent structuring
  const lines = clean.split('\n');
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];

    if (options.detectHeadings && next && /^={3,}\s*$/.test(next) && line.trim()) {
      out.push(`# ${line.trim()}`);
      i++;
      continue;
    }
    if (options.detectHeadings && next && /^-{3,}\s*$/.test(next) && line.trim()) {
      out.push(`## ${line.trim()}`);
      i++;
      continue;
    }

    const bulletMatch = line.match(/^\s*[•▪◦*]\s+(.+)$/);
    if (bulletMatch) {
      out.push(`- ${bulletMatch[1]}`);
      continue;
    }

    if (
      options.detectHeadings &&
      i > 0 &&
      line.trim().length >= 4 &&
      line.trim().length <= 65 &&
      /^[A-ZÁÉÍÓÚÜÑ0-9\s.:_-]+$/.test(line.trim()) &&
      /[A-ZÁÉÍÓÚÜÑ]{3,}/.test(line.trim()) &&
      lines[i - 1].trim() === ''
    ) {
      out.push(`## ${line.trim()}`);
      continue;
    }

    out.push(line);
  }

  const body = out.join('\n').trim();
  const hasH1 = /^#\s+/m.test(body);
  return {
    markdown: hasH1 ? `${body}\n` : `# ${baseTitle}\n\n${body}\n`,
    meta: { title: baseTitle },
  };
}
