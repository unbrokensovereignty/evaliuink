// EVALIU INK, Core only: motion picks R3-2. Page titles rise line by line ("Lines") and a light smooth
// scroll on PC ("Light"). The CSS half is motion-core.css; the page change ("Wipe") is CSS only.
// Squarespace (Core): put this file on the static host next to hero3d.js and load it from
// Settings > Advanced > Code Injection > Footer:
//   <script src="https://<static host>/motion-core.js" defer></script>
// Without this script: titles keep Squarespace's fade, scrolling stays the browser's.
// No reduced-motion fallbacks: the motion is the same for everyone (owner decision, CLAUDE.md).
// Locally this runs before sqs-animations.js (the stand-in for Squarespace's own animations), which then
// gives the split titles its fade classes as Squarespace would; motion-core.css keeps that fade off them.
(() => {
  // iPhones (Safari) often skip the :active press state on a tap unless the page listens for touches.
  // This empty passive listener is enough for every button and link to press in (scale 0.97 and the
  // like), and it never blocks or delays scrolling. If a real iPhone shows live Squarespace already
  // pressing in without it, it can go (its own scripts may add a touch listener).
  document.addEventListener('touchstart', () => {}, { passive: true });

  // ---------------------------------------------------------------------------------------------------
  // 1. Page titles: "Lines"
  // Every big title (page and section titles, not the home wordmark, not names on cards) is split into the
  // lines the browser already drew, each inside its own clip edge, and the lines slide up in reading order
  // the moment any of the title enters the window. When it is done the plain heading is put back, so
  // nothing stays split (resizing, copying, screen readers, the text editor of the preview).
  // Squarespace: Heading 1 / Heading 2 in text blocks sit inside <main id="page">, so the same selector
  // works there (confirm with Inspect). SKIP must match the list in motion-core.css (the hold rule).
  // ---------------------------------------------------------------------------------------------------
  const TITLES = 'main h1:not(.wordmark), main h2';
  // article:not(#page-regions): Squarespace wraps every section of a page in <article id="page-regions">; that one must not skip the titles.
  const SKIP = '.card, li, article:not(#page-regions), figure, dialog, form, .hero--3d';
  const DUR = 700;
  const DELAYS = [0, 70, 130, 180, 220, 250]; // the gaps shrink, so it reads as one wave, not a metronome
  const root = document.documentElement;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Where the browser broke the plain title into lines, read without changing anything (one Range per
  // word). Splitting first and measuring after can re-wrap a title that fits by a hair (seen at 375 wide:
  // "Book a tattoo" went to two lines). A word broken by hyphenation leaves the title plain (it fades).
  function measureLines(h) {
    const node = h.firstChild;
    if (!node || node.nodeType !== 3 || h.childNodes.length !== 1) return null; // plain-text titles only
    const range = document.createRange();
    const lines = [];
    let top = null;
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (rects.length !== 1) return null;
      if (top === null || Math.abs(rects[0].top - top) > 2) { lines.push([]); top = rects[0].top; }
      lines[lines.length - 1].push(m[0]);
    }
    return lines.length ? lines : null;
  }

  // Each line keeps exactly the words it had (white-space: nowrap), so nothing on the page moves.
  // All the titles of a page are split together, in four passes, so the browser lays the page out
  // twice in all instead of twice per title (reading a size after a change forces a fresh layout; the
  // Gallery has six titles over 45 photos): (1) read every title's lines and width, (2) swap them all
  // into lines, (3) read every new width, (4) pin the widths that changed. Returns a Map title -> job.
  function splitAll(hs) {
    const found = [];
    for (const h of hs) { // 1. reads only
      const lines = measureLines(h);
      if (lines) found.push({ h, lines, orig: h.textContent, width: getComputedStyle(h).width, before: h.offsetWidth });
    }
    for (const f of found) { // 2. writes only
      f.h.setAttribute('aria-label', f.orig.replace(/\s+/g, ' ').trim());
      // No text at all between the lines (fix-owner-4, "BOOK A / TATTOO" gap): Squarespace writes its
      // headings with white-space: pre-wrap, so a space between two line blocks was kept and drew an empty
      // line between them until the title was put back. The space that keeps copied text whole sits at the
      // end of each line instead, after the moving words; the line does not wrap (white-space: nowrap in
      // motion-core.css), so that space is dropped at the line end and takes no room.
      f.h.innerHTML = f.lines.map((l, i) => `<span class="rl" aria-hidden="true"><span class="ri" style="--d: ${DELAYS[Math.min(i, DELAYS.length - 1)]}ms">${esc(l.join(' '))}</span>${i < f.lines.length - 1 ? ' ' : ''}</span>`).join('');
      f.h.classList.add('rise');
    }
    // 3. reads only. A title that sizes to its text (a flex item beside a link, as in the gallery's
    // group heads) would shrink to its longest line and let the link move up beside it...
    const shrunk = found.filter((f) => f.h.offsetWidth !== f.before);
    shrunk.forEach((f) => { f.h.style.width = f.width; }); // 4. ...so it keeps its width while it is split.
    const jobs = new Map();
    for (const f of found) jobs.set(f.h, { h: f.h, orig: f.orig, total: DELAYS[Math.min(f.lines.length - 1, DELAYS.length - 1)] + DUR });
    return jobs;
  }

  // Back to the plain heading. Its text is only put back while it still holds its lines: if something else
  // has already written other text into it (locally, the preview's text editor), that text stays. On
  // Squarespace nothing else touches the titles, so this is always the split heading.
  const isSplit = (h) => !!h.querySelector(':scope > .rl');
  const restore = ({ h, orig }) => {
    if (isSplit(h)) h.textContent = orig;
    h.classList.remove('rise', 'play');
    h.removeAttribute('aria-label');
    h.style.removeProperty('width');
    if (!h.getAttribute('style')) h.removeAttribute('style');
  };

  // A late script (on live Squarespace it can arrive after the 4s hold in motion-core.css has run out):
  // a title the visitor can already see is left plain, so it never shows, vanishes and rises again.
  // Titles further down the page still rise when they scroll in. The hold is a CSS animation, so while
  // it runs the title still lists it; once it is over the title no longer does.
  const holding = (h) => (h.getAnimations ? h.getAnimations().some((a) => a.animationName === 'title-hold') : performance.now() < 4000);
  const onScreen = (h) => { const r = h.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };

  function titles() {
    let jobs = new Map();
    try {
      jobs = splitAll([...document.querySelectorAll(TITLES)].filter((h) => !h.closest(SKIP) && (holding(h) || !onScreen(h))));
    } finally {
      root.setAttribute('data-titles', ''); // ends the hold in motion-core.css, split or not
      root.classList.remove('evl-boot'); // hold-boot.js: the stretched hold of the other blocks goes back to its 4s safety
    }
    if (!jobs.size || !('IntersectionObserver' in window)) { jobs.forEach(restore); return; }

    // Play each title once, the moment any of it enters the window (like Squarespace's own trigger).
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const job = jobs.get(e.target);
        jobs.delete(e.target);
        if (!isSplit(e.target)) { restore(job); continue; } // already plain again: nothing to rise
        e.target.classList.add('play');
        setTimeout(() => restore(job), job.total + 50);
      }
    });
    jobs.forEach((job, h) => io.observe(h));

    // A title that has not played yet is measured again when its lines may have moved: the window got
    // narrower or wider, or a web font arrived after the split (Squarespace's fonts load from its servers).
    // All of them put back first, then split again together (same passes as at load).
    const again = () => {
      jobs.forEach((job, h) => { if (!isSplit(h)) { restore(job); jobs.delete(h); io.unobserve(h); } });
      if (!jobs.size) return;
      const waiting = [...jobs.keys()];
      jobs.forEach(restore);
      const next = splitAll(waiting);
      for (const h of waiting) {
        if (next.has(h)) jobs.set(h, next.get(h));
        else { jobs.delete(h); io.unobserve(h); }
      }
    };
    let lastW = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; again(); } });
    document.fonts?.addEventListener?.('loadingdone', again);
  }

  // Tells the head script hold-boot.js that this file runs and will end the stretched hold itself (in titles()),
  // so it does not end it at DOMContentLoaded, before the titles are split (that can be up to 0.7s later).
  window.__evlMotion = true;
  // Measure with the page's own fonts when they are there; wait for them a little at most (a font that
  // arrives later re-splits the titles that have not played yet, see again() above).
  if (!document.fonts || document.fonts.status === 'loaded') titles();
  else Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))]).then(titles);

  // ---------------------------------------------------------------------------------------------------
  // 2. Smooth scroll on PC: "Light" (Lenis 1.3.27, about 6 KB, from esm.sh like three.js)
  // A wheel click glides for about 0.6s and eases to a stop (lerp 0.16; the browser's own scroll settles
  // in about 0.15-0.2s). Tested next to the statue in the R3-1 Core lab (docs/reports/round3-1-core-lab.md):
  // no dropped frames, the pinned statue holds and lets go exactly as without it. What it keeps to:
  // - Only on a computer with a mouse or trackpad. Touch screens keep their own scrolling; Lenis is not even
  //   downloaded there. Not inside a frame either (the preview's phone frame, Squarespace's editor).
  // - It loads only after the statue is live (or has given up), when the browser is idle.
  // - Sideways scrolling stays the browser's own: a wheel or trackpad move that is more sideways than up or
  //   down (or Shift + wheel) is never touched, so swipe sets (scroll-snap rows) and trackpad swipes scroll
  //   and snap as before.
  // - No frame loop runs unless a glide is moving, so the statue's "draw only when something changes" holds.
  // - Any key or click during a glide stops it where it is, so Space, Page Down, End, Tab and the skip link
  //   move the page as before (without this the glide undid them: the page jumped about 780px down and back).
  // - Same-page links (skip link, the gallery's jump links) keep the browser's own jump and focus move.
  // - The photo viewer or any pop-up never scrolls the page behind it.
  // - Boxes with their own scrollbar (the Book form's message box once it holds a long text) keep their own
  //   wheel scrolling: the box scrolls first, and the page glides only once the box is at its end, as without
  //   smooth scroll. Without this the page glided away and the box never moved (R4-4 round 2).
  // ---------------------------------------------------------------------------------------------------
  const LENIS_URL = 'https://esm.sh/lenis@1.3.27';
  const LERP = 0.16;
  const POPUPS = 'dialog, [aria-modal="true"], .gallery-lightbox, .sqs-lightbox'; // Squarespace's viewers: confirm with Inspect

  // Run fn once the statue has started or given up (data-3d ready / static), then when the browser is idle.
  const afterHero = (fn) => {
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
    const hero = document.querySelector('.hero--3d');
    const settled = () => /^(ready|static)$/.test(hero.getAttribute('data-3d') || '');
    if (!hero || settled()) return idle();
    const mo = new MutationObserver(() => { if (settled()) { mo.disconnect(); clearTimeout(t); idle(); } });
    mo.observe(hero, { attributes: true, attributeFilter: ['data-3d'] });
    const t = setTimeout(() => { mo.disconnect(); idle(); }, 10000); // the statue gives up after 8s
  };

  function smooth(Lenis) {
    const lenis = new Lenis({
      lerp: LERP,
      smoothWheel: true,
      syncTouch: false, // touch stays native
      autoRaf: false, // driven below, and only while a scroll is gliding
      anchors: false, // same-page links keep the browser's own jump and focus move
      stopInertiaOnNavigate: true,
      respectReducedMotion: false, // owner decision: motion is the same for everyone
      prevent: (node) => node.matches?.(POPUPS),
      allowNestedScroll: true, // a box that can still scroll that way (a long message) gets the wheel first
      // Sideways (or Shift + wheel): leave the event to the browser, untouched.
      virtualScroll: ({ deltaX, deltaY, event }) => !(event.shiftKey || Math.abs(deltaX) > Math.abs(deltaY)),
    });

    // Frame loop that sleeps when nothing glides. Every glide Lenis starts goes through scrollTo().
    let raf = 0;
    let fresh = true;
    const tick = (t) => {
      raf = 0;
      if (fresh) { lenis.time = t - 1000 / 60; fresh = false; } // first step: one frame, not the time since the last glide
      lenis.raf(t);
      if (lenis.isScrolling === 'smooth') raf = requestAnimationFrame(tick);
      else fresh = true;
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const scrollTo = lenis.scrollTo.bind(lenis);
    lenis.scrollTo = (...args) => { scrollTo(...args); wake(); };

    const halt = () => { if (lenis.isScrolling === 'smooth') lenis.reset(); };
    // A same-page link: drop any glide so the browser's own jump wins.
    document.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href*="#"]');
      if (a && a.pathname === location.pathname && a.hash) lenis.reset();
    }, true);
    // A pop-up opening while the page glides: stop the glide, so the page behind holds still.
    document.addEventListener('focusin', (e) => { if (e.target.closest?.(POPUPS)) lenis.reset(); }, true);
    document.addEventListener('keydown', halt, true);
    document.addEventListener('pointerdown', halt, true);
    window.__evlLenis = lenis; // hero3d.js resets it before jumping to the top when the statue gives up
  }

  if (window.self === window.top && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    afterHero(() => import(LENIS_URL).then(({ default: Lenis }) => smooth(Lenis)).catch(() => {})); // no Lenis (offline, blocked): normal scrolling
  }
})();

// -----------------------------------------------------------------------------------------------------
// 3. Photos wait for their picture (owner 2026-12-13: "some images like gallery photos just appear when you
// scroll far enough, like they're actively loading. I would prefer if they loaded in with your fade")
// A photo's entrance (Emerge on the gallery and Home photos, the flash cards and the flash drawings; Clip on
// the About portrait) starts the moment its block enters the window. On a slow connection, or when the
// visitor scrolls fast, the picture had often not arrived yet: the entrance played over an empty box and the
// picture popped in after it. Now:
// - When a block starts its entrance (Squarespace's own script, or the local stand-in, adds clipIn to it),
//   and a picture in it that is on or near the screen has not loaded yet, the block gets the class evl-wait.
//   motion-core.css keeps a block with that class in its hidden start state.
// - Once each of those pictures has loaded and been decoded (or has failed), the class goes and the block's
//   own entrance plays from its start, so the photo comes into focus with its picture. Safety: the class
//   goes after 6s (15s while a picture is still downloading), so the block never stays hidden. A picture
//   still not there then (a very slow line plus a fast scroll queues many pictures) stays hidden itself
//   while its block plays, and fades in on its own when it arrives (evl-img, below), never a hard pop.
// - A picture with no entrance of its own (or whose block has already played, e.g. a tall gallery block,
//   or a swipe photo swiped into view) that comes into view still loading fades in once it has loaded
//   (classes evl-img and evl-img-wait, same 0.6s blur-to-sharp as Emerge).
// Only the first photo of a swipe set counts for its block (the others sit to the side until swiped).
// Pictures that have already loaded are never held, so on a fast connection nothing changes.
// Squarespace: this file loads from Code Injection > Footer on every page (8.10); the CSS half is section 4
// of motion-core.css (Custom CSS). It works with Squarespace's own lazy loader too: a picture with no
// source yet (data-src) counts as not loaded until its load event.
// No reduced-motion fallbacks (owner decision, CLAUDE.md).
// -----------------------------------------------------------------------------------------------------
(() => {
  if (!('MutationObserver' in window) || !('Promise' in window)) return;
  // ms: a photo waits for its picture this long; if the picture is still downloading then (a slow line, or
  // a wide screen whose fast scroll queued many pictures; R1 devices bug), up to HOLD_LONG in all.
  const HOLD_MAX = 6000;
  const HOLD_LONG = 15000;
  // ms: a picture hidden on its own (below) shows after this long whatever happens, so nothing stays hidden
  // for ever (a request that never answers). 1.5 Mbps and 46 big pictures queued need about 50s.
  const LATE_MAX = 120000;
  const SKIP = '.hero--3d, dialog, [aria-modal="true"]'; // the 3D hero and the photo viewer run their own motion
  const IN = /(^|\s)(clipIn|fadeIn|scaleIn|slideIn|flexIn)(\s|$)/; // Squarespace's "playing" classes
  // A block that has not started its entrance yet (or is waiting here): its photos are covered by it.
  const PENDING = '.preClip:not(.clipIn), .preFade:not(.fadeIn), .preScale:not(.scaleIn), .preSlide:not(.slideIn), .preFlex:not(.flexIn), .evl-wait';

  const loaded = (img) => img.complete && img.naturalWidth > 1; // > 1: a 1px placeholder is not the picture
  const failed = (img) => img.complete && !!img.currentSrc && img.naturalWidth === 0;
  // Resolves once the picture has loaded and been decoded, or has failed. Never rejects.
  const decoded = (img) => (img.decode ? img.decode() : Promise.resolve()).catch(() => {});
  const whenReady = (img) => new Promise((done) => {
    if (loaded(img) || failed(img)) return done();
    const on = (e) => {
      if (e.type === 'load' && !loaded(img)) return; // a placeholder arrived: wait for the real picture
      img.removeEventListener('load', on);
      img.removeEventListener('error', on);
      done();
    };
    img.addEventListener('load', on);
    img.addEventListener('error', on);
  }).then(() => decoded(img));
  // Requested and still arriving (not a picture with no source yet, or a 1px placeholder that has loaded).
  const downloading = (img) => !img.complete && /^(https?:|\/)/.test(img.currentSrc || img.src || '') && navigator.onLine !== false;
  // Resolves when every picture is there (or failed); at HOLD_MAX it lets go unless some are still downloading,
  // and then waits only for those, HOLD_LONG at most. Never rejects, never waits forever.
  const ready = (imgs) => new Promise((done) => {
    let over = false;
    let t1 = 0;
    let t2 = 0;
    const finish = () => { if (!over) { over = true; clearTimeout(t1); clearTimeout(t2); done(); } };
    Promise.all(imgs.map(whenReady)).then(finish, finish);
    t1 = setTimeout(() => {
      const still = imgs.filter(downloading);
      if (!still.length) finish();
      else Promise.all(still.map(whenReady)).then(finish, finish);
    }, HOLD_MAX);
    t2 = setTimeout(finish, HOLD_LONG);
  });

  const firstSlide = (img) => !img.closest('.swipe__slide')?.previousElementSibling;
  const near = (el) => {
    const r = el.getBoundingClientRect();
    return (r.width > 0 || r.height > 0) && r.bottom > -innerHeight / 2 && r.top < innerHeight * 1.5;
  };

  // A block has just started its entrance: hold it while its pictures on or near the screen still load.
  function hold(block) {
    if (block.classList.contains('evl-wait') || !block.closest('main') || block.closest(SKIP)) return;
    const all = (block.tagName === 'IMG' ? [block] : [...block.querySelectorAll('img')]).filter(firstSlide);
    if (!all.length) return;
    const nearby = all.filter(near);
    const waitFor = (nearby.length ? nearby : all.slice(0, 1)).filter((img) => !loaded(img));
    if (!waitFor.length) return;
    block.classList.add('evl-wait');
    ready(waitFor).then(() => {
      if (!block.classList.contains('evl-wait')) return; // already let go (keyboard focus, below)
      // The cap ran out with a picture still on its way (2.02): the block plays its entrance now, but that
      // picture stays hidden (in the same task, so it never shows half-loaded) and fades in once it is here.
      for (const img of waitFor) if (!loaded(img) && !failed(img)) late(img);
      block.classList.remove('evl-wait');
      block.dispatchEvent(new Event('evl-ready')); // the local stand-in waits for this before it tidies up
    });
  }

  // Keyboard focus on a waiting photo, inside it or on the link around it (R1 A1, A2): it shows at once,
  // with no fade, and the wait ends for good, so moving focus away never hides it again.
  const letGo = (el) => {
    el.style.setProperty('transition', 'none', 'important');
    if (el.classList.contains('evl-wait')) { el.classList.remove('evl-wait'); el.dispatchEvent(new Event('evl-ready')); }
    el.classList.remove('evl-img-wait', 'evl-img');
    void el.offsetWidth; // the shown state lands with no transition...
    requestAnimationFrame(() => el.style.removeProperty('transition')); // ...then the page's own timing returns
  };
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t || t.nodeType !== 1) return;
    document.querySelectorAll('main .evl-wait, main img.evl-img-wait').forEach((el) => { if (el.contains(t) || t.contains(el)) letGo(el); });
  }, true);

  // A picture hidden on its own until it has arrived (loaded and decoded, or failed: a failed picture shows
  // its empty frame as before), then it fades in, blur to sharp. No 6s/15s cap here: its block is already
  // visible, and a picture still downloading has nothing to show yet; LATE_MAX is the last safety net.
  function late(img) {
    if (img.classList.contains('evl-img-wait')) return;
    img.classList.add('evl-img', 'evl-img-wait');
    seen?.unobserve(img);
    let t = 0;
    Promise.race([whenReady(img), new Promise((done) => { t = setTimeout(done, LATE_MAX); })]).then(() => {
      clearTimeout(t);
      if (!img.classList.contains('evl-img')) return; // already shown by keyboard focus
      img.classList.remove('evl-img-wait'); // fades in (evl-img carries the transition)...
      setTimeout(() => img.classList.remove('evl-img'), 700); // ...then the page's own transitions return
    });
  }

  // A picture with no entrance left to wait for, coming into view still loading: it fades in once loaded.
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const img = e.target;
      if (loaded(img) || failed(img)) { seen.unobserve(img); recheck.delete(img); continue; }
      // Looked at again after a resize (below) and still drawing its old file while the new one arrives:
      // nothing is empty on screen, so leave it as it is.
      if (recheck.has(img) && img.naturalWidth > 1) { seen.unobserve(img); recheck.delete(img); continue; }
      if (img.closest(PENDING)) continue; // its block's entrance (and hold) covers it
      late(img);
    }
  }, { rootMargin: '10% 0px' }) : null;
  const watch = (root) => {
    if (!seen) return;
    const imgs = root.tagName === 'IMG' ? [root] : root.querySelectorAll ? root.querySelectorAll('img') : [];
    for (const img of imgs) if (img.closest('main') && !img.closest(SKIP) && !loaded(img)) seen.observe(img);
  };

  // A resize or a turn (test 2.12, with AVIF <picture>). Two things can leave an empty box on screen:
  // 1. A photo that has loaded: the browser can pick another file for the new width (the <source> or srcset
  //    that fits it) and starts fetching it; Chrome can empty the <img> meanwhile, or keep drawing the old
  //    file but count the photo as not loaded. So once a photo inside <picture> has loaded, the file it shows
  //    is the only one left in its srcset lists (freeze, below): a resize has nothing new to fetch and the
  //    photo stays as it is. The cost: after turning a phone or widening a window, a photo keeps the size
  //    first chosen for it (the photo viewer still opens its own big copy).
  // 2. A photo not loaded yet that is uncovered (its block already played) and lands on or near the screen
  //    in the new layout: it is hidden in the resize event itself, before the browser draws the new size or
  //    runs any frame callback, and fades in once its picture is here (late()).
  // After that, every photo is looked at again by the watcher above one and two frames later, for a browser
  // that picks a new file a frame late. Driven by events and frames, no timer.
  const frozen = new WeakSet();
  const keepOnly = (el, url) => {
    const set = (el.getAttribute('srcset') || '').trim();
    if (!set) return;
    for (const part of set.split(',')) { // the site's file names have no commas; one that did would just not match
      const [u, d] = part.trim().split(/\s+/);
      if (!u) continue;
      let abs = '';
      try { abs = new URL(u, document.baseURI).href; } catch { continue; }
      if (abs !== url) continue;
      const one = d ? `${u} ${d}` : u; // same entry, same descriptor: the browser picks the very file it has
      if (one !== set) el.setAttribute('srcset', one);
      return;
    }
  };
  const freeze = (img) => {
    if (frozen.has(img) || !loaded(img) || !img.currentSrc || !img.parentElement || img.parentElement.tagName !== 'PICTURE') return;
    if (!img.closest('main') || img.closest(SKIP)) return;
    frozen.add(img);
    const url = img.currentSrc;
    for (const el of img.parentElement.children) if (el.tagName === 'SOURCE' || el === img) keepOnly(el, url);
  };
  document.addEventListener('load', (e) => { if (e.target && e.target.tagName === 'IMG') freeze(e.target); }, true);
  document.querySelectorAll('main picture > img').forEach(freeze);

  const recheck = new WeakSet();
  const lookAgain = () => {
    for (const img of document.querySelectorAll('main img')) {
      if (img.closest(SKIP) || img.classList.contains('evl-img-wait')) continue;
      recheck.add(img);
      seen.unobserve(img); // observe() again gives a fresh first report, even for a photo watched before
      seen.observe(img);
    }
  };
  // In the resize event (before the new size is drawn): uncovered photos with no picture yet, on or near the
  // screen in the new layout, hide now. Ones further away are caught by the watcher when they come near.
  const hideEmpty = () => {
    for (const img of document.querySelectorAll('main img')) {
      if (img.closest(SKIP) || img.closest(PENDING) || img.classList.contains('evl-img-wait')) continue;
      if (loaded(img) || failed(img) || !firstSlide(img) || !near(img)) continue;
      late(img);
    }
  };
  let lastSize = `${innerWidth}x${innerHeight}`;
  let queued = false;
  addEventListener('resize', () => {
    if (!seen || `${innerWidth}x${innerHeight}` === lastSize) return;
    hideEmpty();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      lastSize = `${innerWidth}x${innerHeight}`;
      lookAgain();
      requestAnimationFrame(lookAgain);
    });
  });

  // Squarespace (and the stand-in) add clipIn when a block enters the window; this runs in the same task,
  // before the browser draws, so the entrance never starts before the hold is on.
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        if (IN.test(r.target.getAttribute('class') || '') && !IN.test(r.oldValue || '')) hold(r.target);
      } else for (const n of r.addedNodes) if (n.nodeType === 1) watch(n);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  // Blocks that started before this script ran, and the pictures already on the page.
  document.querySelectorAll('main :is(.clipIn, .fadeIn, .scaleIn, .slideIn, .flexIn)').forEach(hold);
  watch(document);
})();

// -----------------------------------------------------------------------------------------------------
// 4. Book pill beside the burger on phones (owner 2026-11-15: the header Book button is a black pill on PC
// AND phone; bug hunt R1 M6). Squarespace's phone header shows only the name and the burger, and its editor
// has no setting to show the header button there (move log, step 1). So this copies the header's Book link
// into the phone header bar, just left of the burger. The look is in motion-core.css section 5 (Custom CSS);
// that section also makes Book inside the opened burger menu a pill. The phone bar only shows on narrow
// screens, so the pill does too. Locally (no Squarespace header) this does nothing.
// -----------------------------------------------------------------------------------------------------
(() => {
  const header = document.getElementById('header');
  if (!header || !('MutationObserver' in window)) return;
  const place = () => {
    if (header.querySelector('.evl-book')) return true;
    const bar = header.querySelector('.header-display-mobile');
    const burger = bar && bar.querySelector('.header-burger');
    const src = header.querySelector('.header-actions .btn[href], .header-menu-cta a[href]');
    if (!burger || !src) return false;
    const a = document.createElement('a');
    a.className = 'evl-book';
    a.href = src.getAttribute('href');
    a.textContent = (src.textContent || '').trim() || 'Book';
    const cs = getComputedStyle(src); // the button font chosen in Site Styles
    a.style.fontFamily = cs.fontFamily;
    a.style.fontWeight = cs.fontWeight;
    burger.parentNode.insertBefore(a, burger);
    return true;
  };
  if (place()) return;
  const mo = new MutationObserver(() => { if (place()) mo.disconnect(); });
  mo.observe(header, { childList: true, subtree: true });
  setTimeout(() => mo.disconnect(), 10000);
})();

// -----------------------------------------------------------------------------------------------------
// 5. Email links exactly "mailto:address" (owner 2026-12-17: the footer email opened
// "mailto:evaliuink@gmail.com?", a question mark with nothing after it). Squarespace's Email link type
// writes the subject part even when it is empty. Any mailto link whose extra fields are empty ("?",
// "?subject=", "?subject=&body=") gets them removed; filled fields stay. Done at once and again on the
// click itself (before the browser follows the link), so a link added later is caught too.
// -----------------------------------------------------------------------------------------------------
(() => {
  const tidy = (a) => {
    const href = a.getAttribute('href') || '';
    const m = /^mailto:([^?#]*)\?([^#]*)$/i.exec(href.trim());
    if (!m) return;
    const keep = m[2].split('&').filter((p) => !/^[^=]*=?$/.test(p)); // a field with no value goes
    a.setAttribute('href', `mailto:${m[1]}${keep.length ? `?${keep.join('&')}` : ''}`);
  };
  const all = () => document.querySelectorAll('a[href^="mailto:" i]').forEach(tidy);
  all();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all);
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="mailto:" i]'); if (a) tidy(a); }, true);
})();

// -----------------------------------------------------------------------------------------------------
// 5b. The footer email is hidden from address-harvesting bots (owner 2026-12-18, form-protection review).
// The page itself never holds the address: the footer link is typed as text "evaliuink [at] gmail.com" with
// the URL "#email". For a real visitor this puts the address together at load and makes the link
// "mailto:" + address, with the address as its text. Bots that read the raw HTML find no address; with
// scripts off, people still read "evaliuink [at] gmail.com".
// -----------------------------------------------------------------------------------------------------
(() => {
  const addr = ['evaliuink', 'gmail.com'].join('@');
  const fill = () => document.querySelectorAll('a[href="#email"]').forEach((a) => {
    a.setAttribute('href', `mailto:${addr}`);
    a.textContent = addr;
  });
  fill();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill);
})();

// -----------------------------------------------------------------------------------------------------
// 6. Blocks that come in by scrolling start at once (fix-phone-timing, owner 2026-12-17: on a phone "text
// popping in late"). Squarespace gives every animated block on a page a delay by its place on the page:
// block n of N waits n / N x 1.0s (measured live: the last paragraphs of a page waited 0.9-1.0s). That
// cascade suits the first screen, where everything starts together. A block further down only starts when
// it is scrolled into view, so the same delay was a pure wait: the paragraph sat empty in the window for up
// to a second before it began to fade in, on every device. Now, from the visitor's first scroll on, every
// block that has not started yet keeps only the small step between it and the first such block of its own
// section (Squarespace's own order and spacing, about 20ms a block; at most 0.16s), so a heading, its text
// and its button still come in one after another, at once. This is done ahead, while they wait below the
// window (a delay changed in the same moment as the "in" class can come too late for the browser), and
// again for blocks Squarespace tags later. The first screen keeps Squarespace's cascade. Photos, the FAQ
// Wave, the footer and the titles set their own timing (with !important), so nothing changes there.
// Locally the stand-in (sqs-animations.js) gives the same delays, so the demo behaves the same.
// -----------------------------------------------------------------------------------------------------
(() => {
  if (!('MutationObserver' in window)) return;
  const PENDING = '.preFade:not(.fadeIn), .preClip:not(.clipIn), .preScale:not(.scaleIn), .preSlide:not(.slideIn), .preFlex:not(.flexIn)';
  const PRE = /(^|\s)pre(Fade|Clip|Scale|Slide|Flex)(\s|$)/;
  const IN = /(^|\s)(clipIn|fadeIn|scaleIn|slideIn|flexIn)(\s|$)/;
  const MAX = 0.16; // s: the longest a block waits for the blocks before it in its section
  const delay = (el) => parseFloat(el.style.transitionDelay) || 0;
  const group = (el) => el.closest('section') || el.parentElement;
  const shorten = (els) => {
    els = els.filter((el) => delay(el) > 0);
    const base = new Map(); // section -> the smallest delay of these blocks in it
    for (const el of els) { const g = group(el); const d = delay(el); if (!base.has(g) || d < base.get(g)) base.set(g, d); }
    for (const el of els) el.style.transitionDelay = `${Math.min(delay(el) - base.get(group(el)), MAX).toFixed(3)}s`;
  };
  const pending = () => [...document.querySelectorAll(PENDING)];
  let scrolled = false;
  let queued = false;
  addEventListener('scroll', function once() {
    removeEventListener('scroll', once);
    scrolled = true;
    shorten(pending());
  }, { passive: true });
  new MutationObserver((records) => {
    if (!scrolled) return;
    const started = [];
    let tagged = false;
    for (const r of records) {
      const c = r.target.getAttribute('class') || '', o = r.oldValue || '';
      if (IN.test(c) && !IN.test(o)) started.push(r.target);
      else if (PRE.test(c) && !PRE.test(o)) tagged = true;
    }
    if (started.length) shorten(started); // one that still had its long delay (most were shortened ahead)
    if (tagged && !queued) { queued = true; requestAnimationFrame(() => { queued = false; shorten(pending()); }); }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
})();

// -----------------------------------------------------------------------------------------------------
// 7. Pictures load ahead of the visitor (fix-phone-timing, owner 2026-12-17: "Is it possible for the entire
// website to be preloaded so all the animations play? ... the platform and device you visit on [should not]
// affect the animations"). The grid photos and flash cards are loading="lazy": the browser only asks for a
// picture when it is about to be seen (Safari on iPhone: almost at the edge of the window). On a phone line
// the picture then arrived after the visitor got there, so its photo waited (empty frame, entrance late) and
// the page felt like it was "actively loading". Now, once the page's first screen is shown (the window's
// load event; on Home also once the statue is ready or has given up), every lazy picture of the page is
// loaded in turn, nearest to the window first (looking down the page before up), a few at a time, while the
// visitor reads. Each one is the same file the page would load itself (the browser still picks it from
// srcset/sizes for that screen), just earlier. Pictures near the window are decoded ahead too, so their
// entrance starts with the picture ready. No timer guesses when anything is ready: the photo wait (section 3)
// still holds a photo whose picture is not there yet, and plays its full entrance the moment it is.
// - How many at once follows the speed this visit actually measures (preload-r1, 2026-12-18), not a guess and
//   not the browser's connection label (Safari on iPhone gives none, Chrome calls Slow 4G "4g"). From the
//   browser's own timing of the pictures that already came in (Resource Timing; it works for pictures from
//   the static host too, which share no sizes): the round trip, and how long the line needs for one picture.
//   Then just enough pictures load at once to keep the line busy through a round trip (1 + round trip /
//   time per picture, between 1 and 6). On a slow line that is 2, so the nearest picture arrives whole before
//   the next ones instead of 4 sharing the line and all arriving late; on a fast line with long round trips
//   it goes up. It is worked out again after every picture. Data Saver on: nothing is loaded ahead (the
//   browser's own lazy loading stays).
// - Order: the first screen's pictures come first (the browser loads them before the page's load event, and
//   any still missing on the screen go first here, at high priority), then the rest by distance from the
//   window. A picture still loading long after the measured speed says it should be done (4 times as long)
//   gives its place up, so one stuck request never holds the queue (it keeps loading).
// - Once the page's own pictures are all there and the browser is idle, the first pictures of the other
//   pages in the menu are fetched into the browser's cache, so a page change shows its photos at once
//   (not on Data Saver or 2g/3g). Nothing else about those pages is loaded or run.
// Squarespace: part of this file (Code Injection > Footer loads it). Its own image blocks are not lazy, so
// they load with the page as before.
// -----------------------------------------------------------------------------------------------------
(() => {
  if (!('Promise' in window) || !document.querySelectorAll) return;
  // This file's own address (read now, while it runs): prefetch.json sits next to it (locally shared/js/, live the
  // static host).
  const SELF = (document.currentScript && document.currentScript.src) || (document.querySelector('script[src*="motion-core.js"]') || {}).src || '';
  const conn = navigator.connection || {};
  if (conn.saveData) return;
  const type = conn.effectiveType || ''; // only for the other-page fetch below
  const MAX = 6; // pictures downloading at once, at most (a browser opens about 6 connections to one host)
  const SKIP = '.hero--3d, dialog, [aria-modal="true"], [hidden]';
  const PAGES_FIRST = 3; // pictures fetched ahead from each other page
  const done = (img) => img.complete && (img.naturalWidth > 1 || !!img.currentSrc); // loaded, or failed
  const asked = new WeakSet(); // pictures this script has asked for (never asked twice)
  const lazy = () => [...document.querySelectorAll('main img[loading="lazy"]')].filter((i) => !i.closest(SKIP) && !done(i) && !asked.has(i));
  const active = new Map(); // picture -> when it was asked for; a picture leaves when it is in or gives its place up
  let started = false;
  let queued = false;

  // ---- The line's speed, from the browser's own timing of finished requests (nothing guessed).
  const IMG_URL = /\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i;
  const isImg = (e) => e.initiatorType === 'img' || e.initiatorType === 'image' || IMG_URL.test(e.name);
  // From the browser's cache: no line time to learn from.
  const cached = (e) => e.deliveryType === 'cache' || (e.transferSize === 0 && e.encodedBodySize > 0);
  // Round trip: request sent to first byte back. Only readable for same-site requests (and hosts that allow it).
  const firstByte = (e) => (e.requestStart > 0 && e.responseStart >= e.requestStart ? e.responseStart - e.requestStart : -1);
  const pics = []; // finished picture requests, oldest first (the last 40 kept)
  const trips = []; // round-trip samples in ms (the last 12 kept)
  const learn = (e) => {
    const t = firstByte(e);
    if (t >= 0) { trips.push(t); if (trips.length > 12) trips.shift(); }
    if (isImg(e) && e.responseEnd > 0 && !cached(e)) { pics.push(e); if (pics.length > 40) pics.shift(); }
  };
  const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
  if (nav) learn(nav);
  let observed = false;
  try { new PerformanceObserver((l) => l.getEntries().forEach(learn)).observe({ type: 'resource', buffered: true }); observed = true; } catch { /* old browser: read the list below */ }
  if (!observed && performance.getEntriesByType) performance.getEntriesByType('resource').forEach(learn);
  const median = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
  // How many at once, and how long one picture should take at that pace (ms).
  function pace() {
    const rtt = median(trips) || conn.rtt || 0;
    const last = pics.slice().sort((a, b) => a.responseEnd - b.responseEnd).slice(-8);
    if (!last.length) return { at: 2, wait: nav ? (nav.responseEnd - nav.startTime) || Infinity : Infinity }; // nothing measured yet
    const from = (e) => e.startTime + Math.min(rtt, e.duration); // its first byte could be here
    const s = Math.min(...last.map(from));
    const end = last[last.length - 1].responseEnd;
    // Every picture that finished in that stretch, and the time the line spent on pictures in it (the
    // stretches where at least one was coming in, joined). Pictures that shared the line come out right:
    // 4 that arrive together after 4 seconds are 1 second each.
    const span = pics.filter((e) => e.responseEnd > s && e.responseEnd <= end);
    const iv = span.map((e) => [Math.max(s, from(e)), e.responseEnd]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
    let busy = 0, a0 = 0, b0 = 0;
    for (const [a, b] of iv) { if (a > b0) { busy += b0 - a0; a0 = a; b0 = b; } else if (b > b0) b0 = b; }
    busy += b0 - a0;
    const per = span.length ? busy / span.length : 0; // ms of line per picture
    const at = per > 0 ? Math.min(MAX, Math.max(1, 1 + Math.ceil(rtt / per))) : MAX; // keep the line busy through a round trip
    return { at, wait: rtt + at * per };
  }

  // Distance from the window: pictures below come first, pictures above count double (the visitor reads down).
  const distance = (img) => {
    const r = img.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return 1e9; // not laid out (a hidden block): last
    if (r.bottom >= 0 && r.top <= innerHeight) return 0;
    return r.top > innerHeight ? r.top - innerHeight : -r.bottom * 2;
  };
  let pending = false;
  let recheck = 0;
  const soon = () => { if (!pending) { pending = true; Promise.resolve().then(() => { pending = false; pump(); }); } };
  function pump() {
    if (!started) return;
    const { at, wait } = pace();
    const now = performance.now();
    let next = Infinity;
    for (const [img, t] of active) {
      if (done(img) || now >= t + wait * 4) active.delete(img); // in, or far past what the line allows: its place is free
      else next = Math.min(next, t + wait * 4);
    }
    const left = lazy();
    if (!left.length) { if (!active.size) idle(otherPages); return; }
    const order = left.map((i) => [distance(i), i]).sort((a, b) => a[0] - b[0]); // all reads, then writes
    for (const [d, img] of order) {
      if (active.size >= at) break;
      asked.add(img);
      active.set(img, now);
      next = Math.min(next, now + wait * 4);
      if (d === 0 && 'fetchPriority' in img) img.fetchPriority = 'high'; // on the screen now: before the rest
      img.loading = 'eager'; // the browser loads it now, the file it would have chosen itself
      if (done(img)) soon(); // already in the browser's cache: its place is free at once
    }
    // Look again when a picture would pass its measured time (if none has come in by then).
    clearTimeout(recheck);
    if (next < Infinity) recheck = setTimeout(pump, Math.max(0, next - now) + 1);
  }
  // Each picture that comes in (or fails) frees a place and teaches the pace.
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') soon(); }, true);
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') soon(); }, true);
  // Scrolling changes what is nearest: the next free place goes to the picture nearest the new position.
  // Pictures near the window that have arrived are decoded now, not in the frame their entrance starts.
  const decodedAhead = new WeakSet();
  const ahead = () => {
    queued = false;
    for (const img of document.querySelectorAll('main img')) {
      if (decodedAhead.has(img) || !done(img) || !img.naturalWidth || img.closest(SKIP)) continue;
      const r = img.getBoundingClientRect();
      if (r.bottom > -innerHeight / 2 && r.top < innerHeight * 2 && (r.width || r.height)) { decodedAhead.add(img); img.decode?.().catch(() => {}); }
    }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(ahead); } }, { passive: true });
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG' && !queued) { queued = true; requestAnimationFrame(ahead); } }, true);

  const idle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
  const start = () => { if (started) return; started = true; pump(); ahead(); };
  // After the first screen: the load event (the pictures on the first screen are in), and on Home the statue
  // (its model comes first). A visitor who scrolls before that starts it at once (but not inside the statue's
  // own scroll on Home while it is still loading).
  const hero = document.querySelector('.hero--3d');
  const heroBusy = () => hero && hero.getAttribute('data-3d') === 'loading';
  const whenHero = (fn) => {
    if (!heroBusy()) return fn();
    const mo = new MutationObserver(() => { if (!heroBusy()) { mo.disconnect(); fn(); } });
    mo.observe(hero, { attributes: true, attributeFilter: ['data-3d'] });
  };
  const onLoad = () => whenHero(() => idle(start));
  if (document.readyState === 'complete') onLoad(); else addEventListener('load', onLoad, { once: true });
  addEventListener('scroll', function first() {
    if (heroBusy() && hero.getBoundingClientRect().bottom > innerHeight) return; // still inside the statue's scroll
    removeEventListener('scroll', first);
    start();
  }, { passive: true });

  // The first pictures of the other pages in the menu, into the browser's cache, one at a time, each in a
  // quiet moment (fix-r2-a, bug hunt 2026-12-18):
  // - Once per visit: a page whose pictures were fetched (or that was visited) is remembered for the visit
  //   (sessionStorage), so later page views fetch nothing more.
  // - From a small list next to this file (prefetch.json, written by build.mjs and, for the static host, by
  //   tools/export-squarespace.mjs): the first pictures of each page with their srcset/sizes, so the browser picks
  //   the same copy the page will. No other page's HTML is downloaded or read for pages on the list.
  // - Pictures this screen size will not show are skipped (the flash drawing beside a title on phones; the 2nd
  //   and later photos of a flash card are not on the list).
  // - Home's entry starts with its statue script (hero3d.js, marked module), fetched before its drawing: the drawing
  //   stays hidden until that script runs, so the two must arrive together (review-duet-1 item 4).
  // - A page missing from the list (live: About, FAQ and Book, whose pictures are Squarespace image blocks) falls
  //   back to reading its HTML once per visit for its first <img> tags (a text search, no page is built or run).
  let others = false;
  const keyOf = (path) => path.replace(/\/+$/, '').split('/').pop().replace(/\.html?$/i, '') || 'index';
  const STORE = 'evl-prefetched';
  const LIST = (() => { try { return SELF ? new URL('prefetch.json', SELF).href : ''; } catch { return ''; } })();
  function otherPages() {
    if (others || /2g|3g/.test(type) || !window.fetch) return;
    others = true;
    let seenKeys = [];
    try { seenKeys = JSON.parse(sessionStorage.getItem(STORE) || '[]') || []; } catch { seenKeys = []; }
    const mark = (k) => { if (!seenKeys.includes(k)) seenKeys.push(k); try { sessionStorage.setItem(STORE, JSON.stringify(seenKeys)); } catch { /* private mode */ } };
    mark(keyOf(location.pathname)); // this page's own pictures are loading now
    const here = location.pathname.replace(/\/$/, '');
    const urls = [...new Set([...document.querySelectorAll('header a[href], #header a[href]')]
      .map((a) => { try { return new URL(a.href, location.href); } catch { return null; } })
      .filter((u) => u && u.origin === location.origin && /^https?:$/.test(u.protocol) && u.pathname.replace(/\/$/, '') !== here && !/\.(jpe?g|png|gif|webp|pdf)$/i.test(u.pathname))
      .map((u) => u.origin + u.pathname))].filter((u) => !seenKeys.includes(keyOf(new URL(u).pathname))).slice(0, 6);
    if (!urls.length) return;
    const phone = matchMedia('(max-width: 767px)').matches;
    const abs = (v, base) => { try { return new URL(v.replace(/&amp;/g, '&'), base).href; } catch { return ''; } };
    const absSet = (set, base) => (set || '').split(',').map((c) => c.trim()).filter(Boolean)
      .map((c) => { const [u, ...d] = c.split(/\s+/); return [abs(u, base), ...d].join(' '); }).join(', ');
    const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i')) || [])[1] || '';
    const one = (src, srcset, sizes, cors) => new Promise((ok) => {
      const i = new Image();
      i.decoding = 'async';
      if ('fetchPriority' in i) i.fetchPriority = 'low';
      if (cors) i.crossOrigin = 'anonymous'; // same request mode as the page's own <img crossorigin>, so the cache is reused
      i.onload = i.onerror = () => ok();
      if (sizes) i.sizes = sizes;
      if (srcset) i.srcset = srcset;
      i.src = src;
    });
    // A page's own module script (Home: hero3d.js), fetched the way the page's <script type="module"> will ask for
    // it (CORS, no cookies across sites), so that request finds it in the cache. Home's still drawing stays hidden
    // until hero3d.js has placed it on her torso (hero-core.css), so the script comes before the drawing: a drawing
    // fetched ahead without it would show an empty stage until the script arrived (review-duet-1 item 4).
    const script = (src) => fetch(src, { credentials: 'same-origin', priority: 'low' })
      .then((r) => (r.ok ? r.arrayBuffer() : null), () => null).catch(() => null);
    const quiet = () => new Promise((ok) => idle(ok));
    const fromHtml = async (url) => {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok || !/html/.test(res.headers.get('content-type') || '')) return;
      const html = await res.text();
      const main = html.indexOf('<main');
      const tags = ((main < 0 ? '' : html.slice(main)).match(/<img\b[^>]*>/gi) || [])
        .filter((x) => /\s(src|srcset)\s*=/i.test(x))
        // The flash drawing beside a title is not shown on phones (its alt names it).
        .filter((x) => !(phone && /the drawing\. See it on My Flash Designs/i.test(attr(x, 'alt'))));
      for (const tag of tags.slice(0, PAGES_FIRST)) await one(abs(attr(tag, 'src'), url), absSet(attr(tag, 'srcset'), url), attr(tag, 'sizes'), /\scrossorigin\b/i.test(tag));
    };
    // AVIF (optimization round 1): the list carries each picture's <source type="image/avif"> set as `avif`. A
    // browser that decodes AVIF fetches that set, as the page's own <picture> will; others keep the JPEG set.
    const avifOk = new Promise((ok) => {
      const t = new Image();
      t.onload = () => ok(t.naturalWidth === 1);
      t.onerror = () => ok(false);
      t.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAIQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAQAAAAEAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAKW1kYXQSAAoIGAAGiAhoNCAyExlHh4Yhh5555oAAAJBAyRxgimo=';
    });
    (async () => {
      const avif = await avifOk;
      let list = null;
      if (LIST) {
        try { const r = await fetch(LIST); list = r.ok ? ((await r.json()) || {}).pages || null : null; } catch { list = null; }
      }
      for (const url of urls) {
        const key = keyOf(new URL(url).pathname);
        try {
          await quiet();
          const items = list && Object.prototype.hasOwnProperty.call(list, key) ? list[key] : null;
          if (Array.isArray(items)) {
            // An entry {html: true} stands for a page whose pictures are not ours (live Squarespace image blocks):
            // its HTML is read once, and only where its media matches (the title drawing pages: not on phones).
            const shown = items.filter((x) => !x.media || matchMedia(x.media).matches);
            if (shown.some((x) => x.html)) await fromHtml(url);
            else {
              for (const it of shown.filter((x) => x.module)) await script(abs(it.src, LIST));
              for (const it of shown.filter((x) => !x.module).slice(0, PAGES_FIRST)) await one(abs(it.src, LIST), absSet(avif && it.avif ? it.avif : it.srcset, LIST), it.sizes || '', !!it.cors);
            }
          } else await fromHtml(url);
        } catch { /* offline, or a page that cannot be read: skip it */ }
        mark(key);
      }
    })();
  }
})();

// -----------------------------------------------------------------------------------------------------
// 8. Phone menu button state, and Instagram links in a new tab (fix-r2-a, bug hunt 2026-12-18, features P2/P3).
// - Squarespace's MENU/CLOSE button (button.header-burger-btn) swaps its hidden "Open Menu"/"Close Menu" name but
//   has no aria-expanded or aria-controls, so screen readers are not told whether the menu is open. Here it gets
//   aria-controls (the menu panel, given an id if it has none) and aria-expanded, kept in step with Squarespace's
//   own open state (body.header--menu-open, or the button's burger--active class).
// - Every Instagram link opens in a new tab with rel="noopener noreferrer" (Squarespace's own footer and header
//   icons have target=_blank and an empty rel; the kit's own links already carry both).
// Locally (no Squarespace header) the menu part does nothing.
// -----------------------------------------------------------------------------------------------------
(() => {
  const insta = () => {
    for (const a of document.querySelectorAll('a[href*="instagram.com"]')) {
      if (a.target !== '_blank') a.target = '_blank';
      const rel = new Set((a.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
      if (!rel.has('noopener') || !rel.has('noreferrer')) { rel.add('noopener'); rel.add('noreferrer'); a.setAttribute('rel', [...rel].join(' ')); }
    }
  };
  const set = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const sync = () => {
    const btns = document.querySelectorAll('.header-burger-btn');
    if (!btns.length) return false;
    const menu = document.querySelector('.header-menu');
    if (menu && !menu.id) menu.id = 'evl-header-menu';
    const open = document.body.classList.contains('header--menu-open');
    for (const b of btns) {
      if (menu) set(b, 'aria-controls', menu.id);
      set(b, 'aria-expanded', String(open || b.classList.contains('burger--active')));
    }
    return true;
  };
  const start = () => {
    insta();
    if (!('MutationObserver' in window)) { sync(); return; }
    const watch = () => {
      const mo = new MutationObserver(sync);
      mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      for (const b of document.querySelectorAll('.header-burger-btn')) mo.observe(b, { attributes: true, attributeFilter: ['class'] });
    };
    if (sync()) { watch(); return; }
    // The header may still be building: wait for the button (up to 10 s), then keep it in step.
    const header = document.getElementById('header');
    if (!header) return;
    const wait = new MutationObserver(() => { if (sync()) { wait.disconnect(); insta(); watch(); } });
    wait.observe(header, { childList: true, subtree: true });
    setTimeout(() => wait.disconnect(), 10000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();

// -----------------------------------------------------------------------------------------------------
// 9. Landmark names and form hints for screen readers (fix-r3, bug hunt R3 form-a11y P3, 2026-12-18).
// - Squarespace's <nav> elements have no name, so a screen reader lists several identical "navigation" regions.
//   Each unnamed one gets aria-label: the header links "Main", the phone menu "Mobile menu", the social icons
//   "Social links". A nav that already has a name (the local build's own) is left alone.
// - The live form's hint lines (p.description) are not tied to their fields. Each hint gets an id and every
//   input, textarea, select and file input of that form item gets aria-describedby pointing at it, so the field
//   is read with "I check ID at the appointment" and the picture rules. Squarespace re-renders the form, so a
//   MutationObserver puts them back; it only writes when a value is missing (no loops). Locally (the demo's form
//   is not a Squarespace .form-item) this does nothing.
// -----------------------------------------------------------------------------------------------------
(() => {
  const NAV = [['.header-nav-list', 'Main'], ['.header-menu-nav-list', 'Mobile menu'], ['.sqs-svg-icon--list', 'Social links']];
  const run = () => {
    for (const nav of document.querySelectorAll('nav:not([aria-label]):not([aria-labelledby])')) {
      const hit = NAV.find(([sel]) => nav.matches(sel) || nav.querySelector(sel) || nav.closest(sel));
      nav.setAttribute('aria-label', hit ? hit[1] : (nav.closest('footer, #footer-sections') ? 'Footer' : 'Site'));
    }
    let n = 0;
    for (const item of document.querySelectorAll('.form-item')) {
      const hint = item.querySelector('p.description');
      if (!hint || !hint.textContent.trim()) continue;
      if (!hint.id) hint.id = 'evl-hint-' + (++n) + '-' + Math.random().toString(36).slice(2, 7);
      for (const f of item.querySelectorAll('input:not([type="hidden"]), textarea, select')) {
        if (f.tabIndex === -1 && f.closest('[aria-hidden="true"]')) continue; // the honeypot
        const cur = (f.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (!cur.includes(hint.id)) f.setAttribute('aria-describedby', cur.concat(hint.id).join(' '));
      }
    }
  };
  const start = () => {
    run();
    if (!('MutationObserver' in window)) return;
    let t = 0;
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 150); });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 60000); // the form and header are built within a few seconds
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
