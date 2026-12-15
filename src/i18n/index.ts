import type { ExportProfile, FormatSupportEntry } from '../types/converter';

export type AppLocale = 'es' | 'en';

export const LOCALE_STORAGE_KEY = 'crisolmd:locale:v2';

export interface LocalizedFormatEntry {
  extension: string;
  name: string;
  categoryKey: 'documents' | 'webData' | 'codeText' | 'archives';
  category: string;
  capabilities: string;
  fidelity: string;
}

export interface TranslationBundle {
  locale: AppLocale;
  pageTitle: string;
  machineTranslationShortNotice: string;
  machineTranslationDetail: string;
  topbar: {
    mainNavLabel: string;
    mobileNavLabel: string;
    workspace: string;
    workspaceWithCount: (count: number) => string;
    settings: string;
    formats: string;
    aboutTitle: string;
    addFiles: string;
    languageGroupLabel: string;
    switchToEsTitle: string;
    switchToEnTitle: string;
  };
  sidebar: {
    asideLabel: string;
    dropHeadline: string;
    dropSubline: string;
    filesBtn: string;
    folderBtn: string;
    pasteBtn: string;
    processingBatch: (current: number, total: number) => string;
    cancel: string;
    queueCount: (count: number) => string;
    reconvertAllTitle: string;
    reconvertAllAria: string;
    clearQueueTitle: string;
    clearQueueAria: string;
    searchLabel: string;
    searchPlaceholder: string;
    emptyQueue: string;
    noSearchMatches: (query: string) => string;
    statusDone: string;
    statusConverting: string;
    statusError: string;
    statusPending: string;
    removeItemAria: (name: string) => string;
    closeNoticeAria: string;
    savingFiles: string;
    saveToFolder: (count: number) => string;
    downloadZip: (count: number) => string;
  };
  workspace: {
    homeSectionAria: string;
    heroTitle: string;
    heroSubtitle: string;
    switchToLight: string;
    switchToDark: string;
    dropCardTitle: string;
    dropCardSubtitle: string;
    selectFiles: string;
    selectFolder: string;
    loadAllSamples: string;
    quickSamplesTitle: string;
    quickSamplesHint: string;
    generatingSample: string;
    editorAria: string;
    statsLine: (stats: {
      words: number;
      lines: number;
      tables: number;
      formulas: number;
      durationMs: number;
    }) => string;
    yamlSwitch: string;
    latexSwitch: string;
    cleanupSwitch: string;
    viewSplit: string;
    viewEditor: string;
    viewPreview: string;
    syncTitle: string;
    syncLabel: string;
    reconvertActiveTitle: string;
    copied: string;
    copyMd: string;
    downloadMd: string;
    analyzingDoc: string;
    convertErrorTitle: string;
    convertErrorFallback: string;
    editorPaneTitle: string;
    editorTextareaLabel: string;
    previewPaneTitle: string;
    yamlPanelTitle: (count: number) => string;
    yamlCopied: string;
    copyYaml: string;
  };
  settings: {
    title: string;
    subtitle: string;
    reset: string;
    applyToQueue: string;
    profileSectionAria: string;
    profileLabel: string;
    batchTagsLabel: string;
    batchTagsPlaceholder: string;
    batchTagsHelp: string;
    batchPrefixLabel: string;
    batchPrefixPlaceholder: string;
    batchPrefixHelp: string;
    profiles: Record<ExportProfile, { label: string; description: string }>;
    toggles: Record<
      | 'includeFrontmatter'
      | 'deepMetadataAnalysis'
      | 'enableOcr'
      | 'extractImages'
      | 'normalizeLatex'
      | 'gfmTables'
      | 'cleanTypography'
      | 'detectHeadings'
      | 'includeNotesAndMeta'
      | 'utf8Bom',
      { title: string; description: string }
    >;
  };
  formats: {
    title: string;
    subtitle: string;
    filterAria: string;
    allCategory: string;
    categories: Record<'documents' | 'webData' | 'codeText' | 'archives', string>;
    columns: {
      extension: string;
      type: string;
      capabilities: string;
      fidelity: string;
    };
  };
  paste: {
    title: string;
    closeAria: string;
    defaultBaseName: string;
    filenameLabel: string;
    sourceFormatLabel: string;
    contentLabel: string;
    contentPlaceholder: string;
    cancel: string;
    submit: string;
    formatOptions: Array<{ value: 'html' | 'csv' | 'json' | 'ipynb' | 'eml' | 'rtf' | 'txt'; label: string }>;
  };
  about: {
    closeAria: string;
    tagline: string;
    authorshipTitle: string;
    authorLabel: string;
    contactLabel: string;
    versionLabel: string;
    licenseLabel: string;
    copyrightNotice: (year: string, author: string, email: string) => string;
    privacyTitle: string;
    privacyBullets: string[];
    translationSectionTitle: string;
    translationSectionBody: string;
    shortcutsTitle: string;
    shortcuts: Array<{ keys: string; action: string }>;
    confirmButton: string;
  };
  footer: {
    licenseWord: string;
    createdBy: string;
    offlineActive: string;
    aboutAndShortcuts: string;
  };
  feedback: {
    fileTooLarge: string;
    zipReadFailed: string;
    zipUnpackFailed: string;
    fileReadFailed: string;
    processFailed: string;
    missingCacheReconvert: string;
    savedFilesSuccess: (count: number, folderName: string) => string;
    clipboardPrefix: string;
    zipFilename: string;
    zipDialogFilter: string;
    markdownDialogFilter: string;
    folderUnsupported: string;
    folderCancelled: string;
    folderIframeBlocked: string;
    folderSaveError: string;
    selectedFolderFallback: string;
    defaultFolderName: string;
    tauriSelectFoldersTitle: string;
    tauriSelectDestTitle: string;
  };
}

const ES_BUNDLE: TranslationBundle = {
  locale: 'es',
  pageTitle: 'CrisolMD v2.0 — Conversor Universal a Markdown Local',
  machineTranslationShortNotice: 'Interfaz en español · Inglés disponible (traducción automática)',
  machineTranslationDetail:
    'La interfaz y los metadatos automáticos en inglés se generan mediante traducción automática.',
  topbar: {
    mainNavLabel: 'Navegación principal',
    mobileNavLabel: 'Navegación móvil',
    workspace: 'Conversor',
    workspaceWithCount: (count) => `Conversor (${count})`,
    settings: 'Ajustes',
    formats: 'Formatos',
    aboutTitle: 'Acerca de CrisolMD v2.0',
    addFiles: 'Añadir archivos',
    languageGroupLabel: 'Selector de idioma',
    switchToEsTitle: 'Español (idioma original)',
    switchToEnTitle: 'English (traducción automática / machine-translated)',
  },
  sidebar: {
    asideLabel: 'Cola de documentos',
    dropHeadline: 'Arrastra archivos, carpetas o lotes ZIP',
    dropSubline: 'Conserva subcarpetas · 100% local',
    filesBtn: 'Archivos',
    folderBtn: 'Carpeta',
    pasteBtn: 'Pegar',
    processingBatch: (current, total) => `Procesando ${current} de ${total}`,
    cancel: 'Cancelar',
    queueCount: (count) => `Cola (${count})`,
    reconvertAllTitle: 'Reconvertir toda la cola con los ajustes actuales',
    reconvertAllAria: 'Reconvertir toda la cola',
    clearQueueTitle: 'Vaciar cola',
    clearQueueAria: 'Vaciar cola de archivos',
    searchLabel: 'Filtrar archivos en la cola',
    searchPlaceholder: 'Filtrar cola por nombre o formato...',
    emptyQueue: 'No hay archivos en cola. Sube documentos o prueba un ejemplo en el panel principal.',
    noSearchMatches: (query) => `Ningún archivo coincide con «${query}».`,
    statusDone: 'Listo',
    statusConverting: 'Procesando',
    statusError: 'Error',
    statusPending: 'Pendiente',
    removeItemAria: (name) => `Eliminar '${name}'`,
    closeNoticeAria: 'Cerrar aviso',
    savingFiles: 'Guardando archivos...',
    saveToFolder: (count) => `Guardar en carpeta (${count})`,
    downloadZip: (count) => `Descargar lote ZIP (${count})`,
  },
  workspace: {
    homeSectionAria: 'Inicio del conversor',
    heroTitle: 'Convierte cualquier documento a Markdown limpio y portable',
    heroSubtitle:
      'Procesamiento 100% local dentro de tu equipo en Windows 11. Soporta PDF (con OCR local), Word, ODT, Excel, PowerPoint, EPUB, EML, Jupyter (.ipynb), RTF, HTML, CSV, JSON, imágenes, código y lotes ZIP sin enviar datos a internet.',
    switchToLight: 'Cambiar a tema claro',
    switchToDark: 'Cambiar a tema oscuro',
    dropCardTitle: 'Sube archivos o carpetas enteras con subcarpetas',
    dropCardSubtitle:
      'Arrastra documentos o carpetas al panel lateral, pulsa Ctrl+V o selecciona desde tu equipo. Al guardar en carpeta se replicará la jerarquía completa.',
    selectFiles: 'Seleccionar archivos',
    selectFolder: 'Seleccionar carpeta',
    loadAllSamples: 'Cargar lote de ejemplo (5 formatos)',
    quickSamplesTitle: 'Pruebas rápidas en memoria',
    quickSamplesHint: 'Haz clic en cualquier archivo de muestra',
    generatingSample: 'Generando...',
    editorAria: 'Espacio de edición y vista previa',
    statsLine: ({ words, lines, tables, formulas, durationMs }) =>
      `${words} palabras · ${lines} líneas · ${tables} tablas · ${formulas} fórmulas · ${durationMs} ms`,
    yamlSwitch: 'YAML',
    latexSwitch: 'LaTeX',
    cleanupSwitch: 'Limpieza',
    viewSplit: 'Dividida',
    viewEditor: 'Editor',
    viewPreview: 'Vista previa',
    syncTitle: 'Sincronizar desplazamiento entre editor y vista previa',
    syncLabel: 'Sync',
    reconvertActiveTitle: 'Reconvertir archivo activo',
    copied: 'Copiado',
    copyMd: 'Copiar MD',
    downloadMd: 'Descargar .md',
    analyzingDoc: 'Analizando estructura local del documento...',
    convertErrorTitle: 'No se pudo convertir este archivo',
    convertErrorFallback: 'Error desconocido al leer el formato.',
    editorPaneTitle: 'Editor Markdown',
    editorTextareaLabel: 'Editor de código fuente Markdown',
    previewPaneTitle: 'Vista previa en vivo (GFM y LaTeX)',
    yamlPanelTitle: (count) => `Metadatos YAML (${count})`,
    yamlCopied: 'YAML copiado',
    copyYaml: 'Copiar YAML',
  },
  settings: {
    title: 'Ajustes de calidad de conversión',
    subtitle: 'Personaliza el perfil de salida, OCR offline, extracción de imágenes y reglas tipográficas.',
    reset: 'Restablecer',
    applyToQueue: 'Reaplicar a toda la cola',
    profileSectionAria: 'Perfil de exportación y lote',
    profileLabel: 'Perfil de salida Markdown',
    batchTagsLabel: 'Etiquetas YAML para el lote (opcional)',
    batchTagsPlaceholder: 'Ej.: proyecto-x, actas, 2026',
    batchTagsHelp: 'Se combinan en tags: al generar cada documento.',
    batchPrefixLabel: 'Prefijo al guardar archivos (opcional)',
    batchPrefixPlaceholder: 'Ej.: 2026-_',
    batchPrefixHelp: 'Se antepone al nombre de cada .md exportado.',
    profiles: {
      standard: {
        label: 'Estándar completo',
        description: 'Frontmatter YAML completo, índice de secciones, citas estándar y formato GFM.',
      },
      obsidian: {
        label: 'Obsidian / PKM',
        description: 'Incluye tags y aliases en YAML y transforma notas en callouts [!note] de Obsidian.',
      },
      rag: {
        label: 'RAG / Vectorial (IA)',
        description: 'YAML compacto (título, tema, resumen, keywords, entidades) sin marcas de página ni ruido.',
      },
      github: {
        label: 'GitHub Flavored',
        description: 'Alertas [!NOTE] nativas de GitHub, tablas alineadas y bloques de código etiquetados.',
      },
      minimal: {
        label: 'Minimalista (sin YAML)',
        description: 'Exporta únicamente el cuerpo Markdown limpio sin cabecera YAML frontmatter.',
      },
    },
    toggles: {
      includeFrontmatter: {
        title: 'Incluir metadatos YAML frontmatter',
        description:
          'Añade un bloque YAML al inicio centrado en el contenido del documento (título, autor, idioma, tipo y descripción temática).',
      },
      deepMetadataAnalysis: {
        title: 'Análisis profundo y resumen largo del contenido',
        description:
          'Extrae localmente un resumen multipárrafo de todo el documento junto con tema central, puntos clave, palabras clave, índice de secciones, entidades y descripción de tablas.',
      },
      enableOcr: {
        title: 'OCR local en PDFs escaneados e imágenes (español e inglés)',
        description:
          'Aplica reconocimiento óptico offline con Tesseract empaquetado localmente en páginas PDF sin texto seleccionable e imágenes (.png, .jpg, .webp, .bmp).',
      },
      extractImages: {
        title: 'Extraer imágenes incrustadas a carpeta assets/',
        description:
          'Extrae imágenes reales de documentos DOCX, ODT y EPUB enlazándolas con rutas relativas y guardándolas junto al Markdown en carpeta o ZIP.',
      },
      normalizeLatex: {
        title: 'Normalizar fórmulas matemáticas LaTeX',
        description:
          'Convierte delimitadores \\( ... \\), \\[ ... \\] y anotaciones MathML/KaTeX a sintaxis estándar $ y $$ fuera de bloques de código.',
      },
      gfmTables: {
        title: 'Tablas alineadas GitHub Flavored Markdown',
        description:
          'Formatea tablas de PDF, Word, ODT, PowerPoint, Excel y CSV con columnas alineadas y barras verticales escapadas.',
      },
      cleanTypography: {
        title: 'Limpieza tipográfica automática',
        description:
          'Repara palabras partidas por guion al final de línea en PDFs, normaliza espacios inseparables y compacta saltos excesivos.',
      },
      detectHeadings: {
        title: 'Detección automática de encabezados',
        description:
          'Infiere jerarquías de títulos (#, ##, ###) analizando tamaño tipográfico en PDF y subrayados o secciones en texto plano.',
      },
      includeNotesAndMeta: {
        title: 'Incluir notas del orador y marcadores de página',
        description:
          'Conserva notas de diapositivas en PowerPoint, títulos de pestaña en Excel y separadores de página en PDF multipágina.',
      },
      utf8Bom: {
        title: 'Incluir firma UTF-8 BOM al descargar (.md / .zip)',
        description:
          'Garantiza que las tildes y la ñ se muestren correctamente al abrir archivos .md en Bloc de notas, Word, Excel o PowerShell en Windows 11.',
      },
    },
  },
  formats: {
    title: 'Formatos compatibles 100% en local',
    subtitle: 'Todos los analizadores se ejecutan dentro de tu dispositivo sin conexión a servidores externos.',
    filterAria: 'Filtrar formatos por categoría',
    allCategory: 'Todos',
    categories: {
      documents: 'Documentos',
      webData: 'Web y Datos',
      codeText: 'Código y Texto',
      archives: 'Archivos',
    },
    columns: {
      extension: 'Extensión',
      type: 'Tipo',
      capabilities: 'Capacidades de extracción',
      fidelity: 'Fidelidad',
    },
  },
  paste: {
    title: 'Pegar texto, HTML o datos para convertir',
    closeAria: 'Cerrar ventana',
    defaultBaseName: 'documento-pegado',
    filenameLabel: 'Nombre del archivo',
    sourceFormatLabel: 'Formato de origen',
    contentLabel: 'Contenido a convertir',
    contentPlaceholder: 'Pega aquí fragmentos HTML, tablas CSV, objetos JSON o texto sin formato...',
    cancel: 'Cancelar',
    submit: 'Convertir a Markdown',
    formatOptions: [
      { value: 'html', label: 'HTML / Página web' },
      { value: 'csv', label: 'CSV / Tabla delimitada' },
      { value: 'json', label: 'JSON estructurado' },
      { value: 'ipynb', label: 'Jupyter Notebook (.ipynb)' },
      { value: 'eml', label: 'Correo electrónico (.eml)' },
      { value: 'rtf', label: 'RTF (Rich Text)' },
      { value: 'txt', label: 'Texto plano' },
    ],
  },
  about: {
    closeAria: 'Cerrar Acerca de CrisolMD',
    tagline: 'Conversor universal a Markdown 100% local y portable',
    authorshipTitle: 'Autoría y licencia de código abierto',
    authorLabel: 'Autor',
    contactLabel: 'Contacto',
    versionLabel: 'Versión',
    licenseLabel: 'Licencia',
    copyrightNotice: (year, author, email) =>
      `Copyright © ${year} ${author} (${email}). Software libre distribuido bajo licencia MIT; se permite su uso, copia, modificación y redistribución sin restricciones conservando este aviso.`,
    privacyTitle: 'Seguridad, privacidad y motores locales',
    privacyBullets: [
      'Política de seguridad estricta (CSP): bloquea conexiones externas; 0 bytes salen de tu equipo.',
      'Aplicación portable de escritorio para Windows 11 (CrisolMD.exe) sin instalación ni ventanas externas del navegador.',
      'Lectura y escritura recursiva de carpetas replicando la carpeta raíz y todas sus subcarpetas.',
      'OCR offline con Tesseract local (español e inglés) y protección frente a Zip Bombs, path traversal y URIs maliciosas.',
    ],
    translationSectionTitle: 'Idioma y traducción automática',
    translationSectionBody:
      'CrisolMD está desarrollado originalmente en español. La interfaz y las etiquetas automáticas de metadatos YAML en inglés se ofrecen mediante traducción automática integrada.',
    shortcutsTitle: 'Atajos de teclado',
    shortcuts: [
      { keys: 'Ctrl + O', action: 'Añadir archivos a la cola' },
      { keys: 'Ctrl + V', action: 'Pegar archivos, HTML o texto directamente' },
      { keys: 'Ctrl + S', action: 'Descargar el archivo Markdown activo' },
      { keys: 'Ctrl + Mayús + S', action: 'Descargar lote ZIP completo' },
      { keys: 'Ctrl + 1 / 2 / 3', action: 'Cambiar entre vista Dividida, Editor o Previa' },
    ],
    confirmButton: 'Entendido',
  },
  footer: {
    licenseWord: 'Licencia',
    createdBy: 'Creado por',
    offlineActive: 'Modo sin conexión activo',
    aboutAndShortcuts: 'Acerca de y atajos',
  },
  feedback: {
    fileTooLarge: 'Archivo rechazado por seguridad: supera el límite máximo permitido de 100 MB.',
    zipReadFailed: 'No se pudo leer el contenido del archivo ZIP.',
    zipUnpackFailed: 'Error al descomprimir el paquete ZIP.',
    fileReadFailed: 'No se pudo cargar el contenido del archivo.',
    processFailed: 'Error al procesar el documento.',
    missingCacheReconvert:
      'El archivo original no está en caché local (límite 20 MB o sesión previa). Vuelve a cargarlo para reconvertir.',
    savedFilesSuccess: (count, folderName) =>
      `${count} ${count === 1 ? 'archivo guardado' : 'archivos guardados'} directamente en «${folderName}».`,
    clipboardPrefix: 'portapapeles',
    zipFilename: 'CrisolMD-Resultados.zip',
    zipDialogFilter: 'Archivo ZIP',
    markdownDialogFilter: 'Markdown',
    folderUnsupported:
      'Tu navegador actual no admite la escritura directa en carpetas locales. Usa CrisolMD portable en Windows 11, Edge/Chrome o descarga el paquete ZIP.',
    folderCancelled: 'Selección de carpeta cancelada.',
    folderIframeBlocked:
      'Esta vista integrada restringe el acceso directo a carpetas del sistema. Usa «Descargar lote ZIP» o abre CrisolMD portable en Windows 11.',
    folderSaveError: 'No se pudieron guardar los archivos en la carpeta.',
    selectedFolderFallback: 'carpeta seleccionada',
    defaultFolderName: 'Carpeta',
    tauriSelectFoldersTitle: 'Seleccionar carpetas con documentos o subcarpetas',
    tauriSelectDestTitle: 'Seleccionar carpeta de destino (replicará la estructura original)',
  },
};

const EN_BUNDLE: TranslationBundle = {
  locale: 'en',
  pageTitle: 'CrisolMD v2.0 — 100% Local Universal Markdown Converter',
  machineTranslationShortNotice: 'English UI (machine-translated)',
  machineTranslationDetail:
    'The English interface and automatically generated YAML metadata labels are machine-translated from the Spanish original.',
  topbar: {
    mainNavLabel: 'Main navigation',
    mobileNavLabel: 'Mobile navigation',
    workspace: 'Converter',
    workspaceWithCount: (count) => `Converter (${count})`,
    settings: 'Settings',
    formats: 'Formats',
    aboutTitle: 'About CrisolMD v2.0',
    addFiles: 'Add files',
    languageGroupLabel: 'Language selector',
    switchToEsTitle: 'Español (original language)',
    switchToEnTitle: 'English (machine-translated)',
  },
  sidebar: {
    asideLabel: 'Document queue',
    dropHeadline: 'Drop files, folders, or ZIP archives',
    dropSubline: 'Preserves subfolders · 100% local',
    filesBtn: 'Files',
    folderBtn: 'Folder',
    pasteBtn: 'Paste',
    processingBatch: (current, total) => `Processing ${current} of ${total}`,
    cancel: 'Cancel',
    queueCount: (count) => `Queue (${count})`,
    reconvertAllTitle: 'Reconvert entire queue with current settings',
    reconvertAllAria: 'Reconvert entire queue',
    clearQueueTitle: 'Clear queue',
    clearQueueAria: 'Clear file queue',
    searchLabel: 'Filter files in queue',
    searchPlaceholder: 'Filter queue by name or format...',
    emptyQueue: 'No files in queue. Upload documents or try a sample on the main panel.',
    noSearchMatches: (query) => `No files match "${query}".`,
    statusDone: 'Ready',
    statusConverting: 'Processing',
    statusError: 'Error',
    statusPending: 'Pending',
    removeItemAria: (name) => `Remove '${name}'`,
    closeNoticeAria: 'Dismiss notice',
    savingFiles: 'Saving files...',
    saveToFolder: (count) => `Save to folder (${count})`,
    downloadZip: (count) => `Download ZIP batch (${count})`,
  },
  workspace: {
    homeSectionAria: 'Converter home',
    heroTitle: 'Convert any document into clean, portable Markdown',
    heroSubtitle:
      '100% local processing inside your Windows 11 device. Supports PDF (with local OCR), Word, ODT, Excel, PowerPoint, EPUB, EML, Jupyter (.ipynb), RTF, HTML, CSV, JSON, images, source code, and ZIP batches without sending data online.',
    switchToLight: 'Switch to light theme',
    switchToDark: 'Switch to dark theme',
    dropCardTitle: 'Upload files or full folders with nested subfolders',
    dropCardSubtitle:
      'Drag documents or folders into the sidebar, press Ctrl+V, or browse from your computer. Saving to a folder replicates the complete directory tree.',
    selectFiles: 'Select files',
    selectFolder: 'Select folder',
    loadAllSamples: 'Load sample batch (5 formats)',
    quickSamplesTitle: 'Quick in-memory samples',
    quickSamplesHint: 'Click any sample file to test',
    generatingSample: 'Generating...',
    editorAria: 'Markdown editor and live preview',
    statsLine: ({ words, lines, tables, formulas, durationMs }) =>
      `${words} words · ${lines} lines · ${tables} tables · ${formulas} formulas · ${durationMs} ms`,
    yamlSwitch: 'YAML',
    latexSwitch: 'LaTeX',
    cleanupSwitch: 'Cleanup',
    viewSplit: 'Split',
    viewEditor: 'Editor',
    viewPreview: 'Preview',
    syncTitle: 'Synchronize scrolling between editor and preview',
    syncLabel: 'Sync',
    reconvertActiveTitle: 'Reconvert active file',
    copied: 'Copied',
    copyMd: 'Copy MD',
    downloadMd: 'Download .md',
    analyzingDoc: 'Analyzing local document structure...',
    convertErrorTitle: 'Could not convert this file',
    convertErrorFallback: 'Unknown error while reading this format.',
    editorPaneTitle: 'Markdown Editor',
    editorTextareaLabel: 'Markdown source editor',
    previewPaneTitle: 'Live Preview (GFM & LaTeX)',
    yamlPanelTitle: (count) => `YAML Metadata (${count})`,
    yamlCopied: 'YAML copied',
    copyYaml: 'Copy YAML',
  },
  settings: {
    title: 'Conversion quality settings',
    subtitle: 'Customize export profiles, offline OCR, image extraction, and typographic cleanup.',
    reset: 'Reset defaults',
    applyToQueue: 'Reapply to queue',
    profileSectionAria: 'Export profile and batch overrides',
    profileLabel: 'Markdown output profile',
    batchTagsLabel: 'Batch YAML tags (optional)',
    batchTagsPlaceholder: 'e.g. project-x, minutes, 2026',
    batchTagsHelp: 'Merged into tags: when generating each document.',
    batchPrefixLabel: 'Output filename prefix (optional)',
    batchPrefixPlaceholder: 'e.g. 2026-_',
    batchPrefixHelp: 'Prepended to each exported .md filename.',
    profiles: {
      standard: {
        label: 'Full Standard',
        description: 'Complete YAML frontmatter, section outline, standard quotes, and GFM formatting.',
      },
      obsidian: {
        label: 'Obsidian / PKM',
        description: 'Includes YAML tags and aliases and turns notes into Obsidian [!note] callouts.',
      },
      rag: {
        label: 'RAG / Vector (AI)',
        description: 'Compact YAML (title, subject, summary, keywords, entities) without page markers or noise.',
      },
      github: {
        label: 'GitHub Flavored',
        description: 'Native GitHub [!NOTE] alerts, aligned tables, and language-tagged code blocks.',
      },
      minimal: {
        label: 'Minimalist (no YAML)',
        description: 'Exports only the clean Markdown body with no YAML frontmatter header.',
      },
    },
    toggles: {
      includeFrontmatter: {
        title: 'Include YAML frontmatter metadata',
        description:
          'Prepends a YAML block focused on document content (title, author, language, type, and subject description).',
      },
      deepMetadataAnalysis: {
        title: 'Deep analysis and multi-paragraph summary',
        description:
          'Locally extracts a multi-paragraph summary along with central topic, key points, keywords, section outline, entities, and table summaries.',
      },
      enableOcr: {
        title: 'Local OCR for scanned PDFs and images (Spanish & English)',
        description:
          'Runs offline optical character recognition with bundled Tesseract on non-selectable PDF pages and images (.png, .jpg, .webp, .bmp).',
      },
      extractImages: {
        title: 'Extract embedded images to assets/ folder',
        description:
          'Extracts real images from DOCX, ODT, and EPUB documents using relative links and saves them alongside Markdown in folders or ZIP.',
      },
      normalizeLatex: {
        title: 'Normalize LaTeX math formulas',
        description:
          'Converts \\( ... \\), \\[ ... \\], and MathML/KaTeX annotations into standard $ and $$ delimiters outside code blocks.',
      },
      gfmTables: {
        title: 'Aligned GitHub Flavored Markdown tables',
        description:
          'Formats tables from PDF, Word, ODT, PowerPoint, Excel, and CSV with aligned columns and escaped pipes.',
      },
      cleanTypography: {
        title: 'Automatic typographic cleanup',
        description:
          'Repairs hyphenated line breaks in PDFs, normalizes non-breaking spaces, and collapses excessive blank lines.',
      },
      detectHeadings: {
        title: 'Automatic heading detection',
        description:
          'Infers heading levels (#, ##, ###) from PDF font sizes and plain-text underlines or section titles.',
      },
      includeNotesAndMeta: {
        title: 'Include speaker notes and page markers',
        description:
          'Preserves PowerPoint slide notes, Excel sheet titles, and page break comments in multi-page PDFs.',
      },
      utf8Bom: {
        title: 'Include UTF-8 BOM signature on download (.md / .zip)',
        description:
          'Ensures accented characters render properly when opening .md files in Notepad, Word, Excel, or PowerShell on Windows 11.',
      },
    },
  },
  formats: {
    title: '100% local supported formats',
    subtitle: 'All parsers run directly on your device with zero connections to external servers.',
    filterAria: 'Filter formats by category',
    allCategory: 'All',
    categories: {
      documents: 'Documents',
      webData: 'Web & Data',
      codeText: 'Code & Text',
      archives: 'Archives',
    },
    columns: {
      extension: 'Extension',
      type: 'Type',
      capabilities: 'Extraction capabilities',
      fidelity: 'Fidelity',
    },
  },
  paste: {
    title: 'Paste text, HTML, or structured data to convert',
    closeAria: 'Close dialog',
    defaultBaseName: 'pasted-document',
    filenameLabel: 'File name',
    sourceFormatLabel: 'Source format',
    contentLabel: 'Content to convert',
    contentPlaceholder: 'Paste HTML snippets, CSV tables, JSON objects, or plain text here...',
    cancel: 'Cancel',
    submit: 'Convert to Markdown',
    formatOptions: [
      { value: 'html', label: 'HTML / Web page' },
      { value: 'csv', label: 'CSV / Delimited table' },
      { value: 'json', label: 'Structured JSON' },
      { value: 'ipynb', label: 'Jupyter Notebook (.ipynb)' },
      { value: 'eml', label: 'Email message (.eml)' },
      { value: 'rtf', label: 'RTF (Rich Text)' },
      { value: 'txt', label: 'Plain text' },
    ],
  },
  about: {
    closeAria: 'Close About CrisolMD',
    tagline: '100% local and portable universal Markdown converter',
    authorshipTitle: 'Authorship & open-source license',
    authorLabel: 'Author',
    contactLabel: 'Contact',
    versionLabel: 'Version',
    licenseLabel: 'License',
    copyrightNotice: (year, author, email) =>
      `Copyright © ${year} ${author} (${email}). Free software distributed under the MIT License; unrestricted use, copying, modification, and redistribution permitted provided this notice is retained.`,
    privacyTitle: 'Security, privacy & local engines',
    privacyBullets: [
      'Strict Content Security Policy (CSP): blocks outbound network connections; 0 bytes leave your machine.',
      'Portable Windows 11 desktop app (CrisolMD.exe) requiring zero installation and opening no external browser windows.',
      'Recursive folder reading and writing that replicates the root folder and all nested subfolders.',
      'Offline OCR via local Tesseract (Spanish & English) plus protection against Zip Bombs, path traversal, and unsafe URIs.',
    ],
    translationSectionTitle: 'Language & automatic translation',
    translationSectionBody:
      'CrisolMD is originally authored in Spanish. The English user interface and automatically generated YAML metadata descriptions are machine-translated.',
    shortcutsTitle: 'Keyboard shortcuts',
    shortcuts: [
      { keys: 'Ctrl + O', action: 'Add files to queue' },
      { keys: 'Ctrl + V', action: 'Paste files, HTML, or plain text directly' },
      { keys: 'Ctrl + S', action: 'Download active Markdown file' },
      { keys: 'Ctrl + Shift + S', action: 'Download full ZIP batch' },
      { keys: 'Ctrl + 1 / 2 / 3', action: 'Switch between Split, Editor, or Preview views' },
    ],
    confirmButton: 'Got it',
  },
  footer: {
    licenseWord: 'License',
    createdBy: 'Created by',
    offlineActive: 'Offline mode active',
    aboutAndShortcuts: 'About & shortcuts',
  },
  feedback: {
    fileTooLarge: 'File rejected for security: exceeds the 100 MB single-file limit.',
    zipReadFailed: 'Could not read the ZIP archive contents.',
    zipUnpackFailed: 'Failed to unpack the ZIP archive.',
    fileReadFailed: 'Could not load file contents.',
    processFailed: 'Error processing document.',
    missingCacheReconvert:
      'The original file is not in local cache (20 MB limit or previous session). Reload it to reconvert.',
    savedFilesSuccess: (count, folderName) =>
      `${count} ${count === 1 ? 'file saved' : 'files saved'} directly in "${folderName}".`,
    clipboardPrefix: 'clipboard',
    zipFilename: 'CrisolMD-Results.zip',
    zipDialogFilter: 'ZIP Archive',
    markdownDialogFilter: 'Markdown',
    folderUnsupported:
      'Your current browser does not support writing directly to local folders. Use portable CrisolMD on Windows 11, Edge/Chrome, or download the ZIP bundle.',
    folderCancelled: 'Folder selection cancelled.',
    folderIframeBlocked:
      'This embedded view restricts direct access to system folders. Use "Download ZIP batch" or open portable CrisolMD on Windows 11.',
    folderSaveError: 'Could not save files to the selected folder.',
    selectedFolderFallback: 'selected folder',
    defaultFolderName: 'Folder',
    tauriSelectFoldersTitle: 'Select folders containing documents or subfolders',
    tauriSelectDestTitle: 'Select destination folder (replicates original tree)',
  },
};

const FORMAT_TRANSLATIONS_EN: Record<
  string,
  {
    name: string;
    categoryKey: LocalizedFormatEntry['categoryKey'];
    capabilities: string;
    fidelity: 'High' | 'Exact';
  }
> = {
  '.pdf': {
    name: 'PDF (Geometric + OCR)',
    categoryKey: 'documents',
    capabilities: 'Size-based headings, paragraphs, column-aligned tables, lists, and local OCR for scanned PDFs',
    fidelity: 'High',
  },
  '.docx': {
    name: 'Microsoft Word',
    categoryKey: 'documents',
    capabilities: 'Headings, tables, nested lists, document properties, OMML math, and image extraction to assets/',
    fidelity: 'Exact',
  },
  '.odt': {
    name: 'OpenDocument Text',
    categoryKey: 'documents',
    capabilities: 'Headings, lists, native tables, Dublin Core metadata, and embedded images in assets/',
    fidelity: 'Exact',
  },
  '.xlsx / .xls / .ods': {
    name: 'Spreadsheets',
    categoryKey: 'documents',
    capabilities: 'Multi-sheet conversion into aligned GFM tables preserving worksheet titles',
    fidelity: 'Exact',
  },
  '.pptx': {
    name: 'Microsoft PowerPoint',
    categoryKey: 'documents',
    capabilities: 'Slide ordering, bullet hierarchy, tables, and speaker notes',
    fidelity: 'High',
  },
  '.epub': {
    name: 'EPUB eBooks',
    categoryKey: 'documents',
    capabilities: 'Sequential spine reading by chapter, editorial metadata, and illustration extraction',
    fidelity: 'Exact',
  },
  '.rtf': {
    name: 'Rich Text Format',
    categoryKey: 'documents',
    capabilities: 'Bold, italics, headings, lists, Unicode escapes, and Windows-1252 support',
    fidelity: 'High',
  },
  '.eml': {
    name: 'EML Email Messages',
    categoryKey: 'documents',
    capabilities: 'MIME headers (From, To, Subject, Date), RFC-2047 decoding, HTML/plain body, and attachments',
    fidelity: 'Exact',
  },
  '.png / .jpg / .webp / .bmp': {
    name: 'Images (Local OCR)',
    categoryKey: 'documents',
    capabilities: 'Offline optical recognition in Spanish and English powered by locally bundled Tesseract',
    fidelity: 'High',
  },
  '.html / .htm / .xhtml': {
    name: 'HTML Web Pages',
    categoryKey: 'webData',
    capabilities: 'GFM tables, language-tagged code, KaTeX/MathML to LaTeX, and unsafe URL sanitization',
    fidelity: 'Exact',
  },
  '.ipynb': {
    name: 'Jupyter Notebooks',
    categoryKey: 'webData',
    capabilities: 'Markdown cells, kernel-tagged code fences, math formulas, and execution outputs',
    fidelity: 'Exact',
  },
  '.csv / .tsv': {
    name: 'Delimited Tables',
    categoryKey: 'webData',
    capabilities: 'Automatic delimiter detection (, ; tab |) and RFC-4180 quoting to GFM table',
    fidelity: 'Exact',
  },
  '.json': {
    name: 'Structured JSON',
    categoryKey: 'webData',
    capabilities: 'Object arrays rendered as Markdown tables or hierarchical sections with JSON blocks',
    fidelity: 'Exact',
  },
  '.xml / .svg / .yaml / .toml': {
    name: 'Config & Markup',
    categoryKey: 'webData',
    capabilities: 'Structural extraction and tagged code blocks with metadata',
    fidelity: 'Exact',
  },
  '.txt / .log / .md': {
    name: 'Plain Text & Notes',
    categoryKey: 'codeText',
    capabilities: 'Heading inference, lists, orphan line-wrap cleanup, and LaTeX normalization',
    fidelity: 'High',
  },
  '.ts / .py / .sql / .ps1 / ...': {
    name: 'Source Code (25+ languages)',
    categoryKey: 'codeText',
    capabilities: 'Clean packaging in syntax-highlighted code blocks with YAML card',
    fidelity: 'Exact',
  },
  '.zip': {
    name: 'ZIP Archives',
    categoryKey: 'archives',
    capabilities: 'In-memory unpacking with Zip Bomb protection and recursive folder traversal',
    fidelity: 'Exact',
  },
};

const ES_CATEGORY_MAP: Record<FormatSupportEntry['category'], LocalizedFormatEntry['categoryKey']> = {
  Documentos: 'documents',
  'Web y Datos': 'webData',
  'Código y Texto': 'codeText',
  Archivos: 'archives',
};

export function getTranslations(locale: AppLocale = 'es'): TranslationBundle {
  return locale === 'en' ? EN_BUNDLE : ES_BUNDLE;
}

export function getLocalizedFormats(
  formats: FormatSupportEntry[],
  locale: AppLocale = 'es'
): LocalizedFormatEntry[] {
  const bundle = getTranslations(locale);
  return formats.map((entry) => {
    const categoryKey = ES_CATEGORY_MAP[entry.category];
    if (locale === 'en') {
      const en = FORMAT_TRANSLATIONS_EN[entry.extension];
      if (en) {
        return {
          extension: entry.extension,
          name: en.name,
          categoryKey: en.categoryKey,
          category: bundle.formats.categories[en.categoryKey],
          capabilities: en.capabilities,
          fidelity: en.fidelity,
        };
      }
    }
    return {
      extension: entry.extension,
      name: entry.name,
      categoryKey,
      category: bundle.formats.categories[categoryKey],
      capabilities: entry.capabilities,
      fidelity: entry.fidelity,
    };
  });
}

export function loadSavedLocale(): AppLocale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}
