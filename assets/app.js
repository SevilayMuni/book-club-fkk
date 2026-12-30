/* Book club site: loads data/*.json and renders each page.
   No build step, no dependencies, no tracking. */
(() => {
  'use strict';

  const LOCALE = 'tr-TR';

  /* ---------- tiny helpers ---------- */
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function safeUrl(u) {
    if (!u) return '';
    try {
      const x = new URL(u, location.href);
      return ['http:', 'https:', 'mailto:'].includes(x.protocol) ? x.href : '';
    } catch {
      return '';
    }
  }

  const slugify = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/ı/g, 'i')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'post';

  const bookId = (b) => 'kitap-' + slugify(b.title);

  /* Plain text -> safe HTML: blank line = new paragraph, URLs become links. */
  function bodyHTML(text) {
    return String(text ?? '')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const linked = esc(p).replace(
          /(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g,
          (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`
        );
        return `<p>${linked.replace(/\n/g, '<br>')}</p>`;
      })
      .join('');
  }

  function pageUrl(page, hash) {
    const u = new URL(page, location.href);
    u.search = '';
    u.hash = hash ? '#' + hash : '';
    return u.href;
  }

  async function loadJSON(path) {
    let res;
    try {
      res = await fetch(path, { cache: 'no-cache' });
    } catch (e) {
      throw new Error(`${path} yüklenemedi. Sayfayı dosyaya çift tıklayarak açtıysanız yerel bir sunucu çalıştırın (README'ye bakın).`);
    }
    if (!res.ok) throw new Error(`${path} yüklenemedi (HTTP ${res.status}).`);
    try {
      return await res.json();
    } catch (e) {
      throw new Error(`${path} dosyasında bir yazım hatası var (${e.message}). Eksik virgül, tırnak ya da parantez olabilir. jsonlint.com hatayı bulmanıza yardım eder.`);
    }
  }

  /* ---------- dates and time zones ---------- */
  function validTz(tz) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return tz;
    } catch {
      return 'UTC';
    }
  }

  function tzOffsetMs(utcMs, tz) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(new Date(utcMs)).map((p) => [p.type, p.value])
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return asUtc - (utcMs - (utcMs % 1000));
  }

  /* "2026-12-12" + "19:00" in a named time zone -> absolute UTC ms */
  function zonedToUtc(dateStr, timeStr, tz) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    const [h, mi] = String(timeStr || '00:00').split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h || 0, mi || 0);
    let utc = guess - tzOffsetMs(guess, tz);
    const off2 = tzOffsetMs(utc, tz);
    utc = guess - off2;
    return utc;
  }

  function todayInTz(tz) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).map((x) => [x.type, x.value])
    );
    return `${p.year}-${p.month}-${p.day}`;
  }

  /* Date-only strings are shown as written, never shifted by the reader's zone. */
  function fmtDate(dateStr, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
    const d = new Date(String(dateStr) + 'T12:00:00Z');
    if (isNaN(d)) return esc(dateStr);
    return new Intl.DateTimeFormat(LOCALE, { ...opts, timeZone: 'UTC' }).format(d);
  }

  function meetingTimes(m, tz) {
    const start = zonedToUtc(m.date, m.time, tz);
    const end = start + (Number(m.durationMins) || 90) * 60000;
    return { start, end };
  }

  function fmtMeeting(m, tz) {
    const { start } = meetingTimes(m, tz);
    const text = new Intl.DateTimeFormat(LOCALE, {
      timeZone: tz, weekday: 'long', day: 'numeric', month: 'long',
      hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(start));
    return tz === 'Europe/Istanbul' ? text.replace('GMT+3', 'TSİ') : text;
  }

  function relativeLabel(m, tz) {
    const { start, end } = meetingTimes(m, tz);
    const now = Date.now();
    if (now >= start && now < end) return 'Şu an devam ediyor';
    const days = Math.round((Date.parse(m.date + 'T00:00:00Z') - Date.parse(todayInTz(tz) + 'T00:00:00Z')) / 86400000);
    if (days <= 0) return 'Bugün';
    if (days === 1) return 'Yarın';
    return `${days} gün sonra`;
  }

  /* A book's meeting dates (e.g. a long book read over several sessions), with the year. */
  function fmtSession(s) {
    if (!s.time) return fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const { start } = meetingTimes(s, State.tz);
    const text = new Intl.DateTimeFormat(LOCALE, {
      timeZone: State.tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(start));
    return State.tz === 'Europe/Istanbul' ? text.replace('GMT+3', 'TSİ') : text;
  }

  function ratingHTML(r) {
    const score = Number(r && r.score);
    const max = Number(r && r.max) || 10;
    if (!isFinite(score) || score <= 0 || score > max) return '';
    const fmt = (n) => n.toLocaleString(LOCALE, { maximumFractionDigits: 1 });
    return `<p class="rating"><span class="badge badge-accent">★ ${fmt(score)} / ${fmt(max)}</span> <span class="muted">Üyelerin puan ortalaması</span></p>`;
  }

  /* ---------- calendar files ---------- */
  const icsEscape = (s) =>
    String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const foldLine = (line) => {
    const out = [];
    let l = line;
    while (l.length > 70) { out.push(l.slice(0, 70)); l = ' ' + l.slice(70); }
    out.push(l);
    return out.join('\r\n');
  };

  const MEET_NOTE = 'Google Meet bağlantısı toplantıdan önce WhatsApp grubunda paylaşılır.';

  function meetingDescription(m, extra) {
    return [m.notes, MEET_NOTE, extra].filter(Boolean).join('\n\n');
  }

  function buildICS(list, club, tz) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${club.name}//Book club//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    for (const m of list) {
      const { start, end } = meetingTimes(m, tz);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${slugify(m.title)}-${m.date}@${location.host || 'bookclub'}`,
        `DTSTAMP:${icsDate(Date.now())}`,
        `DTSTART:${icsDate(start)}`,
        `DTEND:${icsDate(end)}`,
        `SUMMARY:${icsEscape(m.title)}`,
        `LOCATION:${icsEscape(m.where)}`,
        `DESCRIPTION:${icsEscape(meetingDescription(m, pageUrl('index.html')))}`,
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  function googleCalUrl(m, tz) {
    const { start, end } = meetingTimes(m, tz);
    const q = new URLSearchParams({
      action: 'TEMPLATE',
      text: m.title,
      dates: `${icsDate(start)}/${icsDate(end)}`,
      details: meetingDescription(m, pageUrl('index.html')),
      location: m.where || '',
    });
    return 'https://calendar.google.com/calendar/render?' + q.toString();
  }

  function downloadFile(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- shared UI pieces ---------- */
  const PAGES = [
    { id: 'home', href: 'index.html', label: 'Ana sayfa' },
    { id: 'books', href: 'books.html', label: 'Kitaplar' },
    { id: 'themes', href: 'temalar.html', label: 'Temalar' },
    { id: 'library', href: 'kitaplik.html', label: 'Dijital Kitaplık' },
    { id: 'updates', href: 'updates.html', label: 'Duyurular' },
    { id: 'start', href: 'start.html', label: 'Nasıl katılırım?' },
  ];

  /* Decorative flower and sparkles for the hero (purely visual) */
  const SPARK = (fill) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0C22 12 28 18 40 20 28 22 22 28 20 40 18 28 12 22 0 20 12 18 18 12 20 0Z" fill="${fill}" stroke="#2F323A" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const FLOWER = `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#F7ACCF" stroke="#77567A" stroke-width="2.5">${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => `<ellipse cx="50" cy="22" rx="13" ry="21" transform="rotate(${a} 50 50)"/>`).join('')}</g><circle cx="50" cy="50" r="13" fill="#F7DBA7" stroke="#77567A" stroke-width="2.5" stroke-dasharray="3 3"/></svg>`;
  const HERO_DECO = `<div class="deco deco-flower">${FLOWER}</div><div class="deco deco-star-a">${SPARK('#77567A')}</div><div class="deco deco-star-b">${SPARK('#FF0035')}</div><div class="deco deco-star-c">${SPARK('#F7DBA7')}</div>`;

  /* Glitter layer (purely visual); where it shows is decided in style.css */
  /* Retro window title bar (purely visual). No digits in names: the pixel font's 2 and 5 read as 8 and S. */
  const winBar = (name) => `<div class="window-bar" aria-hidden="true"><span>${esc(name)}.txt</span><svg width="58" height="14" viewBox="0 0 58 14"><path d="M2 12H14M24 2H36V12H24zM46 2L57 12M57 2L46 12" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>`;
  const GLITTER = '<span class="glitter" aria-hidden="true"></span>';
  /* Page title with glitter in the empty space beside it */
  const pageTop = (title) => `<div class="page-top"><h1>${esc(title)}</h1>${GLITTER}</div>`;

  function hue(str) {
    let h = 0;
    for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  /* Order: local image (book.cover) → Open Library by ISBN → generated cover. A failed image falls through. */
  function coverHTML(b, size = '') {
    const isbn = String(b.isbn || '').replace(/[^0-9Xx]/g, '');
    const remote = isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false` : '';
    const local = safeUrl(b.cover);
    const src = local || remote;
    const fallback = local && remote ? remote : '';
    const img = src
      ? `<img src="${esc(src)}" data-fb="${esc(fallback)}" alt="" decoding="async" onerror="var f=this.dataset.fb;if(f){this.dataset.fb='';this.src=f}else{this.parentNode.classList.remove('has-img');this.remove()}">`
      : '';
    return `<div class="cover v${hue(b.title) % 3} ${size}${src ? ' has-img' : ''}" aria-hidden="true">${img}<span class="cover-title">${esc(b.title)}</span><span class="cover-author">${esc(b.author)}</span></div>`;
  }

  /* Where an outside link leads, said next to it so the new tab is no surprise. */
  function extWhere(url) {
    const u = String(url || '');
    if (/^https:\/\/(forms\.gle|docs\.google\.com\/forms)\//.test(u)) return 'Google Form';
    if (/^https:\/\/(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\//.test(u)) return 'WhatsApp';
    if (/^https:\/\/docs\.google\.com\/spreadsheets\//.test(u)) return 'Google E-Tablolar';
    return '';
  }
  /* Visible "↗" plus spoken text; `where` is e.g. "Google Form". */
  const extMark = (url) => {
    const w = extWhere(url);
    return `<span class="ext" aria-hidden="true">↗</span><span class="sr-only"> (${w ? w + ', ' : ''}yeni sekmede açılır)</span>`;
  };
  const extNote = (url) => {
    const w = extWhere(url);
    return w ? `<p class="ext-note">${esc(w)} yeni sekmede açılır.</p>` : '';
  };

  function joinButton(club, cls = 'btn btn-cta btn-lg') {
    const url = safeUrl(club.joinFormLink);
    return url ? `<a class="${cls}" data-join-form href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(club.joinLabel || 'Katılım isteği gönderin')}${extMark(url)}</a>` : '';
  }

  function meetingShareUrl(m) {
    return 'https://wa.me/?text=' + encodeURIComponent(`${m.title}\n${fmtMeeting(m, State.tz)}\n${pageUrl('./')}`);
  }

  function calendarButtons(i) {
    return `<div class="btn-row">
      <button class="btn btn-small" type="button" data-ics="${i}">Takvime ekle (.ics)</button>
      <a class="btn btn-small" href="${esc(googleCalUrl(State.upcoming[i], State.tz))}" target="_blank" rel="noopener noreferrer">Google Takvim</a>
      <a class="btn btn-small" href="${esc(meetingShareUrl(State.upcoming[i]))}" target="_blank" rel="noopener noreferrer">WhatsApp'ta paylaş</a>
    </div>`;
  }

  function meetingCard(m, i, { heading = 'Sıradaki buluşma' } = {}) {
    return `<article class="card meeting">
      <p class="label">${esc(heading)} <span class="badge">${esc(relativeLabel(m, State.tz))}</span></p>
      <h3>${esc(m.title)}</h3>
      <p class="when">${esc(fmtMeeting(m, State.tz))}</p>
      ${m.where ? `<p class="where">${esc(m.where)}</p>` : ''}
      ${m.notes ? `<p class="muted">${esc(m.notes)}</p>` : ''}
      <p class="meet-note">${esc(MEET_NOTE)}</p>
      ${calendarButtons(i)}
    </article>`;
  }

  /* A meeting without a fixed date but with a "poll": members pick days, the most-chosen day wins. */
  function pollCard(m) {
    const p = m.poll;
    const link = safeUrl(p.link);
    const opts = (p.options || []).filter((o) => o && o.date);
    return `<article class="card poll">
      <p class="label">Tarih anketi <span class="badge">Açık</span></p>
      <h3>${esc(m.title)}</h3>
      ${p.notes ? `<p class="muted">${esc(p.notes)}</p>` : ''}
      ${opts.length ? `<ul class="options" aria-label="Önerilen tarihler">${opts.map((o) => `<li>${esc(fmtMeeting(o, State.tz))}</li>`).join('')}</ul>` : ''}
      ${p.deadline ? `<p class="when">Son gün: ${fmtDate(p.deadline)}</p>` : ''}
      ${link ? `<div class="btn-row"><a class="btn btn-primary btn-small" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Anketi doldurun</a></div>` : ''}
    </article>`;
  }

  function meetingColumn() {
    const parts = State.polls.map(pollCard);
    if (State.upcoming[0]) parts.push(meetingCard(State.upcoming[0], 0));
    if (!parts.length) {   /* nothing planned: one slim row instead of a half-empty card */
      return `<article class="card slim"><p class="label">Sıradaki buluşma</p><p><strong>Henüz planlanmadı.</strong> Yeni tarihler ve anketler Duyurular sayfasında paylaşılır.</p><a class="btn btn-small" href="updates.html">Duyurulara bakın →</a></article>`;
    }
    return `<div class="stack">${parts.join('')}</div>`;
  }

  function sortUpdates(list) {
    return list
      .filter((u) => u && u.title && u.date)
      .map((u) => ({ ...u, id: u.id || slugify(u.title + '-' + u.date) }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));   /* newest first; "pinned" only highlights */
  }

  function updateCard(u, full) {
    const url = pageUrl('updates.html', u.id);
    const wa = 'https://wa.me/?text=' + encodeURIComponent(`${u.title}\n${url}`);
    const first = String(u.body || '').split(/\n{2,}/)[0] || '';
    const excerpt = first.length > 170 ? first.slice(0, 170).replace(/\s+\S*$/, '') + '…' : first;
    return `<article class="card update${full ? ' win' : ''}${u.pinned ? ' pinned' : ''}" id="${esc(u.id)}" data-tag="${esc(u.tag || '')}">${full ? winBar(slugify(u.tag || 'duyuru').replace(/[0-9]/g, '')) : ''}
      <p class="label">${u.pinned ? '<span class="badge badge-accent">Önemli</span> ' : ''}${u.tag ? `<span class="tag">${esc(u.tag)}</span> ` : ''}<time datetime="${esc(u.date)}">${fmtDate(u.date)}</time></p>
      ${full ? '<div class="u-main">' : ''}<h3>${full ? esc(u.title) : `<a href="updates.html#${esc(u.id)}">${esc(u.title)}</a>`}</h3>
      ${full ? `<div class="prose">${bodyHTML(u.body)}</div></div>
        <div class="btn-row share">
          <a class="btn btn-small" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">WhatsApp'ta paylaş</a>
          <button class="btn btn-small" type="button" data-copy="${esc(url)}">Bağlantıyı kopyala</button>
        </div>`
        : `<p class="muted">${esc(excerpt)}</p>`}
    </article>`;
  }

  /* ---------- state + chrome ---------- */
  const State = { club: null, tz: 'UTC', upcoming: [], polls: [], all: [] };

  function placeholdersLeft(club, meetings) {
    const c = JSON.stringify(club);
    const m = JSON.stringify(meetings);
    return c.includes('XXXXXXXXXX') || c.includes('your-github-username') || m.includes('XXXXXXXXXX') || m.includes('example.com');
  }

  function renderChrome(club, page, setup) {
    const nav = PAGES.map(
      (p) => `<li><a href="${p.href}"${p.id === page ? ' aria-current="page"' : ''}>${p.label}</a></li>`
    ).join('');
    if (setup) {
      /* outside the sticky header, so it scrolls away instead of covering the screen */
      const banner = document.createElement('div');
      banner.className = 'setup';
      banner.setAttribute('role', 'note');
      banner.innerHTML = `<div class="wrap"><strong>Kurulum gerekiyor.</strong> GitHub'da <code>data/</code> klasöründeki dosyalarda örnek bilgileri (katılım formu ve WhatsApp grubu bağlantıları, depo adı, anket bağlantısı, tarihler, örnek duyurular) kendi bilgilerinizle değiştirin. Bu uyarı, yer tutucuları değiştirdiğinizde kendiliğinden kaybolur.</div>`;
      $('#site-header').before(banner);
    }
    $('#site-header').innerHTML = `
      <div class="wrap bar">
        <a class="brand" href="index.html">${club.shortName ? `<span class="brand-mark" aria-hidden="true">${esc(club.shortName)}</span>` : ''}<span>${esc(club.name)}</span></a>
        <button type="button" class="menu-btn" aria-expanded="false" aria-controls="ana-menu">Menü</button>
        <nav id="ana-menu" aria-label="Ana menü"><ul>${nav}</ul></nav>
      </div>`;
    const menuBtn = $('#site-header .menu-btn');
    menuBtn.addEventListener('click', () => menuBtn.setAttribute('aria-expanded', String($('#site-header .bar').classList.toggle('open'))));
    const mail = club.contactEmail ? safeUrl('mailto:' + club.contactEmail) : '';
    $('#site-footer').innerHTML = `<span class="silver-night" aria-hidden="true"></span>${club.tagline ? `<p class="wrap foot-motto">${esc(club.tagline)}</p>` : ''}<div class="wrap foot">
      <p><strong>${esc(club.name)}</strong> · ${new Date().getFullYear()}</p>
      <p class="foot-links">${joinButton(club, 'link')}${mail ? ` <a href="${esc(mail)}">E-posta ile ulaşın</a>` : ''}</p>
    </div>`;
  }

  function showError(err) {
    $('#app').innerHTML = `<div class="wrap"><div class="card error" role="alert"><h2>Bir şeyin düzeltilmesi gerekiyor</h2><p>${esc(err.message)}</p></div></div>`;
  }

  function scrollToHash(test) {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (el && test(el)) el.scrollIntoView({ block: 'start' });
    };
    go();
    window.addEventListener('hashchange', go);
  }

  /* ---------- pages ---------- */
  /* "Per-book participation, free" reassurance: short badges + a longer block. */
  /* Plain text with check marks, deliberately not pill-shaped: pills on this site are buttons. */
  function factsHTML(items) {
    const list = items.filter(Boolean);
    return list.length ? `<ul class="facts" aria-label="Kulüp hakkında">${list.map((p) => `<li>${p}</li>`).join('')}</ul>` : '';
  }

  function commitmentHTML(club, id) {
    const c = club.commitment;
    if (!c || !c.title) return '';
    const points = (c.points || []).filter(Boolean);
    return `<div class="commit win" role="region" aria-labelledby="${id}">${winBar('hos-geldiniz')}
        <h2 id="${id}">${esc(c.title)}</h2>
        ${c.text ? `<p>${esc(c.text)}</p>` : ''}
        ${points.length ? `<ul class="commit-points">${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      </div>`;
  }

  /* ---------- bookshelf (home page) ----------
     Every book in data/books.json is a spine; colours repeat in this order: [cover, lettering]. */
  const SPINES = [['#F7ACCF', '#2F323A'], ['#77567A', '#FFFFFF'], ['#CF1F49', '#FFFFFF'], ['#2F323A', '#F7DBA7'], ['#D3BBDB', '#2F323A']];
  const SHELF_STATUS = { current: 'Şu an okuyoruz', next: 'Sıradaki kitap', past: 'Okuduk' };

  function shelfCardHTML(b) {
    return `${winBar(slugify(b.title))}
      <div class="window-body">${coverHTML(b, 'small')}
        <div><p class="label">${SHELF_STATUS[b.status] || ''}</p><h3>${esc(b.title)}</h3><p class="byline">${esc(b.author)}</p></div>
        <p>${esc(b.blurb || '')}</p>
        ${b.finishBy && b.status !== 'past' ? `<p class="when">Bitirme tarihi: ${fmtDate(b.finishBy)}</p>` : ''}
        ${ratingHTML(b.rating)}
        <a class="btn btn-primary" href="books.html#${esc(bookId(b))}">Kitaba göz atın →</a></div>`;
  }

  function shelfHTML(list, picked, suggest) {
    if (!list.length) return '';
    const spines = list.map((b, i) => {
      const [cover, text] = SPINES[i % SPINES.length];
      const len = String(b.title).length;
      const height = Math.min(390, Math.max(300, 150 + len * 9) + (i * 37) % 45);
      return `<button class="spine" type="button" data-spine="${i}" aria-pressed="${b === picked}" style="--cover:${cover};--text:${text};--height:${height}px;--width:${len > 26 ? 108 : 84 + (i * 11) % 22}px"><span class="spine-title">${esc(b.title)}</span><span class="sr-only">, ${esc(b.author)}</span></button>`;
    }).join('');
    return `<section class="wrap" aria-labelledby="shelf"><h2 id="shelf">Kitaplık</h2><p class="muted">Kartını görmek için bir kitap seçin.</p>
      <div class="library">${GLITTER}<div class="shelf"><div class="books">${spines}${suggest ? `<a class="spine-slot" href="${esc(suggest)}" target="_blank" rel="noopener noreferrer"><span>Kitap önerin</span><span class="sr-only"> (${extWhere(suggest) ? extWhere(suggest) + ', ' : ''}yeni sekmede açılır)</span></a>` : ''}</div><div class="board"></div></div>
      <article class="window" id="shelf-card" aria-live="polite">${shelfCardHTML(picked)}</article></div></section>`;
  }

  function pageHome(d) {
    const { club, books } = d;
    const current = books.find((b) => b.status === 'current');
    const lastRead = books.find((b) => b.status === 'past');   /* list newest first */
    const feature = current || lastRead;
    const next = books.find((b) => b.status === 'next');
    const shelf = ['past', 'current', 'next'].flatMap((st) => { const l = books.filter((b) => b.status === st); return st === 'past' ? l.reverse() : l; });
    const picked = next || lastRead || books[0];   /* the current book already has its own card above */
    const updates = sortUpdates(d.updates).slice(0, 3);

    const featureCard = feature
      ? `<article class="card win">${winBar(current ? 'su-an-okuyoruz' : 'son-okudugumuz')}<div class="now-reading">
          ${coverHTML(feature)}
          <div>
            <p class="label">${current ? 'Şu an okuyoruz' : 'Son okuduğumuz kitap'}</p>
            <h3><a class="title-link" href="books.html#${esc(bookId(feature))}">${esc(feature.title)}</a></h3>
            <p class="byline">${esc(feature.author)}</p>
            ${current && feature.finishBy ? `<p class="when">Bitirme tarihi: ${fmtDate(feature.finishBy)}</p>` : ''}
            <p class="muted">${esc(feature.blurb || '')}</p>
            <div class="btn-row"><a class="btn btn-primary" href="books.html#${esc(bookId(feature))}">Kitaba git →</a></div>
            <p class="card-hint">Kitap kartı, okuma günlüğü ve tartışma soruları kitabın sayfasında.</p>
          </div></div>
        </article>`
      : `<article class="card"><p class="label">Şu an okuyoruz</p><h3>Yakında duyurulacak</h3><p class="muted">Sıradaki kitap için Duyurular sayfasına göz atın.</p></article>`;

    const facts = factsHTML([
      ...(club.perks || []).filter(Boolean).map(esc),
      'Çevrimiçi buluşma',
      club.memberCount ? `${esc(club.memberCount)} okur` : '',
    ]);

    const join = joinButton(club);
    $('#app').innerHTML = `
      <section class="hero">${HERO_DECO}${GLITTER}<div class="wrap hero-grid"><div>
        <h1>${esc(club.name)}</h1>
        <p class="lede">${esc(club.homeIntro || club.about || '')}</p>
        ${facts}
        ${join && club.joinQuestion ? `<p class="ask">${esc(club.joinQuestion)}</p>` : ''}
        <div class="btn-row">${join}<a class="btn btn-lg" href="start.html">Nasıl katılırım?</a></div>
        ${join && club.joinNote ? `<p class="join-note">${esc(club.joinNote)} ${extWhere(club.joinFormLink) ? `Katılım formu ${esc(extWhere(club.joinFormLink))} olarak yeni sekmede açılır. ` : ''}<a href="start.html#katilim">Adımları görün →</a></p>` : ''}
        </div><img class="hero-bust" src="assets/img/bust-2.svg" width="600" height="826" alt="Gülümseyen, yuvarlak gözlüklü, inci kolyeli, topuzuna kalem takmış bir büst; önünde kapağında FKK yazan açık bir kitap">
      </div></section>
      <section class="wrap ${State.polls.length || State.upcoming.length ? 'grid-2' : 'stack'}" aria-label="Bu ay">${featureCard}${meetingColumn()}</section>
      ${falCard(d.cards)}
      ${shelfHTML(shelf, picked, safeUrl(club.suggestBookLink))}
      <section class="wrap" aria-labelledby="latest">
        <div class="section-head"><h2 id="latest">Son duyurular</h2><a href="updates.html">Tüm duyurular →</a></div>
        <div class="stack cards-grid">${updates.length ? updates.map((u) => updateCard(u, false)).join('') : '<p class="muted">Henüz duyuru yok.</p>'}</div>
      </section>
      ${(club.highlights || []).length ? `<section class="wrap" aria-labelledby="neler"><h2 id="neler">Kulüpte neler var?</h2>
        <div class="tiles">${club.highlights.map((h) => `<div class="tile"><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div></section>` : ''}
    `;

    const spines = document.querySelectorAll('[data-spine]');
    spines.forEach((el) => el.addEventListener('click', () => {
      spines.forEach((x) => x.setAttribute('aria-pressed', String(x === el)));
      $('#shelf-card').innerHTML = shelfCardHTML(shelf[Number(el.dataset.spine)]);
    }));
  }

  function pageUpdates(d) {
    const list = sortUpdates(d.updates);
    const tags = [...new Set(list.map((u) => u.tag).filter(Boolean))];
    $('#app').innerHTML = `<div class="wrap">
      ${pageTop('Duyurular')}
      <p class="lede">Kulübün bilmesi gereken her şey tek yerde. Her duyurunun kendi bağlantısı var; WhatsApp'a tek bir mesaj yeterli.</p>
      ${tags.length ? `<div class="chips" role="group" aria-label="Konuya göre filtreleyin"><button class="chip" type="button" aria-pressed="true" data-filter="">Tümü</button>${tags.map((t) => `<button class="chip" type="button" aria-pressed="false" data-filter="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <div class="stack" id="feed">${list.length ? list.map((u) => updateCard(u, true)).join('') : '<p class="muted">Henüz duyuru yok.</p>'}</div>
    </div>`;

    const feed = $('#feed');
    const applyFilter = (tag) => {
      feed.querySelectorAll('.update').forEach((el) => { el.hidden = !!tag && el.dataset.tag !== tag; });
      document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === tag)));
    };
    document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => applyFilter(c.dataset.filter)));
    scrollToHash((el) => {
      if (!el.classList.contains('update')) return false;
      applyFilter('');
      return true;
    });
  }

  /* ---------- reading journal: plan, notes and score, kept only in this browser ---------- */
  const JOURNAL_KEY = 'fkk-okuma-gunlugu-v1';
  const JOURNAL_FIELDS = ['points', 'comments', 'questions'];
  const JOURNAL_LABELS = { points: 'Konuşmak istediğim noktalar', comments: 'Yorumlarım', questions: 'Aklımdaki sorular' };
  const JOURNAL_MAX = 20000;
  const BOOK_KEY = /^kitap-[a-z0-9-]{1,120}$/;
  let journalMemory = {};
  let journalOK = true;
  const journalTimers = new Map();

  function journalLoad() {
    try {
      const raw = localStorage.getItem(JOURNAL_KEY);
      const data = raw ? JSON.parse(raw) : {};
      journalOK = true;
      journalMemory = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch { journalOK = false; }
    return journalMemory;
  }

  function journalSave(data) {
    journalMemory = data;
    try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(data)); journalOK = true; } catch { journalOK = false; }
    return journalOK;
  }

  function cleanEntry(e) {
    const out = { done: {}, score: '', points: '', comments: '', questions: '' };
    if (!e || typeof e !== 'object') return out;
    if (e.done && typeof e.done === 'object') {
      Object.keys(e.done).forEach((k) => { if (/^\d{1,3}$/.test(k) && e.done[k] === true) out.done[k] = true; });
    }
    const sc = Number(e.score);
    if (e.score !== '' && e.score != null && isFinite(sc) && sc >= 1 && sc <= 10) out.score = Math.round(sc * 10) / 10;
    JOURNAL_FIELDS.forEach((f) => { if (typeof e[f] === 'string') out[f] = e[f].slice(0, JOURNAL_MAX); });
    return out;
  }

  const entryEmpty = (e) => !Object.keys(e.done).length && e.score === '' && !JOURNAL_FIELDS.some((f) => e[f].trim());
  const fmtScore = (n) => Number(n).toLocaleString(LOCALE, { maximumFractionDigits: 1 });

  /* "Sayfa 35–98 · Önerilen bitiş: 8 Aralık Salı" */
  function planMeta(p) {
    return [
      p.pages ? `Sayfa ${p.pages}` : '',
      p.by ? `Önerilen bitiş: ${fmtDate(p.by, { weekday: 'long', day: 'numeric', month: 'long' })}` : '',
    ].filter(Boolean).join(' · ');
  }

  function journalHTML(b) {
    const plan = (b.readingPlan || []).filter((p) => p && p.label);
    const required = plan.filter((p) => !p.optional).length;
    const hasDates = plan.some((p) => p.by);
    const planHTML = plan.length
      ? `<fieldset class="j-plan"><legend>Okuma planı <span class="badge" data-j-progress></span></legend>
          <p class="muted">${esc(b.readingPlanNote || 'Kitabı rahatça bitirebilmeniz için bölümlere ayırdık.')} Bir bölümü bitirince kutuyu işaretleyin${hasDates ? '; yanındaki tarih, bölümü rahatça bitirmeniz için önerilen gündür' : ''}. İşaretleriniz yalnızca sizin tarayıcınızda kalır.</p>
          <ul class="j-list">${plan.map((p, i) => {
            const meta = planMeta(p);
            return `<li><label class="check"><input type="checkbox" data-j-plan="${i}" data-label="${esc(p.label)}" data-meta="${esc(meta)}"${p.optional ? ' data-j-opt' : ''}>
              <span><span class="j-step">${esc(p.label)}</span>${p.optional ? ' <span class="badge">isteğe bağlı</span>' : ''}
              ${meta ? `<span class="j-meta">${esc(meta)}</span>` : ''}${p.note ? `<span class="j-meta muted">${esc(p.note)}</span>` : ''}</span></label></li>`;
          }).join('')}</ul></fieldset>`
      : '<label class="check"><input type="checkbox" data-j-plan="0" data-label="Kitabı bitirdim" data-meta=""> <span>Kitabı bitirdim</span></label>';
    return `<details class="journal panel" id="${esc(panelId(b, 'gunluk'))}" data-journal="${esc(bookId(b))}" data-title="${esc(b.title)}" data-author="${esc(b.author || '')}" data-plan="${required}">
      ${panelSummary('journal', 'Okuma günlüğüm', 'Okuma planı, notlarınız ve puanınız', 'j-summary')}
      <div class="j-body">
        <p class="muted">Bu not defteri yalnızca bu cihazdaki tarayıcınızda saklanır. Sitede yayınlanmaz, kimse göremez. Notlarınızı kaybetmemek için ara sıra <strong>Günlük kartımı oluştur</strong> ile resim olarak kaydedebilirsiniz.</p>
        ${planHTML}
        <label>Konuşmak istediğim noktalar <textarea rows="3" maxlength="${JOURNAL_MAX}" data-j-field="points" placeholder="Buluşmada açmak istediğiniz konular, ilginç bulduğunuz yerler…"></textarea></label>
        <label>Yorumlarım <textarea rows="3" maxlength="${JOURNAL_MAX}" data-j-field="comments" placeholder="Okurken aklınızdan geçenler, sevdiğiniz ya da sevmediğiniz yerler…"></textarea></label>
        <label>Aklımdaki sorular <textarea rows="3" maxlength="${JOURNAL_MAX}" data-j-field="questions" placeholder="Merak ettiğiniz, anlamadığınız, gruba sormak istediğiniz şeyler…"></textarea></label>
        <label>Puanım (10 üzerinden) <input type="number" class="j-score" min="1" max="10" step="0.5" inputmode="decimal" data-j-field="score"></label>
        <p class="j-status muted" role="status" aria-live="polite"></p>
        <div class="btn-row">
          <button class="btn btn-small btn-primary" type="button" data-j-act="card">Günlük kartımı oluştur</button>
          <button class="btn btn-small" type="button" data-j-act="copy">Notlarımı kopyala</button>
        </div>
        <details class="j-advanced">
          <summary>Notlarımı başka bir telefona ya da tarayıcıya taşımak istiyorum</summary>
          <p class="muted">Notlar yalnızca bu cihazda durduğu için, cihaz değiştirirseniz taşımanız gerekir. Önce eski cihazda <strong>Taşıma dosyası indir</strong>'e basın, sonra yeni cihazda bu sayfadan <strong>Taşıma dosyasını yükle</strong>'yi seçin. Dosyayı açmanız gerekmez.</p>
          <div class="btn-row">
            <button class="btn btn-small" type="button" data-j-act="backup">Taşıma dosyası indir</button>
            <button class="btn btn-small" type="button" data-j-act="restore">Taşıma dosyasını yükle</button>
            <input type="file" accept=".json,application/json" hidden data-j-file>
          </div>
        </details>
      </div></details>`;
  }

  function journalRead(box) {
    const e = { done: {}, score: '', points: '', comments: '', questions: '' };
    box.querySelectorAll('[data-j-plan]').forEach((cb) => { if (cb.checked) e.done[cb.dataset.jPlan] = true; });
    box.querySelectorAll('[data-j-field]').forEach((el) => { e[el.dataset.jField] = el.value; });
    return cleanEntry(e);
  }

  function journalFill(box, entry) {
    box.querySelectorAll('[data-j-plan]').forEach((cb) => { cb.checked = !!entry.done[cb.dataset.jPlan]; });
    box.querySelectorAll('[data-j-field]').forEach((el) => { el.value = String(entry[el.dataset.jField] ?? ''); });
    journalSummary(box, entry);
  }

  function journalSummary(box, entry) {
    const e = entry || journalRead(box);
    const total = Number(box.dataset.plan) || 0;
    const req = [...box.querySelectorAll('[data-j-plan]:not([data-j-opt])')];
    const done = req.filter((c) => c.checked).length;
    const bits = [];
    if (total && done) bits.push(`${done}/${total} bölüm okundu`);
    else if (!total && done) bits.push('bitirdim');
    if (e.score !== '') bits.push(`puanım ${fmtScore(e.score)}`);
    if (JOURNAL_FIELDS.some((f) => e[f].trim())) bits.push('notlar var');
    const sum = box.querySelector('.j-summary');
    if (sum) sum.textContent = bits.length ? bits.join(' · ') : 'Okuma planı, notlarınız ve puanınız';
    const prog = box.querySelector('[data-j-progress]');
    if (prog) prog.textContent = `${done}/${total} bölüm okundu`;
  }

  function journalPersist(box) {
    clearTimeout(journalTimers.get(box));
    journalTimers.delete(box);
    const data = journalLoad();
    const entry = journalRead(box);
    if (entryEmpty(entry)) delete data[box.dataset.journal]; else data[box.dataset.journal] = entry;
    const ok = journalSave(data);
    journalSummary(box, entry);
    const st = box.querySelector('.j-status');
    if (st) {
      st.textContent = ok
        ? `Kaydedildi (${new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' }).format(new Date())})`
        : 'Kaydedilemedi: tarayıcınız not saklamaya izin vermiyor olabilir (gizli sekme gibi). Günlük kartı oluşturup resmi kaydedin ya da notlarınızı kopyalayın.';
    }
  }

  function journalPlanItems(box) {
    return [...box.querySelectorAll('[data-j-plan]')].map((cb) => ({
      label: cb.dataset.label || 'Kitabı bitirdim', meta: cb.dataset.meta || '', optional: cb.hasAttribute('data-j-opt'), done: cb.checked,
    }));
  }

  function journalText(box) {
    const e = journalRead(box);
    const lines = [`Okuma günlüğüm: ${box.dataset.title}${box.dataset.author ? ' · ' + box.dataset.author : ''}`];
    const plan = journalPlanItems(box);
    if (plan.length) {
      lines.push('', 'Okuma planım:');
      plan.forEach((p) => lines.push(`${p.done ? '[x]' : '[ ]'} ${p.label}${p.meta ? ' (' + p.meta + ')' : ''}`));
    }
    JOURNAL_FIELDS.forEach((f) => { if (e[f].trim()) lines.push('', `${JOURNAL_LABELS[f]}:`, e[f].trim()); });
    if (e.score !== '') lines.push('', `Puanım: ${fmtScore(e.score)} / 10`);
    return lines.join('\n');
  }

  /* ---- journal card: a picture in the look of the site (dusk sky, retro window, purple floor with a little silver) ---- */
  const CARD_W = 1500;
  const CARD_M = 64;                 /* margin left and right of the window */
  const CARD_TOP = 150;              /* sky above the window: seal and club name */
  const CARD_PAD = 52;               /* padding inside the window */
  const CARD_BAR = 68;               /* window title bar */
  const CARD_FLOOR = 150;            /* purple floor below the window */
  const CARD_MAX_LINES = 60;
  const CK = { plum: '#77567A', ink: '#2F323A', muted: '#5D5F68', pink: '#F7ACCF', rose: '#F48FB1', peach: '#F9C4AE', sand: '#F7DBA7', paper: '#FFFFFF' };
  const CF = {
    head: (px) => `800 ${px}px "Baloo 2", "Nunito", sans-serif`,
    headM: (px) => `700 ${px}px "Baloo 2", "Nunito", sans-serif`,
    body: (px) => `400 ${px}px Nunito, sans-serif`,
    bodyB: (px) => `700 ${px}px Nunito, sans-serif`,
    pixel: (px) => `400 ${px}px "Pixelify Sans", monospace`,
  };

  function cGrad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }
  const cSunset = (ctx, x, w) => cGrad(ctx, x, 0, x + w, 0, [[0, CK.rose], [0.35, CK.pink], [0.7, CK.peach], [1, CK.sand]]);

  function cStar(ctx, x, y, r, color) {
    const k = r * 0.22;
    ctx.beginPath();
    [[0, -r], [k, -k], [r, 0], [k, k], [0, r], [-k, k], [-r, 0], [-k, -k]].forEach(([a, b], n) => (n ? ctx.lineTo(x + a, y + b) : ctx.moveTo(x + a, y + b)));
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }

  /* small silver star: light and dark sides, so it reads as metal */
  function cSilver(ctx, x, y, r) {
    const k = r * 0.2, pts = [[0, -r], [k, -k], [r, 0], [k, k], [0, r], [-k, k], [-r, 0], [-k, -k]];
    ['#FFFFFF', '#A7AEC2', '#E4E7EF', '#8E95AA', '#D5D9E4', '#9AA1B5', '#FFFFFF', '#BCC2D1'].forEach((color, n) => {
      const a = pts[n], b = pts[(n + 1) % 8];
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + a[0], y + a[1]); ctx.lineTo(x + b[0], y + b[1]); ctx.closePath();
      ctx.fillStyle = color; ctx.fill();
    });
  }

  /* perspective floor: lines fade out towards the horizon */
  function cFloor(ctx, y, h, rgb, alpha) {
    const cx = CARD_W / 2, vp = h * 0.62;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, y, CARD_W, h); ctx.clip();
    ctx.strokeStyle = cGrad(ctx, 0, y, 0, y + h, [[0, `rgba(${rgb},0)`], [1, `rgba(${rgb},${alpha})`]]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let n = -40; n <= 40; n++) { ctx.moveTo(cx + n * 95 * vp / (vp + h), y); ctx.lineTo(cx + n * 95, y + h); }
    for (let n = 1; n < 8; n++) { const ly = y + (vp + h) / (1 + n * 0.27) - vp; if (ly > y) { ctx.moveTo(0, ly); ctx.lineTo(CARD_W, ly); } }
    ctx.stroke();
    ctx.restore();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    String(text).split(/\r?\n/).forEach((para) => {
      if (!para.trim()) { out.push(''); return; }
      let line = '';
      para.trim().split(/\s+/).forEach((word) => {
        let w = word;
        while (ctx.measureText(w).width > maxW) {      /* one very long word */
          let cut = w.length;
          while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > maxW) cut--;
          if (line) { out.push(line); line = ''; }
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width <= maxW) line = test; else { out.push(line); line = w; }
      });
      out.push(line);
    });
    return out;
  }

  function cText(ctx, str, x, y, font, color, align = 'left') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  /* box with a plum outline and a sunset edge on top, like the small cards on the site */
  function cBox(ctx, x, y, w, h, fill) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 12); ctx.clip();
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = cSunset(ctx, x, w); ctx.fillRect(x, y, w, 14);
    ctx.restore();
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.lineWidth = 4; ctx.strokeStyle = CK.plum; ctx.stroke();
  }

  /* Each block measures itself for a given width, then paints. */
  function planBlock(ctx, d, w) {
    const req = d.plan.filter((p) => !p.optional);
    const done = req.filter((p) => p.done).length;
    const title = d.simple ? 'Okuma durumum' : 'Okuma planım';
    const count = !d.simple && req.length ? `${done}/${req.length} okundu` : '';
    const headH = 84, textX = 82, textW = w - textX - 24;
    const rows = d.plan.map((p) => {
      ctx.font = CF.bodyB(31);
      const labelLines = wrapLines(ctx, p.label + (p.optional ? ' (isteğe bağlı)' : ''), textW);
      ctx.font = CF.body(26);
      const metaLines = [];
      (p.meta ? p.meta.split(' · ') : []).forEach((m) => wrapLines(ctx, m, textW).forEach((l) => metaLines.push(l)));
      return { p, labelLines, metaLines, h: 20 + labelLines.length * 42 + metaLines.length * 34 + 16 };
    });
    const h = headH + rows.reduce((s, r) => s + r.h, 0) + 8;
    return {
      h: h + 32,
      draw(x, y, extra = 0) {
        cBox(ctx, x, y, w, h + extra, CK.paper);
        cText(ctx, title, x + 26, y + 60, CF.head(30), CK.plum);
        if (count) cText(ctx, count, x + w - 26, y + 60, CF.headM(26), CK.muted, 'right');
        let ry = y + headH;
        rows.forEach((r) => {
          ctx.fillStyle = 'rgba(119,86,122,.25)'; ctx.fillRect(x + 26, ry, w - 52, 2);
          const bx = x + 26, by = ry + 22;
          roundRectPath(ctx, bx, by, 36, 36, 6);
          ctx.fillStyle = r.p.done ? cGrad(ctx, bx, by, bx + 36, by + 36, [[0, CK.rose], [1, CK.sand]]) : '#ffffff'; ctx.fill();
          ctx.lineWidth = 4; ctx.strokeStyle = CK.plum; ctx.stroke();
          if (r.p.done) {
            ctx.beginPath(); ctx.moveTo(bx + 8, by + 19); ctx.lineTo(bx + 15, by + 26); ctx.lineTo(bx + 28, by + 10);
            ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = CK.ink; ctx.stroke();
          }
          let ly = ry + 22 + 30;
          r.labelLines.forEach((ln) => { cText(ctx, ln, x + textX, ly, CF.bodyB(31), CK.ink); ly += 42; });
          ly -= 6;
          r.metaLines.forEach((ln) => { cText(ctx, ln, x + textX, ly, CF.body(26), CK.muted); ly += 34; });
          ry += r.h;
        });
      },
    };
  }

  function noteBlock(ctx, label, text, fill, w) {
    ctx.font = CF.body(30);
    let lines = wrapLines(ctx, text, w - 60);
    if (lines.length > CARD_MAX_LINES) lines = lines.slice(0, CARD_MAX_LINES).concat(['… (devamı için "Notlarımı kopyala")']);
    const h = 96 + lines.length * 42 + 14;
    return {
      h: h + 32,
      draw(x, y, extra = 0) {
        cBox(ctx, x, y, w, h + extra, fill);
        cText(ctx, label, x + 28, y + 60, CF.head(30), CK.plum);
        lines.forEach((ln, i) => cText(ctx, ln, x + 28, y + 114 + i * 42, CF.body(30), CK.ink));
      },
    };
  }

  /* score: label above, number below, on the right side of the book header */
  function scoreTag(ctx, score) {
    const num = fmtScore(score), h = 124;
    ctx.font = CF.head(56); const nw = ctx.measureText(num).width;
    ctx.font = CF.headM(30); const tw = ctx.measureText('/ 10').width;
    const w = Math.max(200, nw + 10 + tw + 56);
    return {
      w, h,
      draw(x, y) {
        cBox(ctx, x, y, w, h, 'rgba(255,255,255,.85)');
        cText(ctx, 'Puanım', x + w / 2, y + 46, CF.headM(26), CK.muted, 'center');
        const nx = x + (w - nw - 10 - tw) / 2;
        cText(ctx, num, nx, y + 101, CF.head(56), CK.plum);
        cText(ctx, '/ 10', nx + nw + 10, y + 101, CF.headM(30), CK.muted);
      },
    };
  }

  function buildCard(ctx, d) {
    const winX = CARD_M, winW = CARD_W - CARD_M * 2, inner = winW - CARD_PAD * 2, x0 = winX + CARD_PAD;
    /* book header: cover, title, author */
    const coverW = d.cover ? 170 : 0, coverH = d.cover ? Math.min(300, coverW * d.cover.naturalHeight / d.cover.naturalWidth) : 0;
    const tag = d.entry.score !== '' ? scoreTag(ctx, d.entry.score) : null;
    const textX = x0 + (coverW ? coverW + 40 : 0), textW = inner - (coverW ? coverW + 40 : 0) - (tag ? tag.w + 40 : 0);
    ctx.font = CF.head(58);
    const titleLines = wrapLines(ctx, d.title, textW);
    const textH = 40 + titleLines.length * 66 + (d.author ? 44 : 0);
    const headH = Math.max(textH, coverH) + 72;
    /* Plan on the left, notes on the right; notes that would leave an empty corner go below, full width. */
    const fills = { points: '#F6F0FA', comments: '#FEF1F6', questions: '#FEF7E8' };
    const notes = JOURNAL_FIELDS.filter((f) => d.entry[f].trim());
    const gap = 44, leftW = 520, rightW = inner - leftW - gap;
    const sum = (l) => l.reduce((t, b) => t + b.h, 0);
    const lefts = (w) => (d.plan.length ? [planBlock(ctx, d, w)] : []);
    const note = (w) => (f) => noteBlock(ctx, JOURNAL_LABELS[f], d.entry[f].trim(), fills[f], w);
    let best = { left: [], right: [], below: [...lefts(inner), ...notes.map(note(inner))], waste: 80000 };
    const left = lefts(leftW);
    if (left.length) {
      for (let k = 1; k <= notes.length; k++) {
        const right = notes.slice(0, k).map(note(rightW));
        const diff = sum(right) - sum(left);
        const waste = diff > 0 ? diff * leftW : -diff * rightW;
        if (waste < best.waste) best = { left, right, below: notes.slice(k).map(note(inner)), waste };
      }
    }
    const colH = Math.max(sum(best.left), sum(best.right));
    const winH = CARD_BAR + headH + (colH || best.below.length ? 44 + colH + sum(best.below) + 16 : 0);
    const height = CARD_TOP + winH + CARD_FLOOR;

    return {
      height,
      draw(c) {
        /* sky, then the purple floor with a few silver stars */
        const floorH = CARD_FLOOR + 130, floorY = height - floorH;
        c.fillStyle = cGrad(c, 0, 0, 0, height, [[0, '#E9DBF3'], [0.45, '#FADDEC'], [Math.max(0.5, floorY / height), '#EBD3EC'], [1, '#B79BD0']]); c.fillRect(0, 0, CARD_W, height);
        cFloor(c, floorY, floorH, '119,86,122', 0.75);
        [[92, 92, 10], [236, 46, 7], [395, 80, 8], [560, 38, 6], [742, 72, 10], [905, 36, 7], [1068, 86, 8], [1230, 48, 10], [1402, 88, 7]].forEach(([a, b, q]) => cSilver(c, a, height - b, q));
        [[1080, 48, 13, '#F06CA0'], [1150, 98, 9, '#9CA3B8'], [1215, 40, 8, '#E8AE45'], [1290, 82, 15, '#A77BAE'], [1365, 44, 9, '#9CA3B8'], [1430, 96, 11, '#E8AE45'], [1010, 92, 7, '#A77BAE'],
          [32, 260, 9, '#9CA3B8'], [1470, 330, 10, '#F06CA0'], [30, 520, 8, '#E8AE45']].forEach((a) => cStar(c, ...a));

        /* seal and club name */
        c.save(); c.translate(114, 80); c.rotate(-0.14);
        c.beginPath(); c.arc(0, 0, 38, 0, Math.PI * 2); c.fillStyle = CK.pink; c.fill(); c.lineWidth = 4; c.strokeStyle = CK.plum; c.stroke();
        c.beginPath(); c.arc(0, 0, 45, 0, Math.PI * 2); c.lineWidth = 3; c.setLineDash([8, 6]); c.stroke(); c.setLineDash([]);
        cText(c, 'FKK', 0, 10, `italic ${CF.head(29)}`, CK.plum, 'center');
        c.restore();
        cText(c, 'Kız Kıza Kitap Kulübü', 180, 93, CF.head(38), CK.plum);

        /* window */
        roundRectPath(c, winX + 14, CARD_TOP + 14, winW, winH, 14); c.fillStyle = CK.pink; c.fill();
        c.save();
        roundRectPath(c, winX, CARD_TOP, winW, winH, 14); c.clip();
        c.fillStyle = CK.paper; c.fillRect(winX, CARD_TOP, winW, winH);
        c.fillStyle = cSunset(c, winX, winW); c.fillRect(winX, CARD_TOP, winW, CARD_BAR);
        const headTop = CARD_TOP + CARD_BAR;
        c.fillStyle = cGrad(c, winX, headTop, winX + winW, headTop + headH, [[0, '#E6D6F1'], [0.5, '#FADAEA'], [1, '#FCE4CF']]); c.fillRect(winX, headTop, winW, headH);
        c.fillStyle = CK.plum; c.fillRect(winX, headTop - 3, winW, 5); c.fillRect(winX, headTop + headH - 3, winW, 5);
        c.restore();
        roundRectPath(c, winX, CARD_TOP, winW, winH, 14); c.lineWidth = 5; c.strokeStyle = CK.plum; c.stroke();
        cText(c, 'okuma-gunlugum.txt', winX + 30, CARD_TOP + 45, CF.pixel(34), CK.ink);
        const bx = winX + winW - 148, by = CARD_TOP + 24;
        c.lineWidth = 4; c.lineCap = 'butt'; c.strokeStyle = CK.ink; c.beginPath();
        c.moveTo(bx, by + 20); c.lineTo(bx + 24, by + 20); c.rect(bx + 46, by, 24, 21); c.moveTo(bx + 92, by); c.lineTo(bx + 115, by + 21); c.moveTo(bx + 115, by); c.lineTo(bx + 92, by + 21); c.stroke();

        /* book header */
        if (d.cover) {
          c.save(); c.translate(x0 + coverW / 2, headTop + headH / 2); c.rotate(-0.035);
          c.shadowColor = 'rgba(119,86,122,.45)'; c.shadowBlur = 26; c.shadowOffsetY = 10;
          roundRectPath(c, -coverW / 2, -coverH / 2, coverW, coverH, 10); c.fillStyle = '#ffffff'; c.fill();
          c.shadowColor = 'transparent'; 
          roundRectPath(c, -coverW / 2 + 6, -coverH / 2 + 6, coverW - 12, coverH - 12, 6); c.clip();
          c.drawImage(d.cover, -coverW / 2 + 6, -coverH / 2 + 6, coverW - 12, coverH - 12);
          c.restore();
        }
        let y = headTop + (headH - textH) / 2;
        cText(c, 'Okuma günlüğüm', textX, y + 26, CF.headM(28), CK.ink);
        y += 40;
        titleLines.forEach((ln, i) => {
          const base = y + 52 + i * 66;
          cText(c, ln, textX + 3, base + 3, CF.head(58), CK.pink);
          cText(c, ln, textX, base, CF.head(58), CK.plum);
        });
        y += titleLines.length * 66;
        if (d.author) cText(c, d.author, textX, y + 30, CF.bodyB(30), CK.muted);
        if (tag) tag.draw(x0 + inner - tag.w, headTop + (headH - tag.h) / 2);

        /* columns */
        y = headTop + headH + 44;
        const column = (blocks, x, top, h) => {      /* the last box grows so both columns end on one line */
          let by = top;
          blocks.forEach((b, i) => { b.draw(x, by, i === blocks.length - 1 ? Math.max(0, h - sum(blocks)) : 0); by += b.h; });
        };
        if (best.left.length) { column(best.left, x0, y, colH); column(best.right, x0 + leftW + gap, y, colH); }
        column(best.below, x0, y + colH, 0);
      },
    };
  }

  /* The cover on the page, if the picture is ours (a picture from another site would block saving the card). */
  function journalCover(box) {
    const img = box.closest('.book-detail')?.querySelector('.book-head .cover img');
    if (!img || !img.complete || !img.naturalWidth) return null;
    const src = img.currentSrc || img.src;
    return src.startsWith('blob:') || src.startsWith('data:') || new URL(src, location.href).origin === location.origin ? img : null;
  }

  async function journalCardBlob(box) {
    try {
      await Promise.all(['800 60px "Baloo 2"', '700 34px "Baloo 2"', '400 30px Nunito', '700 30px Nunito', '400 34px "Pixelify Sans"', 'italic 800 29px "Baloo 2"'].map((f) => document.fonts.load(f, 'ğüşıöçĞÜŞİÖÇ')));
    } catch { /* fall back to system fonts */ }
    const d = {
      title: box.dataset.title, author: box.dataset.author, entry: journalRead(box), cover: journalCover(box),
      plan: journalPlanItems(box), simple: !box.querySelector('.j-plan'),
    };
    if (d.simple && !d.plan.some((p) => p.done)) d.plan = [];      /* "Kitabı bitirdim" only when ticked */
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W; canvas.height = 10;
    const ctx = canvas.getContext('2d');
    const card = buildCard(ctx, d);                               /* measure first ... */
    canvas.height = Math.min(Math.ceil(card.height), 12000);       /* ... then size the canvas (same context object) */
    card.draw(ctx);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  function showCardDialog(blob, title) {
    let dlg = document.getElementById('j-card-dialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'j-card-dialog';
      dlg.className = 'card-dialog';
      dlg.setAttribute('aria-label', 'Okuma günlüğü kartı');
      dlg.innerHTML = `<div class="cd-body"><img alt="Okuma günlüğü kartınız">
        <p class="muted">Kartı kaydedip arkadaşlarınızla paylaşabilirsiniz. Telefonda resme uzun basarak da kaydedebilirsiniz.</p>
        <div class="btn-row"><a class="btn btn-small btn-primary" data-cd="download">Resmi kaydet</a>
        <button class="btn btn-small" type="button" data-cd="share" hidden>Paylaş</button>
        <button class="btn btn-small" type="button" data-cd="close">Kapat</button></div></div>`;
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg || e.target.closest('[data-cd="close"]')) dlg.close();
        const sh = e.target.closest('[data-cd="share"]');
        if (sh && dlg._file) navigator.share({ files: [dlg._file], title: dlg._title }).catch(() => {});
      });
      dlg.addEventListener('close', () => { if (dlg._url) URL.revokeObjectURL(dlg._url); dlg._url = ''; });
    }
    if (dlg._url) URL.revokeObjectURL(dlg._url);
    const name = `okuma-gunlugum-${slugify(title)}.png`;
    dlg._url = URL.createObjectURL(blob);
    dlg._title = `Okuma günlüğüm: ${title}`;
    dlg._file = new File([blob], name, { type: 'image/png' });
    dlg.querySelector('img').src = dlg._url;
    const a = dlg.querySelector('[data-cd="download"]');
    a.href = dlg._url; a.download = name;
    const canShare = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [dlg._file] }));
    dlg.querySelector('[data-cd="share"]').hidden = !canShare;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function initJournals() {
    const data = journalLoad();
    document.querySelectorAll('.journal').forEach((box) => journalFill(box, cleanEntry(data[box.dataset.journal])));
  }

  function journalRestore(box, file) {
    const reader = new FileReader();
    reader.onerror = () => toast('Dosya okunamadı');
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result));
        if (!obj || obj.uygulama !== 'fkk-okuma-gunlugu' || !obj.gunlukler || typeof obj.gunlukler !== 'object') throw new Error('format');
        const incoming = {};
        Object.keys(obj.gunlukler).forEach((k) => {
          if (!BOOK_KEY.test(k)) return;
          const c = cleanEntry(obj.gunlukler[k]);
          if (!entryEmpty(c)) incoming[k] = c;
        });
        const n = Object.keys(incoming).length;
        if (!n) { toast('Dosyada kayıtlı günlük bulunamadı'); return; }
        if (!window.confirm(`Dosyadaki ${n} kitabın günlüğü yüklenecek. Bu cihazdaki aynı kitaplara ait notların üzerine yazılır. Devam edilsin mi?`)) return;
        const data = journalLoad();
        Object.keys(incoming).forEach((k) => { data[k] = incoming[k]; });
        journalSave(data);
        initJournals();
        toast('Notlarınız yüklendi');
      } catch {
        toast('Bu dosya bir okuma günlüğü taşıma dosyası değil');
      }
    };
    reader.readAsText(file);
  }

  document.addEventListener('input', (e) => {
    const box = e.target.closest && e.target.closest('.journal');
    if (!box || !e.target.matches('[data-j-field], [data-j-plan]')) return;
    journalSummary(box);
    clearTimeout(journalTimers.get(box));
    journalTimers.set(box, setTimeout(() => journalPersist(box), 400));
  });
  document.addEventListener('change', (e) => {
    const box = e.target.closest && e.target.closest('.journal');
    if (box && e.target.matches('[data-j-field], [data-j-plan]')) journalPersist(box);
    if (box && e.target.matches('[data-j-file]')) {
      const f = e.target.files && e.target.files[0];
      if (f) journalRestore(box, f);
      e.target.value = '';
    }
  });
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest && e.target.closest('[data-j-act]');
    if (!btn) return;
    const box = btn.closest('.journal');
    journalTimers.forEach((_, b) => journalPersist(b));
    const act = btn.dataset.jAct;
    if (act === 'copy') copyText(journalText(box));
    if (act === 'backup') {
      const payload = { uygulama: 'fkk-okuma-gunlugu', surum: 1, tarih: new Date().toISOString(), gunlukler: journalLoad() };
      downloadFile(`okuma-gunlugu-tasima-dosyasi-${todayInTz(State.tz)}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    }
    if (act === 'restore') box.querySelector('[data-j-file]').click();
    if (act === 'card') {
      if (entryEmpty(journalRead(box))) { toast('Önce günlüğe bir şeyler yazın ya da plandan bir kutuyu işaretleyin'); return; }
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Hazırlanıyor…';
      try {
        const blob = await journalCardBlob(box);
        if (blob) showCardDialog(blob, box.dataset.title); else toast('Kart oluşturulamadı');
      } catch (err) {
        console.error(err);
        toast('Kart oluşturulamadı; "Notlarımı kopyala"yı deneyin');
      } finally {
        btn.disabled = false; btn.textContent = label;
      }
    }
  });
  window.addEventListener('pagehide', () => journalTimers.forEach((_, b) => journalPersist(b)));

  /* ---------- book panels: card images, discussion questions and reading journal share one look ---------- */
  const ICONS = {
    card: '<svg viewBox="0 0 24 24"><rect x="4.5" y="3" width="15" height="18" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/></svg>',
    questions: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 17h.01"/></svg>',
    journal: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4.2L16.2 4.6a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19z"/><path d="M14.5 6.5l3 3"/></svg>',
  };
  const panelId = (b, key) => `${bookId(b)}-${key}`;

  function panelSummary(icon, title, meta, metaClass = '') {
    return `<summary><span class="p-ico" aria-hidden="true">${ICONS[icon]}</span>
      <span class="p-text"><span class="p-title">${esc(title)}</span><span class="p-meta${metaClass ? ' ' + metaClass : ''}">${esc(meta)}</span></span>
      <span class="p-chev" aria-hidden="true"></span></summary>`;
  }

  /* Which panels a book has, in display order. Used for the quick-link buttons and the panels themselves. */
  function bookPanels(b) {
    const out = [];
    if ((b.materials || []).some((m) => m && safeUrl(m.image))) out.push({ key: 'kart', icon: 'card', label: 'Tanıtıcı kitap kartı' });
    if (b.status !== 'past') out.push({ key: 'gunluk', icon: 'journal', label: 'Okuma günlüğüm' });
    if ((b.questions || []).some(Boolean) || (b.questionsAfter || []).some(Boolean)) out.push({ key: 'sorular', icon: 'questions', label: 'Tartışma soruları' });
    return out;
  }

  /* Row of buttons that jump to (and open) a panel. On the Books page they open it in place; on the home page they go there. */
  function toolsHTML(b) {
    const list = bookPanels(b);
    if (!list.length) return '';
    return `<nav class="tools" aria-label="${esc(b.title)} için bölümler"><span class="tools-title">Bu kitap için:</span>${list.map((t) =>
      `<a class="tool tool-${t.key}" href="books.html#${esc(panelId(b, t.key))}" data-panel="${esc(panelId(b, t.key))}"><span class="tool-ico" aria-hidden="true">${ICONS[t.icon]}</span><span class="tool-label">${esc(t.label)}</span></a>`).join('')}</nav>`;
  }

  function materialsHTML(b) {
    const materials = (b.materials || []).filter((m) => m && safeUrl(m.image));
    if (!materials.length) return '';
    const n = materials.length;
    return `<details class="panel panel-cards" id="${esc(panelId(b, 'kart'))}">
      ${panelSummary('card', 'Tanıtıcı kitap kartı ve ekler', `${n} görsel · büyütmek için resme tıklayın`)}
      <div class="materials">${materials.map((m) => `<figure>
          <a href="${esc(safeUrl(m.image))}" target="_blank" rel="noopener noreferrer"><img src="${esc(safeUrl(m.image))}" alt="${esc(m.alt || m.title || '')}" loading="lazy"></a>
          <figcaption>${esc(m.title || '')}</figcaption></figure>`).join('')}</div>
    </details>`;
  }

  /* Discussion questions: group 1 is free of plot details (for everyone); group 2 discusses the plot (only for people who finished). */
  function questionsHTML(b) {
    const first = (b.questions || []).filter(Boolean);
    const after = (b.questionsAfter || []).filter(Boolean);
    if (!first.length && !after.length) return '';
    const meta = first.length && after.length
      ? `${first.length} soru herkes için, ${after.length} soru kitabı bitirenler için`
      : `${first.length + after.length} soru`;
    return `<details class="questions panel" id="${esc(panelId(b, 'sorular'))}">${panelSummary('questions', 'Tartışma soruları', meta)}
      <p class="muted">Buluşmada konuşabileceğimiz sorular iki gruba ayrıldı. Aklınıza gelenleri okuma günlüğüne not edebilirsiniz.</p>
      ${first.length ? `<h5 class="q-group">Herkes için <span class="badge">spoiler yok</span></h5>
        <p class="muted">Kitabı okurken ya da henüz başlamadan bile bakabilirsiniz; olay örgüsünü açık etmez.</p>
        <ol>${first.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>` : ''}
      ${after.length ? `<details class="questions-after"><summary>Sadece kitabı bitirenler için <span class="badge badge-warn">spoiler içerir</span></summary>
        <p class="muted">Bu sorular olay örgüsünü ve sonu konuşur. Kitabı bitirmediyseniz bu bölümü açmayın.</p>
        <ol start="${first.length + 1}">${after.map((q) => `<li>${esc(q)}</li>`).join('')}</ol></details>` : ''}
    </details>`;
  }

  function bookDetail(b) {
    const link = safeUrl(b.link);
    const kunye = (b.kunye || []).filter((r) => Array.isArray(r) && r.length >= 2);
    const sessions = (b.sessions || []).filter((x) => x && x.date);
    const sessionsPart = sessions.length ? `<h4>Buluşmalar</h4>${b.sessionsNote ? `<p class="muted">${esc(b.sessionsNote)}</p>` : ''}<ul class="sessions">${sessions.map((x) => `<li>${x.label ? `<strong>${esc(x.label)}</strong> · ` : ''}${esc(fmtSession(x))}</li>`).join('')}</ul>` : '';
    const kunyePart = kunye.length ? `<h4>Künye</h4><dl class="kunye">${kunye.map((r) => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>` : '';
    const panels = [materialsHTML(b), b.status === 'past' ? '' : journalHTML(b), questionsHTML(b)].join('');
    const body = [kunyePart, sessionsPart, panels.trim() ? `<h4>Okurken işinize yarayacaklar</h4>${panels}` : ''].join('');
    /* Like a theme: the title bar and header stay visible and the rest opens and closes; the current book starts open. */
    return `<details class="card win book-detail" id="${esc(bookId(b))}"${b.status === 'current' ? ' open' : ''}>
      <summary>${winBar(slugify(b.title).replace(/-?[0-9]+/g, ''))}
        <div class="book-head">
          ${coverHTML(b, 'large')}
          <div>
            <h3>${esc(b.title)}</h3>
            <p class="byline">${esc(b.author)}</p>
            ${b.month ? `<p class="muted">${esc(b.month)}</p>` : ''}
            ${ratingHTML(b.rating)}
            ${b.finishBy && b.status !== 'past' ? `<p class="when">Bitirme tarihi: ${fmtDate(b.finishBy)}</p>` : ''}
            <p>${esc(b.blurb || '')}</p>
            <span class="bk-toggle btn btn-small" aria-hidden="true"><span class="bk-open">Kitap ayrıntılarını göster</span><span class="bk-close">Kapat</span></span>
          </div>
        </div>
      </summary>
      <div class="book-body solo">
        <div class="b-col">
          ${link ? `<p><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Kitabı nereden bulabilirim →</a></p>` : ''}
          ${toolsHTML(b)}
          ${body}
        </div>
      </div>
    </details>`;
  }

  /* Quick-link buttons: open the panel even if the address already ends with the same #hash. */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-panel]');
    const panel = a && document.getElementById(a.dataset.panel);
    if (!panel || !panel.matches('details.panel')) return;   /* other page (home): normal link */
    e.preventDefault();
    const card = panel.closest('details.book-detail');
    if (card) card.open = true;
    panel.open = true;
    panel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    try { history.replaceState(null, '', '#' + a.dataset.panel); } catch { /* ignore */ }
    const sum = panel.querySelector(':scope > summary');
    if (sum) sum.focus({ preventScroll: true });
  });

  /* Dijital Kitaplık: the club's reading-log template (.xlsx), a starter guide and share images. Content: club.json "digitalLibrary". */
  function pageLibrary(d) {
    const { club } = d;
    const dl = club.digitalLibrary || {};
    const dlFile = safeUrl(dl.file);
    const dlSteps = (dl.steps || []).map((x, i) => `<li class="dl-step"><span class="dl-num" aria-hidden="true">${i + 1}</span><div><strong>${esc(x.title)}</strong><p>${esc(x.text)}</p></div></li>`).join('');
    const dlTabs = (dl.tabs || []).map((x) => `<li class="dl-tab"><strong>${esc(x.name)}</strong><span>${esc(x.text)}</span></li>`).join('');
    const dlPrev = (dl.preview || []).map((x) => { const src = safeUrl(x.image); return src ? `<li class="dl-pv"><a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(x.alt || x.title || '')}" width="1080" height="1350" loading="lazy" decoding="async"><span class="sr-only">(büyük hâliyle yeni sekmede açılır)</span></a><strong>${esc(x.title || '')}</strong>${x.caption ? `<span>${esc(x.caption)}</span>` : ''}</li>` : ''; }).join('');
    const preview = dlPrev ? `<h2 class="dl-h">${esc(dl.previewTitle || 'Dosyanın içine göz at')}</h2>${dl.previewText ? `<p class="muted dl-pv-note">${esc(dl.previewText)}</p>` : ''}<ul class="dl-previews">${dlPrev}</ul>` : '';
    const library = dlFile ? `<section class="dl" id="dijital-kitaplik">
      <div class="window">${winBar('dijital-kitaplik')}<div class="dl-body">
        <div class="dl-intro">
          <div class="dl-text">
            ${dl.text ? `<p class="dl-lead">${esc(dl.text)}</p>` : ''}
            ${dl.note ? `<p class="muted">${esc(dl.note)}</p>` : ''}
          </div>
          <div class="dl-get">
            ${DL_SHELF}
            <a class="btn btn-primary" href="${esc(dlFile)}" download>${esc(dl.buttonLabel || 'Dosyayı indirin')}</a>
            ${dl.fileInfo ? `<p class="dl-info">${esc(dl.fileInfo)}</p>` : ''}
          </div>
        </div>
        ${preview}
        ${dlSteps ? `<h2 class="dl-h">${esc(dl.stepsTitle || 'Üç adımda başla')}</h2><ol class="dl-steps">${dlSteps}</ol>` : ''}
        ${dlTabs ? `<h2 class="dl-h">${esc(dl.tabsTitle || 'Hangi sekme ne işe yarar?')}</h2><ul class="dl-tabs">${dlTabs}</ul>` : ''}
      </div></div></section>` : '';
    $('#app').innerHTML = `<div class="wrap">
      ${pageTop(dl.title || 'Dijital Kitaplık')}
      ${dl.pageIntro ? `<p class="lede">${esc(dl.pageIntro)}</p>` : ''}
      ${library || '<p class="muted">Dijital Kitaplık dosyası yakında burada olacak.</p>'}
    </div>`;
  }

  function pageBooks(d) {
    const { club, books } = d;
    const current = books.filter((b) => b.status === 'current');
    const next = books.filter((b) => b.status === 'next');
    const past = books.filter((b) => b.status === 'past');
    const suggest = safeUrl(club.suggestBookLink) ||
      (club.contactEmail ? safeUrl('mailto:' + club.contactEmail + '?subject=' + encodeURIComponent('Kitap önerisi')) : '');
    /* Published Google Sheet tab (Publish to web -> Embed), shown as-is so members see each other's suggestions. */
    const embedRaw = safeUrl(club.suggestionsEmbed);
    const embed = embedRaw.startsWith('https://docs.google.com/spreadsheets/') ? embedRaw : '';
    const suggestions = embed ? `<h2 id="oneriler">Kitap önerileri</h2>
      <p>Arkadaşlarınızın önerdiği kitaplara göz atın. Siz de aynı kitabı istiyorsanız aynı adla yeniden önerin; öneri sayısı artar. Liste birkaç dakika gecikmeyle güncellenir.</p>
      <div class="embed"><iframe src="${esc(embed)}" title="Kitap önerileri listesi" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
      <p><a href="${esc(embed)}" target="_blank" rel="noopener noreferrer">Listeyi yeni sekmede açın →</a></p>` : '';

    const suggestBox = suggest ? `<div class="callout callout-suggest"><div class="callout-text"><span class="callout-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/></svg></span><span><strong>Aklınızda bir kitap mı var?</strong><span class="callout-sub">Gelecek aylar için bir kitap önerin.${extWhere(suggest) ? ` <span class="ext-inline">(${esc(extWhere(suggest))}, yeni sekmede açılır)</span>` : ''}</span></span></div><a class="btn btn-primary" href="${esc(suggest)}" target="_blank" rel="noopener noreferrer">Kitap önerin${extMark(suggest)}</a></div>` : '';
    /* Jump menu: the page is long (several books, each with panels), so let people go straight to one. */
    const STATUS = { current: 'Şu an okuyoruz', next: 'Sıradaki', past: 'Okuduk' };
    const jumpList = [...past.slice().reverse(), ...current, ...next];   /* reading order, oldest first */
    const jump = jumpList.length > 1 ? `<nav class="jump" aria-label="Bu sayfadaki kitaplar"><p class="jump-label">Kitaba atlayın:</p><ul>${jumpList.map((b) => `<li><a class="jump-${esc(b.status)}" href="#${esc(bookId(b))}"><span class="jump-status">${STATUS[b.status] || ''}</span><span class="jump-title">${esc(b.title)}</span></a></li>`).join('')}${embed ? '<li><a href="#oneriler"><span class="jump-status">Liste</span><span class="jump-title">Kitap önerileri</span></a></li>' : ''}</ul></nav>` : '';
    $('#app').innerHTML = `<div class="wrap">
      ${pageTop('Kitaplar')}
      <p class="lede">${esc(club.booksIntro || 'Her kitap için tanıtıcı kitap kartları hazırlıyoruz.')}</p>
      ${jump}
      ${suggestBox}
      ${current.length ? `<h2>Şu an okuyoruz</h2><div class="stack">${current.map(bookDetail).join('')}</div>` : ''}
      ${next.length ? `<h2>Sıradaki kitaplar</h2><div class="stack">${next.map(bookDetail).join('')}</div>` : ''}
      ${embed ? suggestions : ''}
      ${past.length ? `<h2>Okuduğumuz kitaplar</h2><div class="stack">${past.map(bookDetail).join('')}</div>` : ''}
    </div>`;
    initJournals();
    scrollToHash((el) => {
      const card = el.closest('details.book-detail');
      if (card) card.open = true;                  /* a link to a book, or into one, opens that book first */
      if (el.classList.contains('panel')) { el.open = true; return true; }
      return el.classList.contains('book-detail');
    });
  }

  /* ---------- themes page: data/themes.json ----------
     status "current" / "next": a window with its books (and a roadmap when the books have a "stage").
     status "later": a full window too once it lists books (label "Planlanan tema"); without books only the name. */
  const themeId = (t) => 'tema-' + slugify(t.title);
  /* Small decorative bookshelf for the Dijital Kitaplık card (site palette, no text). */
  const DL_SHELF = `<svg class="dl-shelf" viewBox="0 0 160 118" aria-hidden="true" focusable="false">
    <g stroke="#77567A" stroke-width="2.5" stroke-linejoin="round">
      <rect x="24" y="38" width="19" height="58" rx="3" fill="#F48FB1"/>
      <rect x="47" y="24" width="17" height="72" rx="3" fill="#E6D6F1"/>
      <rect x="68" y="44" width="21" height="52" rx="3" fill="#F7DBA7"/>
      <rect x="93" y="16" width="18" height="80" rx="3" fill="#F9C4AE"/>
      <rect x="115" y="34" width="17" height="62" rx="3" fill="#77567A"/>
      <rect x="14" y="96" width="130" height="8" rx="4" fill="#F7DBA7"/>
    </g>
    <g stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".9"><path d="M29 50h9M52 38h7M73 56h11M98 30h8M120 46h7"/></g>
    <g fill="#F48FB1"><path d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" transform="translate(16 20)"/><path d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" transform="translate(142 14) scale(.8)"/></g>
    <path fill="#F7DBA7" stroke="#77567A" stroke-width="1.5" d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" transform="translate(128 76) scale(.7)"/>
  </svg>`;
  const THEME_STATUS = { current: 'Şu anki tema', next: 'Sıradaki tema', later: 'Planlanan tema' };

  /* A theme book that is also in books.json gets that cover, a status line and a link to its card. */
  function themeBook(b, books) {
    const own = books.find((x) => slugify(x.title) === slugify(b.title));
    return { own, cover: own || b, href: own ? 'books.html#' + bookId(own) : '' };
  }
  const themeTitle = (b, href) => (href ? `<a class="title-link" href="${esc(href)}">${esc(b.title)}</a>` : esc(b.title));

  function themeStatus(own) {
    if (!own) return '';
    const score = own.rating ? ` · ★ ${Number(own.rating.score).toLocaleString(LOCALE)}` : '';
    return { current: 'Şu an okuyoruz', next: 'Sırada', past: 'Okuduk' + score }[own.status] || '';
  }

  function themeShelf(t, books) {
    return `<ol class="th-row">${(t.books || []).map((b) => {
      const { own, cover, href } = themeBook(b, books);
      const status = themeStatus(own);
      return `<li class="th-item${own && own.status === 'current' ? ' now' : ''}">${coverHTML(cover, 'th-cover')}
        <h3>${themeTitle(b, href)}</h3><p class="byline">${esc(b.author)}</p>${status ? `<p><span class="badge">${esc(status)}</span></p>` : ''}</li>`;
    }).join('')}</ol>`;
  }

  function themeRoad(t, books) {
    const list = t.books || [];
    const num = (i) => String(i + 1).padStart(2, '0');
    const c = t.companion;
    const path = `<nav class="th-path" aria-label="Kavramsal ilerleyiş"><p class="th-q-label">Kavramsal ilerleyiş</p><ol>${list.map((b, i) => `<li><a href="#durak-${slugify(b.title)}"><span>${num(i)}</span>${esc(b.stage)}</a></li>`).join('')}</ol></nav>`;
    const stops = list.map((b, i) => {
      const { own, cover, href } = themeBook(b, books);
      const status = themeStatus(own);
      return `<li class="th-stop" id="durak-${slugify(b.title)}" style="--i:${i + 1}">
        <span class="th-node" aria-hidden="true">${num(i)}</span>
        <article class="window">${winBar(slugify(b.title))}
          <div class="th-card">
            <p class="th-stage">${esc(b.stage)}</p>
            <p class="th-ask">${esc(b.stageQuestion)}</p>
            <div class="th-book">${coverHTML(cover, 'small')}<div><h3>${themeTitle(b, href)}</h3><p class="byline">${esc(b.author)}</p>${b.focus ? `<p class="th-focus"><span class="sr-only">Tematik odak: </span>${esc(b.focus)}</p>` : ''}${status ? `<p class="th-status"><span class="badge">${esc(status)}</span></p>` : ''}</div></div>
            ${b.question ? `<div class="th-q"><p class="th-q-label">Temel tartışma sorusu</p><p>${esc(b.question)}</p></div>` : ''}
          </div></article></li>`;
    }).join('');
    /* The companion read: Sisyphus on a neon hill, the sunset sun as his boulder */
    const hill = `<svg class="th-hill" viewBox="0 0 220 150" aria-hidden="true"><defs><linearGradient id="th-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7DBA7"/><stop offset="1" stop-color="#F48FB1"/></linearGradient></defs>
      <path d="M4 146L132 34L216 146Z" fill="none" stroke="#F7ACCF" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M132 34L96 146M132 34L140 146M132 34L180 146M97 65H155M66 92H176M35 119H196" fill="none" stroke="#C3A5D6" stroke-width="1" opacity=".7"/>
      <circle cx="64" cy="61" r="24" fill="url(#th-sun)"/><path d="M39 66H89M41 73H87M46 80H82" stroke="#4B385C" stroke-width="3"/>
      <g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 132L27 116L30 108L39 100M27 116L37 118L38 117M31 105L45 84"/></g><circle cx="31" cy="96" r="6" fill="#fff"/></svg>`;
    /* Companion read ("Tamamlayıcı okuma"): not part of the numbered road. Optional fields: stage, stageQuestion, question, art ("hill" or "voices"). */
    const voices = `<svg class="th-hill th-voices" viewBox="0 0 220 150" aria-hidden="true"><defs><linearGradient id="th-sun2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7DBA7"/><stop offset="1" stop-color="#F48FB1"/></linearGradient></defs>
      <g stroke-linejoin="round" stroke-width="2.5">
        <path d="M92 52L98 76L113 54Z" fill="url(#th-sun2)" stroke="#F7DBA7"/><ellipse cx="110" cy="34" rx="36" ry="23" fill="url(#th-sun2)" stroke="#F7DBA7"/>
        <path d="M52 70L58 88L68 68Z" fill="#4B385C" stroke="#F7ACCF"/><ellipse cx="48" cy="56" rx="25" ry="16" fill="#4B385C" stroke="#F7ACCF"/>
        <path d="M160 66L151 86L172 66Z" fill="#F7DBA7" stroke="#F7DBA7"/><ellipse cx="172" cy="52" rx="27" ry="17" fill="#F7DBA7" stroke="#F7DBA7"/>
        <path d="M24 31L28 41L34 30Z" fill="#4B385C" stroke="#C3A5D6"/><ellipse cx="22" cy="22" rx="14" ry="10" fill="#4B385C" stroke="#C3A5D6"/>
        <path d="M196 29L200 39L206 28Z" fill="#F7ACCF" stroke="#F7ACCF"/><ellipse cx="198" cy="20" rx="13" ry="9" fill="#F7ACCF" stroke="#F7ACCF"/>
      </g>
      <path d="M86 28H134M88 36H132M92 44H128" stroke="#4B385C" stroke-width="3" stroke-linecap="round" opacity=".55"/>
      <g fill="#fff"><circle cx="38" cy="56" r="2.6"/><circle cx="48" cy="56" r="2.6"/><circle cx="58" cy="56" r="2.6"/></g>
      <g fill="#4B385C"><circle cx="162" cy="52" r="2.6"/><circle cx="172" cy="52" r="2.6"/><circle cx="182" cy="52" r="2.6"/></g>
      <g fill="#C3A5D6"><circle cx="17" cy="22" r="2"/><circle cx="23" cy="22" r="2"/><circle cx="29" cy="22" r="2"/></g>
      <g stroke-linejoin="round"><path d="M110 142V106C90 96 62 96 34 104V138C62 131 90 133 110 142Z" fill="#4B385C" stroke="#F7ACCF" stroke-width="2.5"/><path d="M110 142V106C130 96 158 96 186 104V138C158 131 130 133 110 142Z" fill="#4B385C" stroke="#F7ACCF" stroke-width="2.5"/></g>
      <path d="M48 112C62 108 78 108 94 112M48 121C62 117 78 117 94 121M126 112C142 108 158 108 172 112M126 121C142 117 158 117 172 121" fill="none" stroke="#C3A5D6" stroke-width="1.5" stroke-linecap="round" opacity=".7"/></svg>`;
    const art = { hill, voices }[c && c.art] || '';
    const side = c ? `<aside class="th-night${art ? '' : ' no-art'}" aria-label="Tamamlayıcı okuma">${art}${coverHTML(c)}<div class="th-comp-text">
        <p class="th-q-label">Tamamlayıcı okuma</p>
        <h3>${esc(c.title)}</h3><p class="th-by">${esc(c.author)}</p>
        ${c.stage ? `<p class="th-stage">${esc(c.stage)}</p>` : ''}
        ${c.stageQuestion ? `<p class="th-ask">${esc(c.stageQuestion)}</p>` : ''}
        ${c.question ? `<div class="th-q"><p>${esc(c.question)}</p></div>` : ''}</div></aside>` : '';
    return `${path}<ol class="th-road">${stops}</ol>${side}`;
  }

  function pageThemes(d) {
    const { club, books } = d;
    const themes = (d.themes || []).filter((t) => t && t.title);
    /* "later" themes get a full window once their books are listed; until then only the name shows */
    const open = themes.filter((t) => THEME_STATUS[t.status] && (t.status !== 'later' || (t.books || []).length));
    const later = themes.filter((t) => !open.includes(t));
    const jump = open.length > 1 ? `<nav class="jump" aria-label="Bu sayfadaki temalar"><ul>${open.map((t) => `<li><a class="jump-${esc(t.status)}" href="#${themeId(t)}"><span class="jump-status">${THEME_STATUS[t.status]}</span><span class="jump-title">${esc(t.title)}</span></a></li>`).join('')}</ul></nav>` : '';
    /* Each theme opens and closes; the current one starts open, so the page stays short. */
    const sections = open.map((t) => {
      const n = (t.books || []).length;
      return `<details class="window th-theme" id="${themeId(t)}"${t.status === 'current' ? ' open' : ''}>
      <summary>${winBar(slugify(t.title))}<div class="th-sky"><span class="th-sun" aria-hidden="true"></span><p class="label">${themes.indexOf(t) + 1}. tema · ${THEME_STATUS[t.status]}</p><h2 id="h-${themeId(t)}">${esc(t.title)}</h2>
        ${t.question ? `<p class="th-theme-q"><span class="th-q-label">Ana tema sorusu</span>${esc(t.question)}</p>` : ''}
        ${t.focus ? `<p class="th-theme-q th-theme-focus"><span class="th-q-label">Tematik odak</span>${esc(t.focus)}</p>` : ''}
        <span class="th-toggle btn btn-small" aria-hidden="true"><span class="th-open">${n ? `${n} kitabı göster` : 'Göster'}</span><span class="th-close">Kapat</span></span></div></summary>
      <div class="th-body">${(t.books || []).some((b) => b.stage) ? themeRoad(t, books) : themeShelf(t, books)}</div></details>`;
    }).join('');
    const more = later.length ? `<section aria-labelledby="diger"><h2 id="diger">Diğer temalar</h2>
      <ul class="th-later">${later.map((t) => `<li class="window">${winBar('tema')}<div class="th-mini" aria-hidden="true"><span class="th-sun"></span></div><div class="th-mini-text"><h3>${esc(t.title)}</h3><p>Kitaplar duyurulacak</p></div></li>`).join('')}</ul></section>` : '';
    $('#app').innerHTML = `<div class="wrap">
      ${pageTop('Temalar')}
      <p class="lede">${esc(club.themesIntro || '')}</p>
      ${jump}${sections}${more}
    </div>`;
    /* a link to a theme or to one of its stops opens that theme first */
    scrollToHash((el) => {
      const theme = el.closest('.th-theme');
      if (theme) theme.open = true;
      return !!theme;
    });
  }

  /* Join flow: 1) request form, 2) WhatsApp group request, 3) admin approval. */
  function joinSteps(club) {
    const form = joinButton(club, 'btn btn-cta');
    const group = safeUrl(club.whatsappGroupLink);
    if (!form && !group) return '';
    return `<h2 id="katilim">${esc(club.joinQuestion || 'Nasıl katılırım?')}</h2>
      <ol class="steps join-steps">
        <li><strong>Katılım formunu doldurun</strong>
          <span>Formda WhatsApp'ta görünen adınızı ve numaranızı yazın; katılma isteğinizi bununla eşleştiriyoruz. Yanıtlarınız bu sitede yayınlanmaz.</span>
          ${form ? `<div class="btn-row">${form}</div>${extNote(club.joinFormLink)}` : ''}</li>
        <li><strong>WhatsApp topluluğumuza katılma isteği gönderin</strong>
          <span>${group ? 'Formu gönderdikten sonra topluluğa katılma isteği gönderin.' : 'Formu gönderdikten sonra size topluluk bağlantısı iletilir.'} Topluluğa giriş yönetici onayıyla olur; formu doldurmayanların istekleri onaylanmaz.</span>
          ${group ? `<div class="btn-row"><a class="btn btn-primary" href="${esc(group)}" target="_blank" rel="noopener noreferrer">WhatsApp topluluğuna katılma isteği${extMark(group)}</a></div>${extNote(group)}` : ''}</li>
        <li><strong>Onaydan sonra topluluktasınız</strong>
          <span>Tarih anketleri, kitap duyuruları ve toplantıdan önce Google Meet bağlantısı topluluktaki kulüp grubunda paylaşılır.</span></li>
      </ol>`;
  }

  function pageStart(d) {
    const { club } = d;
    const poster = safeUrl(club.poster);
    const rules = (club.rules || []).length ? `<section><h2>Temel kurallar</h2><ul class="plain">${club.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></section>` : '';
    const posterBox = poster ? `<section><h2>Davet afişi</h2><figure class="poster"><a href="${esc(poster)}" target="_blank" rel="noopener noreferrer"><img src="${esc(poster)}" alt="${esc(club.posterAlt || 'Kulüp davet afişi')}" loading="lazy"></a><figcaption><a href="${esc(poster)}" download>Afişi indirin</a> ve arkadaşlarınızla paylaşın.</figcaption></figure></section>` : '';
    const meeting = State.polls.length || State.upcoming[0] ? `<section><h2>Buluşma ve anket</h2>${meetingColumn()}</section>` : '';
    $('#app').innerHTML = `<div class="wrap">
      ${pageTop('Nasıl katılırım?')}
      <div class="start-intro">
        <div>
          <p class="lede">${esc(club.about || '')}</p>
          ${club.audience ? `<p>${esc(club.audience)}</p>` : ''}
          ${joinButton(club, 'btn btn-cta btn-lg') ? `<div class="btn-row">${joinButton(club, 'btn btn-cta btn-lg')}<a class="btn btn-lg" href="#katilim">Adımları görün</a></div>${extNote(club.joinFormLink)}` : ''}
        </div>
        ${commitmentHTML(club, 'taahhut')}
      </div>
      ${joinSteps(club)}

      <div class="two-up">
        <div><section><h2>İlk haftanız</h2>
          <ul class="checklist">${(club.firstSteps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>${rules}</div>
        <div>${meeting}${posterBox}</div>
      </div>
    </div>`;
  }

  /* Post builder: turns a form into a JSON block to paste into data/updates.json */
  function pageAdmin(d) {
    const { club } = d;
    const repo = String(club.repo || '').trim();
    const editUrl = repo && !repo.includes('your-github-username')
      ? `https://github.com/${repo}/edit/main/data/updates.json`
      : '';
    const existingTags = [...new Set(d.updates.map((u) => u.tag).filter(Boolean))];

    $('#app').innerHTML = `<div class="wrap narrow">
      <h1>Duyuru yazın</h1>
      <p class="lede">Formu doldurun, sonucu kopyalayın ve <code>data/updates.json</code> dosyasına yapıştırın. Hiçbir şey bir yere gönderilmez; bu sayfa yalnızca metni biçimlendirir.</p>
      <form class="card form" id="post-form" autocomplete="off">
        <label>Başlık<input name="title" required maxlength="120" placeholder="Ocak buluşması 16'sına alındı"></label>
        <div class="row">
          <label>Tarih<input name="date" type="date" required value="${todayInTz(State.tz)}"></label>
          <label>Konu<input name="tag" list="tags" placeholder="Anket, Kitaplar, Buluşma…"><datalist id="tags">${existingTags.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
        </div>
        <label>Mesaj<textarea name="body" rows="7" required placeholder="Paragraflar arasında bir boş satır bırakın. Bağlantılar otomatik olarak tıklanabilir olur."></textarea></label>
        <label class="check"><input type="checkbox" name="pinned"> Önemli olarak işaretle</label>
      </form>

      <h2>Bunu kopyalayın</h2>
      <pre class="code" id="out" tabindex="0"></pre>
      <div class="btn-row"><button class="btn btn-primary" type="button" id="copy-json">Kopyala</button>
        ${editUrl ? `<a class="btn" href="${esc(editUrl)}" target="_blank" rel="noopener noreferrer">updates.json dosyasını GitHub'da açın</a>` : ''}</div>
      <ol class="steps">
        <li><span><strong>updates.json dosyasını GitHub'da açın</strong> düğmesine tıklayın (düğme yoksa <code>data/club.json</code> içindeki <code>repo</code> alanını doldurun) ve giriş yapın.</span></li>
        <li><span>İlk satırdaki ilk <code>[</code> işaretinin hemen sonrasına tıklayın, Enter'a basın ve yapıştırın.</span></li>
        <li><span><strong>Commit changes</strong> düğmesine tıklayın. Site bir iki dakika içinde güncellenir.</span></li>
        <li><span>Duyurular sayfasını açın, yazınızdaki <strong>WhatsApp'ta paylaş</strong> düğmesini kullanın ve gruba gönderin.</span></li>
      </ol>
      <p class="muted">Yapıştırdığınız bloğun sonunda virgül var. Ardından başka duyurular geldiği sürece bu doğrudur.</p>
    </div>`;

    const form = $('#post-form');
    const out = $('#out');
    const render = () => {
      const f = new FormData(form);
      const title = String(f.get('title') || '').trim();
      const date = String(f.get('date') || '');
      const obj = {
        id: slugify(title + '-' + date),
        date,
        tag: String(f.get('tag') || '').trim(),
        pinned: f.get('pinned') === 'on',
        title,
        body: String(f.get('body') || '').replace(/\r\n/g, '\n').trim(),
      };
      out.textContent = JSON.stringify(obj, null, 2).replace(/^/gm, '  ') + ',';
    };
    form.addEventListener('input', render);
    render();
    $('#copy-json').addEventListener('click', () => copyText(out.textContent));
  }

  /* ---------- okuma falı ---------- */
  /* One card per month. data/cards.json holds only released cards: the repo is public,
     so never commit a card before its month. No card for this month = nothing is shown. */
  const FAL_BACK = 'assets/img/cards/arka.svg';
  function falCard(data) {
    if (!data) return '';
    const now = todayInTz(State.tz).slice(0, 7);
    const c = (data.cards || []).find((x) => x.month === now);
    if (!c) return '';
    const m = new Date(now + '-15T12:00:00Z').toLocaleDateString(LOCALE, { month: 'long', timeZone: 'UTC' });
    return `<button type="button" class="fal-peek" aria-haspopup="dialog" aria-label="${esc(m)} falına bak">
        <img src="${FAL_BACK}" width="300" height="480" alt=""><span>Falına bak</span></button>
      <dialog class="fal-dialog" aria-label="${esc(m)} okuma falı">
        <p class="fal-baslik">${esc(m)} falın</p>
        <div class="fal-kapali">
          <button type="button" class="fal-cevir" aria-label="Kartı çevir"><img src="${FAL_BACK}" width="300" height="480" alt=""></button>
          <p>Karta dokun, falın açılsın.</p>
        </div>
        <div class="fal-acik" aria-live="polite" hidden><div class="fal-kart"><div class="fal-cerceve">
          <p class="fal-num">${esc(c.num)}</p>
          <img src="${esc(c.art)}" width="440" height="300" alt="${esc(c.alt)}">
          <p class="fal-ad">${esc(c.name)}</p>
          <p class="fal-soru">${esc(c.question)}</p>
          ${c.hint ? `<p class="fal-ipucu">${esc(c.hint)}</p>` : ''}
          <p class="fal-alt">Kehanet yok, soru var.</p>
        </div></div></div>
        <button type="button" class="fal-kapat">Kapat</button>
      </dialog>`;
  }
  document.addEventListener('click', (e) => {
    const dialog = document.querySelector('.fal-dialog');
    if (!dialog) return;
    if (e.target.closest('.fal-peek')) dialog.showModal();
    else if (e.target.closest('.fal-cevir')) {
      dialog.querySelector('.fal-kapali').hidden = true;
      dialog.querySelector('.fal-acik').hidden = false;
      dialog.querySelector('.fal-kapat').focus();
    } else if (e.target.closest('.fal-kapat') || e.target === dialog) dialog.close();
  });

  /* ---------- global interactions ---------- */
  let toastTimer;
  function toast(msg) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      ta.remove();
    }
    toast('Kopyalandı');
  }

  document.addEventListener('click', (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) { copyText(copy.dataset.copy); return; }
    const ics = e.target.closest('[data-ics]');
    if (ics) {
      const m = State.upcoming[Number(ics.dataset.ics)];
      if (m) downloadFile(`${slugify(m.title)}.ics`, buildICS([m], State.club, State.tz), 'text/calendar;charset=utf-8');
    }
  });

  /* ---------- boot ---------- */
  async function boot() {
    const page = document.body.dataset.page;
    try {
      const [club, meetings, books, updates] = await Promise.all([
        loadJSON('data/club.json'),
        loadJSON('data/meetings.json'),
        loadJSON('data/books.json'),
        loadJSON('data/updates.json'),
      ]);
      State.club = club;
      State.tz = validTz(club.timezone || 'UTC');
      const fixed = meetings.filter((m) => m && m.date);
      State.all = fixed.sort((a, b) => meetingTimes(a, State.tz).start - meetingTimes(b, State.tz).start);
      State.upcoming = State.all.filter((m) => meetingTimes(m, State.tz).end > Date.now());
      const today = todayInTz(State.tz);
      State.polls = meetings.filter((m) => m && !m.date && m.poll && (!m.poll.deadline || m.poll.deadline >= today));

      const titles = { home: '', updates: 'Duyurular', books: 'Kitaplar', themes: 'Temalar', library: 'Dijital Kitaplık', start: 'Nasıl katılırım?', admin: 'Duyuru yazın' };
      document.title = titles[page] ? `${titles[page]} · ${club.name}` : club.name;
      renderChrome(club, page, placeholdersLeft(club, meetings));

      const data = { club, books, updates: Array.isArray(updates) ? updates : [] };
      /* loaded only where it is used, so a typo in it cannot break the other pages */
      if (page === 'themes') data.themes = await loadJSON('data/themes.json');
      if (page === 'home') data.cards = await loadJSON('data/cards.json').catch(() => null);
      ({ home: pageHome, updates: pageUpdates, books: pageBooks, themes: pageThemes, library: pageLibrary, start: pageStart, admin: pageAdmin }[page] || pageHome)(data);
    } catch (err) {
      console.error(err);
      if (!$('#site-header').innerHTML) $('#site-header').innerHTML = '<div class="wrap bar"><span class="brand">Kitap kulübü</span></div>';
      showError(err);
    }
  }

  /* The form opens in a new tab and ends on Google's own "thank you" page, so people used to stop there.
     Once the form link is clicked, this bar waits in the tab they come back to and points to step 2. */
  function joinFollowUp(club) {
    const group = safeUrl(club.whatsappGroupLink);
    if (!group || !safeUrl(club.joinFormLink)) return;
    document.addEventListener('click', (e) => {
      if (!e.target.closest || !e.target.closest('a[data-join-form]') || document.getElementById('join-next')) return;
      const bar = document.createElement('div');
      bar.id = 'join-next';
      bar.setAttribute('role', 'status');
      bar.innerHTML = `<p><strong>Formu gönderdiniz mi?</strong> Son adım: WhatsApp topluluğuna katılma isteği gönderin. Yönetici onayıyla topluluğa girersiniz.</p>
        <div class="btn-row"><a class="btn btn-primary btn-small" href="${esc(group)}" target="_blank" rel="noopener noreferrer">WhatsApp topluluğuna katılma isteği${extMark(group)}</a><button type="button" class="btn btn-small" data-close>Kapat</button></div>`;
      bar.querySelector('[data-close]').addEventListener('click', () => bar.remove());
      document.body.appendChild(bar);
    });
  }

  boot().then(() => { if (State.club) joinFollowUp(State.club); });
})();
