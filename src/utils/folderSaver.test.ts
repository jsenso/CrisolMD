import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTargetMarkdownSegments,
  saveItemsToDirectory,
  type DirectoryHandleLike,
  type FileHandleLike,
} from './folderSaver';

interface MockFolderNode {
  dirs: Map<string, MockFolderNode>;
  files: Map<string, string>;
}

function createMockDirectoryHandle(name = 'SalidaMD'): {
  handle: DirectoryHandleLike;
  tree: MockFolderNode;
} {
  const makeHandle = (node: MockFolderNode, nodeName: string): DirectoryHandleLike => ({
    name: nodeName,
    async getDirectoryHandle(childName: string, options?: { create?: boolean }) {
      let child = node.dirs.get(childName);
      if (!child) {
        if (!options?.create) throw new Error(`Missing dir ${childName}`);
        child = { dirs: new Map(), files: new Map() };
        node.dirs.set(childName, child);
      }
      return makeHandle(child, childName);
    },
    async getFileHandle(fileName: string, _options?: { create?: boolean }): Promise<FileHandleLike> {
      return {
        async createWritable() {
          let accumulated = '';
          return {
            async write(data: string | Uint8Array) {
              accumulated +=
                typeof data === 'string' ? data : new TextDecoder().decode(data);
            },
            async close() {
              node.files.set(fileName, accumulated);
            },
          };
        },
      };
    },
  });

  const tree: MockFolderNode = { dirs: new Map(), files: new Map() };
  return { handle: makeHandle(tree, name), tree };
}

test('buildTargetMarkdownSegments preserves subfolders, sanitizes Windows chars, and deduplicates collisions', () => {
  const used = new Set<string>();

  assert.deepEqual(
    buildTargetMarkdownSegments(
      { name: 'España: Resumen?.pdf', relativePath: 'Informes/2026/España: Resumen?.pdf' },
      used
    ),
    ['Informes', '2026', 'España_ Resumen_.md']
  );

  assert.deepEqual(
    buildTargetMarkdownSegments(
      { name: 'España: Resumen?.docx', relativePath: 'Informes/2026/España: Resumen?.docx' },
      used
    ),
    ['Informes', '2026', 'España_ Resumen_-2.md']
  );
});

test('saveItemsToDirectory writes nested folders with UTF-8 BOM and skips pending/error items', async () => {
  const { handle, tree } = createMockDirectoryHandle('Resultados');

  const summary = await saveItemsToDirectory(
    handle,
    [
      {
        name: 'informe.pdf',
        relativePath: 'carpeta/sub/informe.pdf',
        status: 'done',
        markdown: '# Título original\n',
        editedMarkdown: '# Título editado con ñ\n',
      },
      {
        name: 'tabla.xlsx',
        relativePath: 'tabla.xlsx',
        status: 'done',
        markdown: '| A | B |\n| - | - |\n',
        editedMarkdown: '',
      },
      {
        name: 'fallido.docx',
        relativePath: 'fallido.docx',
        status: 'error',
        markdown: '',
        editedMarkdown: '',
      },
    ],
    true
  );

  assert.equal(summary.savedCount, 2);
  assert.equal(summary.skippedCount, 1);
  assert.deepEqual(summary.writtenPaths, [
    'carpeta/sub/informe.md',
    'tabla.md',
  ]);

  const rootContent = tree.files.get('tabla.md');
  assert.ok(rootContent?.startsWith('\uFEFF| A | B |'));

  const nestedContent = tree.dirs.get('carpeta')?.dirs.get('sub')?.files.get('informe.md');
  assert.equal(nestedContent, '\uFEFF# Título editado con ñ\n');
  assert.equal(tree.files.has('fallido.md'), false);
});

test('saveItemsToDirectory omits UTF-8 BOM when utf8Bom is false', async () => {
  const { handle, tree } = createMockDirectoryHandle('SinBOM');

  await saveItemsToDirectory(
    handle,
    [
      {
        name: 'nota.txt',
        relativePath: 'nota.txt',
        status: 'done',
        markdown: 'Contenido en español\n',
        editedMarkdown: 'Contenido en español\n',
      },
    ],
    false
  );

  const saved = tree.files.get('nota.md');
  assert.equal(saved, 'Contenido en español\n');
  assert.equal(saved?.startsWith('\uFEFF'), false);
});

test('saveItemsToDirectory applies filenamePrefix and writes extracted image assets', async () => {
  const { handle, tree } = createMockDirectoryHandle('ConAssets');

  const summary = await saveItemsToDirectory(
    handle,
    [
      {
        name: 'manual.docx',
        relativePath: 'docs/manual.docx',
        status: 'done',
        markdown: '![img](assets/manual/img-1.png)\n',
        editedMarkdown: '',
        assets: [
          {
            path: 'assets/manual/img-1.png',
            data: new Uint8Array([137, 80, 78, 71]),
            mimeType: 'image/png',
          },
        ],
      },
    ],
    false,
    'v1-'
  );

  assert.equal(summary.savedCount, 1);
  assert.deepEqual(summary.writtenPaths, [
    'docs/v1-manual.md',
    'docs/assets/manual/img-1.png',
  ]);
  assert.ok(tree.dirs.get('docs')?.files.has('v1-manual.md'));
  assert.ok(
    tree.dirs.get('docs')?.dirs.get('assets')?.dirs.get('manual')?.files.has('img-1.png')
  );
});

test('saveItemsToDirectory replicates selected root folder and deep multi-level subfolders accurately', async () => {
  const { handle, tree } = createMockDirectoryHandle('SalidaDestino');

  const summary = await saveItemsToDirectory(
    handle,
    [
      {
        name: 'acta.pdf',
        relativePath: 'Documentos/Proyectos/2026/Actas/acta.pdf',
        status: 'done',
        markdown: '# Acta\n',
        editedMarkdown: '# Acta\n',
        assets: [
          {
            path: 'assets/acta/img-1.png',
            data: new Uint8Array([1, 2, 3]),
            mimeType: 'image/png',
          },
        ],
      },
      {
        name: 'resumen.docx',
        relativePath: 'Documentos/resumen.docx',
        status: 'done',
        markdown: '# Resumen\n',
        editedMarkdown: '# Resumen\n',
      },
    ],
    false
  );

  assert.equal(summary.savedCount, 2);
  assert.deepEqual(summary.writtenPaths, [
    'Documentos/Proyectos/2026/Actas/acta.md',
    'Documentos/Proyectos/2026/Actas/assets/acta/img-1.png',
    'Documentos/resumen.md',
  ]);
  assert.ok(tree.dirs.get('Documentos')?.files.has('resumen.md'));
  assert.ok(
    tree.dirs
      .get('Documentos')
      ?.dirs.get('Proyectos')
      ?.dirs.get('2026')
      ?.dirs.get('Actas')
      ?.files.has('acta.md')
  );
  assert.ok(
    tree.dirs
      .get('Documentos')
      ?.dirs.get('Proyectos')
      ?.dirs.get('2026')
      ?.dirs.get('Actas')
      ?.dirs.get('assets')
      ?.dirs.get('acta')
      ?.files.has('img-1.png')
  );
});


