/* Phones and tablets only: page shortcuts, a back-to-top button and open/close sections.
   Active only below 900px wide, and undone if the window gets wider (a rotated tablet).
   Runs after app.js has drawn the page. */
(() => {
  'use strict';
  const narrow = matchMedia('screen and (max-width: 899px)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = calm ? 'auto' : 'smooth';
  const app = document.getElementById('app');
  const page = document.body.dataset.page;

  /* Move a heading and what belongs to it into a closed <details> */
  function fold(heading, rest) {
    const box = document.createElement('details');
    box.className = 'm-fold';
    const summary = document.createElement('summary');
    heading.before(box);
    summary.append(heading);
    box.append(summary, ...rest);
  }

  function siblingsUntil(el, stop) {
    const out = [];
    for (let n = el.nextElementSibling; n && !n.matches(stop); n = n.nextElementSibling) out.push(n);
    return out;
  }

  function foldSections() {
    if (page === 'start') {
      /* the meeting card stays open; lists and the poster open on tap */
      app.querySelectorAll('.two-up section').forEach((s) => {
        const h = s.querySelector(':scope > h2');
        if (h && !s.querySelector('.meeting, .poll, .card')) fold(h, siblingsUntil(h, 'h2'));
      });
    }
    if (page === 'library') {
      const heads = [...app.querySelectorAll('.dl-body > h2.dl-h')];
      heads.slice(1).forEach((h) => fold(h, siblingsUntil(h, 'h2, details')));   /* previews stay visible */
    }
  }

  function shortcuts() {
    if (!['home', 'start', 'library'].includes(page)) return;   /* Kitaplar and Temalar have their own */
    const heads = [...app.querySelectorAll('h2')].filter((h) => !h.closest('.commit, dialog'));
    if (heads.length < 2) return;
    const nav = document.createElement('nav');
    nav.className = 'wrap m-toc';
    nav.setAttribute('aria-label', 'Bu sayfada');
    heads.forEach((h) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = h.textContent.replace(/\?$/, '');
      b.addEventListener('click', () => {
        const box = h.closest('details');
        if (box) box.open = true;
        (box && box.classList.contains('m-fold') ? box : h).scrollIntoView({ block: 'start', behavior });
      });
      nav.append(b);
    });
    const anchor = app.querySelector(page === 'home' ? '.hero' : '.page-top');
    if (!anchor) return;
    if (page !== 'home') nav.classList.remove('wrap');   /* already inside the page's .wrap */
    anchor.after(nav);
  }

  function backToTop() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'm-top';
    b.textContent = '↑';
    b.setAttribute('aria-label', 'Sayfanın başına dön');
    b.addEventListener('click', () => window.scrollTo({ top: 0, behavior }));
    document.body.append(b);
    b.hidden = scrollY < innerHeight;
  }

  addEventListener('scroll', () => {
    const b = document.querySelector('.m-top');
    if (b) b.hidden = scrollY < innerHeight;
  }, { passive: true });

  /* Tapping a menu link or outside the menu closes it */
  document.addEventListener('click', (e) => {
    const bar = document.querySelector('#site-header .bar.open');
    if (bar && !e.target.closest('.menu-btn') && (e.target.closest('nav a') || !e.target.closest('#site-header'))) {
      bar.classList.remove('open');
      bar.querySelector('.menu-btn').setAttribute('aria-expanded', 'false');
    }
  });

  /* Wide again: take everything out, so the page is exactly the laptop page */
  function restore() {
    document.querySelectorAll('.m-toc, .m-top').forEach((el) => el.remove());
    document.querySelectorAll('.m-fold').forEach((box) => {
      const [summary, ...rest] = box.children;
      box.replaceWith(...summary.childNodes, ...rest);
    });
  }

  let on = false;
  const ready = () => app.querySelector('.hero, .page-top');

  function update() {
    if (!ready() || on === narrow.matches) return;
    on = narrow.matches;
    if (!on) { restore(); return; }
    foldSections();
    shortcuts();
    backToTop();
  }

  narrow.addEventListener('change', update);
  /* print the full page, with nothing folded away */
  addEventListener('beforeprint', () => { if (on) { restore(); on = false; } });
  addEventListener('afterprint', update);
  if (ready()) update();
  else new MutationObserver((_, watcher) => { if (ready()) { watcher.disconnect(); update(); } }).observe(app, { childList: true });
})();
