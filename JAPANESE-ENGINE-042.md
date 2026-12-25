# Sophia 0.4.2 preview — Japanese Language Engine
Base: 0.4.1 (7b2b6d6aaa54deb29b3e8fcdd82059032538efb4). Isolated branch: verify/japanese-engine-042.

## Architecture
A shared lazy worker tokenizes Japanese with Kuromoji 0.1.2, stores derived tokens and ruby in a new IndexedDB database, and supplies a single rendering path for reading, phrase detail and scene text. Original text is not modified. Source/manual ruby takes priority over generated ruby, and core matches remain prioritized with existing underlines and sheets. Ordinary word controls are unmarked and have a separate English dictionary sheet. Initial downloads are same-origin; all dictionary shards are cached and validated with SHA-256. No AI or remote text lookup. No changes to the existing user data schema or backup format.
 
## External data
- Kuromoji 0.1.2, Apache-2.0; bundled IPADIC notices retained.
- Official JMdict_e (EDRDG, Jim Breen and contributors), CC BY-SA 4.0. Derived spelling/reading index and sense restrictions retained; distributed with notice. Build script records actual source SHA-256 and entry-key count. Local snapshot 2026-12-25 SHA-256 65f686bf82c1345c2f39a13100a861e44f4a843648437e6035bc2b6b73134ce4; 467,316 lookup keys, not distinct words. Approx. 46 MB combined generated files. No AI-rewritten external glosses used.
- Before production release, define a recurring source refresh at least monthly; run the asset build and tests, then bump both the worker and SW asset cache epoch together to avoid stale manifest/shards. Do not purge personal data.
- Traditional Chinese definitions remain a separate future validated data source; English definitions are from JMdict. No guarantee of correct context for every word or name.

## Local verification
- Node comparison, 20 manually specified target readings: both engines 17/20 at exact single-token matching. Kuromoji initialization ~2.04s, 1,000 short sentences ~217ms; Lindera 2.0.0 initialization ~0.89s, 1,000 ~257ms. Small desktop sample only, no iPhone benchmark. Both misread 市場 in market context and split 一人/二日; deterministic irregular counter adapter subsequently added. Kuromoji chosen provisionally for existing JavaScript/CSP compatibility.
- Chromium mobile viewport: real Japanese parser, marked source ruby retained, standard dictionary lookup, complete 467,316-key dictionary downloaded, actual reader ruby button on/off, cold process restart offline including analysis of previously unseen text, user backup equality.
- Existing core lexicon tests and mobile UI tests: 100 concepts, five languages, core sheet, global preference, scene and scripture rendering, no runtime errors.
- Actual 0.4.1 source on same origin upgraded to preview: full backup, favorite, original Japanese ruby, scripture and preferences preserved.
- Physical iPhone Safari/PWA and complete five-language network import not newly verified here; existing 0.4.1 storage untouched. No production deploy until verification branch assets and acceptance are confirmed.

## Reproduce
Install Kuromoji/playwright, run python3 tools/build-japanese-assets.py, serve the repo under /Sophia/, and run node tests/japanese-engine.test.cjs. Optional benchmark: install lindera-wasm-web-ipadic@2.0.0 and run node tools/benchmark-japanese.mjs.

## Release acceptance (0.4.2)
- App shell version is 0.4.2. Its service worker writes the complete versioned shell to a dedicated IndexedDB asset store before activation and serves that store; old user databases and earlier shell caches are not deleted. The 0.4.1 commit is the rollback baseline.
- The initial dictionary is served with the app. The monthly GitHub Actions workflow downloads official JMdict_e, rebuilds the 64 indexed shards, tests the new data, and publishes only verified assets to the isolated public `dictionary-data` branch. Schedule: day 2 at 02:23 Singapore time, subject to GitHub scheduling delays. Nothing is published to main by that workflow. No user data is sent.
- On a dictionary use or via Settings → 日文字典（離線） → 下載／檢查更新, the worker checks the published manifest at most daily (manual check can force it). A new content-addressed IndexedDB asset version is staged; all shards must match byte size and SHA-256 before the active IndexedDB pointer changes. The preceding completed cache is retained. On failure, the last usable dictionary remains active; no app or learning data are removed.
- Local Chromium verification: corrupted/incomplete new dictionary cannot activate; valid re-packed version activates atomically; previous complete asset version remains; offline browser process restart uses the updated dictionary, and user backup is unchanged. The actual 0.4.1 app shell was upgraded and rolled back on the same origin with an identical user backup.
- English glosses are the reliable source for this release. No claim of full Chinese gloss coverage, perfect ruby accuracy, or physical iPhone validation until the owner performs the device check.
- Emergency app rollback: revert the release merge in main (do not reset the branch or delete user storage); then close/reopen the PWA after the old service worker activates. If a dictionary-only refresh fails, the current complete dictionary stays active without an app rollback.

- On WebKit, pure CacheStorage cold restart failed; the release candidate now uses a dedicated IndexedDB file store for the versioned shell, Kuromoji engine files and JMdict shards. This store is separate from learning/reading data. Existing CacheStorage is only a legacy fallback.
