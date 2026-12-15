import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';
import { safeDecodeUriComponent } from '../converters/security';

export interface ParsedPreviewResult {
  frontmatterRaw: string;
  frontmatterEntries: Array<{ key: string; value: string }>;
  sanitizedHtml: string;
}

function extractFrontmatter(markdown: string): {
  raw: string;
  entries: Array<{ key: string; value: string }>;
  body: string;
} {
  const match = markdown.match(/^(---\r?\n[\s\S]*?\r?\n---)\r?\n*/);
  if (!match) {
    return { raw: '', entries: [], body: markdown };
  }

  const blockInner = match[1].replace(/^---\r?\n/, '').replace(/\r?\n---$/, '');
  const entries: Array<{ key: string; value: string }> = [];
  const rawLines = blockInner.split(/\r?\n/);
  let blockKeyIndex = -1;

  for (const line of rawLines) {
    if (blockKeyIndex !== -1) {
      if (line === '') {
        entries[blockKeyIndex].value += '\n\n';
        continue;
      }
      if (/^\s{2,}/.test(line)) {
        const text = line.replace(/^\s{2}/, '');
        const existing = entries[blockKeyIndex].value;
        entries[blockKeyIndex].value =
          !existing || existing.endsWith('\n') ? `${existing}${text}` : `${existing} ${text}`;
        continue;
      }
      entries[blockKeyIndex].value = entries[blockKeyIndex].value.trim();
      blockKeyIndex = -1;
    }

    const listMatch = line.match(/^\s+-\s+(.+)$/);
    if (listMatch && entries.length > 0) {
      const cleanItem = listMatch[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"');
      const last = entries[entries.length - 1];
      const multilineListKeys = new Set(['key_points', 'outline', 'tables_summary']);
      if (multilineListKeys.has(last.key)) {
        last.value = last.value ? `${last.value}\n• ${cleanItem}` : `• ${cleanItem}`;
      } else {
        last.value = last.value ? `${last.value}, ${cleanItem}` : cleanItem;
      }
      continue;
    }

    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const rawVal = line.slice(idx + 1).trim();

    if (rawVal === '|' || rawVal === '>') {
      if (key) {
        entries.push({ key, value: '' });
        blockKeyIndex = entries.length - 1;
      }
      continue;
    }

    const value = rawVal.replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"');
    if (key) {
      entries.push({ key, value });
    }
  }

  if (blockKeyIndex !== -1) {
    entries[blockKeyIndex].value = entries[blockKeyIndex].value.trim();
  }

  return {
    raw: match[1],
    entries: entries.filter((e) => e.value.length > 0),
    body: markdown.slice(match[0].length),
  };
}

function renderLatexPlaceholders(body: string): {
  textWithPlaceholders: string;
  mathMap: Map<string, string>;
} {
  const mathMap = new Map<string, string>();
  const codePlaceholders = new Map<string, string>();
  let idx = 0;

  // Protect fenced code blocks and inline code so $ inside code isn't parsed as math
  let protectedText = body.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const token = `@@CODE_TOKEN_${idx++}@@`;
    codePlaceholders.set(token, match);
    return token;
  });

  // Render block math $$...$$
  protectedText = protectedText.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => {
    const token = `@@MATH_BLOCK_${idx++}@@`;
    const rendered = katex.renderToString(tex.trim(), {
      displayMode: true,
      throwOnError: false,
      strict: false,
    });
    mathMap.set(token, rendered);
    return `\n\n${token}\n\n`;
  });

  // Render inline math $...$
  protectedText = protectedText.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_m, tex: string) => {
    const token = `@@MATH_INLINE_${idx++}@@`;
    const rendered = katex.renderToString(tex.trim(), {
      displayMode: false,
      throwOnError: false,
      strict: false,
    });
    mathMap.set(token, rendered);
    return token;
  });

  // Restore code blocks before passing to marked
  for (const [token, original] of codePlaceholders.entries()) {
    protectedText = protectedText.replace(token, () => original);
  }

  return { textWithPlaceholders: protectedText, mathMap };
}

function rewriteAssetImages(html: string, assetUrlMap?: Map<string, string>): string {
  if (!assetUrlMap || assetUrlMap.size === 0) return html;
  return html.replace(
    /(<img\b[^>]*\bsrc=["'])([^"']+)(["'])/gi,
    (full, prefix: string, rawSrc: string, suffix: string) => {
      const normalized = rawSrc.replace(/^\.\//, '');
      const mapped =
        assetUrlMap.get(normalized) ?? assetUrlMap.get(safeDecodeUriComponent(normalized));
      return mapped ? `${prefix}${mapped}${suffix}` : full;
    }
  );
}

const SAFE_CSS_PROP_PATTERN =
  /^(?:width|min-width|max-width|height|min-height|top|bottom|left|right|margin(?:-(?:top|right|bottom|left))?|padding(?:-(?:top|right|bottom|left))?|vertical-align|position|display|font-size|line-height|border(?:-(?:top|right|bottom|left))?(?:-(?:width|style|color))?|transform|color|background-color|text-align)$/i;

function sanitizeInlineStyleValue(styleText: string): string {
  if (!styleText || /url\s*\(|expression\s*\(|@import|javascript:|vbscript:/i.test(styleText)) {
    return '';
  }
  const safeDecls: string[] = [];
  for (const decl of styleText.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim();
    const val = decl.slice(colon + 1).trim();
    if (!prop || !val) continue;
    if (SAFE_CSS_PROP_PATTERN.test(prop) && !/[<>\\]/.test(val)) {
      safeDecls.push(`${prop}: ${val}`);
    }
  }
  return safeDecls.join('; ');
}

let purifyHookInstalled = false;
function ensurePurifyHooks() {
  if (purifyHookInstalled || typeof window === 'undefined') return;
  if (typeof DOMPurify.addHook !== 'function') return;
  DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName !== 'style') return;
    const el = node as Element;
    const insideKatex = typeof el.closest === 'function' && Boolean(el.closest('.katex'));
    if (!insideKatex) {
      data.keepAttr = false;
      data.attrValue = '';
      return;
    }
    const cleaned = sanitizeInlineStyleValue(data.attrValue);
    if (!cleaned) {
      data.keepAttr = false;
      data.attrValue = '';
    } else {
      data.attrValue = cleaned;
    }
  });
  purifyHookInstalled = true;
}

export function renderMarkdownPreview(
  markdown: string,
  assetUrlMap?: Map<string, string>
): ParsedPreviewResult {
  const { raw, entries, body } = extractFrontmatter(markdown);
  const { textWithPlaceholders, mathMap } = renderLatexPlaceholders(body);

  let html = marked.parse(textWithPlaceholders, {
    gfm: true,
    breaks: false,
    async: false,
  }) as string;

  for (const [token, renderedMath] of mathMap.entries()) {
    html = html.replace(new RegExp(`<p>${token}</p>`, 'g'), renderedMath);
    html = html.replace(token, () => renderedMath);
  }

  html = rewriteAssetImages(html, assetUrlMap);

  ensurePurifyHooks();

  const sanitizedHtml = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, mathMl: true },
    ADD_TAGS: [
      'annotation',
      'semantics',
      'mrow',
      'mi',
      'mo',
      'mn',
      'msup',
      'msub',
      'mfrac',
      'msqrt',
      'mtext',
      'svg',
      'path',
      'line',
      'rect',
    ],
    ADD_ATTR: ['encoding', 'aria-hidden', 'style', 'viewBox', 'd', 'preserveAspectRatio', 'width', 'height', 'x', 'y'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button'],
    FORBID_ATTR: ['srcdoc', 'formaction'],
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel|blob):|data:image\/(?:png|jpe?g|gif|webp|bmp);base64,|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });

  return {
    frontmatterRaw: raw,
    frontmatterEntries: entries,
    sanitizedHtml,
  };
}
