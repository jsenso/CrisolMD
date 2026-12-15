import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDisplayFolderPath,
  normalizeDroppedRelativePath,
  shouldSkipSystemFile,
} from './folderDrop';

test('normalizeDroppedRelativePath preserves root folder and nested subfolders with NFC Spanish chars', () => {
  assert.equal(
    normalizeDroppedRelativePath('/Documentos/Proyectos/2026/Espan\u0303a/acta.pdf'),
    'Documentos/Proyectos/2026/España/acta.pdf'
  );
  assert.equal(
    normalizeDroppedRelativePath('Documentos\\Sub1\\Sub2\\informe.docx'),
    'Documentos/Sub1/Sub2/informe.docx'
  );
  assert.equal(
    normalizeDroppedRelativePath('/../secret/../Docs/nota.txt'),
    'secret/Docs/nota.txt'
  );
});

test('shouldSkipSystemFile filters macOS and Windows metadata junk files cleanly', () => {
  assert.equal(shouldSkipSystemFile('.DS_Store'), true);
  assert.equal(shouldSkipSystemFile('Thumbs.db'), true);
  assert.equal(shouldSkipSystemFile('desktop.ini'), true);
  assert.equal(shouldSkipSystemFile('._informe.pdf'), true);
  assert.equal(shouldSkipSystemFile('informe.pdf'), false);
  assert.equal(shouldSkipSystemFile('año-2026.docx'), false);
});

test('getDisplayFolderPath returns nested parent folder chain or null for root files', () => {
  assert.equal(
    getDisplayFolderPath('acta.pdf', 'Documentos/Proyectos/2026/acta.pdf'),
    'Documentos/Proyectos/2026'
  );
  assert.equal(getDisplayFolderPath('nota.txt', 'nota.txt'), null);
  assert.equal(getDisplayFolderPath('nota.txt', undefined), null);
});
