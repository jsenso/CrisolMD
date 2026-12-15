import type { AppLocale, ConversionStats, DocumentMetadata } from '../types/converter';
import { computeMarkdownStats, splitByCodeFences } from './postProcess';

const STOPWORDS_ES = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'y', 'e', 'o', 'u',
  'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde', 'que', 'qué',
  'como', 'cómo', 'cuando', 'cuándo', 'donde', 'dónde', 'quien', 'quién', 'cual', 'cuales',
  'se', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'es', 'son', 'era', 'fue', 'ser', 'estar', 'está',
  'están', 'hay', 'ha', 'han', 'había', 'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'esos',
  'esas', 'aquel', 'aquella', 'más', 'menos', 'muy', 'ya', 'también', 'pero', 'sino', 'aunque',
  'porque', 'pues', 'si', 'sí', 'no', 'ni', 'todo', 'toda', 'todos', 'todas', 'cada', 'otro',
  'otra', 'otros', 'otras', 'mismo', 'misma', 'mismos', 'puede', 'pueden', 'hacer', 'forma',
  'parte', 'solo', 'sólo', 'así', 'además', 'mediante', 'dentro', 'fuera', 'antes', 'después',
  'durante', 'según', 'bajo', 'ante', 'tras', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'tiene',
  'tienen', 'debe', 'deben', 'será', 'sido', 'siendo', 'cuyo', 'cuya', 'cuyos', 'cuyas', 'través',
  'caso', 'casos', 'tipo', 'tipos', 'nivel', 'modo', 'vez', 'veces', 'bien', 'gran', 'mayor',
  'menor', 'nuevo', 'nueva', 'nuevos', 'nuevas', 'general', 'ejemplo', 'página', 'páginas',
]);

const STOPWORDS_EN = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'from', 'up', 'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'this', 'that',
  'these', 'those', 'it', 'its', 'they', 'their', 'them', 'we', 'our', 'you', 'your', 'he',
  'she', 'his', 'her', 'not', 'no', 'yes', 'as', 'if', 'when', 'where', 'which', 'who', 'what',
  'how', 'than', 'then', 'so', 'also', 'only', 'more', 'most', 'other', 'some', 'such', 'all',
  'each', 'very', 'just', 'over', 'under', 'between', 'while', 'using', 'used', 'use', 'page',
]);

const DISCOURSE_BOOST_MARKERS = [
  'objetivo', 'finalidad', 'propósito', 'conclusión', 'conclusiones', 'resumen', 'resultado',
  'resultados', 'recomendación', 'recomendaciones', 'alcance', 'principio', 'principal',
  'establece', 'garantiza', 'permite', 'define', 'describe', 'analiza', 'propone', 'incluye',
  'requiere', 'fundamental', 'clave', 'esencial', 'importante', 'significativo', 'impacto',
  'estrategia', 'evaluación', 'diagnóstico', 'implementación', 'seguimiento', 'normativa',
  'objective', 'purpose', 'conclusion', 'summary', 'result', 'results', 'recommendation',
  'scope', 'establishes', 'provides', 'defines', 'describes', 'analyzes', 'proposes',
  'requires', 'key', 'essential', 'significant', 'strategy', 'evaluation',
];

const LANG_MARKERS: Array<{ code: string; words: string[] }> = [
  { code: 'es', words: ['el', 'la', 'los', 'las', 'de', 'del', 'que', 'en', 'con', 'para', 'por', 'una', 'está', 'son', 'como', 'más'] },
  { code: 'en', words: ['the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with', 'are', 'this', 'from', 'have', 'which'] },
  { code: 'fr', words: ['le', 'la', 'les', 'des', 'est', 'dans', 'pour', 'avec', 'une', 'sur', 'qui', 'que', 'pas', 'nous'] },
  { code: 'pt', words: ['os', 'as', 'do', 'da', 'dos', 'das', 'em', 'com', 'para', 'que', 'não', 'uma', 'são', 'mais'] },
  { code: 'de', words: ['der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'mit', 'für', 'auf', 'von', 'nicht', 'auch', 'sind'] },
];

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\$\$[\s\S]+?\$\$/g, '')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function getNonCodeText(markdownBody: string): string {
  return splitByCodeFences(markdownBody)
    .filter((s) => !s.isCode)
    .map((s) => s.content)
    .join('\n');
}

function tokenizeContentWords(text: string): string[] {
  const tokens = text.toLowerCase().match(/\p{L}[\p{L}\p{N}-]{2,}/gu) ?? [];
  return tokens.filter(
    (w) => w.length >= 3 && !/^\d+$/.test(w) && !STOPWORDS_ES.has(w) && !STOPWORDS_EN.has(w)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  return intersection / (a.size + b.size - intersection);
}

export function detectLanguageLocal(text: string): string | undefined {
  const words = text.toLowerCase().match(/\p{L}{2,}/gu);
  if (!words || words.length < 8) return undefined;

  const sample = words.slice(0, 900);
  const counts = new Map<string, number>();
  for (const w of sample) {
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }

  let bestCode: string | undefined;
  let bestScore = 0;

  for (const lang of LANG_MARKERS) {
    let score = 0;
    for (const marker of lang.words) {
      score += counts.get(marker) ?? 0;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCode = lang.code;
    }
  }

  return bestScore >= 3 ? bestCode : undefined;
}

export function extractOutline(markdownBody: string, maxItems = 20): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const headings: string[] = [];
  const regex = /^#{1,4}\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(nonCode)) !== null) {
    const clean = stripInlineMarkdown(match[1]).replace(/\s+#*$/, '').trim();
    if (clean && !headings.includes(clean)) {
      headings.push(clean);
      if (headings.length >= maxItems) break;
    }
  }

  // Fallback for PDFs / plain docs with few explicit Markdown headings:
  // capture numbered section titles or bold standalone section headers
  if (headings.length < 3) {
    const lines = nonCode.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith('|') || line.startsWith('- ')) continue;

      const boldLineMatch = line.match(/^\*\*([^*]{4,90})\*\*$/);
      const numberedSectionMatch = line.match(
        /^(?:(?:\d+\.)+\d*|[IVXLCDM]+\.)\s+([\p{Lu}][^\n]{3,85})$/u
      );
      const chapterMatch = line.match(
        /^(?:CAP[ÍI]TULO|SECCI[ÓO]N|ANEXO|APARTADO|M[ÓO]DULO)\s+[\w\d.-]+(?:\s*[:.-]\s*.+)?$/i
      );

      let candidate = '';
      if (boldLineMatch) {
        candidate = stripInlineMarkdown(boldLineMatch[1]);
      } else if (numberedSectionMatch && !/[.,;]$/.test(line)) {
        candidate = stripInlineMarkdown(line);
      } else if (chapterMatch && line.length <= 95) {
        candidate = stripInlineMarkdown(line);
      }

      if (candidate && candidate.length >= 4 && !headings.includes(candidate)) {
        headings.push(candidate);
        if (headings.length >= maxItems) break;
      }
    }
  }

  return headings;
}

export function extractCodeLanguages(markdownBody: string): string[] {
  const langs = new Set<string>();
  const regex = /^```([a-zA-Z0-9_+-]+)\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdownBody)) !== null) {
    const lang = match[1].trim().toLowerCase();
    if (lang) langs.add(lang);
  }
  return Array.from(langs);
}

export function extractTableSummaries(
  markdownBody: string,
  maxTables = 10,
  uiLocale: AppLocale = 'es'
): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const lines = nonCode.split(/\r?\n/);
  const summaries: string[] = [];
  const seenSignatures = new Set<string>();

  let currentHeading = '';

  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim();

    const hMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (hMatch) {
      currentHeading = stripInlineMarkdown(hMatch[1]);
      continue;
    }

    const boldTitle = line.match(/^\*\*([^*]{4,80})\*\*$/);
    if (boldTitle) {
      currentHeading = stripInlineMarkdown(boldTitle[1]);
      continue;
    }

    if (
      line.startsWith('|') &&
      line.endsWith('|') &&
      /^\|(?:\s*:?-{1,}:?\s*\|)+$/.test(lines[i + 1].trim())
    ) {
      const cols = line
        .slice(1, -1)
        .split('|')
        .map((c) => stripInlineMarkdown(c))
        .filter(Boolean)
        .slice(0, 7);

      if (cols.length > 0) {
        // Check preceding non-empty non-table line as caption if nearby
        let contextLabel = currentHeading;
        for (let back = i - 1; back >= Math.max(0, i - 3); back--) {
          const prev = lines[back].trim();
          if (!prev || prev.startsWith('<!--') || prev.startsWith('|')) continue;
          const prevClean = stripInlineMarkdown(prev.replace(/^#{1,6}\s+/, ''));
          if (prevClean.length >= 4 && prevClean.length <= 85 && !/[.]$/.test(prevClean)) {
            contextLabel = prevClean.replace(/:$/, '');
          }
          break;
        }

        const sig = `${contextLabel.toLowerCase()}::${cols.join('|').toLowerCase()}`;
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          const colList = cols.join(', ');
          summaries.push(
            contextLabel
              ? uiLocale === 'en'
                ? `${contextLabel} (columns: ${colList})`
                : `${contextLabel} (columnas: ${colList})`
              : uiLocale === 'en'
              ? `Table with columns: ${colList}`
              : `Tabla con columnas: ${colList}`
          );
          if (summaries.length >= maxTables) break;
        }
      }

      // Skip past table body
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        i++;
      }
      i--;
    }
  }

  return summaries;
}

interface CandidateSentence {
  index: number;
  text: string;
  tokens: Set<string>;
  score: number;
}

function splitProseSentences(nonCode: string): string[] {
  const blocks = nonCode.split(/\n{2,}/);
  const rawSentences: string[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (!block) continue;
    if (
      /^#{1,6}\s/.test(block) ||
      /^\|/.test(block) ||
      /^(-{3,}|\*{3,}|_{3,})$/.test(block) ||
      /^<!--/.test(block) ||
      /^\$\$/.test(block) ||
      /^>\s*\*\*(?:Notas|Speaker notes|Notes)/.test(block)
    ) {
      continue;
    }

    // For multi-item bullet blocks, convert substantive bullets into sentence units
    const lines = block.split(/\r?\n/).map((l) => l.trim());
    const bulletLines = lines.filter((l) => /^(?:[-*+]|\d+\.)\s+/.test(l));
    if (bulletLines.length >= 2 && bulletLines.length >= lines.length * 0.6) {
      for (const bl of bulletLines) {
        const cleanBullet = stripInlineMarkdown(
          bl.replace(/^(?:[-*+]|\d+\.)\s+/, '')
        );
        if (cleanBullet.length >= 45 && cleanBullet.length <= 360) {
          const normalized = /[.!?]$/.test(cleanBullet) ? cleanBullet : `${cleanBullet}.`;
          rawSentences.push(normalized);
        }
      }
      continue;
    }

    const cleanParagraph = stripInlineMarkdown(
      block.replace(/^>\s*/gm, '').replace(/^(?:[-*+]|\d+\.)\s+/gm, '')
    );
    if (
      cleanParagraph.length < 30 ||
      /^(?:Autor(?:a|es)?|Elaborado por|Redactado por|Fecha(?:\s+de\s+publicaci[oó]n|\s+del\s+documento)?|Versi[oó]n|Author|Date)\s*:/i.test(
        cleanParagraph
      )
    ) {
      continue;
    }

    // Split paragraph into sentences while avoiding common abbreviations
    const parts = cleanParagraph.split(/(?<=[.!?])\s+(?=[\p{Lu}\d«"¿¡])/u);
    for (const part of parts) {
      const s = part.trim();
      if (s.length >= 35 && s.length <= 420 && !/^https?:\/\/\S+$/i.test(s)) {
        rawSentences.push(/[.!?]$/.test(s) ? s : `${s}.`);
      }
    }
  }

  return rawSentences;
}

export function extractSummary(
  markdownBody: string,
  title = '',
  outline: string[] = [],
  tablesSummary: string[] = [],
  uiLocale: AppLocale = 'es'
): string | undefined {
  const nonCode = getNonCodeText(markdownBody);
  const sentences = splitProseSentences(nonCode);

  if (sentences.length === 0) {
    if (tablesSummary.length > 0) {
      return uiLocale === 'en'
        ? `Structured document focused on tabular data covering: ${tablesSummary.slice(0, 4).join('; ')}.`
        : `Documento estructurado centrado en datos tabulares que recoge: ${tablesSummary.slice(0, 4).join('; ')}.`;
    }
    const langs = extractCodeLanguages(markdownBody);
    if (langs.length > 0) {
      return uiLocale === 'en'
        ? `Technical file or source code in ${langs.join(', ')} (${outline.slice(0, 3).join(', ') || 'modular structure'}).`
        : `Archivo técnico o código fuente en ${langs.join(', ')} (${outline.slice(0, 3).join(', ') || 'estructura modular'}).`;
    }
    if (outline.length > 0) {
      return uiLocale === 'en'
        ? `Document organized into the following sections: ${outline.slice(0, 6).join(', ')}.`
        : `Documento organizado en las siguientes secciones: ${outline.slice(0, 6).join(', ')}.`;
    }
    return undefined;
  }

  // If document is short (<= 6 sentences and total <= 1400 chars), return all clean sentences coherently
  const totalLen = sentences.reduce((acc, s) => acc + s.length + 1, 0);
  if (sentences.length <= 6 && totalLen <= 1400) {
    let joined = sentences.join(' ');
    if (tablesSummary.length > 0 && joined.length < 1100) {
      joined +=
        uiLocale === 'en'
          ? `\n\nThe document also includes informational tables about: ${tablesSummary.slice(0, 3).join('; ')}.`
          : `\n\nEl documento incluye además tablas informativas sobre: ${tablesSummary.slice(0, 3).join('; ')}.`;
    }
    return joined;
  }

  // Build document-wide word frequency & title/heading vocabulary
  const docFreq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of tokenizeContentWords(s)) {
      docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
    }
  }

  const maxFreq = Math.max(1, ...docFreq.values());
  const titleHeadingWords = new Set(tokenizeContentWords(`${title} ${outline.join(' ')}`));

  const candidates: CandidateSentence[] = sentences.map((text, index) => {
    const words = tokenizeContentWords(text);
    const tokens = new Set(words);

    // Normalized TF score
    let tfScore = 0;
    for (const w of words) {
      tfScore += (docFreq.get(w) ?? 1) / maxFreq;
    }
    tfScore = words.length > 0 ? tfScore / Math.sqrt(words.length) : 0;

    // Heading & title overlap
    let headingMatches = 0;
    for (const tok of tokens) {
      if (titleHeadingWords.has(tok)) headingMatches++;
    }
    const headingBoost = Math.min(2.2, headingMatches * 0.45);

    // Discourse significance boost
    const lower = text.toLowerCase();
    let discourseBoost = 0;
    for (const marker of DISCOURSE_BOOST_MARKERS) {
      if (lower.includes(marker)) {
        discourseBoost += 0.35;
      }
    }
    discourseBoost = Math.min(1.4, discourseBoost);

    // Positional boost (opening context & closing conclusions)
    const relPos = index / Math.max(1, sentences.length - 1);
    const positionBoost = relPos <= 0.12 || relPos >= 0.85 ? 0.6 : 0;

    // Penalize overly short fragments or overly numeric strings
    const digitRatio = (text.match(/\d/g)?.length ?? 0) / Math.max(1, text.length);
    const numericPenalty = digitRatio > 0.25 ? 0.8 : 0;

    const score = tfScore + headingBoost + discourseBoost + positionBoost - numericPenalty;
    return { index, text, tokens, score };
  });

  // Divide document into sequential zones so the long summary covers start, middle, and end
  const zoneCount = sentences.length >= 24 ? 4 : sentences.length >= 12 ? 3 : 2;
  const maxSummaryChars = 1950;
  const maxSentences = 11;
  const selected: CandidateSentence[] = [];

  const isTooSimilar = (cand: CandidateSentence) =>
    selected.some((sel) => jaccardSimilarity(cand.tokens, sel.tokens) > 0.48);

  // Pick top 2 non-redundant sentences from each zone first
  for (let z = 0; z < zoneCount; z++) {
    const startIdx = Math.floor((z * candidates.length) / zoneCount);
    const endIdx = Math.floor(((z + 1) * candidates.length) / zoneCount);
    const zoneCands = candidates
      .slice(startIdx, endIdx)
      .sort((a, b) => b.score - a.score);

    let pickedInZone = 0;
    for (const cand of zoneCands) {
      if (pickedInZone >= 2) break;
      if (isTooSimilar(cand)) continue;
      selected.push(cand);
      pickedInZone++;
    }
  }

  // Fill remaining budget with highest-scoring overall sentences across the whole doc
  const remainingCands = [...candidates].sort((a, b) => b.score - a.score);
  let currentChars = selected.reduce((acc, s) => acc + s.text.length + 1, 0);

  for (const cand of remainingCands) {
    if (selected.length >= maxSentences || currentChars >= maxSummaryChars) break;
    if (selected.some((s) => s.index === cand.index)) continue;
    if (isTooSimilar(cand)) continue;
    if (currentChars + cand.text.length + 1 > maxSummaryChars + 180) continue;
    selected.push(cand);
    currentChars += cand.text.length + 1;
  }

  // Order chronologically as they appear in the source document
  selected.sort((a, b) => a.index - b.index);

  // Group into 2 or 3 coherent paragraphs for readability
  const paragraphs: string[] = [];
  if (selected.length <= 3) {
    paragraphs.push(selected.map((s) => s.text).join(' '));
  } else if (selected.length <= 6) {
    const mid = Math.ceil(selected.length / 2);
    paragraphs.push(selected.slice(0, mid).map((s) => s.text).join(' '));
    paragraphs.push(selected.slice(mid).map((s) => s.text).join(' '));
  } else {
    const p1 = Math.ceil(selected.length / 3);
    const p2 = Math.ceil((selected.length * 2) / 3);
    paragraphs.push(selected.slice(0, p1).map((s) => s.text).join(' '));
    paragraphs.push(selected.slice(p1, p2).map((s) => s.text).join(' '));
    paragraphs.push(selected.slice(p2).map((s) => s.text).join(' '));
  }

  if (tablesSummary.length > 0 && currentChars < maxSummaryChars) {
    paragraphs.push(
      uiLocale === 'en'
        ? `The document includes structured tabular information covering: ${tablesSummary.slice(0, 5).join('; ')}.`
        : `El documento incorpora información tabular estructurada sobre: ${tablesSummary.slice(0, 5).join('; ')}.`
    );
  }

  return paragraphs.join('\n\n');
}

export function extractKeyPoints(
  markdownBody: string,
  summaryText = '',
  maxPoints = 7
): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const summaryLines = summaryText ? summaryText.split(/\n+/) : [];
  const summaryTokenSets = summaryLines.map((l) => new Set(tokenizeContentWords(l)));

  const listMatches = nonCode.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)$/gm) ?? [];
  const candidates: Array<{ text: string; score: number; tokens: Set<string> }> = [];

  for (const raw of listMatches) {
    const clean = stripInlineMarkdown(raw.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ''));
    if (clean.length < 30 || clean.length > 260) continue;
    const words = tokenizeContentWords(clean);
    if (words.length < 4) continue;
    const tokens = new Set(words);
    const lower = clean.toLowerCase();
    let score = Math.min(3, words.length * 0.25);
    for (const marker of DISCOURSE_BOOST_MARKERS) {
      if (lower.includes(marker)) score += 0.5;
    }
    candidates.push({ text: clean, score, tokens });
  }

  // Sort by informativeness and pick non-redundant items not already duplicated verbatim in summary
  candidates.sort((a, b) => b.score - a.score);
  const picked: Array<{ text: string; tokens: Set<string> }> = [];

  for (const cand of candidates) {
    if (picked.length >= maxPoints) break;
    const dupInPicked = picked.some((p) => jaccardSimilarity(p.tokens, cand.tokens) > 0.55);
    const dupInSummary = summaryTokenSets.some((st) => jaccardSimilarity(st, cand.tokens) > 0.72);
    if (!dupInPicked && !dupInSummary) {
      picked.push({ text: cand.text, tokens: cand.tokens });
    }
  }

  return picked.map((p) => p.text);
}

export function extractKeywords(
  markdownBody: string,
  title = '',
  outline: string[] = [],
  maxKeywords = 12
): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const plain = stripInlineMarkdown(nonCode.replace(/^#{1,6}\s+/gm, ''));
  const unigramFreq = new Map<string, number>();
  const bigramFreq = new Map<string, number>();

  const processTokens = (text: string, weight: number) => {
    const rawTokens = text.toLowerCase().match(/\p{L}[\p{L}\p{N}-]*/gu) ?? [];
    for (let i = 0; i < rawTokens.length; i++) {
      const w1 = rawTokens[i];
      const valid1 = w1.length >= 3 && !/^\d+$/.test(w1) && !STOPWORDS_ES.has(w1) && !STOPWORDS_EN.has(w1);
      if (valid1) {
        unigramFreq.set(w1, (unigramFreq.get(w1) ?? 0) + weight);
      }

      if (i + 1 < rawTokens.length) {
        const w2 = rawTokens[i + 1];
        const valid2 = w2.length >= 3 && !/^\d+$/.test(w2) && !STOPWORDS_ES.has(w2) && !STOPWORDS_EN.has(w2);
        if (valid1 && valid2 && w1 !== w2) {
          const phrase = `${w1} ${w2}`;
          bigramFreq.set(phrase, (bigramFreq.get(phrase) ?? 0) + weight);
        }
      }
    }
  };

  processTokens(plain, 1);
  if (title) processTokens(title, 3);
  if (outline.length > 0) processTokens(outline.join(' '), 2);

  // Pick strong multi-word concepts first (occur >= 2 weighted points across doc/headings)
  const topBigrams = Array.from(bigramFreq.entries())
    .filter(([_phrase, score]) => score >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.floor(maxKeywords / 2))
    .map(([phrase]) => phrase);

  const selected: string[] = [...topBigrams];
  const coveredWords = new Set(topBigrams.flatMap((b) => b.split(' ')));

  const topUnigrams = Array.from(unigramFreq.entries())
    .filter(([word, score]) => (score >= 2 || unigramFreq.size <= maxKeywords) && (!coveredWords.has(word) || score >= 4))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  for (const [word] of topUnigrams) {
    if (selected.length >= maxKeywords) break;
    selected.push(word);
  }

  return selected;
}

export function extractEntities(markdownBody: string, maxEntities = 10): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const freq = new Map<string, number>();

  // 1. Technical standards, norms & laws (e.g. ISO 27001, UNE-EN 16001, Ley 39/2015, RD 311/2022)
  const normRegex = /\b(?:ISO|UNE(?:-EN)?|IEC|IEEE|RFC|ENS|RGPD|GDPR|LOPDGDD|NIS2|Ley(?:\s+Orgánica)?\s+\d+\/\d{4}|Real\s+Decreto\s+\d+\/\d{4}|RD\s+\d+\/\d{4}|Reglamento\s*\(UE\)\s*[\d/]+)(?:\s+[\d:-]+)?\b/g;
  for (const match of nonCode.match(normRegex) ?? []) {
    const clean = match.trim();
    freq.set(clean, (freq.get(clean) ?? 0) + 4);
  }

  // 2. Frequent uppercase acronyms (2..8 chars)
  const acronymRegex = /\b[\p{Lu}]{2,8}(?:-\d+)?\b/gu;
  const ignoreAcronyms = new Set(['PDF', 'DOCX', 'XLSX', 'PPTX', 'HTML', 'HTTP', 'HTTPS', 'JSON', 'YAML', 'CSV', 'XML', 'GFM', 'MD', 'URL', 'TABLA', 'FIGURA', 'ANEXO', 'PÁGINA', 'PAGINA', 'CAPÍTULO', 'CAPITULO', 'NOTA', 'TOTAL']);
  for (const match of nonCode.match(acronymRegex) ?? []) {
    if (ignoreAcronyms.has(match)) continue;
    freq.set(match, (freq.get(match) ?? 0) + 1);
  }

  // 3. Multi-word capitalized proper names appearing inside sentences
  const properRegex = /(?<=[\s(])([\p{Lu}][\p{Ll}áéíóúüñ]{2,}(?:\s+(?:de|del|la|y|e|of|and)\s+|\s+)[\p{Lu}][\p{Ll}áéíóúüñ]{2,}(?:\s+[\p{Lu}][\p{Ll}áéíóúüñ]{2,})?)/gu;
  for (const match of nonCode.match(properRegex) ?? []) {
    const clean = match.trim();
    if (clean.length >= 6 && clean.length <= 55) {
      freq.set(clean, (freq.get(clean) ?? 0) + 1.5);
    }
  }

  return Array.from(freq.entries())
    .filter(([_entity, score]) => score >= 2.5)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxEntities)
    .map(([entity]) => entity);
}

export function extractReferences(markdownBody: string, maxRefs = 8): string[] {
  const nonCode = getNonCodeText(markdownBody);
  const refs = new Set<string>();

  const urlRegex = /https?:\/\/([^\s/)"'>]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = urlRegex.exec(nonCode)) !== null) {
    const host = m[1].replace(/^www\./, '').toLowerCase();
    if (host && host !== 'example.com') {
      refs.add(host);
      if (refs.size >= maxRefs) break;
    }
  }

  return Array.from(refs);
}

export function detectAuthorFromText(markdownBody: string): string | undefined {
  const head = getNonCodeText(markdownBody).slice(0, 1800);
  const match = head.match(
    /(?:^|\n)\s*(?:\*\*)?(?:Autor(?:a|es)?|Elaborado por|Redactado por|Responsable|Author|Prepared by)(?:\*\*)?\s*:\s*([^\n|]{3,70})/i
  );
  return match ? stripInlineMarkdown(match[1]) : undefined;
}

export function detectDateFromText(markdownBody: string): string | undefined {
  const head = getNonCodeText(markdownBody).slice(0, 1800);
  const labelMatch = head.match(
    /(?:^|\n)\s*(?:\*\*)?(?:Fecha(?:\s+de\s+publicaci[oó]n|\s+del\s+documento)?|Versi[oó]n|Date)(?:\*\*)?\s*:\s*([^\n|]{4,40})/i
  );
  if (labelMatch) return stripInlineMarkdown(labelMatch[1]);
  return undefined;
}

export function countExtendedStructures(markdownBody: string): {
  linksCount: number;
  imagesCount: number;
  listItemsCount: number;
} {
  const nonCode = getNonCodeText(markdownBody);
  const imagesCount = (nonCode.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
  const linksTotal = (nonCode.match(/\[[^\]]+\]\([^)]+\)/g) ?? []).length;
  const linksCount = Math.max(0, linksTotal - imagesCount);
  const listItemsCount = (nonCode.match(/^\s*(?:[-*+]|\d+\.)\s+.+/gm) ?? []).length;

  return { linksCount, imagesCount, listItemsCount };
}

export function classifyContentType(
  meta: DocumentMetadata,
  stats: ConversionStats,
  codeLanguages: string[],
  plainText = '',
  uiLocale: AppLocale = 'es'
): string {
  const fmt = meta.sourceFormat.toUpperCase();
  const lower = `${meta.title ?? ''} ${plainText.slice(0, 2500)}`.toLowerCase();
  const en = uiLocale === 'en';

  if (fmt === 'PPTX') return en ? 'presentation' : 'presentación';
  if (fmt === 'XLSX' || fmt === 'XLS' || fmt === 'ODS') {
    return en ? 'spreadsheet and tables' : 'libro de cálculo y tablas';
  }
  if (fmt === 'EPUB') return en ? 'e-book' : 'libro electrónico';
  if (fmt === 'CSV' || fmt === 'TSV') return en ? 'tabular data' : 'datos tabulares';
  if (fmt === 'JSON' || fmt === 'YAML' || fmt === 'YML' || fmt === 'XML' || fmt === 'TOML') {
    return en ? 'structured data' : 'datos estructurados';
  }
  if (
    codeLanguages.length > 0 &&
    stats.headings <= 2 &&
    ['TS', 'TSX', 'JS', 'JSX', 'PY', 'RS', 'GO', 'JAVA', 'C', 'CPP', 'CS', 'SQL', 'SH', 'PS1', 'CSS'].includes(fmt)
  ) {
    return en ? 'source code' : 'código fuente';
  }
  if (
    /\b(?:reglamento|normativa|decreto|ley|procedimiento|política|cumplimiento|cláusula|artículo\s+\d+|regulation|policy|compliance|procedure|clause|law|act)\b/.test(
      lower
    )
  ) {
    return en ? 'policy or procedure' : 'normativa o procedimiento';
  }
  if (
    /\b(?:requisito|requisitos|especificación|pliego|licitación|presupuesto|criterio|specification|requirements|budget|proposal|rfp)\b/.test(
      lower
    )
  ) {
    return en ? 'technical specification or report' : 'especificación o informe técnico';
  }
  if (/\b(?:manual|guía|tutorial|instrucciones|paso a paso|guide|handbook|instructions|architecture|walkthrough)\b/.test(lower)) {
    return en ? 'guide or manual' : 'guía o manual';
  }
  if (stats.codeBlocks >= 1 || stats.formulas >= 1) {
    return en ? 'technical documentation' : 'documentación técnica';
  }
  if (stats.tables >= 3) {
    return en ? 'analytical report with tables' : 'informe analítico con tablas';
  }
  if (/\b(?:informe|memoria|evaluación|análisis|diagnóstico|estudio|report|assessment|analysis|migration|study)\b/.test(lower)) {
    return en ? 'report or study' : 'informe o estudio';
  }
  return en ? 'document' : 'documento';
}

function buildSubjectStatement(
  title: string,
  contentType: string,
  keywords: string[],
  outline: string[],
  uiLocale: AppLocale = 'es'
): string | undefined {
  const cleanTitle = title.trim();
  const topConcepts = keywords.slice(0, 4).join(', ');
  const topSections = outline
    .filter((h) => h.toLowerCase() !== cleanTitle.toLowerCase())
    .slice(0, 3)
    .join(', ');

  if (!cleanTitle && !topConcepts) return undefined;

  const capitalizedType = contentType.charAt(0).toUpperCase() + contentType.slice(1);

  if (uiLocale === 'en') {
    let stmt = cleanTitle ? `${capitalizedType} focused on "${cleanTitle}"` : capitalizedType;
    if (topConcepts) {
      stmt += `, highlighting ${topConcepts}`;
    }
    if (topSections) {
      stmt += `, structured across sections such as ${topSections}`;
    }
    return `${stmt}.`;
  }

  let stmt = cleanTitle ? `${capitalizedType} centrado en «${cleanTitle}»` : capitalizedType;

  if (topConcepts) {
    stmt += `, con énfasis en ${topConcepts}`;
  }
  if (topSections) {
    stmt += `, articulado en apartados como ${topSections}`;
  }
  return `${stmt}.`;
}

export function enrichDocumentMetadata(
  rawBody: string,
  baseMeta: DocumentMetadata,
  _sizeBytes: number,
  deepAnalysis: boolean,
  uiLocale: AppLocale = 'es'
): DocumentMetadata {
  const bodyWithoutFm = rawBody.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
  const stats = computeMarkdownStats(bodyWithoutFm, 1);

  if (!deepAnalysis) {
    return baseMeta;
  }

  const outline = extractOutline(bodyWithoutFm, 20);
  const codeLanguages = extractCodeLanguages(bodyWithoutFm);
  const tablesSummary = extractTableSummaries(bodyWithoutFm, 10, uiLocale);
  const nonCode = getNonCodeText(bodyWithoutFm);
  const plainForAnalysis = stripInlineMarkdown(nonCode);

  const rawFileStem = baseMeta.sourceFile.replace(/\.[^.]+$/, '');
  const effectiveTitle =
    (!baseMeta.title || baseMeta.title === rawFileStem) && outline[0]
      ? outline[0]
      : baseMeta.title || outline[0];

  const detectedLang = baseMeta.language || detectLanguageLocal(plainForAnalysis);
  const detectedAuthor = baseMeta.author || detectAuthorFromText(bodyWithoutFm);
  const detectedDate = baseMeta.created || detectDateFromText(bodyWithoutFm);
  const keywords = extractKeywords(bodyWithoutFm, effectiveTitle || '', outline, 12);
  const summary = extractSummary(bodyWithoutFm, effectiveTitle || '', outline, tablesSummary, uiLocale);
  const keyPoints = extractKeyPoints(bodyWithoutFm, summary || '', 7);
  const entities = extractEntities(bodyWithoutFm, 10);
  const references = extractReferences(bodyWithoutFm, 8);
  const contentType = classifyContentType(
    { ...baseMeta, title: effectiveTitle },
    stats,
    codeLanguages,
    plainForAnalysis,
    uiLocale
  );
  const subject = buildSubjectStatement(
    effectiveTitle || '',
    contentType,
    keywords,
    outline,
    uiLocale
  );

  return {
    ...baseMeta,
    title: effectiveTitle,
    author: detectedAuthor,
    created: detectedDate,
    language: detectedLang,
    contentType,
    subject,
    summary,
    keyPoints: keyPoints.length > 0 ? keyPoints : undefined,
    keywords: keywords.length > 0 ? keywords : undefined,
    outline: outline.length > 0 ? outline : undefined,
    entities: entities.length > 0 ? entities : undefined,
    tablesSummary: tablesSummary.length > 0 ? tablesSummary : undefined,
    codeLanguages: codeLanguages.length > 0 ? codeLanguages : undefined,
    references: references.length > 0 ? references : undefined,
  };
}
