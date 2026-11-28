# tools/i18n — how a coverage pass is made

`tools/i18n-language.test.cjs` is generated; do not hand-edit it, edit the template instead:

```bash
node tools/i18n/residual-scan.cjs site/index.html 30   # what still renders Gujarati in en mode
python3 tools/i18n/gen-language-test.py               # rebuild tools/i18n-language.test.cjs
node tools/i18n/coverage-scan.cjs corpus 2 40         # rank residual strings by frequency
node tools/i18n/coverage-scan.cjs emit /tmp/triples.json  # validate + emit Object.assign blocks
```

Rules learned the hard way:

1. **Keys are the Gujarati source strings.** `DICT.en[gu]` / `DICT.hi[gu]`; never add a `DICT.gu` table of
   Gujarati→Gujarati, and never remove the small English→Gujarati overlay (`DICT.gu`) — the app stores some
   admin-authored text in English.
2. `emit` prints `DROP (not present in file)` for any key that is not a real literal in `site/index.html`.
   Always read those lines: a dropped key means the translation would never be reachable.
3. **Never dictionary-key a lone short word** (`પ`, `થી`, `નથી`, `કરો`) or the amount-in-words number
   vocabulary (`ત્રણ`, `પાંચ`, `હજાર`, `કરોડ`) — the word fallback replaces whole runs longest-first and
   would corrupt party names. Those words go to `WORD_KEYS` implicitly via the dictionary.
4. Hindi values must contain **no** Gujarati codepoints. Write them with the 0x180 shift
   (`U+0A80–U+0AFF → U+0900–U+097F`) and re-run the shift-repair, otherwise look-alike glyphs slip in.
5. The word fallback must never *delete* text: unknown runs are returned verbatim (a `''` for unknown runs
   once blanked party names printed from the ledger).
6. **The Party screens live in `site/party-*.js`** (requests UI, registration flow, admin recovery). They render
   into the same document, so the walker reaches them — they just need dictionary entries. `node
   tools/i18n/party-scan.cjs` lists what is still untranslated there; `party-triples.json` is the table that was
   applied as pass 13. Skip strings that are only half of a runtime concatenation (`"… ભૂલ ("` + message + `") આવી."`) —
   the word fallback handles those and a dictionary key would never be hit.
7. Keep `index.html` and `site/index.html` byte-identical (`cp site/index.html index.html`) and bump
   `CACHE_NAME` in `site/sw.js` + `package.json` so phones drop the cached shell.
