import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type { ConversionOptions, DocumentMetadata } from '../types/converter';

function createTurndown(options: ConversionOptions): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });

  if (options.gfmTables) {
    td.use(gfm);
  }

  td.remove(['script', 'style', 'noscript', 'template']);

  // Preserve LaTeX annotations inside KaTeX / MathML
  td.addRule('mathAnnotation', {
    filter: (node) => {
      if (node.nodeName.toLowerCase() !== 'span' && node.nodeName.toLowerCase() !== 'math') {
        return false;
      }
      const el = node as Element;
      if (el.classList?.contains('katex-display') || el.classList?.contains('katex')) {
        return !!el.querySelector('annotation[encoding="application/x-tex"]');
      }
      if (node.nodeName.toLowerCase() === 'math') {
        return !!el.querySelector('annotation[encoding="application/x-tex"]');
      }
      return false;
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      const tex = ann?.textContent?.trim() ?? '';
      if (!tex) return '';
      const isDisplay =
        el.classList?.contains('katex-display') ||
        el.getAttribute('display') === 'block';
      return isDisplay ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
    },
  });

  // Preserve <pre><code class="language-...">
  td.addRule('fencedCodeWithLang', {
    filter: (node) => {
      return (
        node.nodeName === 'PRE' &&
        node.firstChild !== null &&
        node.firstChild.nodeName === 'CODE'
      );
    },
    replacement: (_content, node) => {
      const codeEl = node.firstChild as Element;
      const cls = codeEl.getAttribute('class') || '';
      const langMatch = cls.match(/(?:language-|lang-)([a-zA-Z0-9_+-]+)/);
      const lang = langMatch ? langMatch[1] : '';
      const code = (codeEl.textContent || '').replace(/\n+$/, '');
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
    },
  });

  td.addRule('kbdInline', {
    filter: 'kbd',
    replacement: (content) => `\`${content.trim()}\``,
  });

  td.addRule('figureCaption', {
    filter: 'figure',
    replacement: (content) => `\n\n${content.trim()}\n\n`,
  });

  td.addRule('figcaption', {
    filter: 'figcaption',
    replacement: (content) => (content.trim() ? `\n*${content.trim()}*` : ''),
  });

  td.addRule('detailsBlock', {
    filter: 'details',
    replacement: (content) => `\n\n${content.trim()}\n\n`,
  });

  td.addRule('summaryHeading', {
    filter: 'summary',
    replacement: (content) => (content.trim() ? `### ${content.trim()}\n\n` : ''),
  });

  return td;
}

function protectLatexInDom(root: Element): Map<string, string> {
  const tokens = new Map<string, string>();
  let idx = 0;

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const parentTag = current.parentElement?.tagName.toLowerCase();
    if (
      parentTag !== 'code' &&
      parentTag !== 'pre' &&
      parentTag !== 'script' &&
      parentTag !== 'style'
    ) {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  for (const node of textNodes) {
    const val = node.nodeValue;
    if (!val || (!val.includes('\\(') && !val.includes('\\[') && !val.includes('$$'))) {
      continue;
    }

    let next = val.replace(/\\\[([\s\S]*?)\\\]/g, (_m, tex: string) => {
      const token = `FOLIOMATHBLOCK${idx++}END`;
      tokens.set(token, `\n\n$$\n${tex.trim()}\n$$\n\n`);
      return token;
    });

    next = next.replace(/\$\$([\s\S]*?)\$\$/g, (_m, tex: string) => {
      const token = `FOLIOMATHBLOCK${idx++}END`;
      tokens.set(token, `\n\n$$\n${tex.trim()}\n$$\n\n`);
      return token;
    });

    next = next.replace(/\\\(([\s\S]*?)\\\)/g, (_m, tex: string) => {
      const token = `FOLIOMATHINLINE${idx++}END`;
      tokens.set(token, `$${tex.trim()}$`);
      return token;
    });

    node.nodeValue = next;
  }

  return tokens;
}

export function extractHtmlMetadata(doc: Document, fallbackTitle: string): Partial<DocumentMetadata> {
  const title =
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() ||
    doc.querySelector('title')?.textContent?.trim() ||
    doc.querySelector('h1')?.textContent?.trim() ||
    fallbackTitle;

  const author =
    doc.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() ||
    doc.querySelector('meta[property="article:author"]')?.getAttribute('content')?.trim() ||
    undefined;

  const language = doc.documentElement?.getAttribute('lang')?.trim() || undefined;

  const created =
    doc.querySelector('meta[name="date"]')?.getAttribute('content')?.trim() ||
    doc.querySelector('meta[property="article:published_time"]')?.getAttribute('content')?.trim() ||
    undefined;

  return { title, author, language, created };
}

export function htmlStringToMarkdown(
  html: string,
  filename: string,
  options: ConversionOptions,
  overrideTitle?: string
): { markdown: string; meta: Partial<DocumentMetadata> } {
  const baseTitle = overrideTitle || filename.replace(/\.[^.]+$/, '');
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const meta = extractHtmlMetadata(doc, baseTitle);

  const target = doc.body || doc.documentElement;
  const mathTokens = options.normalizeLatex ? protectLatexInDom(target) : new Map<string, string>();
  const td = createTurndown(options);
  let md = td.turndown(target).trim();

  for (const [token, replacement] of mathTokens.entries()) {
    md = md.replace(token, () => replacement);
  }

  // Unescape numbered headings like "## 1\. Título" -> "## 1. Título"
  md = md.replace(/^(#{1,6}\s+\d+)\\\./gm, '$1.');

  if (meta.title && !/^#\s+/m.test(md)) {
    md = `# ${meta.title}\n\n${md}`;
  }

  return {
    markdown: md + '\n',
    meta,
  };
}
