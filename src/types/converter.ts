export type ViewMode = 'split' | 'editor' | 'preview';

export type AppSection = 'workspace' | 'settings' | 'formats';

export type ConversionStatus = 'pending' | 'converting' | 'done' | 'error';

export type ExportProfile = 'standard' | 'obsidian' | 'rag' | 'github' | 'minimal';

export type AppLocale = 'es' | 'en';

export interface ConversionOptions {
  includeFrontmatter: boolean;
  deepMetadataAnalysis: boolean;
  normalizeLatex: boolean;
  gfmTables: boolean;
  cleanTypography: boolean;
  detectHeadings: boolean;
  includeNotesAndMeta: boolean;
  utf8Bom: boolean;
  enableOcr: boolean;
  extractImages: boolean;
  exportProfile: ExportProfile;
  batchTags: string;
  batchPrefix: string;
  uiLocale?: AppLocale;
}

export const DEFAULT_CONVERSION_OPTIONS: ConversionOptions = {
  includeFrontmatter: true,
  deepMetadataAnalysis: true,
  normalizeLatex: true,
  gfmTables: true,
  cleanTypography: true,
  detectHeadings: true,
  includeNotesAndMeta: true,
  utf8Bom: true,
  enableOcr: true,
  extractImages: true,
  exportProfile: 'standard',
  batchTags: '',
  batchPrefix: '',
  uiLocale: 'es',
};

export interface ExtractedAsset {
  /** Relative path to save alongside the Markdown file, e.g. "assets/doc/img-1.png" */
  path: string;
  data: Uint8Array;
  mimeType: string;
}

export interface DocumentMetadata {
  title?: string;
  subtitle?: string;
  author?: string;
  created?: string;
  language?: string;
  contentType?: string;
  subject?: string;
  summary?: string;
  keyPoints?: string[];
  keywords?: string[];
  tags?: string[];
  aliases?: string[];
  outline?: string[];
  entities?: string[];
  tablesSummary?: string[];
  codeLanguages?: string[];
  references?: string[];
  sourceFile: string;
  sourceFormat: string;
  pages?: number;
  sheets?: number;
  slides?: number;
  chapters?: number;
}

export interface ConversionStats {
  words: number;
  lines: number;
  characters: number;
  tables: number;
  headings: number;
  codeBlocks: number;
  formulas: number;
  durationMs: number;
}

export interface ConversionItem {
  id: string;
  sampleId?: string;
  name: string;
  relativePath?: string;
  size: number;
  extension: string;
  /** Kept optional so large batches can offload source bytes to IndexedDB */
  buffer?: ArrayBuffer;
  hasStoredBuffer?: boolean;
  status: ConversionStatus;
  markdown: string;
  editedMarkdown: string;
  metadata: DocumentMetadata;
  stats: ConversionStats;
  assets?: ExtractedAsset[];
  warnings?: string[];
  error?: string;
}

export interface FormatSupportEntry {
  extension: string;
  name: string;
  category: 'Documentos' | 'Web y Datos' | 'Código y Texto' | 'Archivos';
  capabilities: string;
  fidelity: 'Alta' | 'Exacta';
}

export const SUPPORTED_FORMATS: FormatSupportEntry[] = [
  {
    extension: '.pdf',
    name: 'PDF (Geométrico + OCR)',
    category: 'Documentos',
    capabilities: 'Encabezados por tamaño, párrafos, tablas por columnas, listas y OCR local si el PDF está escaneado',
    fidelity: 'Alta',
  },
  {
    extension: '.docx',
    name: 'Microsoft Word',
    category: 'Documentos',
    capabilities: 'Títulos, tablas, listas anidadas, propiedades, fórmulas OMML y extracción de imágenes a assets/',
    fidelity: 'Exacta',
  },
  {
    extension: '.odt',
    name: 'OpenDocument Texto',
    category: 'Documentos',
    capabilities: 'Encabezados, listas, tablas nativas, metadatos Dublin Core e imágenes embebidas en assets/',
    fidelity: 'Exacta',
  },
  {
    extension: '.xlsx / .xls / .ods',
    name: 'Hojas de cálculo',
    category: 'Documentos',
    capabilities: 'Conversión multi-hoja a tablas GFM alineadas conservando títulos de pestaña',
    fidelity: 'Exacta',
  },
  {
    extension: '.pptx',
    name: 'Microsoft PowerPoint',
    category: 'Documentos',
    capabilities: 'Orden de diapositivas, jerarquía de viñetas, tablas y notas del orador',
    fidelity: 'Alta',
  },
  {
    extension: '.epub',
    name: 'Libros electrónicos EPUB',
    category: 'Documentos',
    capabilities: 'Lectura secuencial por capítulos (spine), metadatos editoriales y extracción de ilustraciones',
    fidelity: 'Exacta',
  },
  {
    extension: '.rtf',
    name: 'Rich Text Format',
    category: 'Documentos',
    capabilities: 'Negritas, cursivas, encabezados, listas, escapes Unicode y Windows-1252',
    fidelity: 'Alta',
  },
  {
    extension: '.eml',
    name: 'Correo electrónico EML',
    category: 'Documentos',
    capabilities: 'Cabeceras MIME (De, Para, Asunto, Fecha), decodificación RFC-2047, cuerpo HTML/texto y adjuntos',
    fidelity: 'Exacta',
  },
  {
    extension: '.png / .jpg / .webp / .bmp',
    name: 'Imágenes (OCR local)',
    category: 'Documentos',
    capabilities: 'Reconocimiento óptico offline en español e inglés mediante Tesseract empaquetado localmente',
    fidelity: 'Alta',
  },
  {
    extension: '.html / .htm / .xhtml',
    name: 'Páginas Web HTML',
    category: 'Web y Datos',
    capabilities: 'Tablas GFM, código con lenguaje, KaTeX/MathML a LaTeX y limpieza de URLs inseguras',
    fidelity: 'Exacta',
  },
  {
    extension: '.ipynb',
    name: 'Jupyter Notebooks',
    category: 'Web y Datos',
    capabilities: 'Celdas Markdown, bloques de código con lenguaje del kernel, fórmulas y salidas de ejecución',
    fidelity: 'Exacta',
  },
  {
    extension: '.csv / .tsv',
    name: 'Tablas delimitadas',
    category: 'Web y Datos',
    capabilities: 'Detección automática de delimitador (, ; tab |) y comillas RFC-4180 a tabla GFM',
    fidelity: 'Exacta',
  },
  {
    extension: '.json',
    name: 'JSON estructurado',
    category: 'Web y Datos',
    capabilities: 'Arrays de objetos como tabla Markdown o secciones jerárquicas con bloque JSON',
    fidelity: 'Exacta',
  },
  {
    extension: '.xml / .svg / .yaml / .toml',
    name: 'Configuración y marcado',
    category: 'Web y Datos',
    capabilities: 'Extracción estructural y bloques de código etiquetados con metadatos',
    fidelity: 'Exacta',
  },
  {
    extension: '.txt / .log / .md',
    name: 'Texto plano y notas',
    category: 'Código y Texto',
    capabilities: 'Inferencia de títulos, listas, limpieza de saltos huérfanos y normalización LaTeX',
    fidelity: 'Alta',
  },
  {
    extension: '.ts / .py / .sql / .ps1 / ...',
    name: 'Código fuente (25+ lenguajes)',
    category: 'Código y Texto',
    capabilities: 'Empaquetado limpio en bloques con resaltado de sintaxis y ficha YAML',
    fidelity: 'Exacta',
  },
  {
    extension: '.zip',
    name: 'Paquetes comprimidos ZIP',
    category: 'Archivos',
    capabilities: 'Descompresión en memoria con protección frente a Zip Bombs y recorrido de carpetas',
    fidelity: 'Exacta',
  },
];
