import test from 'node:test';
import assert from 'node:assert/strict';
import { reconstructPdfMarkdown, type PdfPageInput } from './pdfLayout';
import { DEFAULT_CONVERSION_OPTIONS } from '../types/converter';

test('reconstructPdfMarkdown infers headings, joined paragraphs, tables and code blocks', () => {
  const page: PdfPageInput = {
    pageNumber: 1,
    spans: [
      // H1 title (22pt)
      { str: 'Informe Anual', x: 72, y: 740, width: 140, height: 22, fontName: 'Helvetica-Bold' },
      // Body paragraph split across two lines (11pt)
      { str: 'Este sistema permite la conver-', x: 72, y: 700, width: 180, height: 11, fontName: 'Helvetica' },
      { str: 'sión documental sin conexión.', x: 72, y: 686, width: 170, height: 11, fontName: 'Helvetica' },
      // Two-row 3-column table aligned by X coordinates
      { str: 'Formato', x: 72, y: 640, width: 50, height: 11, fontName: 'Helvetica-Bold' },
      { str: 'Motor', x: 200, y: 640, width: 40, height: 11, fontName: 'Helvetica-Bold' },
      { str: 'Estado', x: 320, y: 640, width: 45, height: 11, fontName: 'Helvetica-Bold' },
      { str: 'PDF', x: 72, y: 622, width: 25, height: 11, fontName: 'Helvetica' },
      { str: 'Local', x: 200, y: 622, width: 32, height: 11, fontName: 'Helvetica' },
      { str: 'Activo', x: 320, y: 622, width: 38, height: 11, fontName: 'Helvetica' },
      // Monospace block
      { str: 'const ok = true;', x: 72, y: 580, width: 100, height: 10, fontName: 'Courier' },
    ],
  };

  const { markdown, meta } = reconstructPdfMarkdown([page], 'informe.pdf', DEFAULT_CONVERSION_OPTIONS);

  assert.equal(meta.pages, 1);
  assert.match(markdown, /^# Informe Anual/m);
  assert.match(markdown, /Este sistema permite la conversión documental sin conexión\./);
  assert.match(markdown, /\| Formato \| Motor \| Estado \|/);
  assert.match(markdown, /\| PDF\s+\| Local \| Activo \|/);
  assert.match(markdown, /```\nconst ok = true;\n```/);
});

test('reconstructPdfMarkdown merges floating Spanish accent spans and NFD combining marks', () => {
  const page: PdfPageInput = {
    pageNumber: 1,
    spans: [
      { str: 'Espan', x: 72, y: 700, width: 32, height: 11, fontName: 'Helvetica' },
      { str: '~', x: 98, y: 704, width: 5, height: 11, fontName: 'Helvetica' },
      { str: 'a e informacio', x: 105, y: 700, width: 70, height: 11, fontName: 'Helvetica' },
      { str: '´', x: 170, y: 705, width: 4, height: 11, fontName: 'Helvetica' },
      { str: 'n camio\u0301n', x: 176, y: 700, width: 50, height: 11, fontName: 'Helvetica' },
    ],
  };

  const { markdown } = reconstructPdfMarkdown([page], 'acento.pdf', DEFAULT_CONVERSION_OPTIONS);
  assert.match(markdown, /España e información camión/);
});
