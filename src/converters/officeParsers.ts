import type { ConversionOptions, DocumentMetadata, ExtractedAsset } from '../types/converter';
import { decodeTextBuffer } from './encoding';
import { parseOdtContent } from './extraParsers';
import { htmlStringToMarkdown } from './htmlToMarkdown';
import { recognizeImageWithLocalOcr } from './ocrEngine';
import { reconstructPdfMarkdown, type PdfPageInput, type PdfTextSpan } from './pdfLayout';
import { formatMarkdownTable } from './postProcess';
import {
  INPUT_SECURITY_LIMITS,
  loadSafeZipArchive,
  resolveSafeZipPath,
  safeDecodeUriComponent,
  sanitizeRasterImageExtension,
  sanitizeRasterImageMime,
} from './security';
import { parseSpreadsheetBuffer } from './spreadsheetParser';

// Lazy-loaded heavy modules (code splitting by format)
let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjsLib, workerModule] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjsLib;
    })();
  }
  return pdfjsPromise;
}

async function getMammoth() {
  const mod = await import('mammoth');
  return mod.default ?? mod;
}

function sanitizeAssetFolderStem(filename: string): string {
  const stem = filename
    .replace(/\.[^.]+$/, '')
    .normalize('NFC')
    .replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return stem || 'documento';
}

function extractXmlText(el: Element | null | undefined): string {
  return (el?.textContent?.trim() || '').normalize('NFC');
}

function parseCorePropsXml(xmlText: string): Partial<DocumentMetadata> {
  try {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const title = extractXmlText(doc.getElementsByTagName('dc:title')[0]);
    const author = extractXmlText(doc.getElementsByTagName('dc:creator')[0]);
    const created = extractXmlText(doc.getElementsByTagName('dcterms:created')[0]);
    const language = extractXmlText(doc.getElementsByTagName('dc:language')[0]);
    return {
      title: title || undefined,
      author: author || undefined,
      created: created ? created.slice(0, 10) : undefined,
      language: language || undefined,
    };
  } catch {
    return {};
  }
}

export interface OfficeConversionResult {
  markdown: string;
  meta: DocumentMetadata;
  assets?: ExtractedAsset[];
  warnings?: string[];
}

export async function convertPdfBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ConversionOptions,
  onProgress?: (detail: string) => void
): Promise<OfficeConversionResult> {
  const en = (options.uiLocale ?? 'es') === 'en';
  if (buffer.byteLength > INPUT_SECURITY_LIMITS.maxSingleInputBytes) {
    throw new Error(
      en
        ? 'PDF file rejected: exceeds the maximum 100 MB limit.'
        : 'Archivo PDF rechazado: supera el límite máximo permitido de 100 MB.'
    );
  }

  const pdfjsLib = await getPdfJs();
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  const pdf = await loadingTask.promise;

  try {
    let pdfTitle: string | undefined;
    let pdfAuthor: string | undefined;
    try {
      const metaObj = await pdf.getMetadata();
      const info = metaObj?.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim()) {
        pdfTitle = info.Title.trim().normalize('NFC');
      }
      if (info && typeof info.Author === 'string' && info.Author.trim()) {
        pdfAuthor = info.Author.trim().normalize('NFC');
      }
    } catch {
      // Ignore missing PDF metadata dictionary
    }

    const pages: PdfPageInput[] = [];
    let ocrAppliedPages = 0;
    let scannedPagesWithoutOcr = 0;

    for (let p = 1; p <= pdf.numPages; p++) {
      onProgress?.(
        en ? `Analyzing page ${p} of ${pdf.numPages}` : `Analizando página ${p} de ${pdf.numPages}`
      );
      const page = await pdf.getPage(p);
      try {
        const content = await page.getTextContent();
        const styles = (content.styles ?? {}) as Record<string, { fontFamily?: string }>;
        const spans: PdfTextSpan[] = [];

        for (const rawItem of content.items) {
          if (!('str' in rawItem)) continue;
          const item = rawItem as {
            str: string;
            transform: number[];
            width: number;
            height: number;
            fontName: string;
          };
          if (!item.str) continue;
          const scaleY = Math.hypot(item.transform[2], item.transform[3]);
          const fontHeight = item.height > 0 ? item.height : scaleY || 11;
          const fontFamily = styles[item.fontName]?.fontFamily || item.fontName || '';
          spans.push({
            str: item.str.normalize('NFC'),
            x: item.transform[4] ?? 0,
            y: item.transform[5] ?? 0,
            width: item.width ?? 0,
            height: fontHeight,
            fontName: `${item.fontName} ${fontFamily}`.trim(),
          });
        }

        const selectableChars = spans.reduce((acc, s) => acc + s.str.trim().length, 0);
        if (selectableChars < 15 && typeof document !== 'undefined') {
          if (options.enableOcr) {
            const canvas = document.createElement('canvas');
            try {
              onProgress?.(
                en
                  ? `Local OCR on page ${p} of ${pdf.numPages}`
                  : `OCR local en página ${p} de ${pdf.numPages}`
              );
              const viewport = page.getViewport({ scale: 2.0 });
              canvas.width = Math.max(1, Math.floor(viewport.width));
              canvas.height = Math.max(1, Math.floor(viewport.height));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                await page.render({ canvas, canvasContext: ctx, viewport }).promise;
                const ocr = await recognizeImageWithLocalOcr(
                  canvas,
                  undefined,
                  options.uiLocale ?? 'es'
                );
                if (ocr.text) {
                  ocrAppliedPages++;
                  const lines = ocr.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
                  let cursorY = viewport.height - 40;
                  for (const line of lines) {
                    spans.push({
                      str: line.trim(),
                      x: 40,
                      y: cursorY,
                      width: viewport.width - 80,
                      height: 12,
                      fontName: 'OCR',
                    });
                    cursorY -= 16;
                  }
                }
              }
            } catch {
              scannedPagesWithoutOcr++;
            } finally {
              canvas.width = 0;
              canvas.height = 0;
            }
          } else {
            scannedPagesWithoutOcr++;
          }
        }

        pages.push({ pageNumber: p, spans });
      } finally {
        page.cleanup();
      }
    }

    const reconstructed = reconstructPdfMarkdown(pages, filename, options, {
      title: pdfTitle,
      author: pdfAuthor,
    });

    const warnings: string[] = [];
    if (ocrAppliedPages > 0) {
      warnings.push(
        en
          ? `Local OCR applied to ${ocrAppliedPages} scanned ${ocrAppliedPages === 1 ? 'page' : 'pages'}.`
          : `OCR local aplicado en ${ocrAppliedPages} ${ocrAppliedPages === 1 ? 'página escaneada' : 'páginas escaneadas'}.`
      );
    }
    if (scannedPagesWithoutOcr > 0) {
      warnings.push(
        en
          ? `${scannedPagesWithoutOcr} ${scannedPagesWithoutOcr === 1 ? 'page appears to be an image without text' : 'pages appear to be images without text'}; enable "Local OCR" in Settings if content is missing.`
          : `${scannedPagesWithoutOcr} ${scannedPagesWithoutOcr === 1 ? 'página parece ser imagen sin texto' : 'páginas parecen ser imágenes sin texto'}; activa «OCR local» en Ajustes si falta contenido.`
      );
    }

    return {
      ...reconstructed,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

export async function convertDocxBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ConversionOptions
): Promise<OfficeConversionResult> {
  const safeArchive = await loadSafeZipArchive(buffer, 'DOCX');
  const mammoth = await getMammoth();
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  const assetStem = sanitizeAssetFolderStem(filename);
  const assets: ExtractedAsset[] = [];
  let imgCounter = 0;

  const copy = buffer.slice(0);
  const convertImage = options.extractImages
    ? mammoth.images.imgElement(async (image) => {
        const rawMime = image.contentType || 'image/png';
        const safeExt = sanitizeRasterImageExtension(rawMime);
        if (!safeExt) {
          return { src: '' };
        }
        imgCounter++;
        const arrayBuf = await image.readAsArrayBuffer();
        const mimeType = sanitizeRasterImageMime(safeExt);
        const relPath = `assets/${assetStem}/img-${imgCounter}.${safeExt}`;
        assets.push({
          path: relPath,
          data: new Uint8Array(arrayBuf),
          mimeType,
        });
        return { src: relPath };
      })
    : mammoth.images.imgElement(async () => ({ src: '' }));

  const result = await mammoth.convertToHtml({ arrayBuffer: copy }, { convertImage });

  let coreProps: Partial<DocumentMetadata> = {};
  try {
    const rawXml = await safeArchive.readBytes('docProps/core.xml');
    if (rawXml) {
      coreProps = parseCorePropsXml(decodeTextBuffer(rawXml));
    }
  } catch {
    // Optional metadata
  }

  const { markdown, meta } = htmlStringToMarkdown(
    result.value.normalize('NFC'),
    filename,
    options,
    coreProps.title || baseTitle
  );

  const warnings: string[] = [];
  const en = (options.uiLocale ?? 'es') === 'en';
  if (assets.length > 0) {
    warnings.push(
      en
        ? `${assets.length} ${assets.length === 1 ? 'image extracted' : 'images extracted'} to assets/${assetStem}/.`
        : `${assets.length} ${assets.length === 1 ? 'imagen extraída' : 'imágenes extraídas'} en assets/${assetStem}/.`
    );
  }

  return {
    markdown,
    meta: {
      title: coreProps.title || meta.title || baseTitle,
      author: coreProps.author || meta.author,
      created: coreProps.created,
      language: coreProps.language,
      sourceFile: filename,
      sourceFormat: 'DOCX',
    },
    assets: assets.length > 0 ? assets : undefined,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export async function convertOdtBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ConversionOptions
): Promise<OfficeConversionResult> {
  const en = (options.uiLocale ?? 'es') === 'en';
  const archive = await loadSafeZipArchive(buffer, 'ODT');
  const contentBytes = await archive.readBytes('content.xml');
  if (!contentBytes) {
    throw new Error(en ? 'Invalid ODT file: missing content.xml' : 'Archivo ODT inválido: falta content.xml');
  }
  const contentXml = decodeTextBuffer(contentBytes);
  const metaBytes = await archive.readBytes('meta.xml');
  const metaXml = metaBytes ? decodeTextBuffer(metaBytes) : undefined;

  const assetStem = sanitizeAssetFolderStem(filename);
  const assets: ExtractedAsset[] = [];
  const imagePathMap = new Map<string, ExtractedAsset>();

  if (options.extractImages) {
    let idx = 0;
    for (const [entryPath, file] of Object.entries(archive.zip.files)) {
      if (file.dir || !entryPath.startsWith('Pictures/')) continue;
      const rawExt = entryPath.split('.').pop()?.toLowerCase() || '';
      const safeExt = sanitizeRasterImageExtension(rawExt);
      if (!safeExt) continue;
      idx++;
      const data = await archive.readBytesFromFile(file, entryPath);
      const mimeType = sanitizeRasterImageMime(safeExt);
      const asset: ExtractedAsset = {
        path: `assets/${assetStem}/img-${idx}.${safeExt}`,
        data,
        mimeType,
      };
      assets.push(asset);
      imagePathMap.set(entryPath, asset);
    }
  }

  const parsed = parseOdtContent(contentXml, metaXml, filename, options, imagePathMap);
  const warnings =
    assets.length > 0
      ? [
          en
            ? `${assets.length} ${assets.length === 1 ? 'image extracted' : 'images extracted'} to assets/${assetStem}/.`
            : `${assets.length} ${assets.length === 1 ? 'imagen extraída' : 'imágenes extraídas'} en assets/${assetStem}/.`,
        ]
      : undefined;

  return {
    markdown: parsed.markdown,
    meta: {
      ...parsed.meta,
      sourceFile: filename,
      sourceFormat: 'ODT',
    },
    assets: assets.length > 0 ? assets : undefined,
    warnings,
  };
}

export async function convertSpreadsheetBuffer(
  buffer: ArrayBuffer,
  filename: string,
  ext: string,
  options: ConversionOptions
): Promise<OfficeConversionResult> {
  const en = (options.uiLocale ?? 'es') === 'en';
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  const parsed = await parseSpreadsheetBuffer(buffer, ext);
  const sections: string[] = [`# ${baseTitle}`];

  for (const sheet of parsed.sheets) {
    if (sheet.rows.length === 0) continue;
    if (parsed.sheets.length > 1 || options.includeNotesAndMeta) {
      sections.push(`## ${en ? 'Sheet' : 'Hoja'}: ${sheet.name}`);
    }
    sections.push(formatMarkdownTable(sheet.rows, true, options.uiLocale ?? 'es'));
  }

  if (sections.length === 1) {
    sections.push(
      en ? '*Spreadsheet without populated cells.*' : '*Libro de cálculo sin celdas con contenido.*'
    );
  }

  return {
    markdown: sections.join('\n\n') + '\n',
    meta: {
      title: baseTitle,
      sourceFile: filename,
      sourceFormat: ext.toUpperCase(),
      sheets: parsed.sheets.length,
    },
  };
}

function extractParagraphsFromDrawingXml(container: Element): string[] {
  const paragraphs = Array.from(container.getElementsByTagName('a:p'));
  const lines: string[] = [];

  for (const p of paragraphs) {
    const pPr = p.getElementsByTagName('a:pPr')[0];
    const lvl = parseInt(pPr?.getAttribute('lvl') || '0', 10) || 0;
    const hasBullet =
      pPr?.getElementsByTagName('a:buChar').length ||
      pPr?.getElementsByTagName('a:buAutoNum').length;
    const runs = Array.from(p.getElementsByTagName('a:t'))
      .map((t) => t.textContent || '')
      .join('')
      .trim();

    if (!runs) continue;
    if (hasBullet || lvl > 0) {
      const indent = '  '.repeat(Math.min(lvl, 4));
      lines.push(`${indent}- ${runs}`);
    } else {
      lines.push(runs);
    }
  }
  return lines;
}

export async function convertPptxBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ConversionOptions
): Promise<OfficeConversionResult> {
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  const archive = await loadSafeZipArchive(buffer, 'PPTX');

  let coreProps: Partial<DocumentMetadata> = {};
  const coreBytes = await archive.readBytes('docProps/core.xml');
  if (coreBytes) {
    coreProps = parseCorePropsXml(decodeTextBuffer(coreBytes));
  }

  const slidePaths = Object.keys(archive.zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml$/)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml$/)?.[1] || '0', 10);
      return na - nb;
    });

  const sections: string[] = [`# ${coreProps.title || baseTitle}`];

  for (let i = 0; i < slidePaths.length; i++) {
    const slideNum = i + 1;
    const slideBytes = await archive.readBytes(slidePaths[i]);
    if (!slideBytes) continue;
    const slideXml = decodeTextBuffer(slideBytes);
    const doc = new DOMParser().parseFromString(slideXml, 'application/xml');

    const shapes = Array.from(doc.getElementsByTagName('p:sp'));
    let slideTitle = '';
    const slideBody: string[] = [];

    for (const sp of shapes) {
      const ph = sp.getElementsByTagName('p:ph')[0];
      const phType = ph?.getAttribute('type') || '';
      const lines = extractParagraphsFromDrawingXml(sp);
      if (lines.length === 0) continue;

      if ((phType === 'title' || phType === 'ctrTitle') && !slideTitle) {
        slideTitle = lines.join(' ').replace(/^-\s+/, '');
      } else {
        slideBody.push(...lines);
      }
    }

    if (options.gfmTables) {
      const tables = Array.from(doc.getElementsByTagName('a:tbl'));
      for (const tbl of tables) {
        const rows = Array.from(tbl.getElementsByTagName('a:tr')).map((tr) =>
          Array.from(tr.getElementsByTagName('a:tc')).map((tc) =>
            Array.from(tc.getElementsByTagName('a:t'))
              .map((t) => t.textContent || '')
              .join(' ')
              .trim()
          )
        );
        if (rows.length > 0) {
          slideBody.push('', formatMarkdownTable(rows, true), '');
        }
      }
    }

    const en = (options.uiLocale ?? 'es') === 'en';
    const slideWord = en ? 'Slide' : 'Diapositiva';
    const heading = slideTitle
      ? `## ${slideWord} ${slideNum}: ${slideTitle}`
      : `## ${slideWord} ${slideNum}`;
    sections.push(heading);
    if (slideBody.length > 0) {
      sections.push(slideBody.join('\n'));
    }

    if (options.includeNotesAndMeta) {
      const notePath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
      const noteBytes = await archive.readBytes(notePath);
      if (noteBytes) {
        const noteXml = decodeTextBuffer(noteBytes);
        const noteDoc = new DOMParser().parseFromString(noteXml, 'application/xml');
        const noteLines = Array.from(noteDoc.getElementsByTagName('p:sp'))
          .filter((sp) => sp.getElementsByTagName('p:ph')[0]?.getAttribute('type') !== 'sldNum')
          .flatMap((sp) => extractParagraphsFromDrawingXml(sp))
          .filter((l) => l && !/^\d+$/.test(l));
        if (noteLines.length > 0) {
          sections.push(
            `> **${en ? 'Speaker notes' : 'Notas del orador'}:** ${noteLines.join(' ')}`
          );
        }
      }
    }
  }

  return {
    markdown: sections.join('\n\n') + '\n',
    meta: {
      title: coreProps.title || baseTitle,
      author: coreProps.author,
      created: coreProps.created,
      sourceFile: filename,
      sourceFormat: 'PPTX',
      slides: slidePaths.length,
    },
  };
}

export async function convertEpubBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ConversionOptions
): Promise<OfficeConversionResult> {
  const en = (options.uiLocale ?? 'es') === 'en';
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  const assetStem = sanitizeAssetFolderStem(filename);
  const archive = await loadSafeZipArchive(buffer, 'EPUB');

  const containerBytes = await archive.readBytes('META-INF/container.xml');
  const containerXml = containerBytes ? decodeTextBuffer(containerBytes) : undefined;
  if (!containerXml) {
    throw new Error(
      en
        ? 'Invalid EPUB: missing META-INF/container.xml'
        : 'EPUB inválido: falta META-INF/container.xml'
    );
  }

  const containerDoc = new DOMParser().parseFromString(containerXml, 'application/xml');
  const rawOpfPath =
    containerDoc.getElementsByTagName('rootfile')[0]?.getAttribute('full-path') || '';
  const opfPath = resolveSafeZipPath('', rawOpfPath);
  const opfBytes = opfPath ? await archive.readBytes(opfPath) : null;
  if (!opfPath || !opfBytes) {
    throw new Error(
      en
        ? 'Invalid EPUB: could not find the OPF manifest'
        : 'EPUB inválido: no se encontró el manifiesto OPF'
    );
  }

  const opfXml = decodeTextBuffer(opfBytes);
  const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');

  const bookTitle =
    extractXmlText(opfDoc.getElementsByTagName('dc:title')[0]) || baseTitle;
  const author = extractXmlText(opfDoc.getElementsByTagName('dc:creator')[0]) || undefined;
  const language = extractXmlText(opfDoc.getElementsByTagName('dc:language')[0]) || undefined;

  const manifestMap = new Map<string, { href: string; mediaType: string }>();
  const assets: ExtractedAsset[] = [];
  const resolvedImageTargets = new Map<string, string>();
  let imgCounter = 0;

  for (const item of Array.from(opfDoc.getElementsByTagName('item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    const mediaType = item.getAttribute('media-type') || '';
    if (id && href) {
      const decodedHref = safeDecodeUriComponent(href);
      manifestMap.set(id, { href: decodedHref, mediaType });

      if (options.extractImages && mediaType.startsWith('image/')) {
        const safeExt = sanitizeRasterImageExtension(mediaType) || sanitizeRasterImageExtension(decodedHref.split('.').pop() || '');
        if (!safeExt) continue;
        const resolvedImg = resolveSafeZipPath(opfPath, decodedHref);
        const imgBytes = resolvedImg ? await archive.readBytes(resolvedImg) : null;
        if (resolvedImg && imgBytes) {
          imgCounter++;
          const targetPath = `assets/${assetStem}/img-${imgCounter}.${safeExt}`;
          assets.push({
            path: targetPath,
            data: imgBytes,
            mimeType: sanitizeRasterImageMime(safeExt),
          });
          resolvedImageTargets.set(resolvedImg, targetPath);
        }
      }
    }
  }

  const spineItems = Array.from(opfDoc.getElementsByTagName('itemref'))
    .map((ref) => ref.getAttribute('idref'))
    .filter((id): id is string => Boolean(id));

  const chapters: string[] = [`# ${bookTitle}`];
  let chapterCount = 0;

  for (const idref of spineItems) {
    const entry = manifestMap.get(idref);
    if (!entry) continue;
    if (!/html|xhtml|xml/i.test(entry.mediaType) && !/\.x?html?$/i.test(entry.href)) {
      continue;
    }
    const resolvedPath = resolveSafeZipPath(opfPath, entry.href);
    const chapterBytes = resolvedPath ? await archive.readBytes(resolvedPath) : null;
    if (!resolvedPath || !chapterBytes) continue;

    let xhtml = decodeTextBuffer(chapterBytes);
    if (options.extractImages && resolvedImageTargets.size > 0) {
      xhtml = xhtml.replace(
        /(<img\b[^>]*\bsrc=["'])([^"']+)(["'])/gi,
        (full, prefix: string, srcVal: string, suffix: string) => {
          const cleanSrc = safeDecodeUriComponent(srcVal.split('#')[0].split('?')[0]);
          const fullZipImg = resolveSafeZipPath(resolvedPath, cleanSrc);
          const mapped = fullZipImg ? resolvedImageTargets.get(fullZipImg) : undefined;
          return mapped ? `${prefix}${mapped}${suffix}` : full;
        }
      );
    }

    const { markdown } = htmlStringToMarkdown(xhtml, entry.href, options);
    const body = markdown.trim();
    if (body) {
      chapterCount++;
      chapters.push(body);
    }
  }

  const warnings =
    assets.length > 0
      ? [
          en
            ? `${assets.length} ${assets.length === 1 ? 'illustration extracted' : 'illustrations extracted'} to assets/${assetStem}/.`
            : `${assets.length} ${assets.length === 1 ? 'ilustración extraída' : 'ilustraciones extraídas'} en assets/${assetStem}/.`,
        ]
      : undefined;

  return {
    markdown: chapters.join('\n\n---\n\n') + '\n',
    meta: {
      title: bookTitle,
      author,
      language,
      sourceFile: filename,
      sourceFormat: 'EPUB',
      chapters: chapterCount,
    },
    assets: assets.length > 0 ? assets : undefined,
    warnings,
  };
}
