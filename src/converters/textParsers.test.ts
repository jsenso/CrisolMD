import test from 'node:test';
import assert from 'node:assert/strict';
import {
  csvToMarkdown,
  jsonToMarkdown,
  plainTextToMarkdown,
  rtfToMarkdown,
} from './textParsers';
import { DEFAULT_CONVERSION_OPTIONS } from '../types/converter';

test('csvToMarkdown detects semicolon delimiter and handles quoted values', () => {
  const csv = 'Nombre;Ciudad;Nota\n"García, Ana";Madrid;9,5\nLuis;"Sevilla; Sur";8,0';
  const { markdown } = csvToMarkdown(csv, 'csv', 'alumnos.csv');
  assert.match(markdown, /^# alumnos/);
  assert.match(markdown, /\| García, Ana \| Madrid       \| 9,5  \|/);
  assert.match(markdown, /\| Luis        \| Sevilla; Sur \| 8,0  \|/);
});

test('jsonToMarkdown converts uniform array of objects into GFM table and JSON fence', () => {
  const json = JSON.stringify([
    { id: 1, modulo: 'PDF', activo: true },
    { id: 2, modulo: 'DOCX', activo: true },
  ]);
  const { markdown } = jsonToMarkdown(json, 'modulos.json');
  assert.match(markdown, /## Registros \(2\)/);
  assert.match(markdown, /\| id\s+\| modulo \| activo \|/);
  assert.match(markdown, /```json/);
});

test('rtfToMarkdown decodes Windows-1252 Spanish accents, bold, italic and bullets', () => {
  const rtf = String.raw`{\rtf1\ansi {\fonttbl{\f0 Arial;}} \b T\'edtulo\b0\par \bullet Opci\'f3n \i uno\i0\par }`;
  const { markdown } = rtfToMarkdown(rtf, 'nota.rtf');
  assert.match(markdown, /\*\*Título\*\*/);
  assert.match(markdown, /- Opción \*uno\*/);
});

test('rtfToMarkdown decodes UTF-8 hex sequences and \\ud Unicode blocks cleanly', () => {
  const rtf = String.raw`{\rtf1\ansi\ansicpg65001 Espa\'c3\'b1a y {\*\upr{ano}{\*\ud{a\u241?o}}} con \'c3\'a1rbol}`;
  const { markdown } = rtfToMarkdown(rtf, 'utf8.rtf');
  assert.match(markdown, /España y año con árbol/);
});

test('plainTextToMarkdown wraps code extensions in fenced blocks and formats Setext headings in txt', () => {
  const py = plainTextToMarkdown('print("hola")', 'py', 'script.py', DEFAULT_CONVERSION_OPTIONS);
  assert.match(py.markdown, /```python\nprint\("hola"\)\n```/);

  const txt = plainTextToMarkdown('Mi Documento\n============\n\n* Primer punto', 'txt', 'doc.txt', DEFAULT_CONVERSION_OPTIONS);
  assert.match(txt.markdown, /^# Mi Documento/m);
  assert.match(txt.markdown, /^- Primer punto/m);
});
