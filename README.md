# Kız Kıza Kitap Kulübü: club website

A free, no-login, Turkish-language website for the club: what we are reading, the date poll, book cards, and an updates feed that replaces long WhatsApp messages. It runs on GitHub Pages, has no build step and no tracking.

Everything you edit lives in six files in `data/`. The pages themselves do not change.

| File | What it controls |
|---|---|
| `data/club.json` | Name, slogan (footer), `homeIntro` (short text at the top of the home page), `about` (longer text on the join page), member count, join form and WhatsApp group links, time zone, rules, `digitalLibrary` (the Dijital Kitaplık tab: downloadable reading-log template, starter guide and share images) |
| `data/meetings.json` | Fixed meetings (date and time) **and** date polls |
| `data/themes.json` | The **Temalar** page: themes, their books, roadmap questions. `status` is `current`, `next` or `later`. A `later` theme without books shows only its name ("Kitaplar duyurulacak"); once it lists `books` it gets a full window labelled "Planlanan tema". An optional `question` shows the theme's main question under its title. A book with a `stage` turns the theme into a roadmap. An optional `companion` adds a "Tamamlayıcı okuma" box under the roadmap (`title`, `author`, `stage`, `stageQuestion`, optional `question`, `cover`; `art: "hill"` adds the Sisyphus drawing, `art: "voices"` the speech-bubbles-over-a-book one). A book that is not in `books.json` takes its `cover` from here |
| `data/books.json` | Books, künye (publication details), and book-card images |
| `data/updates.json` | News posts. Always shown newest first; `pinned: true` only adds the red "Önemli" highlight |
| `data/cards.json` | **Okuma falı**: the monthly question card in the corner of the home page |

## Publish it (about 10 minutes)

1. On github.com click **New repository**, name it (for example `kitap-kulubu`) and make it **Public** (free GitHub Pages needs a public repo).
2. Click **uploading an existing file** and drag in everything from this folder (including the `assets` and `data` folders and `.nojekyll`). Click **Commit changes**.
3. **Settings → Pages → Build and deployment**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, **Save**.
4. After a minute or two the site is live at `https://YOUR-USERNAME.github.io/kitap-kulubu/`.

## First edits

- `data/club.json`:
  - `joinFormLink`: your Google Form for join requests (the **Katılım isteği gönderin** button). In the form, ask for the name and phone number as they appear in WhatsApp, so you can match each group request to a form response.
  - `whatsappGroupLink`: the WhatsApp invite link people use to join (`https://chat.whatsapp.com/...`). It now points to the club's WhatsApp **community**; the club group sits inside it. Turn on approval for new members in WhatsApp, so nobody enters without your approval. To keep the link off the site entirely, set it to `""` and paste it into the form's confirmation message instead; the Start page then says the link is sent after the form.
  - `joinNote` is the short rule under the home page button. `joinLabel` is the button text.
  - `memberCount` (the "16 okur" fact in the home page hero), `repo` (`your-username/your-repo`), and optionally `contactEmail` and `suggestBookLink` (a Google Form works well).
- `data/meetings.json` and `data/updates.json`: replace the sample entries.
- In the HTML files, the `<title>` and `og:` lines near the top control the WhatsApp link preview. The preview picture is `assets/img/og-kulup-3.jpg` (1200 x 630). WhatsApp remembers old pictures, so give a new picture a new file name. The `og:image` address is written in full (`https://sevilaymuni.github.io/book-club-fkk/...`), so change it if you move to another address or a custom domain.

A dark **Kurulum gerekiyor** banner shows until the placeholder links (`XXXXXXXXXX`), repo name and `example.com` links are replaced.

## The date poll (how your process works on the site)

Your meeting days are chosen by members, so a meeting can be an open poll. In `data/meetings.json`, add an entry with `poll` and **no** `date`:

```json
{
  "title": "Şubat buluşması için tarih anketi",
  "poll": {
    "link": "https://forms.gle/your-poll-form",
    "deadline": "2027-01-25",
    "notes": "Uygun olduğunuz tüm günleri formda işaretleyin."
  }
}
```

It shows as a **Tarih anketi** card with the deadline and an **Anketi doldurun** button that opens your Google Form. The card disappears by itself after `deadline`. The candidate days live only in the form, so there is one list to maintain (you can still add `"options": [{ "date": "2027-02-06", "time": "20:00" }]` to show them on the site too). When the winning date is known, replace the entry with a normal meeting that has `date`, `time` and `where`; it then gets "Takvime ekle" buttons. A static site cannot collect votes, so the vote itself stays in Google Forms.

**Meeting link:** the Google Meet link is deliberately not on the site. Meeting cards and the calendar files say it is shared in the WhatsApp group before the meeting. (Any `link` field on a meeting is ignored.)

## Adding a book and its book card

Add an entry at the **top** of `data/books.json` (newest first). `status` is `current`, `next` or `past`.

1. **Cover:** put a cover image in `assets/img/covers/` (about 480 px wide, WebP or JPG) and set `"cover": "assets/img/covers/name.webp"`. If there is no cover file, an optional `isbn` is tried on Open Library, and if that fails the generated cover is used. Book covers are other people's artwork; a small cover next to the book's own page is common practice, but it is your decision.
2. Put the card images in `assets/img/`. One page per image works best on phones (WebP or JPG, about 1100 px wide).
3. List them under `materials`, each with `title`, `image` and `alt` (a short description for screen readers).
4. Fill `kunye` as `["Label", "Value"]` pairs. It becomes the table on the Books page.

5. **Several meetings for one book (optional):** list them under `sessions`, each with `date` (`YYYY-MM-DD`), `time` (`HH:MM`) and an optional `label`, plus an optional `sessionsNote` (why it took several meetings). They show as "Buluşmalar" on the book's card. Past meetings are listed there too.
6. **Member rating (optional):** `"rating": { "score": 8.5, "max": 10 }` shows a "★ 8,5 / 10, Üyelerin puan ortalaması" badge.

7. **Discussion questions (optional):** `"questions": ["Soru 1", "Soru 2"]` appears under the heading "Herkes için · spoiler yok". Write them in your own words and keep them free of plot details, since the cards promise no spoilers. Questions that reveal the plot go in `"questionsAfter": [...]`, which appears as a second, collapsed group titled "Sadece kitabı bitirenler için · spoiler içerir" with a warning inside. Numbering continues from the first list.
8. **Reading plan (optional):** each item has a `label` and, optionally, `pages` (e.g. `"35–98"`), `by` (suggested finish date, `"2026-12-08"`), `note` (one short line) and `optional: true` (shown with an "isteğe bağlı" badge and not counted in the progress). `"readingPlanNote"` on the book is a one-sentence explanation shown above the list. Example: `"readingPlan": [{ "label": "1. bölüm", "pages": "35–98", "by": "2026-12-08", "note": "Öykünün ilk yarısı." }]`. The journal shows progress as "N/M bölüm okundu". Without a plan the journal has a single "Kitabı bitirdim" box.

If no book is `current`, the home page shows your most recent `past` book as "Son okuduğumuz kitap".

**Reading journal.** Every book that is `current` or `next` has an "Okuma günlüğüm" section: reading plan checklist, three note boxes (points to discuss, comments, questions) and, last, a score out of 10. Everything is stored only in the member's own browser (`localStorage`), so it is never sent to the site or to you. It is lost if the member clears browser data, uses another device or, in Safari, does not visit the site for a long time. For that reason the journal offers **Günlük kartımı oluştur**, which draws the entries as a wide picture in the same calm look as the introductory book cards (no festive decoration, so it suits any book; saved as a `.png`, or shared through the phone's share sheet), and **Notlarımı kopyala** (plain text). A collapsed section, "Notlarımı başka bir telefona ya da tarayıcıya taşımak istiyorum", holds a transfer file (`.json`) download and upload for moving notes to a new device; the file is never mentioned by its technical name in the interface.

## Okuma falı (monthly card)

The home page shows a face-down card in the corner. A tap opens it, a second tap turns it over. It shows the entry whose `month` matches the current month in the club's time zone; with no matching entry, nothing is shown.

All twelve 2027 cards are in `data/cards.json`, with their pictures in `assets/img/cards/`, so the card changes by itself on the 1st of each month. To change a card, edit its entry: `month` (`2027-02`), `num` (`II`), `name`, `question`, `hint` (the smaller line under the question; optional), `art` (the picture's path) and `alt`.

The repo and the site are public, so anyone who opens the data file can read later months early. For 2028, add new entries with 2028 months; without them the corner card is not shown.

## Posting an update

1. Open `https://YOUR-USERNAME.github.io/kitap-kulubu/admin.html` (not in the menu), write the post, press **Kopyala**.
2. Click **updates.json dosyasını GitHub'da açın**, put the cursor right after the first `[`, press Enter, paste, **Commit changes**.
3. A minute or two later it appears on Duyurular. Use **WhatsApp'ta paylaş** on the post and send that link to the group.

## Look and feel

- **Bookshelf:** every book in `data/books.json` appears on the home page shelf by itself. The leaning book uses `suggestBookLink` in `club.json`; leave it empty to hide it.
- **Bust and glitter:** `assets/img/bust-2.svg`, `assets/img/sim-1.svg` and `sim-2.svg` (home page), `sim-title-1.svg` and `sim-title-2.svg` (beside page titles). The silver stars at the page edges and in the footer are `silver-1.svg` and `silver-2.svg`. To remove all glitter, add `.glitter, main::before, main::after, .silver-night { display: none !important; }` to the end of `assets/style.css`.
- **Buttons:** square retro edges; colours are `--face`, `--lit` and `--shade` in the Buttons part of `assets/style.css`.
- **Background transparency:** at the top of `assets/style.css`, `--sand-alpha` (page tint) and `--pink-alpha` (top band) are the alpha values. `0` is white, `1` is the full `#F7DBA7` / `#F7ACCF`. They are currently `0.32` and `0.34`.
- **Palette:** text `#2F323A`, sand `#F7DBA7`, pink `#F7ACCF`, plum `#77567A`, red `#FF0035`. Red is only used for accents, because red text on this background is too faint to read comfortably.
- **Fonts:** Baloo 2 and Nunito are included in `assets/fonts/` (SIL Open Font License, licenses alongside), so nothing is loaded from outside.

**Phones and tablets.** Screens narrower than 900 px also load `assets/mobile.css` and `assets/mobile.js` (compact layout, page shortcuts, back-to-top button, sections that open and close). The laptop layout and printing do not use them. After changing either file, bump its `?v=` number in the `.html` files too.

## Things to know

- **No accounts or private areas.** Anyone with the link can read the site, so keep phone numbers and addresses out of posts. The WhatsApp group link is public if you leave it in `club.json`; the approval setting is what protects the group.
- **JSON is strict:** commas between items and straight double quotes. If something breaks, the page names the file to fix, and [jsonlint.com](https://jsonlint.com) finds the line.
- **Previewing on your computer:** run `python3 -m http.server 8000` in this folder and open `http://localhost:8000`. Double-clicking the HTML files will not work.

**Announcements.** Keep old announcements in `data/updates.json`; the Duyurular page lists all of them (newest first; a pinned one is just highlighted). When something is outdated (a closed poll, say), edit its text and set `"pinned": false` rather than deleting it.

**After changing `assets/app.js` or `assets/style.css`:** browsers keep these two files for up to ten minutes and an ordinary refresh does not re-check them. Change the `?v=` number in the `<link>`/`<script>` tags of every `.html` file (for example `?v=20261215a`) in the same commit, so everyone gets the new version at once. Changes to files in `data/` need nothing, since they are always fetched fresh.

**Books page intro.** The paragraph under the "Kitaplar" heading is `booksIntro` in `data/club.json`. Edit the text there; no code change is needed.

**Dijital Kitaplık (its own tab, `kitaplik.html`).** The `.xlsx` template is `assets/files/FKK_Dijital_Kitaplik_2027.xlsx`. The page — intro, download button, a preview of the file (three images), the three starter steps and the tab guide — is built from `digitalLibrary` in `data/club.json`, so edit the wording there. The three preview images (1080×1350 PNG, `preview` in `digitalLibrary`, each with `title`, `caption`, `alt`) live in `assets/img/dijital-kitaplik/` and show inside the library window; to replace one, overwrite the file or point `image` at a new one. To publish a new version of the template, replace the file (or give it a new name and update `file`). Delete `digitalLibrary` to empty the tab.
