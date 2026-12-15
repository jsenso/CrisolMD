import type { AppLocale, ConversionOptions, DocumentMetadata, ExtractedAsset } from '../types/converter';
import { decodeTextBuffer } from './encoding';
import { formatMarkdownTable } from './postProcess';
import { INPUT_SECURITY_LIMITS, isSafeMarkdownUri } from './security';

// ============================================================================
// 1. Jupyter Notebook (.ipynb)
// ============================================================================

interface IpynbCell {
  cell_type?: string;
  source?: string | string[];
  outputs?: Array<{
    output_type?: string;
    text?: string | string[];
    data?: Record<string, string | string[]>;
    ename?: string;
    evalue?: string;
  }>;
}

interface IpynbDocument {
  metadata?: {
    kernelspec?: { language?: string; display_name?: string };
    language_info?: { name?: string };
    title?: string;
    authors?: Array<{ name?: string }>;
  };
  cells?: IpynbCell[];
}

function joinCellLines(raw?: string | string[]): string {
  if (!raw) return '';
  return Array.isArray(raw) ? raw.join('') : String(raw);
}

export function ipynbToMarkdown(
  text: string,
  filename: string,
  uiLocale: AppLocale = 'es'
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const en = uiLocale === 'en';
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  let nb: IpynbDocument;
  try {
    nb = JSON.parse(text.replace(/^\uFEFF/, '')) as IpynbDocument;
  } catch {
    throw new Error(
      en
        ? 'Invalid .ipynb file: does not contain valid Jupyter JSON.'
        : 'Archivo .ipynb inválido: no contiene JSON válido de Jupyter.'
    );
  }

  const rawLang =
    nb.metadata?.kernelspec?.language ||
    nb.metadata?.language_info?.name ||
    'python';
  const lang = rawLang.replace(/[^a-zA-Z0-9_+-]/g, '') || 'python';
  const title = nb.metadata?.title?.trim() || baseTitle;
  const author = nb.metadata?.authors?.map((a) => a.name).filter(Boolean).join(', ') || undefined;

  const sections: string[] = [];
  const cells = nb.cells ?? [];

  for (const cell of cells) {
    const src = joinCellLines(cell.source).trimEnd();
    if (!src.trim()) continue;

    if (cell.cell_type === 'markdown' || cell.cell_type === 'raw') {
      sections.push(src.trim());
    } else if (cell.cell_type === 'code') {
      const longestRun = (src.match(/`{3,}/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
      const fence = '`'.repeat(Math.max(3, longestRun + 1));
      sections.push(`${fence}${lang}\n${src}\n${fence}`);

      const outBlocks: string[] = [];
      for (const out of cell.outputs ?? []) {
        if (out.output_type === 'stream') {
          const t = joinCellLines(out.text).trim();
          if (t) outBlocks.push(t);
        } else if (out.output_type === 'error') {
          outBlocks.push(`${out.ename || 'Error'}: ${out.evalue || ''}`.trim());
        } else if (out.data) {
          const plain = joinCellLines(out.data['text/plain']).trim();
          if (plain && plain.length <= 1800) {
            outBlocks.push(plain);
          }
        }
      }

      if (outBlocks.length > 0) {
        const preview = outBlocks.join('\n').slice(0, 1500);
        sections.push(
          `> **${en ? 'Output' : 'Salida'}:**\n>\n> \`\`\`text\n> ${preview.split('\n').join('\n> ')}\n> \`\`\``
        );
      }
    }
  }

  let body = sections.join('\n\n');
  if (!/^#\s+/m.test(body)) {
    body = `# ${title}\n\n${body}`;
  }

  return {
    markdown: body.trim().normalize('NFC') + '\n',
    meta: { title, author },
  };
}

// ============================================================================
// 2. Email (.eml) RFC-2047 / MIME parser
// ============================================================================

export function decodeMimeHeaderWord(input: string): string {
  return input.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_m, charset: string, enc: string, payload: string) => {
    try {
      const upperEnc = enc.toUpperCase();
      let bytes: Uint8Array;
      if (upperEnc === 'B') {
        const bin = atob(payload.replace(/\s+/g, ''));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else {
        const qp = payload.replace(/_/g, ' ');
        const rawBytes: number[] = [];
        for (let i = 0; i < qp.length; i++) {
          if (qp[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(qp.slice(i + 1, i + 3))) {
            rawBytes.push(parseInt(qp.slice(i + 1, i + 3), 16));
            i += 2;
          } else {
            rawBytes.push(qp.charCodeAt(i));
          }
        }
        bytes = new Uint8Array(rawBytes);
      }
      const normCharset = charset.toLowerCase().includes('iso-8859') || charset.toLowerCase().includes('1252')
        ? 'windows-1252'
        : 'utf-8';
      return new TextDecoder(normCharset).decode(bytes);
    } catch {
      return payload;
    }
  }).normalize('NFC');
}

export function decodeQuotedPrintable(text: string, charset = 'utf-8'): string {
  const joined = text.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = joined.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        const encoded = new TextEncoder().encode(joined[i]);
        for (const b of encoded) bytes.push(b);
      }
    }
  }
  const normCharset = charset.toLowerCase().includes('iso-8859') || charset.toLowerCase().includes('1252')
    ? 'windows-1252'
    : 'utf-8';
  return new TextDecoder(normCharset).decode(new Uint8Array(bytes)).normalize('NFC');
}

function parseMimeHeaders(headerBlock: string): Record<string, string> {
  const unfolded = headerBlock.replace(/\r?\n([ \t]+)/g, ' ');
  const headers: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = decodeMimeHeaderWord(line.slice(idx + 1).trim());
    if (key) headers[key] = val;
  }
  return headers;
}

function decodePartBody(rawBody: string, headers: Record<string, string>): string {
  const cType = headers['content-type'] || '';
  const charsetMatch = cType.match(/charset=["']?([^;"'\s]+)/i);
  const charset = charsetMatch?.[1] || 'utf-8';
  const encoding = (headers['content-transfer-encoding'] || '').toLowerCase();

  if (encoding === 'base64') {
    try {
      const bin = atob(rawBody.replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return decodeTextBuffer(bytes);
    } catch {
      return rawBody;
    }
  }
  if (encoding === 'quoted-printable') {
    return decodeQuotedPrintable(rawBody, charset);
  }
  return rawBody.normalize('NFC');
}

export function emlToMarkdown(
  buffer: ArrayBuffer,
  filename: string,
  htmlConverter?: (html: string) => string,
  uiLocale: AppLocale = 'es'
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const raw = decodeTextBuffer(buffer);
  const splitMatch = raw.match(/\r?\n\r?\n/);
  const headerPart = splitMatch ? raw.slice(0, splitMatch.index) : raw;
  const bodyPart = splitMatch ? raw.slice((splitMatch.index ?? 0) + splitMatch[0].length) : '';

  const headers = parseMimeHeaders(headerPart);
  const subject = headers['subject'] || filename.replace(/\.[^.]+$/, '');
  const from = headers['from'];
  const to = headers['to'];
  const dateRaw = headers['date'];

  let parsedDate: string | undefined;
  if (dateRaw) {
    const d = new Date(dateRaw);
    if (!Number.isNaN(d.getTime())) {
      parsedDate = d.toISOString().slice(0, 10);
    }
  }

  const contentType = headers['content-type'] || 'text/plain';
  const boundaryMatch = contentType.match(/boundary=["']?([^"';\s]+)/i);

  let plainBody = '';
  let htmlBody = '';
  const attachments: string[] = [];

  let totalParts = 0;

  const extractParts = (rawMime: string, boundary: string, depth = 0) => {
    if (
      depth >= INPUT_SECURITY_LIMITS.maxEmailMimeDepth ||
      totalParts >= INPUT_SECURITY_LIMITS.maxEmailMimeParts
    ) {
      return;
    }
    const segments = rawMime.split(`--${boundary}`);
    for (const seg of segments) {
      if (totalParts >= INPUT_SECURITY_LIMITS.maxEmailMimeParts) break;
      const trimmed = seg.trim();
      if (!trimmed || trimmed === '--') continue;
      totalParts++;
      const partSplit = trimmed.match(/\r?\n\r?\n/);
      if (!partSplit) continue;
      const pHeaderText = trimmed.slice(0, partSplit.index);
      const pBodyText = trimmed.slice((partSplit.index ?? 0) + partSplit[0].length);
      const pHeaders = parseMimeHeaders(pHeaderText);
      const pType = (pHeaders['content-type'] || 'text/plain').toLowerCase();
      const disp = pHeaders['content-disposition'] || '';

      const nestedBoundary = pType.match(/boundary=["']?([^"';\s]+)/i);
      if (nestedBoundary && nestedBoundary[1] && nestedBoundary[1] !== boundary) {
        extractParts(pBodyText, nestedBoundary[1], depth + 1);
        continue;
      }

      const nameMatch =
        disp.match(/filename=["']?([^"';\n]+)/i) ||
        pType.match(/name=["']?([^"';\n]+)/i);
      if (disp.toLowerCase().includes('attachment') && nameMatch) {
        attachments.push(decodeMimeHeaderWord(nameMatch[1].trim()));
        continue;
      }

      if (pType.includes('text/html') && !htmlBody) {
        htmlBody = decodePartBody(pBodyText, pHeaders);
      } else if (pType.includes('text/plain') && !plainBody) {
        plainBody = decodePartBody(pBodyText, pHeaders);
      }
    }
  };

  if (boundaryMatch) {
    extractParts(bodyPart, boundaryMatch[1], 0);
  } else if (contentType.toLowerCase().includes('text/html')) {
    htmlBody = decodePartBody(bodyPart, headers);
  } else {
    plainBody = decodePartBody(bodyPart, headers);
  }

  let bodyMarkdown = plainBody.trim();
  if (htmlBody && htmlConverter) {
    bodyMarkdown = htmlConverter(htmlBody).trim() || bodyMarkdown;
  } else if (!bodyMarkdown && htmlBody) {
    bodyMarkdown = htmlBody
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .trim();
  }

  const en = uiLocale === 'en';
  const headerRows: string[] = [];
  if (from) headerRows.push(`- **${en ? 'From' : 'De'}:** ${from}`);
  if (to) headerRows.push(`- **${en ? 'To' : 'Para'}:** ${to}`);
  if (dateRaw) headerRows.push(`- **${en ? 'Date' : 'Fecha'}:** ${dateRaw}`);
  if (attachments.length > 0) {
    headerRows.push(`- **${en ? 'Attachments' : 'Adjuntos'}:** ${attachments.join(', ')}`);
  }

  const sections: string[] = [`# ${subject}`];
  if (headerRows.length > 0) {
    sections.push(headerRows.join('\n'));
  }
  if (bodyMarkdown) {
    sections.push(bodyMarkdown);
  }

  return {
    markdown: sections.join('\n\n').normalize('NFC') + '\n',
    meta: {
      title: subject,
      author: from,
      created: parsedDate,
    },
  };
}

// ============================================================================
// 3. OpenDocument Text (.odt) XML parser
// ============================================================================

export function parseOdtContent(
  contentXml: string,
  metaXml: string | undefined,
  filename: string,
  options: ConversionOptions,
  imagePathMap: Map<string, ExtractedAsset>
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  let title = baseTitle;
  let author: string | undefined;
  let created: string | undefined;
  let language: string | undefined;

  if (metaXml) {
    try {
      const mDoc = new DOMParser().parseFromString(metaXml, 'application/xml');
      const getTag = (tag: string) => mDoc.getElementsByTagName(tag)[0]?.textContent?.trim();
      title = getTag('dc:title') || title;
      author = getTag('dc:creator') || getTag('meta:initial-creator') || undefined;
      created = getTag('dc:date')?.slice(0, 10) || undefined;
      language = getTag('dc:language') || undefined;
    } catch {
      // Optional meta.xml
    }
  }

  const doc = new DOMParser().parseFromString(contentXml, 'application/xml');
  const body = doc.getElementsByTagName('office:text')[0] || doc.documentElement;
  const blocks: string[] = [];

  const extractInlineText = (el: Element): string => {
    let out = '';
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.textContent || '';
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const child = node as Element;
        const name = child.localName || child.nodeName;
        if (name === 's') {
          const count = parseInt(child.getAttribute('text:c') || '1', 10) || 1;
          out += ' '.repeat(count);
        } else if (name === 'tab') {
          out += ' ';
        } else if (name === 'line-break') {
          out += '\n';
        } else if (name === 'a') {
          const href = child.getAttribute('xlink:href') || '';
          const label = extractInlineText(child).trim() || href;
          if (!href) {
            out += label;
          } else {
            out += isSafeMarkdownUri(href) ? `[${label}](${href})` : `[${label}](#enlace-bloqueado)`;
          }
        } else if (name === 'image') {
          const href = child.getAttribute('xlink:href') || '';
          const mapped = imagePathMap.get(href);
          if (mapped) {
            out += `![imagen](${mapped.path})`;
          }
        } else {
          out += extractInlineText(child);
        }
      }
    }
    return out.normalize('NFC');
  };

  const processNode = (node: Element, listDepth = 0) => {
    const local = node.localName || node.nodeName;

    if (local === 'h') {
      const level = Math.min(6, Math.max(1, parseInt(node.getAttribute('text:outline-level') || '1', 10) || 1));
      const text = extractInlineText(node).trim();
      if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
      return;
    }

    if (local === 'p') {
      const text = extractInlineText(node).trim();
      if (text) blocks.push(text);
      return;
    }

    if (local === 'list') {
      for (const item of Array.from(node.children)) {
        if ((item.localName || item.nodeName) === 'list-item') {
          for (const sub of Array.from(item.children)) {
            const subName = sub.localName || sub.nodeName;
            if (subName === 'p' || subName === 'h') {
              const text = extractInlineText(sub).trim();
              if (text) {
                blocks.push(`${'  '.repeat(listDepth)}- ${text}`);
              }
            } else if (subName === 'list') {
              processNode(sub, listDepth + 1);
            }
          }
        }
      }
      return;
    }

    if (local === 'table' && options.gfmTables) {
      const rows: string[][] = [];
      for (const tr of Array.from(node.getElementsByTagName('table:table-row'))) {
        const cells = Array.from(tr.getElementsByTagName('table:table-cell')).map((tc) =>
          extractInlineText(tc).replace(/\s+/g, ' ').trim()
        );
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        blocks.push(formatMarkdownTable(rows, true, options.uiLocale ?? 'es'));
      }
      return;
    }

    for (const child of Array.from(node.children)) {
      processNode(child, listDepth);
    }
  };

  for (const child of Array.from(body.children)) {
    processNode(child, 0);
  }

  let bodyMd = blocks.join('\n\n').trim();
  if (!/^#\s+/m.test(bodyMd)) {
    bodyMd = `# ${title}\n\n${bodyMd}`;
  }

  return {
    markdown: bodyMd.normalize('NFC') + '\n',
    meta: { title, author, created, language },
  };
}
