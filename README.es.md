<div align="right">

[English (Machine-Translated)](README.md) · **Español (Original)**

</div>

# CrisolMD v2.0

**Convierte cualquier documento —o árboles completos de carpetas con subcarpetas— en Markdown limpio, estructurado y listo para IA o gestión del conocimiento, 100 % local y portable para Windows 11.**

Desarrollado por **Jose A. Senso** ([jsenso@ugr.es](mailto:jsenso@ugr.es)) · **Versión 2.0.0** · **Licencia MIT**

> **Idioma y traducción:** CrisolMD está diseñado originalmente en español. Incluye un selector instantáneo `ES | EN` en la barra superior que traduce la interfaz y las etiquetas automáticas de metadatos YAML al inglés *(traducción automática)*. Puedes consultar la presentación en inglés en [`README.md`](README.md).

---

## ¿Por qué elegir CrisolMD?

La mayoría de los conversores a Markdown obligan a elegir entre subir documentos confidenciales a servidores en la nube o pelear con scripts de consola que pierden tablas, rompen acentos, ignoran subcarpetas o fallan con PDFs escaneados.

**CrisolMD v2.0** reúne un entorno completo de conversión documental dentro de un **único ejecutable portable para Windows 11 (`CrisolMD.exe`)**, sin instalación, sin dependencias externas y con **cero bytes enviados fuera de tu equipo**:

- **Ejecutable portable nativo (`CrisolMD.exe`):** Basado en Tauri v2 + WebView2 nativo de Windows 11. Llévalo en cualquier carpeta o memoria USB y ábrelo con doble clic, sin Python ni Node.js y sin que se abran pestañas externas del navegador.
- **Replicación exacta de carpetas y subcarpetas:** Selecciona o arrastra una carpeta raíz (`Documentos/Proyectos/2026/...`) y CrisolMD convertirá todo el lote replicando en el destino **la carpeta principal y toda su jerarquía de subcarpetas**, dejando cada `.md` y su carpeta `assets/` en su nivel exacto.
- **Listo para IA, RAG y PKM (Obsidian / Notion / GitHub):** Genera automáticamente cabeceras **YAML frontmatter** con análisis semántico offline (`title`, `author`, `created`, `language`, `content_type`, `subject`, `summary` multipárrafo, `key_points`, `keywords`, `outline`, `entities`, `tables_summary` y `code_languages`).
- **Interfaz bilingüe instantánea (`ES | EN`):** Cambia de idioma en vivo desde la barra superior para adaptar toda la interfaz, los avisos, los ejemplos integrados y los descriptores automáticos del bloque YAML.

---

## Recorrido visual

### 1. Espacio de trabajo inicial y carga recursiva de carpetas
![Pantalla inicial de CrisolMD v2.0](docs/screenshots/inicio.png)

### 2. Editor Markdown, vista previa en vivo (GFM + LaTeX) y panel YAML
![Vista dividida con metadatos YAML, tablas y fórmulas LaTeX](docs/screenshots/conversor-dividido.png)

### 3. Perfiles de exportación (Obsidian, RAG, GitHub), OCR local y ajustes por lotes
![Configuración de perfiles de exportación, etiquetas y OCR local](docs/screenshots/ajustes-perfiles.png)

### 4. Catálogo integrado de formatos compatibles 100 % en local
![Catálogo de formatos compatibles en local](docs/screenshots/formatos.png)

---

## Novedades de la versión 2.0

- **Aplicación de escritorio portable para Windows 11 (`CrisolMD-v2.0.0-Portable-Win11.exe`):** Ventana propia limpia con diálogos nativos de sistema, sin servidores auxiliares ni pestañas externas del navegador.
- **Soporte recursivo profundo de carpetas y subcarpetas:** Tanto desde el botón **Carpeta** / **Seleccionar carpeta** como al **arrastrar y soltar**, recorre subniveles completos, muestra las rutas relativas en cola y replica la estructura íntegra al pulsar **Guardar en carpeta** o **Descargar lote ZIP**.
- **Soporte bilingüe completo (`ES | EN`):** Selector `ES | EN` que cambia al instante menús, tablas de formatos, mensajes del conversor, documentos de prueba y etiquetas automáticas de metadatos YAML, indicando de forma transparente que la versión inglesa es mediante traducción automática.
- **Arquitectura endurecida:** Política de seguridad estricta (CSP) sin conexiones salientes, protección frente a *Zip Bombs*, *path traversal*, desbordamientos MIME y enlaces maliciosos (`javascript:`, `data:text/html`).
- **Compilación automatizada en GitHub Actions:** Cada etiqueta de versión (`v2.0.0+`) genera el ejecutable portable, el ZIP portable con `LICENSE.txt` y las sumas `SHA256SUMS.txt`.

---

## Ventajas principales

- **Privacidad absoluta (0 % nube):** Todos los motores (PDF.js, Tesseract OCR, Mammoth, SheetJS, Turndown, JSZip, KaTeX y DOMPurify) se ejecutan localmente en memoria y Web Workers.
- **Análisis semántico y resumen largo offline:** Extrae automáticamente tema central, resumen multipárrafo, puntos clave, palabras clave, índice de secciones, acrónimos/normas (ISO, RGPD, ENS, etc.), inventario de tablas y lenguajes de código sin usar APIs externas.
- **OCR local sin conexión (español e inglés):** Extrae texto de imágenes (`.png`, `.jpg`, `.webp`, `.bmp`, `.tif`) y PDFs escaneados mediante Tesseract empaquetado localmente.
- **Extracción real de imágenes incrustadas:** Extrae ilustraciones de `.docx`, `.odt` y `.epub` a subcarpetas `assets/<documento>/` junto a cada `.md`.
- **5 perfiles de salida adaptados:** Elige entre **Estándar completo**, **Obsidian / PKM** (`tags`, `aliases`, callouts `[!note]`), **RAG / Vectorial (IA)**, **GitHub Flavored** (`[!NOTE]`) o **Minimalista**.
- **Cuidado extremo con el español y Windows 11:** Detección automática UTF-8 / UTF-16 / Windows-1252, normalización Unicode NFC para tildes y `ñ`, y exportación opcional con firma **UTF-8 BOM** para Bloc de notas, Excel, Word y PowerShell.

---

## Formatos compatibles

| Categoría | Extensiones | Capacidades principales |
| --- | --- | --- |
| **Documentos** | `.pdf` | Reconstrucción geométrica de encabezados, párrafos, tablas y **OCR local** en páginas escaneadas |
| **Ofimática** | `.docx`, `.odt` | Títulos, listas anidadas, tablas GFM, propiedades, LaTeX y extracción de imágenes a `assets/` |
| **Hojas de cálculo** | `.xlsx`, `.xls`, `.ods` | Conversión multi-hoja a tablas GFM alineadas |
| **Presentaciones** | `.pptx` | Diapositivas ordenadas, jerarquía de viñetas, tablas y notas del orador |
| **Libros, correo y RTF** | `.epub`, `.eml`, `.rtf` | Capítulos secuenciales, cabeceras MIME/RFC-2047 y adjuntos, cuerpos HTML/texto y texto enriquecido |
| **Imágenes (OCR)** | `.png`, `.jpg`, `.webp`, `.bmp`, `.tif` | Reconocimiento óptico local español/inglés offline |
| **Web y datos** | `.html`, `.ipynb`, `.csv`, `.tsv`, `.json`, `.xml`, `.yaml`, `.toml` | Tablas GFM, fórmulas KaTeX/MathML a LaTeX, celdas Jupyter y salidas |
| **Código y lotes** | `.txt`, `.md`, 25+ lenguajes, `.zip` | Bloques con resaltado, inferencia de títulos y descompresión segura por lotes |

---

## Descarga y uso en Windows 11 (`.exe` portable)

1. Ve al apartado **Releases** del repositorio en GitHub y descarga **`CrisolMD-v2.0.0-Portable-Win11.exe`** (o **`CrisolMD-v2.0.0-Portable-Win11.zip`** si prefieres incluir `LICENSE.txt`).
2. Guárdalo en cualquier carpeta o memoria USB. No requiere instalación (Windows 11 ya incluye Microsoft Edge WebView2 de serie).
3. Haz doble clic en **`CrisolMD-v2.0.0-Portable-Win11.exe`**.
4. *(Opcional)* Verifica la integridad del ejecutable en PowerShell frente a `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\CrisolMD-v2.0.0-Portable-Win11.exe -Algorithm SHA256
   ```

---

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl + O` | Añadir archivos a la cola |
| `Ctrl + V` | Pegar archivos, fragmentos HTML, JSON/Notebook o texto directamente |
| `Ctrl + S` | Descargar archivo Markdown activo |
| `Ctrl + Mayús + S` | Descargar lote completo en ZIP |
| `Ctrl + 1` / `2` / `3` | Cambiar entre vista Dividida, Editor o Vista previa |

---

## Desarrollo local y compilación

Requisitos para modo web: Node.js 20+ y npm. Para compilar el `.exe` portable localmente en Windows también se requiere Rust (`rustup`) y Visual Studio C++ Build Tools (el flujo `.github/workflows/release-windows.yml` lo ejecuta automáticamente en GitHub).

```bash
# Instalar dependencias
npm install

# Ejecutar servidor local de desarrollo web (puerto 3000)
npm run dev

# Ejecutar batería completa de pruebas unitarias
npx tsx --test src/**/*.test.ts

# Comprobar tipos y compilar versión web
npm run lint
npm run build

# Compilar ejecutable portable Windows (.exe) con Tauri v2
npx tauri build --no-bundle
```

---

## Autor y licencia

- **Autor:** Jose A. Senso — [jsenso@ugr.es](mailto:jsenso@ugr.es)
- **Versión:** 2.0.0
- **Licencia:** [MIT](LICENSE) © 2026 Jose A. Senso
