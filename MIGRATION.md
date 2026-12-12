# Sophia — 0.0.0 Migration Foundation

Sophia is the product name for the existing native IPA and future PWA. Historical import identifiers must remain backward compatible. Goal: preserve learning functionality and user data while moving to an independently hosted, installable PWA.

## Verification status
Repository exists; Atlas PWA shell, manifest and release-worker patterns reviewed. The native 0.4.5 distribution contains the complete shipped web UI (HTML, CSS and JavaScript). Entry-point dependencies and JS syntax checked. The original compiled native host is not editable source; its bridge contract is visible in the web code. Foundation passes for the shipped web migration baseline; native host source and real-device parity remain unverified. No application code or deployment in this phase.

## Migration requirements
- Define and validate the native export schema privately; preserve all supported fields, identifiers, relationships, ordering, settings and learning state. Reject malformed input atomically; test lossless export/import and duplicate handling.
- Preserve multilingual sentence cards, dialogue practice and scripture reading; compare every native feature against the latest source and actual device behavior before implementation.
- Reuse Atlas relative manifest scope, standalone installation, adaptive viewport, safe areas, independent scroll regions, release staging and safe update activation. Remove finance-specific dependencies; support text selection and touch interaction.
- Separate personal data from release caches; namespace storage and service worker scope to avoid interfering with Atlas on the same origin. Evaluate IndexedDB and explicit portable backups; browser storage alone is not a permanent backup.
- Validate speech, ruby rendering, gestures, file import/export and offline behavior on iPhone; do not assume native parity. Resolve HTTPS/CORS and content licensing before any scripture redistribution.
- Public repository contains only application code, authorized assets and non-personal documentation. Never publish personal backups, contents, derived private information, credentials or caches.

## Milestones
- 0.0.0: obtain latest native source and complete parity audit.
- 0.1.0: non-destructive data continuity and lossless round-trip.
- 0.2.0: native-like PWA installation, icon, safe areas and viewport.
- 0.3.0: multilingual learning parity.
- 0.4.0: scripture parity and permitted data access.
- 0.5.0: offline operation.
- 0.6.0: seamless update, recovery and state preservation.
- 1.0.0: real-device acceptance and verified recovery before retiring IPA.

Each milestone requires evidence and a single primary acceptance objective. No implementation until foundation verification is complete.

## 0.4.5 shipped web baseline
- Reuse existing HTML/CSS/JS interface and modules rather than rewrite. Entry point loads data, book, scenes, arrange, generate, import, complete, practice, scripture-catalog, scripture-remote, scriptures, backup and app. Preserve module load order.
- Sentence library: search/favorites, grouping/reordering, language order, variants/context/notes, ruby editing, speech and import/export. Dialogue: scenes, register profiles, branches, per-turn playback and resumable progress. Scripture: chapter catalog, bookmarks, source links, reading, translation toggles, corrections and snapshots.
- Native bridge uses WKWebView message handlers. Replace ready/save with transactional browser storage; voices/play/stop with browser speech adapter; ruby with retained manual/verified readings and a separately evaluated automatic reading path. Key/keyStatus/generate/usage/generationLimit require a separate secure design; never embed credentials in public assets. Existing browser preview is not production persistence or feature parity.
- Preserve native format identifiers and existing backup validators, including layout and version IDs, scene graph reachability, scripture shelf, preferences and practice references. Keep import preview, rollback point, non-destructive failures and full semantic round-trip; test invalid inputs and interrupted transactions before release.
- Scripture catalog covers the Book of Mormon's 239 chapters. Source adapter uses official HTTPS content requests and validates returned path, verse completeness and ruby offsets. Browser-origin CORS and permission to redistribute or cache content remain gating checks; no copyrighted text published in this documentation.
- Proof scope: source-level inspection and syntax checks, not native-host source recovery or iPhone runtime validation. The public repository must not contain private backup-derived information. 
- Next implementation gate: 0.1.0 Data Continuity only, using the existing web modules and offline local storage adapter; retain native IPA and do not deploy until acceptance.
