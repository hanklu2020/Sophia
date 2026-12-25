# Sophia 0.4.3 — Multilingual Language Engine / audio routing candidate

Base: production 0.4.2, GitHub commit d0d059d5db7c7b284969af2eb39c5c1fdad7ef69.
This patch is a source-only candidate, not a released or populated dictionary bundle.

## Changes
- Preserve all existing five-language reading, favorites, corrections, backups and the 100-core lexicon. No changes to the user data schema. Japanese analyzer and dictionary unchanged.
- Spanish/Korean only as new general lookup languages. Render ordinary words using the existing unmarked word control and separate sheet. Core matches take priority. English/Chinese may be gloss languages but are never lookup languages.
- Spanish: Kaikki English Wiktionary structured records, original gloss and form-of index, source link per headword. No AI. No whole-language dump downloaded on device.
- Korean: NIKL Basic Korean Dictionary official XML export, English/Chinese equivalents only. Pin maintained Lindera WASM 6.0.0 plus matching Korean-only ko-dic release (candidate) and use ko-dic expression/POS to generate candidate lemmas; use dictionary-recorded forms as fallback. No fabricated definitions. The exact package and token details need a real build test.
- Store all validated compressed shards in existing dedicated derived-file IndexedDB namespace, independent language pointers, SHA-256/size validation, update only after complete staging, retain previous snapshot, offline query without waiting on an update. iOS storage may still be evicted by the OS.
- PWA versioned shell 0.4.3, Korean engine module assets cached separately. No broad CJK analyzer.
- On a user tap request navigator.audioSession.type=playback if available, set utterance volume=1 and resume paused engine; restore previous audio session on stop/end/error. This is a mitigation for iOS silent-mode/audio-category behavior, not proof of physical speaker routing. Browser has no reliable force-speaker API. Headphones continue to use OS-selected route.

## Build and validate real data (release gate)
1. Apply patch on fresh checkout of exact production base, on a validation branch only.
2. Install Node 22 and Python 3. Run:
   node tests/multilingual-unit.test.cjs
   python3 tests/multilingual-build.test.py
   node tests/multilingual-worker.test.cjs
3. Spanish: python3 tools/fetch-spanish-source.py; python3 tools/build-multilingual-assets.py es spanish-source.jsonl*
   If the deprecated export disappears, use a verified Spanish-only JSONL extracted from official raw Wiktionary data, not an unverified mirror. No Chinese/English headwords are retained.
4. Korean: official https://krdict.korean.go.kr/ export XML, select English and Chinese equivalents, word forms and POS, exclude multimedia. Export can require an email delivery link. Unzip the public dictionary into a dedicated directory; run python3 tools/build-multilingual-assets.py ko /path/to/official-export/*.xml.
   Do not include email, private download links or raw user data in Git. Missing bilingual definitions or substantially incomplete corpus fails the build. NIKL CC BY-SA 2.0 KR text attribution retained; verify individual content exceptions.
5. npm install --no-save lindera-wasm@6.0.0; download matching official ko-dic ZIP and run node tools/prepare-korean-engine.mjs /path/to/extracted-ko-dic. Verify actual package license/notices and token schema. Use source word forms if analysis lacks a lemma. Test 먹었어요, 학교에서, 듣고, 좋아합니다 and ambiguous forms. Verify real Spanish hablábamos, fui, comieron and attached pronouns (do not guess where missing).
6. Serve under /Sophia/. Test all five readers, core+ordinary word interactions, actual dictionary installation, updates with bad SHA, full cold restart with origin unavailable, new text, 0.4.2 upgrade and rollback with identical backup. Run Chromium and WebKit. Real iPhone: silent switch on/off, disconnected Bluetooth, speaker volume, headset reconnect, normal/slow, reader and phrase card. Confirm audible speaker without headset—system events alone cannot verify sound.
7. Only after acceptance, publish real verified public assets and notices. Existing Japanese dictionary-data branch must not be overwritten. Spanish monthly candidate workflow generates artifacts only, with no write permissions. Korean updates require a fresh official export until an authorized reproducible export pipeline exists; the client can automatically install a newer validated publication. No deployment in this patch.

## Local execution evidence
- Node syntax checks on changed JavaScript passed.
- Node mock audio session lifecycle and volume, language allowlist/UTF-16 spans passed.
- Python synthetic XML/JSONL indexing, language filtering, compression passed.
- Worker mock storage/network tests: valid install, bad SHA rejected, previous pointer retained, valid update, offline new worker no fetch, Chinese blocked.
- Actual production repo source files read via GitHub connector; direct git clone blocked by TLS certificate validation. Therefore not a full checkout: no end-to-end browser or 0.4.2 data upgrade tests in this run. No actual external dictionary corpus or WASM downloaded/verified, and no physical iPhone speaker access. Synthetic tests intentionally do not claim otherwise.
- GitHub main and deployment untouched. No user data accessed or changed.

## Verification progress (2026-12-25)
- Official public KRDict XML: GitHub Actions 51774291143 / job 160058805608 downloaded 11 source XMLs, 386,820,355 uncompressed bytes, archive SHA256 408fe93e8ca2ebb064f665babf38744e10c9ff347843556694e928088f249a2a. 50,364 headwords, 87,518 lookup keys, 6,748,398 compressed bytes.
- Same run confirmed Lindera WASM 6.0.0 (MIT) and corresponding release dictionary exist and load in Chromium. Three morphology cases passed; 좋아합니다 initially missed the registered compound 좋아하다. Fix now composes candidates across tokenizer boundaries and still looks up real dictionary entries only. Browser and offline re-test required.
- Baseline upgrade/rollback passed (job 160058805423); formal release remains blocked by full Korean end-to-end tests and audible physical iPhone test. No production writes.

## Release acceptance (2026-12-25)
- GitHub Actions run 51774564085: all six jobs successful; Spanish and Korean real dictionaries, both browser engines, offline cold restart, exact backup equality, core 100, baseline upgrade/rollback.
- User iPhone test of identical speech module on isolated test page: speaker normal and slow playback audible, headset reconnect audible; speaker in silent mode not audible. Silent mode remains an explicit known limitation, not a passed test. User requested continuation and release based on that result. No personal data was accessed.
- Release packages are the exact validated artifacts with SHA-256 digests verified before staging.
