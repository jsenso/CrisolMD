import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMimeHeaderWord,
  decodeQuotedPrintable,
  emlToMarkdown,
  ipynbToMarkdown,
} from './extraParsers';

test('ipynbToMarkdown parses markdown, code cells, language, and execution output', () => {
  const nb = JSON.stringify({
    metadata: {
      title: 'Análisis de Señales en España',
      authors: [{ name: 'Jose A. Senso' }],
      kernelspec: { language: 'python' },
    },
    cells: [
      {
        cell_type: 'markdown',
        source: ['# Análisis Inicial\n', 'Cálculo con fórmula $x^2$.'],
      },
      {
        cell_type: 'code',
        source: ['x = 42\n', 'print(f"Resultado: {x}")'],
        outputs: [
          {
            output_type: 'stream',
            text: ['Resultado: 42\n'],
          },
        ],
      },
    ],
  });

  const res = ipynbToMarkdown(nb, 'cuaderno.ipynb');
  assert.equal(res.meta.title, 'Análisis de Señales en España');
  assert.equal(res.meta.author, 'Jose A. Senso');
  assert.match(res.markdown, /# Análisis Inicial/);
  assert.match(res.markdown, /```python\nx = 42/);
  assert.match(res.markdown, /> \*\*Salida:\*\*/);
  assert.match(res.markdown, /Resultado: 42/);
});

test('emlToMarkdown decodes RFC-2047 Spanish headers, quoted-printable, and attachments', () => {
  assert.equal(
    decodeMimeHeaderWord('=?UTF-8?Q?Reuni=C3=B3n_Anual_Espa=C3=B1ola?='),
    'Reunión Anual Española'
  );
  assert.equal(
    decodeQuotedPrintable('Configuraci=C3=B3n y rese=C3=B1as=\r\n completas.'),
    'Configuración y reseñas completas.'
  );

  const rawEml = [
    'From: =?UTF-8?Q?Jose_A._Senso?= <jsenso@ugr.es>',
    'To: equipo@ugr.es',
    'Subject: =?UTF-8?Q?Documentaci=C3=B3n_t=C3=A9cnica?=',
    'Date: Tue, 01 Dec 2026 10:30:00 +0100',
    'Content-Type: multipart/mixed; boundary="BOUND42"',
    '',
    '--BOUND42',
    'Content-Type: text/plain; charset="utf-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    'Hola equipo, adjunto la revisi=C3=B3n en espa=C3=B1ol.',
    '--BOUND42',
    'Content-Type: application/pdf; name="informe.pdf"',
    'Content-Disposition: attachment; filename="informe.pdf"',
    '',
    'BINARY',
    '--BOUND42--',
  ].join('\r\n');

  const buf = new TextEncoder().encode(rawEml).buffer;
  const res = emlToMarkdown(buf, 'correo.eml');
  assert.equal(res.meta.title, 'Documentación técnica');
  assert.equal(res.meta.author, 'Jose A. Senso <jsenso@ugr.es>');
  assert.equal(res.meta.created, '2026-12-01');
  assert.match(res.markdown, /# Documentación técnica/);
  assert.match(res.markdown, /\*\*De:\*\* Jose A\. Senso <jsenso@ugr\.es>/);
  assert.match(res.markdown, /\*\*Adjuntos:\*\* informe\.pdf/);
  assert.match(res.markdown, /revisión en español\./);
});

test('ipynbToMarkdown and emlToMarkdown localize output labels when uiLocale is en', () => {
  const nb = JSON.stringify({
    metadata: { title: 'Signal Processing', kernelspec: { language: 'python' } },
    cells: [
      {
        cell_type: 'code',
        source: ['print(42)'],
        outputs: [{ output_type: 'stream', text: ['42\n'] }],
      },
    ],
  });
  const nbEn = ipynbToMarkdown(nb, 'notebook.ipynb', 'en');
  assert.match(nbEn.markdown, /> \*\*Output:\*\*/);

  const rawEml = [
    'From: Alice <alice@example.com>',
    'To: bob@example.com',
    'Subject: Quarterly Sync',
    'Content-Type: multipart/mixed; boundary="B1"',
    '',
    '--B1',
    'Content-Type: text/plain; charset="utf-8"',
    '',
    'Agenda attached.',
    '--B1',
    'Content-Type: application/pdf; name="agenda.pdf"',
    'Content-Disposition: attachment; filename="agenda.pdf"',
    '',
    'BIN',
    '--B1--',
  ].join('\r\n');
  const emlEn = emlToMarkdown(new TextEncoder().encode(rawEml).buffer, 'mail.eml', undefined, 'en');
  assert.match(emlEn.markdown, /\*\*From:\*\*/);
  assert.match(emlEn.markdown, /\*\*Attachments:\*\* agenda\.pdf/);
});

