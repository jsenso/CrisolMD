import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { buildSampleXlsxBuffer, parseSpreadsheetBuffer } from './spreadsheetParser';

test('buildSampleXlsxBuffer round-trips multi-sheet XLSX with strings and numbers', async () => {
  const buffer = await buildSampleXlsxBuffer([
    {
      name: 'Métricas Q1',
      rows: [
        ['Departamento', 'Ingresos', 'Crecimiento'],
        ['Ingeniería & IA', 125000, '18%'],
        ['Soporte', 48500, '9%'],
      ],
    },
    {
      name: 'Resumen',
      rows: [
        ['Total', 173500],
        ['Notas', 'Sin incidencias <críticas>'],
      ],
    },
  ]);

  const parsed = await parseSpreadsheetBuffer(buffer, 'xlsx');
  assert.equal(parsed.sheets.length, 2);
  assert.equal(parsed.sheets[0].name, 'Métricas Q1');
  assert.deepEqual(parsed.sheets[0].rows[0], ['Departamento', 'Ingresos', 'Crecimiento']);
  assert.deepEqual(parsed.sheets[0].rows[1], ['Ingeniería & IA', '125000', '18%']);
  assert.equal(parsed.sheets[1].name, 'Resumen');
  assert.deepEqual(parsed.sheets[1].rows[1], ['Notas', 'Sin incidencias <críticas>']);
});

test('parseSpreadsheetBuffer parses sharedStrings, booleans, dates, and sparse columns in XLSX', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <sheets><sheet name="Datos" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/>
    </Relationships>`
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<sst><si><t>Año 2026</t></si><si><r><t>Hola </t></r><r><t>Mundo</t></r></si></sst>`
  );
  zip.file(
    'xl/styles.xml',
    `<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="b"><v>1</v></c></row>
      <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>46023</v></c></row>
    </sheetData></worksheet>`
  );

  const buf = await zip.generateAsync({ type: 'arraybuffer' });
  const parsed = await parseSpreadsheetBuffer(buf, 'xlsx');
  assert.equal(parsed.sheets.length, 1);
  assert.deepEqual(parsed.sheets[0].rows[0], ['Año 2026', '', 'TRUE']);
  assert.equal(parsed.sheets[0].rows[1][0], 'Hola Mundo');
  assert.match(parsed.sheets[0].rows[1][1], /^\d{4}-\d{2}-\d{2}$/);
});

test('parseSpreadsheetBuffer parses ODS and caps excessive number-columns-repeated safely', async () => {
  const zip = new JSZip();
  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
      <office:body><office:spreadsheet>
        <table:table table:name="HojaODS">
          <table:table-row>
            <table:table-cell><text:p>Clave</text:p></table:table-cell>
            <table:table-cell><text:p>Valor</text:p></table:table-cell>
          </table:table-row>
          <table:table-row>
            <table:table-cell><text:p>A</text:p></table:table-cell>
            <table:table-cell table:number-columns-repeated="1000000"><text:p></text:p></table:table-cell>
          </table:table-row>
        </table:table>
      </office:spreadsheet></office:body>
    </office:document-content>`
  );
  const buf = await zip.generateAsync({ type: 'arraybuffer' });
  const parsed = await parseSpreadsheetBuffer(buf, 'ods');
  assert.equal(parsed.sheets.length, 1);
  assert.equal(parsed.sheets[0].name, 'HojaODS');
  assert.deepEqual(parsed.sheets[0].rows[0], ['Clave', 'Valor']);
  assert.equal(parsed.sheets[0].rows[1][0], 'A');
});

test('parseSpreadsheetBuffer parses SpreadsheetML 2003 XML .xls and rejects corrupted .xls', async () => {
  const xml = `<?xml version="1.0"?>
  <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
    <Worksheet ss:Name="Ventas">
      <Table>
        <Row><Cell><Data ss:Type="String">Producto</Data></Cell><Cell><Data ss:Type="Number">42</Data></Cell></Row>
      </Table>
    </Worksheet>
  </Workbook>`;
  const buf = new TextEncoder().encode(xml).buffer;
  const parsed = await parseSpreadsheetBuffer(buf, 'xls');
  assert.equal(parsed.sheets.length, 1);
  assert.equal(parsed.sheets[0].name, 'Ventas');
  assert.deepEqual(parsed.sheets[0].rows[0], ['Producto', '42']);

  const badBuf = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8]).buffer;
  await assert.rejects(() => parseSpreadsheetBuffer(badBuf, 'xls'), /no reconocido/i);
});

test('parseSpreadsheetBuffer rejects XLSX archives with raw path traversal entries', async () => {
  const zip = new JSZip();
  zip.file('XX/evil.txt', 'boom');
  const raw = await zip.generateAsync({ type: 'uint8array' });
  const needle = new TextEncoder().encode('XX/evil.txt');
  const replacement = new TextEncoder().encode('../evil.txt');

  // Patch both local file header and central directory filename occurrences
  for (let i = 0; i <= raw.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (raw[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      raw.set(replacement, i);
    }
  }

  await assert.rejects(() => parseSpreadsheetBuffer(raw.slice().buffer, 'xlsx'), /ruta no permitida/i);
});

test('parseSpreadsheetBuffer ignores malicious ../ Target paths in workbook.xml.rels', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <sheets><sheet name="Segura" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Target="../../etc/passwd"/>
    </Relationships>`
  );
  const buf = await zip.generateAsync({ type: 'arraybuffer' });
  const parsed = await parseSpreadsheetBuffer(buf, 'xlsx');
  assert.equal(parsed.sheets.length, 0);
});
