import type { ConversionOptions, DocumentMetadata } from '../types/converter';
import { formatMarkdownTable } from './postProcess';

export interface PdfTextSpan {
  str: string;
  x: number;
  y: number; // baseline from bottom in PDF coordinates
  width: number;
  height: number;
  fontName: string;
  isBold?: boolean;
  isItalic?: boolean;
  isMono?: boolean;
}

export interface PdfPageInput {
  pageNumber: number;
  spans: PdfTextSpan[];
}

interface PdfLine {
  y: number;
  spans: PdfTextSpan[];
  text: string;
  minX: number;
  fontSize: number;
  isBold: boolean;
  isMono: boolean;
}

const FLOATING_ACCENT_TO_COMBINING: Record<string, string> = {
  '\u00B4': '\u0301', // acute accent ´
  '\u02CA': '\u0301', // modifier letter acute ˊ
  '\u0301': '\u0301',
  '`': '\u0300',
  '\u02CB': '\u0300', // modifier letter grave ˋ
  '\u0300': '\u0300',
  '~': '\u0303',
  '\u02DC': '\u0303', // small tilde ˜
  '\u0303': '\u0303',
  '\u00A8': '\u0308', // diaeresis ¨
  '\u0308': '\u0308',
  '^': '\u0302',
  '\u02C6': '\u0302', // modifier letter circumflex ˆ
  '\u0302': '\u0302',
};

const COMBINABLE_BASE_REGEX = /[aeiouAEIOUnNcC]/;

function isFloatingAccentSpan(str: string): string | null {
  const trimmed = str.trim();
  if (trimmed.length !== 1) return null;
  return FLOATING_ACCENT_TO_COMBINING[trimmed] ?? null;
}

function mergeFloatingAccentSpans(spans: PdfTextSpan[]): PdfTextSpan[] {
  const accentIndices = new Set<number>();
  const result = spans.map((s) => ({ ...s, str: s.str.normalize('NFC') }));

  for (let i = 0; i < result.length; i++) {
    const combining = isFloatingAccentSpan(result[i].str);
    if (!combining) continue;

    const acc = result[i];
    const accCenterX = acc.x + (acc.width || 4) / 2;

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let j = 0; j < result.length; j++) {
      if (i === j || isFloatingAccentSpan(result[j].str) !== null) continue;
      const target = result[j];
      const baseH = target.height || 11;
      const dy = acc.y - target.y;
      // Floating accent sits near baseline or slightly above the base glyph
      if (dy < -baseH * 0.35 || dy > baseH * 0.95) continue;

      const targetWidth = Math.max(target.width, target.str.length * baseH * 0.45);
      const minX = target.x - baseH * 0.35;
      const maxX = target.x + targetWidth + baseH * 0.35;
      if (accCenterX < minX || accCenterX > maxX) continue;

      const dist = Math.abs(dy) + Math.abs(accCenterX - (target.x + targetWidth / 2)) * 0.25;
      if (dist < bestScore) {
        bestScore = dist;
        bestIdx = j;
      }
    }

    if (bestIdx !== -1) {
      const target = result[bestIdx];
      const chars = Array.from(target.str);
      if (chars.length === 1 && COMBINABLE_BASE_REGEX.test(chars[0])) {
        target.str = (chars[0] + combining).normalize('NFC');
        accentIndices.add(i);
      } else if (chars.length > 1) {
        const targetWidth = Math.max(target.width, chars.length * (target.height || 11) * 0.45);
        const rel = Math.max(0, Math.min(0.999, (accCenterX - target.x) / Math.max(1, targetWidth)));
        const charIdx = Math.min(chars.length - 1, Math.floor(rel * chars.length));
        if (COMBINABLE_BASE_REGEX.test(chars[charIdx])) {
          chars[charIdx] = (chars[charIdx] + combining).normalize('NFC');
          target.str = chars.join('');
          accentIndices.add(i);
        }
      }
    }
  }

  return result.filter((_s, idx) => !accentIndices.has(idx));
}

function normalizeInlineDiacritics(text: string): string {
  // Normalize NFD combining marks first
  let out = text.normalize('NFC');
  // Merge stray acute/diaeresis/tilde modifier glyphs adjacent to Spanish vowels/n
  out = out.replace(/([aeiouAEIOU])\s*[\u00B4\u02CA]/g, (_m, ch: string) =>
    (ch + '\u0301').normalize('NFC')
  );
  out = out.replace(/[\u00B4\u02CA]([aeiouAEIOU])/g, (_m, ch: string) =>
    (ch + '\u0301').normalize('NFC')
  );
  out = out.replace(/([nN])\u02DC/g, (_m, ch: string) => (ch + '\u0303').normalize('NFC'));
  out = out.replace(/([uU])\u00A8/g, (_m, ch: string) => (ch + '\u0308').normalize('NFC'));
  return out.normalize('NFC');
}

function isMonoFontName(name: string): boolean {
  return /courier|consolas|mono|menlo|fira|jetbrains|inconsolata|sourcecode|typewriter/i.test(name);
}

function isBoldFontName(name: string): boolean {
  return /bold|black|heavy|semibold|demi|medi/i.test(name);
}

function clusterLines(rawSpans: PdfTextSpan[]): PdfLine[] {
  const mergedSpans = mergeFloatingAccentSpans(rawSpans);
  const valid = mergedSpans.filter((s) => s.str.replace(/\s+/g, '').length > 0 || s.str === ' ');
  if (valid.length === 0) return [];

  // Sort top-to-bottom (higher y first in PDF coordinates), then left-to-right
  const sorted = [...valid].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 2.5) return dy;
    return a.x - b.x;
  });

  const groups: PdfTextSpan[][] = [];
  for (const span of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([span]);
      continue;
    }
    const refY = lastGroup[0].y;
    const tol = Math.max(3, Math.min(lastGroup[0].height || 10, span.height || 10) * 0.45);
    if (Math.abs(span.y - refY) <= tol) {
      lastGroup.push(span);
    } else {
      groups.push([span]);
    }
  }

  return groups
    .map((group) => {
      group.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = group[0].x;
      let totalChars = 0;
      let weightedSize = 0;
      let boldChars = 0;
      let monoChars = 0;

      for (let i = 0; i < group.length; i++) {
        const s = group[i];
        const gap = s.x - prevEnd;
        const avgCharW = s.height > 0 ? s.height * 0.45 : 5;
        if (i > 0 && gap > avgCharW * 0.45 && !text.endsWith(' ') && !s.str.startsWith(' ')) {
          text += ' ';
        }
        text += s.str;
        prevEnd = Math.max(prevEnd, s.x + Math.max(s.width, s.str.length * avgCharW * 0.6));

        const len = s.str.trim().length || 1;
        totalChars += len;
        weightedSize += (s.height || 11) * len;
        if (s.isBold || isBoldFontName(s.fontName)) boldChars += len;
        if (s.isMono || isMonoFontName(s.fontName)) monoChars += len;
      }

      const fontSize = totalChars > 0 ? weightedSize / totalChars : 11;
      return {
        y: group[0].y,
        spans: group,
        text: normalizeInlineDiacritics(text.replace(/\s+/g, ' ').trim()),
        minX: group[0].x,
        fontSize,
        isBold: boldChars / Math.max(1, totalChars) > 0.65,
        isMono: monoChars / Math.max(1, totalChars) > 0.7,
      };
    })
    .filter((l) => l.text.length > 0);
}

function splitLineIntoCells(line: PdfLine): Array<{ x: number; text: string }> {
  const cells: Array<{ x: number; text: string }> = [];
  let currentText = '';
  let currentX = line.spans[0]?.x ?? 0;
  let prevEnd = currentX;

  for (let i = 0; i < line.spans.length; i++) {
    const s = line.spans[i];
    const gap = s.x - prevEnd;
    const colGapThreshold = Math.max(16, line.fontSize * 1.65);

    if (i > 0 && gap > colGapThreshold) {
      if (currentText.trim()) {
        cells.push({ x: currentX, text: normalizeInlineDiacritics(currentText.trim()) });
      }
      currentText = s.str;
      currentX = s.x;
    } else {
      if (i > 0 && gap > 2.5 && !currentText.endsWith(' ') && !s.str.startsWith(' ')) {
        currentText += ' ';
      }
      currentText += s.str;
    }
    prevEnd = Math.max(prevEnd, s.x + (s.width || s.str.length * line.fontSize * 0.45));
  }

  if (currentText.trim()) {
    cells.push({ x: currentX, text: normalizeInlineDiacritics(currentText.trim()) });
  }
  return cells;
}

function tryBuildTable(
  lines: PdfLine[],
  startIndex: number
): { markdown: string; consumed: number } | null {
  const candidateRows: Array<Array<{ x: number; text: string }>> = [];
  let idx = startIndex;

  while (idx < lines.length) {
    const cells = splitLineIntoCells(lines[idx]);
    if (cells.length < 2) break;
    if (candidateRows.length > 0) {
      const prevY = lines[idx - 1].y;
      const dy = prevY - lines[idx].y;
      if (dy > lines[idx].fontSize * 3.2) break;
    }
    candidateRows.push(cells);
    idx++;
  }

  if (candidateRows.length < 2) return null;

  const anchors: number[] = [];
  for (const row of candidateRows) {
    for (const cell of row) {
      const match = anchors.find((ax) => Math.abs(ax - cell.x) < 28);
      if (match === undefined) {
        anchors.push(cell.x);
      }
    }
  }
  anchors.sort((a, b) => a - b);

  if (anchors.length < 2 || anchors.length > 10) return null;

  const grid = candidateRows.map((row) => {
    const outRow = Array(anchors.length).fill('');
    for (const cell of row) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < anchors.length; c++) {
        const d = Math.abs(anchors[c] - cell.x);
        if (d < bestDist) {
          bestDist = d;
          bestCol = c;
        }
      }
      outRow[bestCol] = outRow[bestCol] ? `${outRow[bestCol]} ${cell.text}` : cell.text;
    }
    return outRow;
  });

  return {
    markdown: formatMarkdownTable(grid, true),
    consumed: candidateRows.length,
  };
}

function estimateBodyFontSize(pages: PdfPageInput[]): number {
  const hist = new Map<number, number>();
  for (const page of pages) {
    for (const s of page.spans) {
      const len = s.str.trim().length;
      if (len === 0) continue;
      const rounded = Math.round((s.height || 11) * 2) / 2;
      hist.set(rounded, (hist.get(rounded) ?? 0) + len);
    }
  }
  let bestSize = 11;
  let bestWeight = -1;
  for (const [size, weight] of hist.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bestSize = size;
    }
  }
  return bestSize;
}

export function reconstructPdfMarkdown(
  pages: PdfPageInput[],
  filename: string,
  options: ConversionOptions,
  pdfMeta?: Partial<DocumentMetadata>
): { markdown: string; meta: DocumentMetadata } {
  const bodySize = estimateBodyFontSize(pages);
  const baseTitle = (pdfMeta?.title?.trim() || filename.replace(/\.[^.]+$/, '')).normalize('NFC');
  const sections: string[] = [];
  let detectedTitle = '';

  for (const page of pages) {
    const lines = clusterLines(page.spans);
    if (lines.length === 0) continue;

    if (options.includeNotesAndMeta && pages.length > 1 && page.pageNumber > 1) {
      const pageLabel = options.uiLocale === 'en' ? 'Page' : 'Página';
      sections.push(`\n<!-- ${pageLabel} ${page.pageNumber} -->`);
    }

    let i = 0;
    let paragraphBuffer = '';

    const flushParagraph = () => {
      if (paragraphBuffer.trim()) {
        sections.push(paragraphBuffer.trim());
        paragraphBuffer = '';
      }
    };

    while (i < lines.length) {
      const line = lines[i];

      if (options.gfmTables) {
        const table = tryBuildTable(lines, i);
        if (table) {
          flushParagraph();
          sections.push(table.markdown);
          i += table.consumed;
          continue;
        }
      }

      if (line.isMono) {
        flushParagraph();
        const codeLines: string[] = [];
        while (i < lines.length && lines[i].isMono) {
          codeLines.push(lines[i].text);
          i++;
        }
        sections.push('```\n' + codeLines.join('\n') + '\n```');
        continue;
      }

      const ratio = line.fontSize / Math.max(6, bodySize);
      const isBullet = /^[•▪◦\-–*]\s+/.test(line.text) || /^\d+[.)]\s+/.test(line.text);

      if (options.detectHeadings && !isBullet && line.text.length <= 130) {
        if (ratio >= 1.55) {
          flushParagraph();
          if (!detectedTitle) detectedTitle = line.text;
          sections.push(`# ${line.text}`);
          i++;
          continue;
        }
        if (ratio >= 1.24 || (ratio >= 1.08 && line.isBold && line.text.length <= 80)) {
          flushParagraph();
          sections.push(`## ${line.text}`);
          i++;
          continue;
        }
        if (line.isBold && line.text.length <= 65 && !/[.,;]$/.test(line.text)) {
          const prevGap = i > 0 ? lines[i - 1].y - line.y : 20;
          if (prevGap > bodySize * 1.1) {
            flushParagraph();
            sections.push(`### ${line.text}`);
            i++;
            continue;
          }
        }
      }

      const bulletMatch = line.text.match(/^[•▪◦–*]\s+(.+)$/);
      if (bulletMatch) {
        flushParagraph();
        sections.push(`- ${bulletMatch[1]}`);
        i++;
        continue;
      }
      const numMatch = line.text.match(/^(\d+)[.)]\s+(.+)$/);
      if (numMatch) {
        flushParagraph();
        sections.push(`${numMatch[1]}. ${numMatch[2]}`);
        i++;
        continue;
      }

      const prevLine = i > 0 ? lines[i - 1] : null;
      const verticalGap = prevLine ? prevLine.y - line.y : 0;
      const startsNewPara =
        !paragraphBuffer ||
        verticalGap > bodySize * 1.65 ||
        (/[.:!?"»]$/.test(paragraphBuffer.trim()) && line.minX > (prevLine?.minX ?? line.minX) + 8);

      if (startsNewPara && paragraphBuffer) {
        flushParagraph();
      }

      if (paragraphBuffer.endsWith('-')) {
        paragraphBuffer = paragraphBuffer.slice(0, -1) + line.text;
      } else {
        paragraphBuffer = paragraphBuffer ? `${paragraphBuffer} ${line.text}` : line.text;
      }
      i++;
    }

    flushParagraph();
  }

  const body = sections.join('\n\n');
  const title = detectedTitle || baseTitle;
  const finalBody = /^#\s+/m.test(body) ? body : `# ${title}\n\n${body}`;

  return {
    markdown: finalBody.trim().normalize('NFC') + '\n',
    meta: {
      title,
      author: pdfMeta?.author?.normalize('NFC'),
      created: pdfMeta?.created,
      sourceFile: filename,
      sourceFormat: 'PDF',
      pages: pages.length,
    },
  };
}
