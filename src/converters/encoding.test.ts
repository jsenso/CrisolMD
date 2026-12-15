import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTextBuffer, decodeZipFilename } from './encoding';

test('decodeTextBuffer decodes Windows-1252 Spanish accents and ñ cleanly', () => {
  // "Información de España: año 2026 — ¡Éxito!" in Windows-1252 bytes
  const bytes = new Uint8Array([
    0x49, 0x6e, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x63, 0x69, 0xf3, 0x6e, 0x20,
    0x64, 0x65, 0x20, 0x45, 0x73, 0x70, 0x61, 0xf1, 0x61, 0x3a, 0x20, 0x61,
    0xf1, 0x6f, 0x20, 0x32, 0x30, 0x32, 0x36, 0x20, 0x97, 0x20, 0xa1, 0xc9,
    0x78, 0x69, 0x74, 0x6f, 0x21,
  ]);
  const text = decodeTextBuffer(bytes);
  assert.equal(text, 'Información de España: año 2026 — ¡Éxito!');
});

test('decodeTextBuffer decodes UTF-16LE with and without BOM', () => {
  const sample = 'Diseño español: áéíóúñÑ';
  const leWithBom = new Uint8Array(2 + sample.length * 2);
  leWithBom[0] = 0xff;
  leWithBom[1] = 0xfe;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    leWithBom[2 + i * 2] = code & 0xff;
    leWithBom[3 + i * 2] = code >> 8;
  }
  assert.equal(decodeTextBuffer(leWithBom), sample);
  assert.equal(decodeTextBuffer(leWithBom.subarray(2)), sample);
});

test('decodeTextBuffer repairs UTF-8 mojibake and normalizes NFD to NFC', () => {
  const mojibake = new TextEncoder().encode('InformaciÃ³n de EspaÃ±a Â¿ok?');
  assert.equal(decodeTextBuffer(mojibake), 'Información de España ¿ok?');

  const nfd = new TextEncoder().encode('Espan\u0303a y camio\u0301n');
  assert.equal(decodeTextBuffer(nfd), 'España y camión');
});

test('decodeZipFilename decodes both UTF-8 and Windows-1252 Spanish filenames', () => {
  const win1252Name = new Uint8Array([0x41, 0xf1, 0x6f, 0x5f, 0x6d, 0xe1, 0x73, 0x2e, 0x70, 0x64, 0x66]);
  assert.equal(decodeZipFilename(win1252Name), 'Año_más.pdf');

  const utf8Name = new TextEncoder().encode('Diseño_añadido.docx');
  assert.equal(decodeZipFilename(utf8Name), 'Diseño_añadido.docx');
});
