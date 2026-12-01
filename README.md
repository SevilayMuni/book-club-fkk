# Kız Kıza Kitap Kulübü: club website

A free, no-login, Turkish-language website for the club: what we are reading, the date poll, book cards, and an updates feed that replaces long WhatsApp messages. It runs on GitHub Pages, has no build step and no tracking.

Everything you edit lives in four files in `data/`. The pages themselves do not change.

| File | What it controls |
|---|---|
| `data/club.json` | Name, slogan, "about" text, member count, join form and WhatsApp group links, time zone, how-it-works steps, FAQ, rules |
| `data/meetings.json` | Fixed meetings (date and time) **and** date polls |
| `data/books.json` | Books, künye (publication details), and book-card images |
| `data/updates.json` | News posts. Newest first, pinned ones on top |

## Publish it (about 10 minutes)

1. On github.com click **New repository**, name it (for example `kitap-kulubu`) and make it **Public** (free GitHub Pages needs a public repo).
2. Click **uploading an existing file** and drag in everything from this folder (including the `assets` and `data` folders and `.nojekyll`). Click **Commit changes**.
3. **Settings → Pages → Build and deployment**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, **Save**.
4. After a minute or two the site is live at `https://YOUR-USERNAME.github.io/kitap-kulubu/`.

## First edits

- `data/club.json`:
  - `joinFormLink`: your Google Form for join requests (the red **Katılım isteği gönderin** button). In the form, ask for the name and phone number as they appear in WhatsApp, so you can match each group request to a form response.
  - `whatsappGroupLink`: the group invite link (`https://chat.whatsapp.com/...`). In WhatsApp, turn on **Group settings → Approve new participants**, so nobody enters without your approval. To keep the link off the site entirely, set it to `""` and paste it into the form's confirmation message instead; the Start page then says the link is sent after the form.
  - `joinNote` is the short rule under the home page button. `joinLabel` is the button text.
  - `memberCount` (the "11 okur" badge), `repo` (`your-username/your-repo`), and optionally `contactEmail` and `suggestBookLink` (a Google Form works well).
- `data/meetings.json` and `data/updates.json`: replace the sample entries.
- In the HTML files, the `<title>` and `og:` lines near the top control the WhatsApp link preview. The preview picture is `assets/img/og-kulup.jpg` (1200 x 630). The `og:image` address is written in full (`https://sevilaymuni.github.io/book-club-fkk/...`), so change it if you move to another address or a custom domain.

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

If no book is `current`, the home page shows your most recent `past` book as "Son okuduğumuz kitap".

## Book suggestions (members see each other's suggestions)

Members propose books in a Google Form. A published tab of the form's Google Sheet is shown on the Books page, so everyone sees what has been suggested. If someone wants a book that is already on the list, they suggest it again with the same title and the count goes up. When the list has settled, make a short vote form from the top titles and post its link as an update, like the date poll.

**1. Create the form** (forms.google.com). Title: *Kitap önerisi · Kız Kıza Kitap Kulübü*. In Settings, do not require sign-in, do not collect email addresses, and do not limit to one response.

Description (shown at the top):
> Önerdiğiniz kitabın adı, yazarı ve nedeni kulüp sitesinde herkese açık görünür; adınız görünmez. Başka birinin önerdiği kitabı siz de istiyorsanız aynı adla yeniden önerin, öneri sayısı artar.

| # | Question | Type | Required |
|---|---|---|---|
| 1 | Önermek istediğiniz kitabın adı | Short answer | Yes |
| 2 | Yazarı | Short answer | Yes |
| 3 | Neden bu kitabı öneriyorsunuz? (Bu kısım sitede herkese açık görünür.) | Paragraph | No |
| 4 | Adınız (isteğe bağlı; sitede görünmez) | Short answer | No |

Confirmation message: *Teşekkürler! Önerinizi birkaç dakika içinde sitede, Kitaplar sayfasında görebilirsiniz.*

**2. Link it to a Sheet:** Responses tab, **Link to Sheets**. Columns are: A time, B book, C author, D reason, E name. Add a header **Gizle** in column F. Typing any value in F hides that row from the site (for example an off-topic or inappropriate entry).

**3. Make the public tab:** add a new tab called `Site`. In `A1` paste the formula below. Use your responses tab's real name (for example `Form Yanıtları 1` or `Form Responses 1`). If your spreadsheet language is Turkish, separate the arguments with `;` instead of `,`.

```
=QUERY('Form Responses 1'!B:F, "select B, C, D where B is not null and F is null order by B", 1)
```

In `D1` type `Öneri sayısı`, and in `D2` paste:

```
=ARRAYFORMULA(IF(A2:A="", "", COUNTIF(A2:A, A2:A)))
```

Because the list is sorted by title, repeated suggestions of one book sit together and show the same count. If the same book is spelled two ways, correct the cell on the responses tab.

**4. Publish only that tab:** **File → Share → Publish to web**, choose the **`Site`** tab (not "Entire document"), then open the **Embed** tab and copy the address inside `src="..."` of the code it gives you. Put it in `data/club.json` as `suggestionsEmbed`. Do not publish the responses tab: it holds the names.

**5. The form link:** in the form click **Send → link** and put it in `suggestBookLink`. The Books page then shows the list under "Kitap önerileri" with a "Siz de önerin" button.

Notes: everything in columns B to D is public, and entries appear on the site a few minutes after they are submitted, before you see them. To approve first instead, change `F is null` to `F is not null` and type a value in F to publish a row. To stop sharing, un-publish the tab under **Publish to web**.

## Posting an update

1. Open `https://YOUR-USERNAME.github.io/kitap-kulubu/admin.html` (not in the menu), write the post, press **Kopyala**.
2. Click **updates.json dosyasını GitHub'da açın**, put the cursor right after the first `[`, press Enter, paste, **Commit changes**.
3. A minute or two later it appears on Duyurular. Use **WhatsApp'ta paylaş** on the post and send that link to the group.

## Look and feel

- **Background transparency:** at the top of `assets/style.css`, `--sand-alpha` (page tint) and `--pink-alpha` (top band) are the alpha values. `0` is white, `1` is the full `#F7DBA7` / `#F7ACCF`. They are currently `0.32` and `0.34`.
- **Palette:** text `#2F323A`, sand `#F7DBA7`, pink `#F7ACCF`, plum `#77567A`, red `#FF0035`. Red is only used for accents and the main button, because red text on this background is too faint to read comfortably.
- **Fonts:** Baloo 2 and Nunito are included in `assets/fonts/` (SIL Open Font License, licenses alongside), so nothing is loaded from outside.

## Things to know

- **No accounts or private areas.** Anyone with the link can read the site, so keep phone numbers and addresses out of posts. The WhatsApp group link is public if you leave it in `club.json`; the approval setting is what protects the group.
- **JSON is strict:** commas between items and straight double quotes. If something breaks, the page names the file to fix, and [jsonlint.com](https://jsonlint.com) finds the line.
- **Previewing on your computer:** run `python3 -m http.server 8000` in this folder and open `http://localhost:8000`. Double-clicking the HTML files will not work.
