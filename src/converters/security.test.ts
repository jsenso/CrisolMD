import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeArchivePath,
  isSafeMarkdownUri,
  resolveSafeZipPath,
  safeDecodeUriComponent,
  sanitizeMarkdownUrls,
  sanitizeRasterImageExtension,
  validateZipEntriesSecurity,
} from './security';
import { emlToMarkdown, ipynbToMarkdown } from './extraParsers';

test('isSafeArchivePath rejects path traversal, drive letters, and null bytes', () => {
  assert.equal(isSafeArchivePath('../../etc/passwd'), false);
  assert.equal(isSafeArchivePath('sub/../../evil.txt'), false);
  assert.equal(isSafeArchivePath('/absolute/path.txt'), false);
  assert.equal(isSafeArchivePath('C:\\Windows\\win.ini'), false);
  assert.equal(isSafeArchivePath('doc\0.pdf'), false);
  assert.equal(isSafeArchivePath('Informes/2026/Año Español.pdf'), true);
});

test('resolveSafeZipPath resolves valid relative archive paths and blocks escaping root', () => {
  assert.equal(resolveSafeZipPath('OEBPS/content.opf', 'Text/cap%201.xhtml#sec1'), 'OEBPS/Text/cap 1.xhtml');
  assert.equal(resolveSafeZipPath('OEBPS/sub/content.opf', '../Images/pic.png'), 'OEBPS/Images/pic.png');
  assert.equal(resolveSafeZipPath('OEBPS/content.opf', '../../etc/passwd'), null);
  assert.equal(resolveSafeZipPath('OEBPS/content.opf', 'javascript:alert(1)'), null);
  assert.equal(safeDecodeUriComponent('%E0%A4%A'), '%E0%A4%A');
});

test('validateZipEntriesSecurity rejects zip bombs and oversized entries', () => {
  assert.doesNotThrow(() =>
    validateZipEntriesSecurity([
      { path: 'a.pdf', compressedSize: 500_000, uncompressedSize: 2_500_000 },
    ])
  );

  assert.throws(
    () =>
      validateZipEntriesSecurity([
        { path: 'bomb.bin', compressedSize: 100, uncompressedSize: 10_000_000 },
      ]),
    /Zip Bomb/
  );

  assert.throws(
    () =>
      validateZipEntriesSecurity([
        { path: '../evil.md', compressedSize: 10, uncompressedSize: 10 },
      ]),
    /ruta no permitida/
  );

  const tooMany = Array.from({ length: 501 }, (_, i) => ({
    path: `f-${i}.txt`,
    compressedSize: 10,
    uncompressedSize: 10,
  }));
  assert.throws(() => validateZipEntriesSecurity(tooMany), /máximo 500/);
});

test('sanitizeMarkdownUrls neutralizes obfuscated URIs, reference links, and autolinks', () => {
  assert.equal(isSafeMarkdownUri('javascript:alert(1)'), false);
  assert.equal(isSafeMarkdownUri('&#106;avascript:alert(1)'), false);
  assert.equal(isSafeMarkdownUri('java%09script:alert(1)'), false);
  assert.equal(isSafeMarkdownUri('vbscript:msgbox(1)'), false);
  assert.equal(isSafeMarkdownUri('data:text/html,<script>'), false);
  assert.equal(isSafeMarkdownUri('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeMarkdownUri('data:image/png;base64,iVBOR'), true);
  assert.equal(isSafeMarkdownUri('assets/doc/img-1.png'), true);

  const md = [
    '[Malicioso](javascript:alert(1)) y ![XSS](data:text/html,hola)',
    '[Ofuscado](&#x6a;avascript:alert(2)) y <javascript:alert(3)>',
    '',
    '[ref1]: <javascript:alert(4)>',
    '',
    '[Seguro](https://ejemplo.es) y ![Imagen](assets/doc/img-1.png)',
    '',
    '```markdown',
    '[En código](javascript:no_tocar)',
    '```',
  ].join('\n');

  const out = sanitizeMarkdownUrls(md);
  assert.match(out, /\[Malicioso\]\(#enlace-bloqueado\)(?!\))/);
  assert.match(out, /!\[XSS\]\(#enlace-bloqueado\)/);
  assert.match(out, /\[Ofuscado\]\(#enlace-bloqueado\)(?!\))/);
  assert.match(out, /\[ref1\]: #enlace-bloqueado/);
  assert.match(out, /\[enlace-bloqueado\]\(#enlace-bloqueado\)/);
  assert.match(out, /\[Seguro\]\(https:\/\/ejemplo\.es\)/);
  assert.match(out, /!\[Imagen\]\(assets\/doc\/img-1\.png\)/);
  assert.match(out, /```markdown\n\[En código\]\(javascript:no_tocar\)\n```/);
});

test('sanitizeRasterImageExtension allows raster formats and blocks SVG', () => {
  assert.equal(sanitizeRasterImageExtension('image/png'), 'png');
  assert.equal(sanitizeRasterImageExtension('jpeg'), 'jpg');
  assert.equal(sanitizeRasterImageExtension('webp'), 'webp');
  assert.equal(sanitizeRasterImageExtension('svg'), null);
  assert.equal(sanitizeRasterImageExtension('image/svg+xml'), null);
});

test('ipynbToMarkdown sanitizes code fence languages and handles backtick breakout', () => {
  const nb = JSON.stringify({
    metadata: { kernelspec: { language: 'python\n```\n<script>alert(1)</script>' } },
    cells: [
      {
        cell_type: 'code',
        source: 'print("hola")\n```python\nfake\n```',
      },
    ],
  });
  const res = ipynbToMarkdown(nb, 'test.ipynb');
  assert.doesNotMatch(res.markdown, /<script>/);
  assert.match(res.markdown, /^````python/m);
});

test('emlToMarkdown bounds deeply nested MIME parts without stack overflow', () => {
  let mime = 'Content-Type: text/plain\r\n\r\nCuerpo final';
  for (let i = 0; i < 30; i++) {
    const b = `b${i}`;
    mime = `Content-Type: multipart/mixed; boundary="${b}"\r\n\r\n--${b}\r\n${mime}\r\n--${b}--`;
  }
  const raw = `Subject: Deep MIME\r\n${mime}`;
  const buf = new TextEncoder().encode(raw).buffer;
  const res = emlToMarkdown(buf, 'deep.eml');
  assert.match(res.markdown, /^# Deep MIME/m);
});

