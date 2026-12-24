# Sophia 0.4.0 — Core Lexicon

## Confirmed scope

- A shared **100** button on every main app view opens a full-height vocabulary sheet.
- Each group has 10 stable concept positions. The five languages are always Spanish, English, Traditional Chinese, Japanese, Korean, independent of app language order.
- The overview presents all 100 items together in a phone portrait view, with swipe and direct language tabs. Tap a group to compare its 50 aligned language entries; swipe to the adjacent group. Tap a word for the reusable expandable half-height card.
- Sentence library, dialogue reading, and scripture reading share the inline annotator. A subtle underline indicates a core match. The preference is global, persistent, and included in optional portable backup fields.
- Cards show five equivalents and expand common forms for the current reading language first. Multiple plausible core meanings present a choice; uncertain single matches are labeled and can be dismissed.
- Core 100 positions are immutable; future sets are separate. No new storage schema or migration of existing content. Annotations are computed from the original text and never modify stored sentences or scripture text.
- Offline shell includes both new scripts.

## Implementation boundaries

The supplied list has 100 positions, including distinct meanings of "when" and "that"; some equivalents repeat. This is a curated core vocabulary list, not a frequency ranking. Translation equivalents are sense-specific, not universal. The initial local matcher covers common curated inflections, word boundaries, and conservative context cues. It is **not** a complete morphological parser or multilingual semantic model; idioms, uncommon forms, Japanese ruby overlaps and compounds, Korean attached grammar, and ambiguous readings may be missed or require user selection. No network, model calls, or paid services are used. In compact portrait views, Japanese kana are retained on word cards rather than squeezing the overview. Extremely short landscape viewports scroll.

## Verification

- `node tests/core-lexicon.test.cjs`: stable entries, groups, language order, inflections, context cues, and false-substring regressions.
- `node tests/core-ui.test.cjs`: real Chromium via Playwright against a local server with a fresh storage profile and synthetic scripture; verifies phone geometry, swipe, group/card navigation, all three reading entry points, persistent display preference and offline reopening. No real user data is accessed.
- Browser automation is not a physical iPhone/Safari test. Validate on the user's existing installation before production rollout.

No speech, spaced repetition, additional vocabulary sets, or reverse context index included in this milestone.
