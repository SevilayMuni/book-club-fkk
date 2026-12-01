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
    { id: 'updates', href: 'updates.html', label: 'Duyurular' },
    { id: 'books', href: 'books.html', label: 'Kitaplar' },
    { id: 'start', href: 'start.html', label: 'Buradan başlayın' },
  ];

  /* Decorative flower and sparkles for the hero (purely visual) */
  const SPARK = (fill) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 0C22 12 28 18 40 20 28 22 22 28 20 40 18 28 12 22 0 20 12 18 18 12 20 0Z" fill="${fill}" stroke="#2F323A" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const FLOWER = `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#F7ACCF" stroke="#77567A" stroke-width="2.5">${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => `<ellipse cx="50" cy="22" rx="13" ry="21" transform="rotate(${a} 50 50)"/>`).join('')}</g><circle cx="50" cy="50" r="13" fill="#F7DBA7" stroke="#77567A" stroke-width="2.5" stroke-dasharray="3 3"/></svg>`;
  const HERO_DECO = `<div class="deco deco-flower">${FLOWER}</div><div class="deco deco-star-a">${SPARK('#77567A')}</div><div class="deco deco-star-b">${SPARK('#FF0035')}</div><div class="deco deco-star-c">${SPARK('#F7DBA7')}</div>`;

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

  function joinButton(club, cls = 'btn btn-cta btn-lg') {
    const url = safeUrl(club.joinFormLink);
    return url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(club.joinLabel || 'Katılım isteği gönderin')}</a>` : '';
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
    if (!parts.length) {
      parts.push(`<article class="card"><p class="label">Sıradaki buluşma</p><h3>Henüz planlanmadı</h3><p class="muted">Yeni tarihler ve anketler Duyurular sayfasında paylaşılır.</p></article>`);
    }
    return `<div class="stack">${parts.join('')}</div>`;
  }

  function sortUpdates(list) {
    return list
      .filter((u) => u && u.title && u.date)
      .map((u) => ({ ...u, id: u.id || slugify(u.title + '-' + u.date) }))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.date).localeCompare(String(a.date)));
  }

  function updateCard(u, full) {
    const url = pageUrl('updates.html', u.id);
    const wa = 'https://wa.me/?text=' + encodeURIComponent(`${u.title}\n${url}`);
    const first = String(u.body || '').split(/\n{2,}/)[0] || '';
    const excerpt = first.length > 170 ? first.slice(0, 170).replace(/\s+\S*$/, '') + '…' : first;
    return `<article class="card update${u.pinned ? ' pinned' : ''}" id="${esc(u.id)}" data-tag="${esc(u.tag || '')}">
      <p class="label">${u.pinned ? '<span class="badge badge-accent">Sabitlenmiş</span> ' : ''}${u.tag ? `<span class="tag">${esc(u.tag)}</span> ` : ''}<time datetime="${esc(u.date)}">${fmtDate(u.date)}</time></p>
      <h3>${full ? esc(u.title) : `<a href="updates.html#${esc(u.id)}">${esc(u.title)}</a>`}</h3>
      ${full ? `<div class="prose">${bodyHTML(u.body)}</div>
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
        <nav aria-label="Ana menü"><ul>${nav}</ul></nav>
      </div>`;
    const mail = club.contactEmail ? safeUrl('mailto:' + club.contactEmail) : '';
    $('#site-footer').innerHTML = `<div class="wrap foot">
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
  function perksHTML(club) {
    const list = (club.perks || []).filter(Boolean);
    return list.length ? `<ul class="perks" aria-label="Kulüp hakkında">${list.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  }

  function commitmentHTML(club, id) {
    const c = club.commitment;
    if (!c || !c.title) return '';
    const points = (c.points || []).filter(Boolean);
    return `<div class="commit" role="region" aria-labelledby="${id}">
        <h2 id="${id}">${esc(c.title)}</h2>
        ${c.text ? `<p>${esc(c.text)}</p>` : ''}
        ${points.length ? `<ul class="commit-points">${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      </div>`;
  }

  function pageHome(d) {
    const { club, books } = d;
    const current = books.find((b) => b.status === 'current');
    const lastRead = books.find((b) => b.status === 'past');   /* list newest first */
    const feature = current || lastRead;
    const next = books.find((b) => b.status === 'next');
    const readCount = books.filter((b) => b.status === 'past' || b.status === 'current').length;
    const updates = sortUpdates(d.updates).slice(0, 3);

    const featureCard = feature
      ? `<article class="card now-reading">
          ${coverHTML(feature)}
          <div>
            <p class="label">${current ? 'Şu an okuyoruz' : 'Son okuduğumuz kitap'}</p>
            <h3>${esc(feature.title)}</h3>
            <p class="byline">${esc(feature.author)}</p>
            ${current && feature.finishBy ? `<p class="when">Bitirme tarihi: ${fmtDate(feature.finishBy)}</p>` : ''}
            <p class="muted">${esc(feature.blurb || '')}</p>
            <p><a href="books.html#${esc(bookId(feature))}">Kitap kartı, tartışma soruları ve okuma günlüğü →</a></p>
          </div>
        </article>`
      : `<article class="card"><p class="label">Şu an okuyoruz</p><h3>Yakında duyurulacak</h3><p class="muted">Sıradaki kitap için Duyurular sayfasına göz atın.</p></article>`;

    const stats = [
      club.memberCount ? `<li><strong>${esc(club.memberCount)}</strong> okur</li>` : '',
      readCount ? `<li><strong>${readCount}</strong> kitap</li>` : '',
      '<li>Çevrimiçi buluşma</li>',
    ].join('');

    const join = joinButton(club);
    $('#app').innerHTML = `
      <section class="hero">${HERO_DECO}<div class="wrap">
        <h1>${esc(club.name)}</h1>
        <p class="slogan">${esc(club.tagline || '')}</p>
        <p class="lede">${esc(club.about || '')}</p>
        ${perksHTML(club)}
        ${join && club.joinQuestion ? `<p class="ask">${esc(club.joinQuestion)}</p>` : ''}
        <div class="btn-row">${join}<a class="btn btn-lg" href="start.html">Nasıl işliyoruz?</a></div>
        ${join && club.joinNote ? `<p class="join-note">${esc(club.joinNote)} <a href="start.html#katilim">Adımları görün →</a></p>` : ''}
        <ul class="stats">${stats}</ul>
      </div></section>
      ${commitmentHTML(club, 'taahhut') ? `<section class="wrap commit-wrap">${commitmentHTML(club, 'taahhut')}</section>` : ''}
      <section class="wrap grid-2" aria-label="Bu ay">${featureCard}${meetingColumn()}</section>
      ${(club.highlights || []).length ? `<section class="wrap" aria-labelledby="neler"><h2 id="neler">Kulüpte neler var?</h2>
        <div class="tiles">${club.highlights.map((h) => `<div class="tile"><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div></section>` : ''}
      <section class="wrap" aria-labelledby="latest">
        <div class="section-head"><h2 id="latest">Son duyurular</h2><a href="updates.html">Tüm duyurular →</a></div>
        <div class="stack">${updates.length ? updates.map((u) => updateCard(u, false)).join('') : '<p class="muted">Henüz duyuru yok.</p>'}</div>
      </section>
      ${next ? `<section class="wrap" aria-labelledby="upnext"><h2 id="upnext">Sıradaki kitap</h2>
        <article class="card next-book">${coverHTML(next, 'small')}<div><h3>${esc(next.title)}</h3><p class="byline">${esc(next.author)}</p><p class="muted">${esc(next.blurb || '')}</p>${next.finishBy ? `<p class="when">Bitirme tarihi: ${fmtDate(next.finishBy)}</p>` : ''}</div></article></section>` : ''}
    `;
  }

  function pageUpdates(d) {
    const list = sortUpdates(d.updates);
    const tags = [...new Set(list.map((u) => u.tag).filter(Boolean))];
    $('#app').innerHTML = `<div class="wrap narrow">
      <h1>Duyurular</h1>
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
    return `<details class="journal" data-journal="${esc(bookId(b))}" data-title="${esc(b.title)}" data-author="${esc(b.author || '')}" data-plan="${required}">
      <summary>Okuma günlüğüm <span class="muted j-summary"></span></summary>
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
    if (sum) sum.textContent = bits.length ? `· ${bits.join(' · ')}` : '· plan, not ve puan';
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

  /* ---- journal card: a picture in the poster's colours that members can save or share ---- */
  const CARD_W = 1080;
  const CARD_MAX_LINES = 70;
  const POSTER = { violet: '#4831a3', violetDark: '#2f2a5a', blue: '#296ffd', pink: '#f952ac', pinkSoft: '#f9a6d6', yellow: '#ffd33e', lilac: '#f6f0ff', paper: '#fff4f3', muted: '#6b5fa8' };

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

  function cardFlower(ctx, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineWidth = Math.max(3, r * 0.045);
    ctx.strokeStyle = '#6a2f8f';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.62, r * 0.3, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 ? '#fb8fcb' : '#f66bb8';
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#c8f23a';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function cardSparkle(ctx, cx, cy, r, fill) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx, cy, cx + r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + r);
    ctx.quadraticCurveTo(cx, cy, cx - r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - r);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, r * 0.09);
    ctx.strokeStyle = '#6a2f8f';
    ctx.stroke();
    ctx.restore();
  }

  function cardHeart(ctx, cx, cy, s, fill) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s, -s * 0.1, -s * 0.5, -s * 0.8, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.5, -s * 0.8, s, -s * 0.1, 0, s * 0.35);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6a2f8f';
    ctx.stroke();
    ctx.restore();
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    String(text).split(/\r?\n/).forEach((para) => {
      if (!para.trim()) { out.push(''); return; }
      let line = '';
      para.trim().split(/\s+/).forEach((word) => {
        let w = word;
        while (ctx.measureText(w).width > maxW) {      /* a single very long word */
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

  /* One function does both jobs: with draw=false it only measures, with draw=true it paints. */
  function paintCard(ctx, d, draw, cardH) {
    const W = CARD_W;
    const P = 48;                      /* page margin */
    const cardX = P, cardW = W - P * 2, pad = 56, textW = cardW - pad * 2;
    const cardTop = 200;
    const cx = W / 2;
    let y = cardTop + 60;

    const text = (str, x, yy, font, color, align = 'left') => {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
      ctx.fillText(str, x, yy);
    };
    const chip = (label, yy) => {
      ctx.font = '700 32px "Baloo 2", "Nunito", sans-serif';
      const w = ctx.measureText(label).width + 56;
      if (draw) {
        roundRectPath(ctx, cardX + pad, yy, w, 56, 28);
        ctx.fillStyle = POSTER.yellow; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = POSTER.violet; ctx.stroke();
        text(label, cardX + pad + 28, yy + 39, '700 32px "Baloo 2", "Nunito", sans-serif', '#4f438e');
      }
      return 56;
    };

    if (draw) {
      /* page background: the poster's pink to peach to lilac */
      const g = ctx.createLinearGradient(0, 0, 0, d.height);
      g.addColorStop(0, '#f1b0df'); g.addColorStop(0.16, '#f8c9ed'); g.addColorStop(0.5, '#ebc4e8');
      g.addColorStop(0.8, '#eddecd'); g.addColorStop(1, '#c9b9dc');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, d.height);
      /* decorations behind the card */
      cardFlower(ctx, 70, 70, 150);
      cardFlower(ctx, W - 40, d.height - 60, 140);
      cardSparkle(ctx, W - 150, 80, 46, '#ffd33e');
      cardSparkle(ctx, 260, 150, 26, '#fff3b0');
      cardSparkle(ctx, 110, d.height - 120, 40, '#ffd33e');
      cardHeart(ctx, W - 260, 140, 34, '#ff7ac0');
      /* club name above the card */
      text('Kız Kıza Kitap Kulübü', cx + 3, 118 + 3, '800 54px "Baloo 2", "Nunito", sans-serif', POSTER.pinkSoft, 'center');
      text('Kız Kıza Kitap Kulübü', cx, 118, '800 54px "Baloo 2", "Nunito", sans-serif', '#492cc5', 'center');
      /* card with the poster's pink offset shadow */
      roundRectPath(ctx, cardX + 14, cardTop + 14, cardW, cardH, 48);
      ctx.fillStyle = POSTER.pink; ctx.fill();
      roundRectPath(ctx, cardX, cardTop, cardW, cardH, 48);
      ctx.fillStyle = POSTER.paper; ctx.fill();
      ctx.lineWidth = 7; ctx.strokeStyle = POSTER.violet; ctx.stroke();
    }

    /* pill: "Okuma günlüğüm" */
    ctx.font = '700 34px "Baloo 2", "Nunito", sans-serif';
    const pillW = ctx.measureText('Okuma günlüğüm').width + 72;
    if (draw) {
      roundRectPath(ctx, cx - pillW / 2, y, pillW, 62, 31);
      ctx.fillStyle = '#5135c5'; ctx.fill();
      text('Okuma günlüğüm', cx, y + 44, '700 34px "Baloo 2", "Nunito", sans-serif', '#ffffff', 'center');
    }
    y += 62 + 28;

    /* book title: blue to violet with a pink shadow, like the poster */
    ctx.font = '800 76px "Baloo 2", "Nunito", sans-serif';
    const titleLines = wrapLines(ctx, d.title, textW);
    const titleH = titleLines.length * 86;
    if (draw) {
      const tg = ctx.createLinearGradient(0, y, 0, y + titleH);
      tg.addColorStop(0, POSTER.blue); tg.addColorStop(1, '#492cc5');
      titleLines.forEach((ln, i) => {
        const base = y + 68 + i * 86;
        text(ln, cx + 5, base + 5, '800 76px "Baloo 2", "Nunito", sans-serif', POSTER.pinkSoft, 'center');
        text(ln, cx, base, '800 76px "Baloo 2", "Nunito", sans-serif', tg, 'center');
      });
    }
    y += titleH + 8;
    if (d.author) {
      if (draw) text(d.author, cx, y + 36, '700 38px Nunito, sans-serif', '#4f438e', 'center');
      y += 60;
    }
    y += 24;

    /* reading plan */
    if (d.plan.length) {
      const req = d.plan.filter((p) => !p.optional);
      const doneReq = req.filter((p) => p.done).length;
      y += chip(req.length ? `Okuma planım · ${doneReq}/${req.length} bölüm okundu` : 'Okuma planım', y) + 20;
      d.plan.forEach((p) => {
        ctx.font = '700 33px Nunito, sans-serif';
        const labelLines = wrapLines(ctx, p.label + (p.optional ? ' (isteğe bağlı)' : ''), textW - 64);
        ctx.font = '400 27px Nunito, sans-serif';
        const metaLines = p.meta ? wrapLines(ctx, p.meta, textW - 64) : [];
        const h = labelLines.length * 44 + metaLines.length * 36 + 12;
        if (draw) {
          roundRectPath(ctx, cardX + pad, y + 4, 38, 38, 10);
          ctx.fillStyle = p.done ? POSTER.violet : '#ffffff'; ctx.fill();
          ctx.lineWidth = 4; ctx.strokeStyle = POSTER.violet; ctx.stroke();
          if (p.done) {
            ctx.beginPath(); ctx.moveTo(cardX + pad + 9, y + 24); ctx.lineTo(cardX + pad + 17, y + 32); ctx.lineTo(cardX + pad + 30, y + 15);
            ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#ffffff'; ctx.stroke();
          }
          let ly = y + 36;
          labelLines.forEach((ln) => { text(ln, cardX + pad + 64, ly, '700 33px Nunito, sans-serif', POSTER.violetDark); ly += 44; });
          metaLines.forEach((ln) => { text(ln, cardX + pad + 64, ly - 6, '400 27px Nunito, sans-serif', POSTER.muted); ly += 36; });
        }
        y += h;
      });
      y += 20;
    }

    /* notes */
    JOURNAL_FIELDS.forEach((f) => {
      const raw = d.entry[f].trim();
      if (!raw) return;
      y += chip(JOURNAL_LABELS[f], y) + 14;
      ctx.font = '400 32px Nunito, sans-serif';
      let lines = wrapLines(ctx, raw, textW - 56);
      if (lines.length > CARD_MAX_LINES) lines = lines.slice(0, CARD_MAX_LINES).concat(['… (devamı için "Notlarımı kopyala")']);
      const boxH = lines.length * 46 + 44;
      if (draw) {
        roundRectPath(ctx, cardX + pad, y, textW, boxH, 28);
        ctx.fillStyle = POSTER.lilac; ctx.fill();
        lines.forEach((ln, i) => text(ln, cardX + pad + 28, y + 52 + i * 46, '400 32px Nunito, sans-serif', POSTER.violetDark));
      }
      y += boxH + 32;
    });

    /* score comes last */
    if (d.entry.score !== '') {
      y += chip('Puanım', y) + 24;
      if (draw) {
        const r = 92;
        ctx.beginPath(); ctx.arc(cx + 8, y + r + 8, r, 0, Math.PI * 2); ctx.fillStyle = POSTER.yellow; ctx.fill();
        const sg = ctx.createLinearGradient(0, y, 0, y + r * 2);
        sg.addColorStop(0, '#ff6fbd'); sg.addColorStop(1, '#f2218f');
        ctx.beginPath(); ctx.arc(cx, y + r, r, 0, Math.PI * 2); ctx.fillStyle = sg; ctx.fill();
        ctx.lineWidth = 7; ctx.strokeStyle = POSTER.violet; ctx.stroke();
        text(fmtScore(d.entry.score), cx, y + r + 6, '800 78px "Baloo 2", "Nunito", sans-serif', '#ffffff', 'center');
        text('/ 10', cx, y + r + 50, '700 34px "Baloo 2", "Nunito", sans-serif', '#ffffff', 'center');
      }
      y += 92 * 2 + 24;
    }

    const cardBottom = y + 20;
    /* footer under the card */
    const footTop = cardBottom + 14 + 40;
    if (draw) {
      text('Sayfalar çevrilsin, sohbet coşsun!', cx, footTop + 30, '800 40px "Baloo 2", "Nunito", sans-serif', '#e0218f', 'center');
      ctx.save();
      ctx.translate(cx, footTop + 100); ctx.rotate(-0.06);
      roundRectPath(ctx, -62, -30, 124, 60, 30); ctx.fillStyle = '#5135c5'; ctx.fill();
      text('FKK', 0, 13, 'italic 800 38px "Baloo 2", "Nunito", sans-serif', '#ffffff', 'center');
      ctx.restore();
    }
    return { cardH: cardBottom - cardTop, height: footTop + 170 };
  }

  async function journalCardBlob(box) {
    try {
      await Promise.all(['800 60px "Baloo 2"', '700 34px "Baloo 2"', '400 30px Nunito', '700 30px Nunito'].map((f) => document.fonts.load(f, 'ğüşıöçĞÜŞİÖÇ')));
    } catch { /* fall back to system fonts */ }
    const d = {
      title: box.dataset.title, author: box.dataset.author, entry: journalRead(box),
      plan: journalPlanItems(box), height: 0,
    };
    if (!d.plan.some((p) => p.done) && d.plan.length === 1) d.plan = [];     /* "Kitabı bitirdim" only when ticked */
    const probe = document.createElement('canvas').getContext('2d');
    const m = paintCard(probe, d, false, 0);
    d.height = m.height;
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = Math.min(m.height, 14000);
    paintCard(canvas.getContext('2d'), d, true, m.cardH);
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

  /* Discussion questions: group 1 is free of plot details (for everyone); group 2 discusses the plot (only for people who finished). */
  function questionsHTML(b) {
    const first = (b.questions || []).filter(Boolean);
    const after = (b.questionsAfter || []).filter(Boolean);
    if (!first.length && !after.length) return '';
    return `<details class="questions"><summary>Tartışma soruları</summary>
      <p class="muted">Buluşmada konuşabileceğimiz sorular iki gruba ayrıldı. Aklınıza gelenleri aşağıdaki okuma günlüğüne not edebilirsiniz.</p>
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
    const materials = (b.materials || []).filter((m) => m && safeUrl(m.image));
    const sessions = (b.sessions || []).filter((x) => x && x.date);
    return `<article class="card book-detail" id="${esc(bookId(b))}">
      <div class="book-head">
        ${coverHTML(b, 'large')}
        <div>
          <h3>${esc(b.title)}</h3>
          <p class="byline">${esc(b.author)}${b.pages ? ` · ${esc(b.pages)} sayfa` : ''}</p>
          ${b.month ? `<p class="muted">${esc(b.month)}</p>` : ''}
          ${ratingHTML(b.rating)}
          ${b.finishBy && b.status !== 'past' ? `<p class="when">Bitirme tarihi: ${fmtDate(b.finishBy)}</p>` : ''}
          <p>${esc(b.blurb || '')}</p>
          ${link ? `<p><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Kitabı nereden bulabilirim →</a></p>` : ''}
        </div>
      </div>
      ${sessions.length ? `<h4>Buluşmalar</h4>${b.sessionsNote ? `<p class="muted">${esc(b.sessionsNote)}</p>` : ''}<ul class="sessions">${sessions.map((x) => `<li>${x.label ? `<strong>${esc(x.label)}</strong> · ` : ''}${esc(fmtSession(x))}</li>`).join('')}</ul>` : ''}
      ${kunye.length ? `<h4>Künye</h4><table class="kunye"><tbody>${kunye.map((r) => `<tr><th scope="row">${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table>` : ''}
      ${questionsHTML(b)}
      ${journalHTML(b)}
      ${materials.length ? `<h4>Tanıtıcı kitap kartı ve ekler</h4><div class="materials">${materials.map((m) => `<figure>
          <a href="${esc(safeUrl(m.image))}" target="_blank" rel="noopener noreferrer"><img src="${esc(safeUrl(m.image))}" alt="${esc(m.alt || m.title || '')}" loading="lazy"></a>
          <figcaption>${esc(m.title || '')} <span class="muted">(büyütmek için tıklayın)</span></figcaption></figure>`).join('')}</div>` : ''}
    </article>`;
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
      <p><a href="${esc(embed)}" target="_blank" rel="noopener noreferrer">Listeyi yeni sekmede açın →</a></p>
      ${suggest ? `<p class="callout">Aklınızda bir kitap mı var? <a href="${esc(suggest)}" target="_blank" rel="noopener noreferrer">Siz de önerin →</a></p>` : ''}` : '';

    $('#app').innerHTML = `<div class="wrap narrow">
      <h1>Kitaplar</h1>
      <p class="lede">Her kitap için bir tanıtıcı kitap kartı hazırlıyoruz: yazar ve tarihsel bağlam, spoilersız özet, karakterler ve künye. Kartlara kitaba başlamadan önce rahatça bakabilirsiniz. Her kitapta kendi okuma günlüğünüzü de tutabilirsiniz: plan, puan, notlar ve aklınızdaki sorular.</p>
      ${current.length ? `<h2>Şu an okuyoruz</h2><div class="stack">${current.map(bookDetail).join('')}</div>` : ''}
      ${next.length ? `<h2>Sıradaki kitaplar</h2><div class="stack">${next.map(bookDetail).join('')}</div>` : ''}
      ${embed ? suggestions : suggest ? `<p class="callout">Aklınızda bir kitap mı var? <a href="${esc(suggest)}" target="_blank" rel="noopener noreferrer">Gelecek aylar için önerin →</a></p>` : ''}
      ${past.length ? `<h2>Okuduğumuz kitaplar</h2><div class="stack">${past.map(bookDetail).join('')}</div>` : ''}
    </div>`;
    initJournals();
    scrollToHash((el) => el.classList.contains('book-detail'));
  }

  /* Join flow: 1) request form, 2) WhatsApp group request, 3) admin approval. */
  function joinSteps(club) {
    const form = joinButton(club, 'btn btn-cta');
    const group = safeUrl(club.whatsappGroupLink);
    if (!form && !group) return '';
    return `<h2 id="katilim">${esc(club.joinQuestion || 'Nasıl katılırım?')}</h2>
      <ol class="steps join-steps">
        <li><strong>Katılım formunu doldurun</strong>
          <span>Formda WhatsApp'ta görünen adınızı ve numaranızı yazın; grup isteğinizi bununla eşleştiriyoruz. Yanıtlarınız bu sitede yayınlanmaz.</span>
          ${form ? `<div class="btn-row">${form}</div>` : ''}</li>
        <li><strong>WhatsApp grubuna katılma isteği gönderin</strong>
          <span>${group ? 'Formu gönderdikten sonra gruba katılma isteği gönderin.' : 'Formu gönderdikten sonra size grup bağlantısı iletilir.'} Gruba giriş yönetici onayıyla olur; formu doldurmayanların istekleri onaylanmaz.</span>
          ${group ? `<div class="btn-row"><a class="btn btn-primary" href="${esc(group)}" target="_blank" rel="noopener noreferrer">WhatsApp grubuna katılma isteği</a></div>` : ''}</li>
        <li><strong>Onaydan sonra gruptasınız</strong>
          <span>Tarih anketleri, kitap duyuruları ve toplantıdan önce Google Meet bağlantısı grupta paylaşılır.</span></li>
      </ol>`;
  }

  function pageStart(d) {
    const { club } = d;
    const poster = safeUrl(club.poster);
    $('#app').innerHTML = `<div class="wrap narrow">
      <h1>Buradan başlayın</h1>
      <p class="lede">${esc(club.about || '')}</p>
      ${club.audience ? `<p>${esc(club.audience)}</p>` : ''}
      ${commitmentHTML(club, 'taahhut')}
      ${joinSteps(club)}

      <h2>Nasıl işliyor?</h2>
      <ol class="steps">${(club.howItWorks || []).map((s) => `<li><strong>${esc(s.title)}</strong><span>${esc(s.text)}</span></li>`).join('')}</ol>

      <h2>İlk haftanız</h2>
      <ul class="checklist">${(club.firstSteps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>

      ${State.polls.length || State.upcoming[0] ? `<h2>Buluşma ve anket</h2>${meetingColumn()}` : ''}

      ${poster ? `<h2>Davet afişi</h2><figure class="poster"><a href="${esc(poster)}" target="_blank" rel="noopener noreferrer"><img src="${esc(poster)}" alt="${esc(club.posterAlt || 'Kulüp davet afişi')}" loading="lazy"></a><figcaption><a href="${esc(poster)}" download>Afişi indirin</a> ve arkadaşlarınızla paylaşın.</figcaption></figure>` : ''}

      ${(club.rules || []).length ? `<h2>Temel kurallar</h2><ul class="plain">${club.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}

      ${(club.faq || []).length ? `<h2>Sorular</h2><div class="faq">${club.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>` : ''}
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
        <label class="check"><input type="checkbox" name="pinned"> En üste sabitle</label>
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

      const titles = { home: '', updates: 'Duyurular', books: 'Kitaplar', start: 'Buradan başlayın', admin: 'Duyuru yazın' };
      document.title = titles[page] ? `${titles[page]} · ${club.name}` : club.name;
      renderChrome(club, page, placeholdersLeft(club, meetings));

      const data = { club, books, updates: Array.isArray(updates) ? updates : [] };
      ({ home: pageHome, updates: pageUpdates, books: pageBooks, start: pageStart, admin: pageAdmin }[page] || pageHome)(data);
    } catch (err) {
      console.error(err);
      if (!$('#site-header').innerHTML) $('#site-header').innerHTML = '<div class="wrap bar"><span class="brand">Kitap kulübü</span></div>';
      showError(err);
    }
  }

  boot();
})();
