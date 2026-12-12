# Mantles

A Spirit-filled study Bible. Look up a verse, a topic, or any word. The left panel shows related Scripture, and every verse in it opens in its full chapter.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## How it works

- **Text:** the Berean Standard Bible, which is in the public domain, so Mantles serves it itself with no license or API. `npm run bsb -- <folder>` converts the official USFM files ([bereanbible.com/bsb_usfm.zip](https://bereanbible.com/bsb_usfm.zip)) into `public/bsb/`: one JSON file per book in the reader's block format (headings, psalm titles, paragraphs, poetry, the words of Jesus, footnotes, LORD in small capitals), plus `search.json`, which `src/bsb.js` searches in the browser. The BSB moves about 16 verses missing from the oldest manuscripts into footnotes; cards for those say they aren't in this translation.
- **KJV:** a BSB | KJV switch in the top bar changes the reader, sidebar cards, copying and search. The KJV comes from Tyndale's API ([api.nlt.to](https://api.nlt.to)). The dev server proxies `/nlt/*` to the API and adds the key, so the key never reaches the browser. Without a key it uses the shared `TEST` key, which is fine for light use. For real use, get a free key and put it in `.env`:
  ```
  NLT_API_KEY=your-key
  ```
  Its KJV markup has no per-verse wrappers and unreliable passage headers, so `src/nlt.js` cuts the text at each verse number and matches verses to the requested references in order. The translators' supplied words appear in italics, and names are matched with their KJV spellings too (Elias, Esaias).
- **Highlights and notes:** tap a verse (or select a range) and pick a color or **Note** from the bar. They're stored on the device (`localStorage`, in `src/marks.js`), tied to verses rather than a translation, and listed in the Notes tab with Export/Import backup. On iPhone, Safari can clear a site's storage after 7 days without a visit unless it's added to the home screen.
- **Accounts (optional):** with Supabase configured, the Notes tab offers sign-in by a 6-digit emailed code (no passwords; a code works inside an iPhone home-screen app, where an emailed link would open in Safari). Signed in, highlights and notes sync between devices: `src/account.js` pulls, merges with the newest edit winning per verse or note, and pushes local changes. Deletions are recorded so they sync too. Without the two `VITE_SUPABASE_*` settings the app works device-only and never loads the Supabase code. Setup:
  1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor (tables plus Row Level Security, so each person can only reach their own rows).
  2. Authentication → Email Templates: add `{{ .Token }}` to the **Magic Link** and **Confirm signup** templates so the email includes the code.
  3. Authentication → URL Configuration: set the Site URL to the live site and add it (and `http://localhost:5173`) to Redirect URLs.
  4. Put the project URL and anon key in `.env` (and in Vercel's Environment Variables) as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The anon key is meant to be public; Row Level Security protects the data.
  5. Supabase's built-in email sender is limited to a few messages an hour. For real use, connect your own SMTP provider under Authentication → SMTP Settings.
- **Cross-references:** about 208k links from [OpenBible.info](https://www.openbible.info/labs/cross-references/) (CC-BY), ranked by community votes. `npm run xrefs` rebuilds `public/xref/*.json` from `data/cross_references.txt`.
- **Names:** tap any person, place or name of God in the text to open a right-hand panel. It shows the original Hebrew (or Greek, with the Hebrew behind it), the transliteration, the meaning, a short description, family links and where the name first appears. People and places come from STEPBible's [TIPNR](https://github.com/STEPBible/STEPBible-Data) and Hebrew lexicon (Tyndale House Cambridge, CC BY 4.0). TIPNR lists every verse each individual appears in, so two people with the same name resolve correctly (John the Baptist vs. John son of Zebedee). `npm run names` downloads the source files into `data/` and rebuilds `public/names/`. STEPBible asks that their raw files not be redistributed, so those downloads are git-ignored. The names and titles of God (YHWH, Elohim, Adonai, El Shaddai, Yeshua, Mashiach, Ruach HaKodesh and others) are curated in `src/divine.js`. Where [Abarim Publications](https://www.abarim-publications.com/Meaning/index.html) has an essay on a name, the panel links to it. Abarim's content is copyrighted, so Mantles only links to it and never copies it. The build checks Abarim's public sitemap so a link appears only where a page exists.
- **Numbers:** number words, ordinals and numerals in the text (twelve, the sixth day, 144,000, 666) are tappable too. The right-hand panel shows the number, its Hebrew word where relevant, its common biblical meaning and the passages that ground it, or states that Scripture gives it no established meaning. The meanings are curated in `src/numbers.js`. "One" and "first" are linked only in "first day", since "no one" and "one another" would otherwise link everywhere.
- **1 Enoch:** listed under "Other writings" in the book picker, with a note that it's outside the Protestant and Catholic canon. It uses R. H. Charles's 1917 translation (public domain), transcribed on [Wikisource](https://en.wikisource.org/wiki/The_Book_of_Enoch_(Charles)). `npm run enoch` rebuilds `public/enoch/`. Charles's critical sigla (⌈ ⌉ †) are removed for readability. Where Charles prints Ethiopic and Greek side by side, the Ethiopic is kept. A few curated cross-references link it to the passages that quote or echo it (Jude 14–15, Genesis 5–6, 2 Peter 2:4, Daniel 7).
- **Patterns:** a study tab (between Topics and Cross-references) with 74 curated biblical patterns, such as Abraham and Isaac → the Father and the Son, Passover → the cross, and Jacob's blessing → clothed in Christ. Each pairs its shadow with its fulfillment, point by point, and every reference button loads that passage into the reader. They live in `src/patterns.js`. With the dev server running, `npm run check-patterns` confirms every reference exists in the text.
- **Topics:** a hand-curated, charismatic-leaning index in `src/topics.js`. It covers God's Promises (16 categories), the Holy Spirit, Baptism in the Spirit, Gifts, Tongues, Prophecy, Healing, Signs & Wonders, Authority, Deliverance, Worship, and more. To add or edit a topic, edit the refs; the verse text loads on its own.

## Deploying

The site is deployed on Vercel. Tyndale's API doesn't send CORS headers, so `vercel.json` rewrites `/nlt/*` to the `api/nlt.js` serverless function. That function forwards the request to the API with the key attached and caches the responses on Vercel's CDN. In the Vercel project settings, set `NLT_API_KEY` under Environment Variables. Without it the function falls back to the shared `TEST` key.
