import JSZip from 'jszip';
import { decodeTextBuffer } from './encoding';
import {
  loadSafeZipArchive,
  resolveSafeZipPath,
  type SafeZipArchive,
} from './security';

export interface ParsedSpreadsheet {
  sheets: Array<{
    name: string;
    rows: string[][];
  }>;
}

const SPREADSHEET_LIMITS = {
  maxSheets: 50,
  maxRowsPerSheet: 50_000,
  maxColsPerRow: 256,
  maxTotalCells: 500_000,
  maxRepeatedCols: 256,
  maxRepeatedRows: 500,
  maxSharedStrings: 250_000,
} as const;

function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    switch (ent) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (ent.startsWith('#x') || ent.startsWith('#X')) {
          const cp = parseInt(ent.slice(2), 16);
          return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
        }
        if (ent.startsWith('#')) {
          const cp = parseInt(ent.slice(1), 10);
          return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
        }
        return '';
    }
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getAttr(attrText: string, attrName: string): string | undefined {
  // Linear attribute scan without catastrophic backtracking
  let idx = 0;
  const len = attrText.length;
  while (idx < len) {
    while (idx < len && /\s/.test(attrText[idx])) idx++;
    if (idx >= len) break;
    const nameStart = idx;
    while (idx < len && !/[\s=/>]/.test(attrText[idx])) idx++;
    const name = attrText.slice(nameStart, idx);
    while (idx < len && /\s/.test(attrText[idx])) idx++;
    let val = '';
    if (attrText[idx] === '=') {
      idx++;
      while (idx < len && /\s/.test(attrText[idx])) idx++;
      const quote = attrText[idx];
      if (quote === '"' || quote === "'") {
        idx++;
        const valStart = idx;
        while (idx < len && attrText[idx] !== quote) idx++;
        val = attrText.slice(valStart, idx);
        if (attrText[idx] === quote) idx++;
      } else {
        const valStart = idx;
        while (idx < len && !/[\s>]/.test(attrText[idx])) idx++;
        val = attrText.slice(valStart, idx);
      }
    }
    if (name === attrName) {
      return decodeXmlEntities(val);
    }
  }
  return undefined;
}

interface XmlElementSlice {
  tagName: string;
  attrs: string;
  innerStart: number;
  innerEnd: number;
  nextIndex: number;
}

/**
 * Finds the next matching element with one of `targetTags` using balanced tag counting.
 * Avoids regex backtracking and works identically in Web Workers without DOMParser.
 */
function findNextElement(
  xml: string,
  targetTags: Set<string>,
  fromIndex: number,
  limitIndex = xml.length
): XmlElementSlice | null {
  let pos = fromIndex;
  while (pos < limitIndex) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1 || lt >= limitIndex) return null;

    // Skip comments, processing instructions, CDATA
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      pos = end === -1 ? limitIndex : end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      pos = end === -1 ? limitIndex : end + 2;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      pos = end === -1 ? limitIndex : end + 3;
      continue;
    }
    if (xml[lt + 1] === '/' || xml[lt + 1] === '!') {
      const gt = xml.indexOf('>', lt + 2);
      pos = gt === -1 ? limitIndex : gt + 1;
      continue;
    }

    const gt = findTagClose(xml, lt + 1, limitIndex);
    if (gt === -1) return null;

    const rawTag = xml.slice(lt + 1, gt);
    const selfClosing = rawTag.endsWith('/');
    const tagBody = selfClosing ? rawTag.slice(0, -1) : rawTag;
    const spaceIdx = tagBody.search(/[\s\r\n]/);
    const fullName = (spaceIdx === -1 ? tagBody : tagBody.slice(0, spaceIdx)).trim();
    const attrs = spaceIdx === -1 ? '' : tagBody.slice(spaceIdx + 1);

    if (!targetTags.has(fullName)) {
      pos = gt + 1;
      continue;
    }

    if (selfClosing) {
      return {
        tagName: fullName,
        attrs,
        innerStart: gt + 1,
        innerEnd: gt + 1,
        nextIndex: gt + 1,
      };
    }

    // Scan forward for matching closing tag accounting for nested same-name tags
    let depth = 1;
    let scan = gt + 1;
    const openPrefix = `<${fullName}`;
    const closeToken = `</${fullName}>`;

    while (scan < limitIndex && depth > 0) {
      const nextLt = xml.indexOf('<', scan);
      if (nextLt === -1 || nextLt >= limitIndex) {
        return {
          tagName: fullName,
          attrs,
          innerStart: gt + 1,
          innerEnd: limitIndex,
          nextIndex: limitIndex,
        };
      }
      if (xml.startsWith('<!--', nextLt)) {
        const end = xml.indexOf('-->', nextLt + 4);
        scan = end === -1 ? limitIndex : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', nextLt)) {
        const end = xml.indexOf(']]>', nextLt + 9);
        scan = end === -1 ? limitIndex : end + 3;
        continue;
      }
      if (xml.startsWith(closeToken, nextLt)) {
        depth--;
        if (depth === 0) {
          return {
            tagName: fullName,
            attrs,
            innerStart: gt + 1,
            innerEnd: nextLt,
            nextIndex: nextLt + closeToken.length,
          };
        }
        scan = nextLt + closeToken.length;
        continue;
      }
      if (xml.startsWith(openPrefix, nextLt)) {
        const after = xml[nextLt + openPrefix.length];
        if (after === '>' || after === '/' || /\s/.test(after || '')) {
          const nestedGt = findTagClose(xml, nextLt + 1, limitIndex);
          if (nestedGt === -1) break;
          if (xml[nestedGt - 1] !== '/') {
            depth++;
          }
          scan = nestedGt + 1;
          continue;
        }
      }
      scan = nextLt + 1;
    }

    pos = gt + 1;
  }
  return null;
}

function findTagClose(xml: string, start: number, limit: number): number {
  let quote: string | null = null;
  for (let i = start; i < limit; i++) {
    const ch = xml[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function stripXmlTags(xmlFragment: string): string {
  let out = '';
  let i = 0;
  const len = xmlFragment.length;
  while (i < len) {
    if (xmlFragment.startsWith('<![CDATA[', i)) {
      const end = xmlFragment.indexOf(']]>', i + 9);
      if (end === -1) {
        out += xmlFragment.slice(i + 9);
        break;
      }
      out += xmlFragment.slice(i + 9, end);
      i = end + 3;
      continue;
    }
    const lt = xmlFragment.indexOf('<', i);
    if (lt === -1) {
      out += decodeXmlEntities(xmlFragment.slice(i));
      break;
    }
    if (lt > i) {
      out += decodeXmlEntities(xmlFragment.slice(i, lt));
    }
    const gt = findTagClose(xmlFragment, lt + 1, len);
    if (gt === -1) break;
    i = gt + 1;
  }
  return out;
}

function columnLettersToIndex(ref: string): number {
  let col = 0;
  let found = false;
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      col = col * 26 + (code - 64);
      found = true;
    } else if (code >= 97 && code <= 122) {
      col = col * 26 + (code - 96);
      found = true;
    } else {
      break;
    }
  }
  return found ? col - 1 : -1;
}

function excelSerialToIsoDate(serial: number): string {
  // Excel epoch (1900 date system with the classic 1900 leap-year offset)
  const utcDays = Math.floor(serial - 25569);
  const ms = utcDays * 86_400_000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(serial);
  return d.toISOString().slice(0, 10);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siTag = new Set(['si', 'x:si']);
  const tTag = new Set(['t', 'x:t']);
  let pos = 0;

  while (strings.length < SPREADSHEET_LIMITS.maxSharedStrings) {
    const si = findNextElement(xml, siTag, pos);
    if (!si) break;
    pos = si.nextIndex;

    let combined = '';
    let tPos = si.innerStart;
    while (tPos < si.innerEnd) {
      const tEl = findNextElement(xml, tTag, tPos, si.innerEnd);
      if (!tEl) break;
      combined += decodeXmlEntities(xml.slice(tEl.innerStart, tEl.innerEnd));
      tPos = tEl.nextIndex;
    }
    if (combined === '' && si.innerEnd > si.innerStart) {
      combined = stripXmlTags(xml.slice(si.innerStart, si.innerEnd));
    }
    strings.push(combined.normalize('NFC'));
  }

  return strings;
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  const dateStyleIndexes = new Set<number>();
  const customDateNumFmtIds = new Set<number>();

  // Built-in Excel date/time numFmtIds
  const builtinDateIds = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

  const numFmtTags = new Set(['numFmt', 'x:numFmt']);
  let pos = 0;
  while (true) {
    const nf = findNextElement(stylesXml, numFmtTags, pos);
    if (!nf) break;
    pos = nf.nextIndex;
    const id = parseInt(getAttr(nf.attrs, 'numFmtId') || '', 10);
    const code = (getAttr(nf.attrs, 'formatCode') || '').toLowerCase();
    if (!Number.isNaN(id) && /[ymd]/.test(code) && !/\[h\]|\[m\]/.test(code)) {
      customDateNumFmtIds.add(id);
    }
  }

  const cellXfsEl = findNextElement(stylesXml, new Set(['cellXfs', 'x:cellXfs']), 0);
  if (!cellXfsEl) return dateStyleIndexes;

  const xfTags = new Set(['xf', 'x:xf']);
  let xfPos = cellXfsEl.innerStart;
  let xfIndex = 0;
  while (xfPos < cellXfsEl.innerEnd) {
    const xf = findNextElement(stylesXml, xfTags, xfPos, cellXfsEl.innerEnd);
    if (!xf) break;
    xfPos = xf.nextIndex;
    const numFmtId = parseInt(getAttr(xf.attrs, 'numFmtId') || '', 10);
    if (builtinDateIds.has(numFmtId) || customDateNumFmtIds.has(numFmtId)) {
      dateStyleIndexes.add(xfIndex);
    }
    xfIndex++;
  }

  return dateStyleIndexes;
}

async function parseXlsxArchive(archive: SafeZipArchive): Promise<ParsedSpreadsheet> {
  const workbookBytes = await archive.readBytes('xl/workbook.xml');
  if (!workbookBytes) {
    throw new Error('Archivo .xlsx inválido: falta xl/workbook.xml.');
  }
  const workbookXml = decodeTextBuffer(workbookBytes);

  const relsMap = new Map<string, string>();
  const relsBytes = await archive.readBytes('xl/_rels/workbook.xml.rels');
  if (relsBytes) {
    const relsXml = decodeTextBuffer(relsBytes);
    const relTags = new Set(['Relationship']);
    let rPos = 0;
    while (true) {
      const rel = findNextElement(relsXml, relTags, rPos);
      if (!rel) break;
      rPos = rel.nextIndex;
      const id = getAttr(rel.attrs, 'Id');
      const target = getAttr(rel.attrs, 'Target');
      if (id && target) {
        const resolved = resolveSafeZipPath('xl/workbook.xml', target);
        if (resolved) {
          relsMap.set(id, resolved);
        }
      }
    }
  }

  const sharedStringsBytes = await archive.readBytes('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsBytes
    ? parseSharedStrings(decodeTextBuffer(sharedStringsBytes))
    : [];

  const stylesBytes = await archive.readBytes('xl/styles.xml');
  const dateStyleIndices = stylesBytes
    ? parseDateStyleIndices(decodeTextBuffer(stylesBytes))
    : new Set<number>();

  const sheetEntries: Array<{ name: string; path: string }> = [];
  const sheetTags = new Set(['sheet', 'x:sheet']);
  let sPos = 0;
  let fallbackIndex = 1;
  while (sheetEntries.length < SPREADSHEET_LIMITS.maxSheets) {
    const sheetEl = findNextElement(workbookXml, sheetTags, sPos);
    if (!sheetEl) break;
    sPos = sheetEl.nextIndex;
    const name = (getAttr(sheetEl.attrs, 'name') || `Hoja ${fallbackIndex}`).normalize('NFC');
    const rId = getAttr(sheetEl.attrs, 'r:id') || getAttr(sheetEl.attrs, 'id');
    const mappedPath = (rId && relsMap.get(rId)) || `xl/worksheets/sheet${fallbackIndex}.xml`;
    sheetEntries.push({ name, path: mappedPath });
    fallbackIndex++;
  }

  if (sheetEntries.length === 0) {
    // Fallback: inspect xl/worksheets/sheet*.xml directly
    const fallbackPaths = Object.keys(archive.zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort();
    for (let i = 0; i < Math.min(fallbackPaths.length, SPREADSHEET_LIMITS.maxSheets); i++) {
      sheetEntries.push({ name: `Hoja ${i + 1}`, path: fallbackPaths[i] });
    }
  }

  const sheets: Array<{ name: string; rows: string[][] }> = [];
  let totalCells = 0;

  const rowTag = new Set(['row', 'x:row']);
  const cellTag = new Set(['c', 'x:c']);
  const valueTag = new Set(['v', 'x:v']);
  const inlineTag = new Set(['is', 'x:is']);

  for (const entry of sheetEntries) {
    const sheetBytes = await archive.readBytes(entry.path);
    if (!sheetBytes) continue;
    const sheetXml = decodeTextBuffer(sheetBytes);

    const rows: string[][] = [];
    let rowPos = 0;

    while (rows.length < SPREADSHEET_LIMITS.maxRowsPerSheet) {
      const rowEl = findNextElement(sheetXml, rowTag, rowPos);
      if (!rowEl) break;
      rowPos = rowEl.nextIndex;

      const rowValues: string[] = [];
      let implicitCol = 0;
      let cellPos = rowEl.innerStart;

      while (cellPos < rowEl.innerEnd) {
        const cellEl = findNextElement(sheetXml, cellTag, cellPos, rowEl.innerEnd);
        if (!cellEl) break;
        cellPos = cellEl.nextIndex;

        const ref = getAttr(cellEl.attrs, 'r') || '';
        const colIdx = ref ? columnLettersToIndex(ref) : implicitCol;
        if (colIdx < 0 || colIdx >= SPREADSHEET_LIMITS.maxColsPerRow) {
          implicitCol++;
          continue;
        }
        implicitCol = colIdx + 1;

        const cellType = (getAttr(cellEl.attrs, 't') || 'n').trim();
        const styleIdx = parseInt(getAttr(cellEl.attrs, 's') || '', 10);

        let textVal = '';
        if (cellType === 'inlineStr') {
          const isEl = findNextElement(sheetXml, inlineTag, cellEl.innerStart, cellEl.innerEnd);
          if (isEl) {
            textVal = stripXmlTags(sheetXml.slice(isEl.innerStart, isEl.innerEnd));
          }
        } else {
          const vEl = findNextElement(sheetXml, valueTag, cellEl.innerStart, cellEl.innerEnd);
          if (vEl) {
            const rawVal = decodeXmlEntities(sheetXml.slice(vEl.innerStart, vEl.innerEnd)).trim();
            if (cellType === 's') {
              const sIdx = parseInt(rawVal, 10);
              textVal = !Number.isNaN(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
            } else if (cellType === 'b') {
              textVal = rawVal === '1' || rawVal.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
            } else if (cellType === 'n' && !Number.isNaN(styleIdx) && dateStyleIndices.has(styleIdx)) {
              const num = Number(rawVal);
              textVal = !Number.isNaN(num) && num > 1 && num < 2958466 ? excelSerialToIsoDate(num) : rawVal;
            } else {
              textVal = rawVal;
            }
          }
        }

        while (rowValues.length <= colIdx) rowValues.push('');
        rowValues[colIdx] = textVal.normalize('NFC');
        totalCells++;
        if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
      }

      if (rowValues.some((c) => c.trim() !== '')) {
        rows.push(rowValues);
      }
      if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
    }

    sheets.push({ name: entry.name, rows });
    if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
  }

  return { sheets };
}

async function parseOdsArchive(archive: SafeZipArchive): Promise<ParsedSpreadsheet> {
  const contentBytes = await archive.readBytes('content.xml');
  if (!contentBytes) {
    throw new Error('Archivo .ods inválido: falta content.xml.');
  }
  const xml = decodeTextBuffer(contentBytes);

  const tableTags = new Set(['table:table']);
  const rowTags = new Set(['table:table-row']);
  const cellTags = new Set(['table:table-cell', 'table:covered-table-cell']);

  const sheets: Array<{ name: string; rows: string[][] }> = [];
  let totalCells = 0;
  let tPos = 0;

  while (sheets.length < SPREADSHEET_LIMITS.maxSheets) {
    const tableEl = findNextElement(xml, tableTags, tPos);
    if (!tableEl) break;
    tPos = tableEl.nextIndex;

    const name = (getAttr(tableEl.attrs, 'table:name') || `Hoja ${sheets.length + 1}`).normalize('NFC');
    const rows: string[][] = [];
    let rPos = tableEl.innerStart;

    while (rPos < tableEl.innerEnd && rows.length < SPREADSHEET_LIMITS.maxRowsPerSheet) {
      const rowEl = findNextElement(xml, rowTags, rPos, tableEl.innerEnd);
      if (!rowEl) break;
      rPos = rowEl.nextIndex;

      const rowRepeatRaw = parseInt(getAttr(rowEl.attrs, 'table:number-rows-repeated') || '1', 10);
      const rowValues: string[] = [];
      let cPos = rowEl.innerStart;

      while (cPos < rowEl.innerEnd && rowValues.length < SPREADSHEET_LIMITS.maxColsPerRow) {
        const cellEl = findNextElement(xml, cellTags, cPos, rowEl.innerEnd);
        if (!cellEl) break;
        cPos = cellEl.nextIndex;

        const colRepeatRaw = parseInt(getAttr(cellEl.attrs, 'table:number-columns-repeated') || '1', 10);
        const colRepeat = Math.max(1, Math.min(SPREADSHEET_LIMITS.maxRepeatedCols, colRepeatRaw || 1));

        let cellText = stripXmlTags(xml.slice(cellEl.innerStart, cellEl.innerEnd)).trim();
        if (!cellText) {
          const valType = getAttr(cellEl.attrs, 'office:value-type');
          if (valType === 'float' || valType === 'currency' || valType === 'percentage') {
            cellText = getAttr(cellEl.attrs, 'office:value') || '';
          } else if (valType === 'date') {
            cellText = getAttr(cellEl.attrs, 'office:date-value') || '';
          } else if (valType === 'boolean') {
            cellText = getAttr(cellEl.attrs, 'office:boolean-value') || '';
          }
        }
        cellText = cellText.normalize('NFC');

        // Trailing empty repeated columns can be safely ignored
        if (cellText === '' && colRepeat > 32) {
          continue;
        }
        for (let c = 0; c < colRepeat && rowValues.length < SPREADSHEET_LIMITS.maxColsPerRow; c++) {
          rowValues.push(cellText);
          totalCells++;
          if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
        }
        if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
      }

      const hasContent = rowValues.some((v) => v.trim() !== '');
      if (hasContent) {
        // Trim trailing empty cells
        while (rowValues.length > 0 && rowValues[rowValues.length - 1] === '') {
          rowValues.pop();
        }
        const rowRepeat = Math.max(1, Math.min(SPREADSHEET_LIMITS.maxRepeatedRows, rowRepeatRaw || 1));
        for (let r = 0; r < rowRepeat && rows.length < SPREADSHEET_LIMITS.maxRowsPerSheet; r++) {
          rows.push([...rowValues]);
        }
      }
      if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
    }

    sheets.push({ name, rows });
    if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
  }

  return { sheets };
}

function parseSpreadsheetMl2003(xml: string): ParsedSpreadsheet {
  const wsTags = new Set(['Worksheet', 'ss:Worksheet']);
  const rowTags = new Set(['Row', 'ss:Row']);
  const cellTags = new Set(['Cell', 'ss:Cell']);
  const dataTags = new Set(['Data', 'ss:Data']);

  const sheets: Array<{ name: string; rows: string[][] }> = [];
  let wsPos = 0;
  let totalCells = 0;

  while (sheets.length < SPREADSHEET_LIMITS.maxSheets) {
    const ws = findNextElement(xml, wsTags, wsPos);
    if (!ws) break;
    wsPos = ws.nextIndex;
    const name = (getAttr(ws.attrs, 'ss:Name') || getAttr(ws.attrs, 'Name') || `Hoja ${sheets.length + 1}`).normalize('NFC');
    const rows: string[][] = [];
    let rPos = ws.innerStart;

    while (rPos < ws.innerEnd && rows.length < SPREADSHEET_LIMITS.maxRowsPerSheet) {
      const row = findNextElement(xml, rowTags, rPos, ws.innerEnd);
      if (!row) break;
      rPos = row.nextIndex;

      const rowValues: string[] = [];
      let colIdx = 0;
      let cPos = row.innerStart;

      while (cPos < row.innerEnd && colIdx < SPREADSHEET_LIMITS.maxColsPerRow) {
        const cell = findNextElement(xml, cellTags, cPos, row.innerEnd);
        if (!cell) break;
        cPos = cell.nextIndex;

        const explicitIdx = parseInt(getAttr(cell.attrs, 'ss:Index') || '', 10);
        if (!Number.isNaN(explicitIdx) && explicitIdx >= 1) {
          colIdx = Math.min(SPREADSHEET_LIMITS.maxColsPerRow, explicitIdx - 1);
        }

        const dataEl = findNextElement(xml, dataTags, cell.innerStart, cell.innerEnd);
        const val = dataEl
          ? stripXmlTags(xml.slice(dataEl.innerStart, dataEl.innerEnd)).trim().normalize('NFC')
          : stripXmlTags(xml.slice(cell.innerStart, cell.innerEnd)).trim().normalize('NFC');

        while (rowValues.length <= colIdx) rowValues.push('');
        rowValues[colIdx] = val;
        colIdx++;
        totalCells++;
        if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
      }

      if (rowValues.some((v) => v.trim() !== '')) {
        rows.push(rowValues);
      }
      if (totalCells >= SPREADSHEET_LIMITS.maxTotalCells) break;
    }

    sheets.push({ name, rows });
  }

  return { sheets };
}

// ============================================================================
// Legacy binary Excel (.xls) OLE2 Compound File + BIFF8 reader (read-only)
// ============================================================================

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readI32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  );
}

function readU32(bytes: Uint8Array, offset: number): number {
  return readI32(bytes, offset) >>> 0;
}

function readF64(bytes: Uint8Array, offset: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
  return view.getFloat64(0, true);
}

function decodeRkNumber(rk: number): number {
  const isDiv100 = (rk & 1) !== 0;
  const isInt = (rk & 2) !== 0;
  let val: number;
  if (isInt) {
    val = rk >> 2;
  } else {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint32(0, 0, true);
    dv.setUint32(4, rk & 0xfffffffc, true);
    val = dv.getFloat64(0, true);
  }
  return isDiv100 ? val / 100 : val;
}

function extractWorkbookStreamFromOle2(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 512) {
    throw new Error('Archivo .xls inválido o truncado.');
  }

  const sectorShift = readU16(bytes, 30);
  const sectorSize = sectorShift >= 9 && sectorShift <= 16 ? 1 << sectorShift : 512;
  const miniSectorShift = readU16(bytes, 32);
  const miniSectorSize = miniSectorShift >= 4 && miniSectorShift <= 9 ? 1 << miniSectorShift : 64;
  const fatSectorCount = readU32(bytes, 44);
  const firstDirSector = readU32(bytes, 48);
  const miniStreamCutoff = readU32(bytes, 56);
  const firstMiniFatSector = readU32(bytes, 60);
  const firstDifatSector = readU32(bytes, 68);

  const ENDOFCHAIN = 0xfffffffe;
  const FREESECT = 0xffffffff;

  const sectorOffset = (sec: number) => 512 + sec * sectorSize;

  // 1. Collect FAT sector indices from header DIFAT (109 entries at offset 76) + DIFAT chain
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < fatSectorCount; i++) {
    const s = readU32(bytes, 76 + i * 4);
    if (s !== FREESECT && s !== ENDOFCHAIN) fatSectors.push(s);
  }

  let difatSec = firstDifatSector;
  const visitedDifat = new Set<number>();
  while (
    difatSec !== ENDOFCHAIN &&
    difatSec !== FREESECT &&
    fatSectors.length < fatSectorCount &&
    !visitedDifat.has(difatSec) &&
    visitedDifat.size < 1024
  ) {
    visitedDifat.add(difatSec);
    const off = sectorOffset(difatSec);
    if (off + sectorSize > bytes.length) break;
    const perSec = sectorSize / 4 - 1;
    for (let i = 0; i < perSec && fatSectors.length < fatSectorCount; i++) {
      const s = readU32(bytes, off + i * 4);
      if (s !== FREESECT && s !== ENDOFCHAIN) fatSectors.push(s);
    }
    difatSec = readU32(bytes, off + sectorSize - 4);
  }

  // 2. Build FAT table
  const fat: number[] = [];
  for (const fSec of fatSectors) {
    const off = sectorOffset(fSec);
    if (off + sectorSize > bytes.length) break;
    for (let i = 0; i < sectorSize; i += 4) {
      fat.push(readU32(bytes, off + i));
    }
  }

  const readChain = (startSec: number, expectedLen?: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    const visited = new Set<number>();
    let sec = startSec;
    let total = 0;
    const maxSectors = Math.ceil(bytes.length / sectorSize) + 2;

    while (
      sec !== ENDOFCHAIN &&
      sec !== FREESECT &&
      !visited.has(sec) &&
      visited.size < maxSectors
    ) {
      visited.add(sec);
      const off = sectorOffset(sec);
      if (off + sectorSize > bytes.length) break;
      chunks.push(bytes.subarray(off, off + sectorSize));
      total += sectorSize;
      if (expectedLen !== undefined && total >= expectedLen) break;
      sec = fat[sec] ?? ENDOFCHAIN;
    }

    const finalLen = expectedLen !== undefined ? Math.min(expectedLen, total) : total;
    const out = new Uint8Array(finalLen);
    let cursor = 0;
    for (const chunk of chunks) {
      const copyLen = Math.min(chunk.length, finalLen - cursor);
      out.set(chunk.subarray(0, copyLen), cursor);
      cursor += copyLen;
      if (cursor >= finalLen) break;
    }
    return out;
  };

  // 3. Parse directory entries
  const dirBytes = readChain(firstDirSector);
  let rootStart = FREESECT;
  let rootSize = 0;
  let targetStart = FREESECT;
  let targetSize = 0;

  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = readU16(dirBytes, off + 64);
    const entryType = dirBytes[off + 66];
    if (entryType === 0 || nameLen < 2 || nameLen > 64) continue;

    let name = '';
    for (let j = 0; j < nameLen - 2; j += 2) {
      name += String.fromCharCode(readU16(dirBytes, off + j));
    }
    const lower = name.toLowerCase();
    const startSec = readU32(dirBytes, off + 116);
    const size = readU32(dirBytes, off + 120);

    if (entryType === 5) {
      rootStart = startSec;
      rootSize = size;
    } else if (entryType === 2 && (lower === 'workbook' || lower === 'book')) {
      targetStart = startSec;
      targetSize = size;
      break;
    }
  }

  if (targetStart === FREESECT || targetSize === 0) {
    throw new Error('Archivo .xls inválido: no contiene flujo Workbook.');
  }

  if (targetSize < miniStreamCutoff && rootStart !== FREESECT && firstMiniFatSector !== FREESECT) {
    const rootStream = readChain(rootStart, rootSize);
    const miniFatBytes = readChain(firstMiniFatSector);
    const miniFat: number[] = [];
    for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) {
      miniFat.push(readU32(miniFatBytes, i));
    }

    const out = new Uint8Array(targetSize);
    const visited = new Set<number>();
    let mSec = targetStart;
    let cursor = 0;
    while (
      mSec !== ENDOFCHAIN &&
      mSec !== FREESECT &&
      !visited.has(mSec) &&
      cursor < targetSize &&
      visited.size < 200_000
    ) {
      visited.add(mSec);
      const mOff = mSec * miniSectorSize;
      if (mOff + miniSectorSize > rootStream.length) break;
      const copyLen = Math.min(miniSectorSize, targetSize - cursor);
      out.set(rootStream.subarray(mOff, mOff + copyLen), cursor);
      cursor += copyLen;
      mSec = miniFat[mSec] ?? ENDOFCHAIN;
    }
    return out;
  }

  return readChain(targetStart, targetSize);
}

function decodeBiffString(bytes: Uint8Array, offset: number, lenBytes: 1 | 2): { text: string; nextOffset: number } {
  if (offset + lenBytes >= bytes.length) return { text: '', nextOffset: bytes.length };
  const charCount = lenBytes === 2 ? readU16(bytes, offset) : bytes[offset];
  let pos = offset + lenBytes;
  const flags = bytes[pos++] ?? 0;
  const isUtf16 = (flags & 0x01) !== 0;
  const hasRich = (flags & 0x08) !== 0;
  const hasExt = (flags & 0x04) !== 0;

  let richRuns = 0;
  let extBytes = 0;
  if (hasRich && pos + 2 <= bytes.length) {
    richRuns = readU16(bytes, pos);
    pos += 2;
  }
  if (hasExt && pos + 4 <= bytes.length) {
    extBytes = readU32(bytes, pos);
    pos += 4;
  }

  const byteLen = charCount * (isUtf16 ? 2 : 1);
  const avail = Math.min(byteLen, Math.max(0, bytes.length - pos));
  const slice = bytes.subarray(pos, pos + avail);
  let text: string;
  if (isUtf16) {
    text = new TextDecoder('utf-16le').decode(slice);
  } else {
    text = new TextDecoder('windows-1252').decode(slice);
  }
  pos += avail + richRuns * 4 + extBytes;
  return { text: text.normalize('NFC'), nextOffset: Math.min(bytes.length, pos) };
}

function parseBiff8Stream(stream: Uint8Array): ParsedSpreadsheet {
  interface BiffRecord {
    type: number;
    data: Uint8Array;
  }

  const records: BiffRecord[] = [];
  let pos = 0;
  while (pos + 4 <= stream.length) {
    const type = readU16(stream, pos);
    const len = readU16(stream, pos + 2);
    pos += 4;
    if (pos + len > stream.length) break;
    const data = stream.subarray(pos, pos + len);
    pos += len;

    // Merge CONTINUE (0x003C) records only for SST if needed or handle per-record
    records.push({ type, data });
  }

  // Build shared string table (SST 0x00FC + following CONTINUE 0x003C)
  const sst: string[] = [];
  const boundSheets: Array<{ name: string; bofOffset: number }> = [];

  for (let idx = 0; idx < records.length; idx++) {
    const rec = records[idx];
    if (rec.type === 0x0085 && rec.data.length >= 8) {
      // BOUNDSHEET
      const bofOffset = readU32(rec.data, 0);
      const { text } = decodeBiffString(rec.data, 6, 1);
      boundSheets.push({ name: text || `Hoja ${boundSheets.length + 1}`, bofOffset });
    } else if (rec.type === 0x00fc && rec.data.length >= 8) {
      // Merge contiguous CONTINUE payloads cleanly when strings do not cross boundaries, or concat stream
      const totalStrings = Math.min(SPREADSHEET_LIMITS.maxSharedStrings, readU32(rec.data, 4));
      let sPos = 8;
      let curData = rec.data;
      let nextRecIdx = idx + 1;

      while (sst.length < totalStrings) {
        if (sPos + 3 > curData.length) {
          if (nextRecIdx < records.length && records[nextRecIdx].type === 0x003c) {
            curData = records[nextRecIdx].data;
            nextRecIdx++;
            sPos = 0;
            continue;
          }
          break;
        }
        const charCount = readU16(curData, sPos);
        const flags = curData[sPos + 2];
        const isUtf16 = (flags & 0x01) !== 0;
        const hasRich = (flags & 0x08) !== 0;
        const hasExt = (flags & 0x04) !== 0;
        let p = sPos + 3;
        let richRuns = 0;
        let extBytes = 0;
        if (hasRich && p + 2 <= curData.length) {
          richRuns = readU16(curData, p);
          p += 2;
        }
        if (hasExt && p + 4 <= curData.length) {
          extBytes = readU32(curData, p);
          p += 4;
        }

        const needed = charCount * (isUtf16 ? 2 : 1);
        if (p + needed <= curData.length) {
          const slice = curData.subarray(p, p + needed);
          const text = isUtf16
            ? new TextDecoder('utf-16le').decode(slice)
            : new TextDecoder('windows-1252').decode(slice);
          sst.push(text.normalize('NFC'));
          p += needed + richRuns * 4 + extBytes;
          sPos = p;
        } else {
          // Cross-CONTINUE boundary: read remaining chars then continue
          let collected = '';
          let remainingChars = charCount;
          let curUtf16 = isUtf16;
          while (remainingChars > 0) {
            const availBytes = Math.max(0, curData.length - p);
            const charWidth = curUtf16 ? 2 : 1;
            const takeChars = Math.min(remainingChars, Math.floor(availBytes / charWidth));
            const slice = curData.subarray(p, p + takeChars * charWidth);
            collected += curUtf16
              ? new TextDecoder('utf-16le').decode(slice)
              : new TextDecoder('windows-1252').decode(slice);
            remainingChars -= takeChars;
            p += takeChars * charWidth;
            if (remainingChars > 0) {
              if (nextRecIdx < records.length && records[nextRecIdx].type === 0x003c) {
                curData = records[nextRecIdx].data;
                nextRecIdx++;
                curUtf16 = (curData[0] & 0x01) !== 0;
                p = 1;
              } else {
                break;
              }
            }
          }
          sst.push(collected.normalize('NFC'));
          sPos = p + richRuns * 4 + extBytes;
        }
      }
    }
  }

  // Parse worksheets by byte offset in stream
  const sheets: Array<{ name: string; rows: string[][] }> = [];
  let totalCells = 0;

  const parseSheetAtOffset = (sheetName: string, startOffset: number) => {
    const rowMap = new Map<number, string[]>();
    let rPos = startOffset;
    let lastFormulaCell: { row: number; col: number } | null = null;
    let started = false;

    while (rPos + 4 <= stream.length && totalCells < SPREADSHEET_LIMITS.maxTotalCells) {
      const type = readU16(stream, rPos);
      const len = readU16(stream, rPos + 2);
      rPos += 4;
      if (rPos + len > stream.length) break;
      const d = stream.subarray(rPos, rPos + len);
      rPos += len;

      if (type === 0x0809) {
        if (started) break;
        started = true;
        continue;
      }
      if (type === 0x000a) {
        // EOF
        break;
      }

      const setCell = (row: number, col: number, val: string) => {
        if (row >= SPREADSHEET_LIMITS.maxRowsPerSheet || col >= SPREADSHEET_LIMITS.maxColsPerRow) return;
        let arr = rowMap.get(row);
        if (!arr) {
          arr = [];
          rowMap.set(row, arr);
        }
        while (arr.length <= col) arr.push('');
        arr[col] = val.normalize('NFC');
        totalCells++;
      };

      if (type === 0x00fd && d.length >= 6) {
        // LABELSST
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        const idx = readU32(d, 6);
        setCell(row, col, sst[idx] ?? '');
      } else if (type === 0x0204 && d.length >= 8) {
        // LABEL
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        const { text } = decodeBiffString(d, 6, 2);
        setCell(row, col, text);
      } else if (type === 0x0203 && d.length >= 14) {
        // NUMBER
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        const num = readF64(d, 6);
        setCell(row, col, Number.isFinite(num) ? String(num) : '');
      } else if (type === 0x027e && d.length >= 10) {
        // RK
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        const num = decodeRkNumber(readI32(d, 6));
        setCell(row, col, String(num));
      } else if (type === 0x00bd && d.length >= 6) {
        // MULRK
        const row = readU16(d, 0);
        const firstCol = readU16(d, 2);
        const lastCol = readU16(d, d.length - 2);
        let cOff = 4;
        for (let c = firstCol; c <= lastCol && cOff + 6 <= d.length - 2; c++) {
          const rk = readI32(d, cOff + 2);
          setCell(row, c, String(decodeRkNumber(rk)));
          cOff += 6;
        }
      } else if (type === 0x0205 && d.length >= 8) {
        // BOOLERR
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        const isErr = d[7] !== 0;
        if (!isErr) {
          setCell(row, col, d[6] ? 'TRUE' : 'FALSE');
        }
      } else if (type === 0x0006 && d.length >= 14) {
        // FORMULA (cached result)
        const row = readU16(d, 0);
        const col = readU16(d, 2);
        if (d[12] === 0xff && d[13] === 0xff) {
          if (d[6] === 0) {
            lastFormulaCell = { row, col };
          } else if (d[6] === 1) {
            setCell(row, col, d[8] ? 'TRUE' : 'FALSE');
          }
        } else {
          const num = readF64(d, 6);
          if (Number.isFinite(num)) setCell(row, col, String(num));
        }
      } else if (type === 0x0207 && lastFormulaCell && d.length >= 3) {
        // STRING (cached formula string)
        const { text } = decodeBiffString(d, 0, 2);
        setCell(lastFormulaCell.row, lastFormulaCell.col, text);
        lastFormulaCell = null;
      }
    }

    const sortedRows = Array.from(rowMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, cells]) => cells)
      .filter((r) => r.some((c) => c.trim() !== ''));

    sheets.push({ name: sheetName, rows: sortedRows });
  };

  for (let i = 0; i < Math.min(boundSheets.length, SPREADSHEET_LIMITS.maxSheets); i++) {
    parseSheetAtOffset(boundSheets[i].name, boundSheets[i].bofOffset);
  }

  return { sheets };
}

export async function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  ext: string
): Promise<ParsedSpreadsheet> {
  const lowerExt = ext.toLowerCase();
  if (lowerExt === 'xlsx') {
    const archive = await loadSafeZipArchive(buffer, 'XLSX');
    return parseXlsxArchive(archive);
  }
  if (lowerExt === 'ods') {
    const archive = await loadSafeZipArchive(buffer, 'ODS');
    return parseOdsArchive(archive);
  }

  const bytes = new Uint8Array(buffer);
  // Check OLE2 magic signature D0 CF 11 E0 A1 B1 1A E1
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1;

  if (isOle2) {
    const stream = extractWorkbookStreamFromOle2(bytes);
    return parseBiff8Stream(stream);
  }

  // Fallback for Excel 2003 XML SpreadsheetML (.xls)
  const textHead = decodeTextBuffer(bytes.subarray(0, Math.min(bytes.length, 2048)));
  if (/<Workbook\b/i.test(textHead)) {
    return parseSpreadsheetMl2003(decodeTextBuffer(bytes));
  }

  throw new Error('Archivo .xls no reconocido o formato binario no compatible.');
}

/**
 * Generates a minimal, spec-compliant .xlsx workbook in memory using JSZip
 * (used for built-in sample documents without any external SheetJS dependency).
 */
export async function buildSampleXlsxBuffer(
  sheets: Array<{ name: string; rows: Array<Array<string | number>> }>
): Promise<ArrayBuffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheets
    .map(
      (_s, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_s, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('\n  ')}
</Relationships>`
  );

  const toColName = (idx: number): string => {
    let n = idx + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };

  sheets.forEach((sheet, idx) => {
    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const cellsXml = row
          .map((cell, cIdx) => {
            const ref = `${toColName(cIdx)}${rIdx + 1}`;
            if (typeof cell === 'number' && Number.isFinite(cell)) {
              return `<c r="${ref}" t="n"><v>${cell}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(String(cell))}</t></is></c>`;
          })
          .join('');
        return `<row r="${rIdx + 1}">${cellsXml}</row>`;
      })
      .join('\n    ');

    zip.file(
      `xl/worksheets/sheet${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowsXml}
  </sheetData>
</worksheet>`
    );
  });

  return zip.generateAsync({ type: 'arraybuffer' });
}
