function hasUtf8Mojibake(text: string): boolean {
  // Common Spanish UTF-8 sequences when misread as Windows-1252 / Latin-1
  return /Ã[\u0081\u0089\u008d\u0093\u009a\u0091¡©­³º±¼]|Â[¿¡°ºª«»]/.test(text);
}

function tryRepairMojibake(text: string): string {
  if (!hasUtf8Mojibake(text)) return text;
  // Convert Latin-1/Windows-1252 codepoints back to raw bytes and decode as strict UTF-8
  const WIN1252_REVERSE: Record<number, number> = {
    0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
    0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
    0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
    0x017e: 0x9e, 0x0178: 0x9f,
  };

  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0xff) {
      bytes[i] = code;
    } else if (WIN1252_REVERSE[code] !== undefined) {
      bytes[i] = WIN1252_REVERSE[code];
    } else {
      return text;
    }
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return text;
  }
}

function detectDeclaredLatinEncoding(bytes: Uint8Array): string | null {
  const headLen = Math.min(bytes.length, 2048);
  let ascii = '';
  for (let i = 0; i < headLen; i++) {
    ascii += String.fromCharCode(bytes[i]);
  }
  const match = ascii.match(
    /(?:charset\s*=\s*["']?|encoding\s*=\s*["'])([a-zA-Z0-9_-]+)/i
  );
  if (!match) return null;
  const declared = match[1].toLowerCase();
  if (
    declared === 'iso-8859-1' ||
    declared === 'iso8859-1' ||
    declared === 'latin1' ||
    declared === 'windows-1252' ||
    declared === 'cp1252' ||
    declared === 'iso-8859-15'
  ) {
    return declared === 'iso-8859-15' ? 'iso-8859-15' : 'windows-1252';
  }
  return null;
}

function looksLikeUtf16LeWithoutBom(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes.length % 2 !== 0) return false;
  const samplePairs = Math.min(64, Math.floor(bytes.length / 2));
  let oddZeros = 0;
  let evenNonZeros = 0;
  for (let i = 0; i < samplePairs; i++) {
    if (bytes[i * 2] !== 0) evenNonZeros++;
    if (bytes[i * 2 + 1] === 0) oddZeros++;
  }
  return evenNonZeros > samplePairs * 0.6 && oddZeros > samplePairs * 0.6;
}

export function decodeTextBuffer(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) return '';

  // 1. Check BOMs
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return tryRepairMojibake(new TextDecoder('utf-8').decode(bytes.subarray(3))).normalize('NFC');
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2)).normalize('NFC');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2)).normalize('NFC');
  }

  // 2. BOM-less UTF-16LE (common in Windows PowerShell / Notepad exports)
  if (looksLikeUtf16LeWithoutBom(bytes)) {
    return new TextDecoder('utf-16le').decode(bytes).normalize('NFC');
  }

  // 3. Declared Latin-1 / Windows-1252 in HTML/XML headers
  const declared = detectDeclaredLatinEncoding(bytes);

  // 4. Try strict UTF-8 first (unless HTML explicitly declared Latin-1 and fails or contains non-UTF-8)
  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return tryRepairMojibake(strictUtf8).normalize('NFC');
  } catch {
    const fallbackEncoding = declared || 'windows-1252';
    try {
      return new TextDecoder(fallbackEncoding).decode(bytes).normalize('NFC');
    } catch {
      return new TextDecoder('windows-1252').decode(bytes).normalize('NFC');
    }
  }
}

export function decodeZipFilename(bytes: Uint8Array | string[]): string {
  if (Array.isArray(bytes)) {
    return bytes.join('').normalize('NFC');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).normalize('NFC');
  } catch {
    // Windows Explorer legacy ZIP archives often encode non-ASCII names in Windows-1252
    try {
      return new TextDecoder('windows-1252').decode(bytes).normalize('NFC');
    } catch {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes).normalize('NFC');
    }
  }
}
