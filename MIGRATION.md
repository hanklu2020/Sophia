# Sophia — 0.0.0 Migration Foundation

Sophia is the product name for the existing native IPA and future PWA. Historical import identifiers must remain backward compatible. Goal: preserve learning functionality and user data while moving to an independently hosted, installable PWA.

## Verification status
Repository exists; Atlas PWA shell, manifest and release-worker patterns reviewed. Latest native source acquisition and implementation-level parity audit remain open. No application code or deployment in this phase.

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
