# Software acknowledgements

E&S Risk Lens builds on the work of open-source maintainers and contributors. We thank them for the runtimes, document tools and reusable components supporting environmental and social assessment and monitoring.

Application-owned source is licensed under [Apache-2.0](LICENSE). Each third-party component retains its own licence, copyright and NOTICE terms. The package manifest, lockfile and dependency notice inventory identify the software included by this release; an optional tool listed here is not automatically bundled.

## Runtime and application dependencies

| Component | Contribution | Licence evidence |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | ESM runtime, local HTTP service, cryptographic hashes, test runner and SQLite interface. | MIT-style core terms and incorporated notices in the [Node distribution licence](https://github.com/nodejs/node/blob/v24.x/LICENSE). The runtime is installed separately. |
| [SQLite](https://www.sqlite.org/) | Local transactional records through `node:sqlite`. | [Public-domain dedication](https://www.sqlite.org/copyright.html); Node's wrapper and bundled terms remain separate. |
| [ExcelJS](https://github.com/exceljs/exceljs) | Spreadsheet inspection, generation and reporting. | MIT; package licence and transitive notices are retained in the software inventory. |
| [jsdom](https://github.com/jsdom/jsdom) | HTML/document processing and interface checks. | MIT; package licence and incorporated component terms are retained. |
| [Lucide](https://github.com/lucide-icons/lucide) | Interface icons where included. | ISC, with retained Feather-derived MIT notices; preserve the complete package licence text. |
| categori.se shared components | Authentication client, bounded streams, app primitives, Studio and workspace contracts as included by Core. | Core retains each included package's Apache-2.0 LICENSE and NOTICE under its `vendor/` tree. The exact Core dependency and its source receipt identify those copies and local modifications. |

Community uses [E&S Risk Lens Core](https://github.com/categori-se/es-risk-lens-core), pinned by the package manifest and lockfile. Core is application-owned Apache-2.0 software and retains its own LICENSE and NOTICE. Its [software inventory](https://github.com/categori-se/es-risk-lens-core/blob/main/src/lib/software-attributions.js), [available dependency notices](https://github.com/categori-se/es-risk-lens-core/blob/main/src/data/software-notices.txt) and [embedded source receipts](https://github.com/categori-se/es-risk-lens-core/blob/main/third-party/shared-components.json) describe the dependencies used by this composition. Installed copies retain those files within the Core package. Read them with each component's original files; generated metadata is not a substitute for upstream terms.

`buffers@0.1.1`, used through the ExcelJS dependency graph, omits a licence field and packaged notice. The inventory preserves that missing metadata as **Not declared**. The separate `third-party/buffers-0.1.1-NOTICE.txt` and `third-party/buffers-0.1.1-provenance.json`, retained here and in Core, preserve the upstream MIT/X11 declaration and the exact six-file tree comparison. That evidence applies to the recorded version only; it does not invent a licence field or alter dependency bytes.

## Optional document and development tools

Some workflows can use separately installed document or model tools. This source release bundles no Python interpreter, native executable, browser, font binary or model weights.

| Tool | Scope | Terms to preserve when installed or redistributed |
| --- | --- | --- |
| Python | Native document processing. | PSF licence and incorporated distribution notices. |
| lxml | XML and Office-package processing. | BSD-style terms plus libxml2/libxslt and any bundled library notices. |
| pypdf | PDF inspection and manipulation. | BSD-3-Clause for the selected package version. |
| Pillow | Image handling. | MIT-CMU and incorporated library notices. |
| LibreOffice | Optional Office recalculation and rendering. | MPL-2.0, Apache heritage and the selected distribution's component terms. |
| Poppler | Optional PDF metadata, text and rasterization. | GPL-family and component terms from the selected distribution. |
| Chromium / Playwright | Selected browser checks; no browser is bundled. | Chromium BSD-style core and component notices; Playwright Apache-2.0. |
| esbuild | Build tooling where selected. | MIT. |

Record the actual version and preserve the installed distribution's notices when building an image or adding a capability. Optional parser, renderer, OCR, geospatial, font and model packages have their own terms and resource requirements.

## Documentation website

The project website uses application-owned HTML and CSS with system fonts. It bundles no third-party JavaScript, icon library, web font or analytics script. Its content is distributed with the application's Apache-2.0 source; linked third-party sites retain their respective terms.

## Documents and names

The software licence supplies no rights to institutional publications, policy text, client evidence, report templates, model weights or third-party trademarks. Source-use and distribution decisions remain separate from software installation. Institutional names identify their respective owners and do not imply endorsement, certification or professional acceptance.
