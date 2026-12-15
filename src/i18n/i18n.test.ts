import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocalizedFormats, getTranslations } from './index';
import { SUPPORTED_FORMATS } from '../types/converter';

function collectNonEmptyLeafCheck(obj: unknown, path: string, out: string[]) {
  if (typeof obj === 'string') {
    assert.ok(obj.trim().length > 0, `Empty translation string at ${path}`);
    out.push(path);
    return;
  }
  if (typeof obj === 'function') {
    out.push(path);
    return;
  }
  if (Array.isArray(obj)) {
    assert.ok(obj.length > 0, `Empty array at ${path}`);
    obj.forEach((item, idx) => collectNonEmptyLeafCheck(item, `${path}[${idx}]`, out));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const key of Object.keys(obj as Record<string, unknown>)) {
      collectNonEmptyLeafCheck(
        (obj as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
        out
      );
    }
  }
}

test('ES and EN translation bundles have identical keys and non-empty values', () => {
  const es = getTranslations('es');
  const en = getTranslations('en');

  const esPaths: string[] = [];
  const enPaths: string[] = [];
  collectNonEmptyLeafCheck(es, '', esPaths);
  collectNonEmptyLeafCheck(en, '', enPaths);

  assert.deepEqual(enPaths, esPaths);
  assert.match(en.machineTranslationDetail, /machine-translated/i);
  assert.match(es.about.translationSectionBody, /traducción automática/i);
});

test('getLocalizedFormats translates every format entry in English', () => {
  const enFormats = getLocalizedFormats(SUPPORTED_FORMATS, 'en');
  assert.equal(enFormats.length, SUPPORTED_FORMATS.length);
  for (const row of enFormats) {
    assert.ok(['Documents', 'Web & Data', 'Code & Text', 'Archives'].includes(row.category));
    assert.ok(row.fidelity === 'High' || row.fidelity === 'Exact');
    assert.ok(row.capabilities.length > 10);
  }
});
