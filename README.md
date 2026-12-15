<div align="right">

**English (Machine-Translated)** · [Español (Original)](README.es.md)

</div>

# CrisolMD v2.0

**Turn any document—or an entire nested folder tree—into clean, AI-ready Markdown with rich YAML metadata. 100% offline, portable for Windows 11, and zero bytes sent to the cloud.**

Built by **Jose A. Senso** ([jsenso@ugr.es](mailto:jsenso@ugr.es)) · **Version 2.0.0** · **MIT License**

> **Language notice:** CrisolMD is originally authored in Spanish. Both the English application interface (including automatically generated English YAML metadata labels) and this English README are **machine-translated**. Switch anytime using the `ES | EN` button in the app or read the [Spanish documentation (`README.es.md`)](README.es.md).

---

## Why CrisolMD?

Most document-to-Markdown tools force an uncomfortable trade-off: upload confidential files to third-party cloud APIs, or wrestle with fragile CLI scripts that lose tables, break accented characters, ignore folder trees, and choke on scanned PDFs.

**CrisolMD v2.0** puts a complete document intelligence studio inside a single **portable Windows 11 executable (`CrisolMD.exe`)**—zero installation, zero external runtime dependencies, and **strictly zero network traffic**:

- **Truly Portable Desktop App (`CrisolMD.exe`):** Powered by Tauri v2 + native Windows 11 WebView2. Run it straight from a folder or USB drive with a double click—no Node.js, no Python, and no unwanted browser windows popping up.
- **Full Directory Tree Replication:** Drop or pick a folder with dozens of nested subfolders (`Projects/2026/Contracts/...`), convert everything in one pass, and export back to disk or ZIP while replicating the **exact root folder, subfolder hierarchy, and `assets/` images**.
- **Built for AI, RAG, and PKM (Obsidian / Notion / GitHub):** Automatically generates rich **YAML frontmatter** (`title`, `author`, `created`, `language`, `content_type`, `subject`, multi-paragraph `summary`, `key_points`, `keywords`, `outline`, `entities`, `tables_summary`, and `code_languages`) tuned to your chosen export profile.
- **Instant Bilingual Switching (`ES | EN`):** Toggle between Spanish and machine-translated English in one click—not just the UI, but also **automatically generated YAML descriptors, summaries, table headers, and built-in sample documents** update cleanly in place.

---

## Interface Tour

### 1. Clean Workspace & Recursive Folder Loading
![CrisolMD v2.0 English Home Screen](docs/screenshots/home-en.png)

### 2. Split Markdown Editor, Live Preview (GFM + LaTeX) & Semantic YAML Panel
![CrisolMD v2.0 English Split Workspace](docs/screenshots/workspace-en.png)

### 3. Export Profiles (Obsidian, RAG, GitHub), Local OCR & Batch Controls
![CrisolMD v2.0 English Settings](docs/screenshots/settings-en.png)

### 4. Built-in Catalog of 100% Local Parsers
![CrisolMD v2.0 English Supported Formats](docs/screenshots/formats-en.png)

---

## What's New in v2.0

- **Portable Windows 11 Executable (`CrisolMD-v2.0.0-Portable-Win11.exe`):** Dedicated desktop window with native OS file/folder pickers and zero external browser windows.
- **Deep Nested Folder Support:** Drag-and-drop folders or pick directory trees recursively, inspect relative paths directly in the queue, and preserve the exact root folder + subfolder layout on export.
- **Bilingual UI + Localized Semantic YAML (`ES | EN`):** Live language switcher in the top bar that switches every menu, parser label, warning, built-in sample, and automatic YAML field (`content_type`, `subject`, `summary`, `tables_summary`), with clear machine-translation attribution.
- **Hardened Security Architecture:** Enforces a strict Content Security Policy (blocking outbound network calls), defends against Zip Bombs, path traversal, MIME recursion overflows, and obfuscated unsafe links (`javascript:`, `data:text/html`).
- **Automated Windows Releases:** Tagged releases (`v2.0.0+`) build the portable `.exe`, portable `.zip` with `LICENSE.txt`, and `SHA256SUMS.txt` via GitHub Actions.

---

## Key Capabilities

- **100% Offline Privacy (0% Cloud):** Every parser (PDF.js, Tesseract OCR, Mammoth, SheetJS, Turndown, JSZip, KaTeX, DOMPurify) runs locally inside your machine using sandboxed Web Workers.
- **Semantic Metadata & Multi-Paragraph Summaries:** Extracts structured YAML descriptions, section outlines, acronyms/norms (ISO, GDPR/RGPD, RFC, etc.), table column inventories, and programming languages without calling any external LLM.
- **Offline OCR (Spanish & English):** Recognizes text inside scanned PDF pages and raster images (`.png`, `.jpg`, `.webp`, `.bmp`, `.tif`) via locally bundled Tesseract models.
- **Real Embedded Image Extraction:** Pulls images out of `.docx`, `.odt`, and `.epub` files into clean relative `assets/<document>/` folders alongside each converted `.md`.
- **5 Tailored Export Profiles:** Switch effortlessly between **Full Standard**, **Obsidian / PKM** (`tags`, `aliases`, `[!note]` callouts), **RAG / Vector (AI)** (compact semantic YAML, zero page-marker noise), **GitHub Flavored** (`[!NOTE]` alerts), or **Minimalist** (body only).
- **Encoding Precision & Windows Compatibility:** Automatic UTF-8 / UTF-16 / Windows-1252 detection, NFC Unicode normalization, and optional **UTF-8 BOM** export so accented text opens flawlessly in Windows Notepad, Excel, Word, and PowerShell.

---

## Supported Formats

| Category | Extensions | Extraction Highlights |
| --- | --- | --- |
| **Documents** | `.pdf` | Geometric heading/paragraph/table reconstruction + **offline OCR** for scanned pages |
| **Office Suites** | `.docx`, `.odt` | Headings, nested lists, GFM tables, document metadata, OMML math, and image extraction to `assets/` |
| **Spreadsheets** | `.xlsx`, `.xls`, `.ods` | Multi-worksheet conversion into aligned GFM tables |
| **Presentations** | `.pptx` | Ordered slides, bullet hierarchies, tables, and speaker notes |
| **eBooks, Mail & Rich Text** | `.epub`, `.eml`, `.rtf` | Chapter spine reading, MIME/RFC-2047 headers & attachments, HTML/plain bodies, Windows-1252/Unicode RTF |
| **Images (Local OCR)** | `.png`, `.jpg`, `.webp`, `.bmp`, `.tif` | Offline Spanish & English optical character recognition |
| **Web & Structured Data** | `.html`, `.ipynb`, `.csv`, `.tsv`, `.json`, `.xml`, `.yaml`, `.toml` | GFM tables, KaTeX/MathML to LaTeX, Jupyter cells & execution outputs, delimiter auto-detection |
| **Code & Archives** | `.txt`, `.md`, 25+ languages, `.zip` | Language-tagged fenced code blocks, heading inference, and recursive Zip-Bomb-safe unpacking |

---

## Download & Run on Windows 11 (Portable `.exe`)

1. Open the **Releases** page on GitHub and download **`CrisolMD-v2.0.0-Portable-Win11.exe`** (or **`CrisolMD-v2.0.0-Portable-Win11.zip`** to include `LICENSE.txt`).
2. Save it in any folder or USB flash drive—no installation needed (Windows 11 includes Microsoft Edge WebView2 out of the box).
3. Double-click **`CrisolMD-v2.0.0-Portable-Win11.exe`** to launch.
4. *(Optional)* Verify the binary hash in PowerShell against `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\CrisolMD-v2.0.0-Portable-Win11.exe -Algorithm SHA256
   ```

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + O` | Add files to queue |
| `Ctrl + V` | Paste files, HTML snippets, JSON/Notebook, or plain text directly |
| `Ctrl + S` | Download active Markdown file |
| `Ctrl + Shift + S` | Download full batch as ZIP |
| `Ctrl + 1` / `2` / `3` | Switch between Split, Editor, or Preview views |

---

## Local Development & Building from Source

Requirements for web development: Node.js 20+ and npm. Building the native portable Windows `.exe` additionally requires Rust (`rustup`) and Visual Studio C++ Build Tools (automated in `.github/workflows/release-windows.yml`).

```bash
# Install dependencies
npm install

# Run local development server (port 3000)
npm run dev

# Run full unit test suite
npx tsx --test src/**/*.test.ts

# Type-check and build web bundle
npm run lint
npm run build

# Build portable Windows executable (.exe) with Tauri v2
npx tauri build --no-bundle
```

---

## Author & License

- **Author:** Jose A. Senso — [jsenso@ugr.es](mailto:jsenso@ugr.es)
- **Version:** 2.0.0
- **License:** [MIT](LICENSE) © 2026 Jose A. Senso
