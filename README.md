# aym.modasa
Ansar Yuva Mandal Modasa — Smart Ledger

## ભાષા / Language

The ledger is written in Gujarati and translated in the browser: **ગુજરાતી · English · हिंदी**.

* One selector in two places — the `<select>` on the login screen and the ભાષા card in *સેટિંગ્સ* —
  both call `window.aymSetLang('en' | 'gu' | 'hi')`.
* The choice is stored under the single key `aym_lang_v1` and every surface re-paints without a reload
  (login copy, panel re-renders, print sheets, custom module tables).
* Gujarati is the *source* language: `DICT.en` / `DICT.hi` are keyed by the Gujarati string, and
  `EN_SOURCE` inverts the English table so English-authored text also finds its way back.
* Long tail: single words not in the dictionary are glossed one by one (`glossGujaratiWords`), and unknown
  words — member names, notes, category names — are always left exactly as typed.
* Numbers written as words on receipts (`પાંચ સો છ`) deliberately stay Gujarati.

```bash
node tools/i18n-language.test.cjs   # 25 checks: dictionary hygiene, pinned labels, ratchet
npm test                            # healthcheck + i18n + guarantor pool + cloud pull + edge + server
```

`tools/i18n/` holds the scanner that finds what is still untranslated and the generator that rebuilds the
test from its template — see `tools/i18n/README.md`.
