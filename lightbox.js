// Local stand-in for Squarespace's built-in gallery lightbox. It is NOT pasted into Squarespace.
// - Tapping a tile opens the photo out of that tile (300ms, drawer curve) and closing puts it back into the
//   current photo's tile (200ms, ease-out); if that tile is off-screen it fades out (150ms) instead.
//   Opening or closing from the keyboard is instant, and so are Prev/Next and the arrow keys.
// - Swipe left/right: the photos follow the finger 1:1, and on release a spring seeded with the finger's
//   velocity settles on the next photo (past 25% of the width, or a flick over 0.11 px/ms) or back.
// - Swipe down: the photo follows the finger, shrinks up to 10% and the backdrop thins; past 120px or a
//   downward flick it flies back into its tile, otherwise it springs back. Dragging up is rubber-banded.
// - Everything runs on one state {x, y, m, o}, so a new touch catches any animation where it is.
(() => {
  const links = [...document.querySelectorAll('a[data-lightbox]')];
  if (!links.length || !('showModal' in HTMLDialogElement.prototype)) return;

  const GAP = 24; // space between photos while swiping
  const n = links.length;
  const wrap = (i) => ((i % n) + n) % n;

  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', 'Photo viewer');
  dialog.innerHTML =
    '<div class="lightbox__scrim"></div>' +
    '<div class="lightbox__stage"><div class="lightbox__track">' +
    '<div class="lightbox__slide"><img alt="" draggable="false"></div>'.repeat(3) +
    '</div></div>' +
    '<div class="lightbox__ui">' +
    '<button type="button" data-close>Close</button>' +
    '<button type="button" data-prev aria-label="Previous photo">Prev</button>' +
    '<p data-count aria-live="polite"></p>' +
    '<button type="button" data-next aria-label="Next photo">Next</button>' +
    '</div>';
  document.body.append(dialog);

  const scrim = dialog.querySelector('.lightbox__scrim');
  const stage = dialog.querySelector('.lightbox__stage');
  const track = dialog.querySelector('.lightbox__track');
  const ui = dialog.querySelector('.lightbox__ui');
  const count = dialog.querySelector('[data-count]');
  let slides = [...track.children]; // [previous, current, next]
  const cur = () => slides[1].firstChild;

  // ---- state and the animation loop ---------------------------------------------------------------
  // x: track offset (px), y: vertical drag (px), m: morph from the tile (0) to full view (1), o: opacity.
  const s = { x: 0, y: 0, m: 1, o: 1 };
  let vel = {}; // px/s (or units/s) per key, carried into whatever animation takes over
  const UNIT = { m: true, o: true };
  const active = new Map();
  let raf = 0, last = 0, onIdle = null;

  const frame = (now) => {
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
    last = now;
    for (const [key, step] of active) if (step(dt)) active.delete(key);
    render();
    if (active.size) { raf = requestAnimationFrame(frame); return; }
    raf = 0; last = 0;
    const fn = onIdle; onIdle = null;
    if (fn) fn();
  };
  const run = (key, step) => {
    active.set(key, step);
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  };
  // Interrupt: everything stops exactly where it is on screen.
  const stop = () => { active.clear(); onIdle = null; if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; };

  // Apple-style spring: response = seconds per oscillation, damping = ratio (1 = no overshoot).
  const spring = (key, to, { response = 0.3, damping = 1, velocity } = {}) => {
    const k = (2 * Math.PI / response) ** 2;
    const c = (4 * Math.PI * damping) / response;
    let v = velocity ?? vel[key] ?? 0;
    const eps = UNIT[key] ? 0.001 : 0.3, vEps = UNIT[key] ? 0.01 : 8;
    run(key, (dt) => {
      for (let t = 0; t < dt; t += 1 / 240) {
        const h = Math.min(1 / 240, dt - t);
        v += (-k * (s[key] - to) - c * v) * h;
        s[key] += v * h;
      }
      vel[key] = v;
      if (Math.abs(s[key] - to) < eps && Math.abs(v) < vEps) { s[key] = to; vel[key] = 0; return true; }
      return false;
    });
  };

  const bezier = (x1, y1, x2, y2) => (t) => {
    const f = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
    let lo = 0, hi = 1, u = t;
    for (let i = 0; i < 24; i++) { const x = f(x1, x2, u); if (Math.abs(x - t) < 1e-5) break; if (x < t) lo = u; else hi = u; u = (lo + hi) / 2; }
    return f(y1, y2, u);
  };
  const EASE_OUT = bezier(0.23, 1, 0.32, 1);    // --ease-out
  const EASE_DRAWER = bezier(0.32, 0.72, 0, 1); // --ease-drawer
  const tween = (key, to, ms, ease) => {
    const from = s[key];
    let t = 0;
    run(key, (dt) => {
      const prev = s[key];
      t = Math.min(t + (dt * 1000) / ms, 1);
      s[key] = from + (to - from) * ease(t);
      vel[key] = dt ? (s[key] - prev) / dt : 0;
      if (t >= 1) { vel[key] = 0; return true; }
      return false;
    });
  };

  // Progressive resistance past an edge, never a hard stop.
  const RB = 0.55;
  const rubber = (o, d) => Math.sign(o) * (Math.abs(o) * d * RB) / (d + RB * Math.abs(o));
  const unrubber = (r, d) => Math.sign(r) * (Math.abs(r) * d) / (RB * (d - Math.abs(r)));

  // ---- layout -------------------------------------------------------------------------------------
  let W = innerWidth, H = innerHeight, tile = null;
  const photo = (i) => {
    const link = links[wrap(i)];
    const thumb = link.querySelector('img');
    return {
      link, thumb, full: link.href, alt: thumb?.alt || '',
      w: +thumb?.getAttribute('width') || thumb?.naturalWidth || 4,
      h: +thumb?.getAttribute('height') || thumb?.naturalHeight || 5,
    };
  };
  const fit = (p) => {
    const maxW = Math.min(W * 0.94, W - 24), maxH = Math.max(H - 112, 120);
    const r = Math.min(maxW / p.w, maxH / p.h);
    return [p.w * r, p.h * r];
  };
  const load = (slide, i) => {
    const p = photo(i);
    const img = slide.firstChild;
    slide.dataset.i = wrap(i);
    const [w, h] = fit(p);
    img.style.width = w + 'px';
    img.style.height = h + 'px';
    img.alt = '';
    // The grid thumbnail is already decoded, so show it at once and swap in the full file when it is ready.
    const t = p.thumb;
    const thumbOk = t && t.complete && t.naturalWidth > 0;
    const first = thumbOk ? t.currentSrc || t.src : p.full;
    if (img.src !== first) img.src = first;
    if (first !== p.full) {
      const full = new Image();
      full.src = p.full;
      full.decode().then(() => { if (slide.dataset.i === String(wrap(i))) img.src = p.full; }, () => {});
    }
  };
  const place = () => slides.forEach((sl, k) => {
    sl.style.transform = `translate3d(${(k - 1) * (W + GAP)}px, 0, 0)`;
    sl.setAttribute('aria-hidden', k === 1 ? 'false' : 'true');
  });

  let index = 0, hidden = null;
  const showTile = () => { if (hidden) hidden.style.visibility = ''; hidden = null; };
  const hideTile = () => { showTile(); hidden = links[index].querySelector('img'); if (hidden) hidden.style.visibility = 'hidden'; };

  const describe = () => {
    const p = photo(index);
    cur().alt = p.alt;
    count.innerHTML = `${index + 1} / ${n}<span class="visually-hidden">: ${p.alt.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
  };
  // shift: +1 / -1 reuses the slides already loaded (no flash), 0 reloads all three.
  const setIndex = (i, shift = 0) => {
    index = wrap(i);
    if (shift === 1) { slides = [slides[1], slides[2], slides[0]]; load(slides[2], index + 1); }
    else if (shift === -1) { slides = [slides[2], slides[0], slides[1]]; load(slides[0], index - 1); }
    else { load(slides[0], index - 1); load(slides[1], index); load(slides[2], index + 1); }
    slides.forEach((sl) => { sl.firstChild.style.transform = ''; sl.firstChild.style.clipPath = ''; });
    place();
    describe();
    tile = null;
    if (dialog.open) hideTile();
  };

  // Where the current photo's tile is on screen, or null when it is scrolled out of view.
  const tileRect = () => {
    const img = links[index].querySelector('img');
    if (!img) return null;
    // The tile's box, not the photo's: on hover the photo is zoomed (scale 1.03) inside its tile.
    const r = links[index].getBoundingClientRect();
    if (!r.width || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return null;
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
  };

  // ---- render: the only place that writes styles while the viewer is open -------------------------
  const render = () => {
    track.style.transform = `translate3d(${s.x}px, 0, 0)`;
    const img = cur();
    const fw = parseFloat(img.style.width) || 1, fh = parseFloat(img.style.height) || 1;
    let cx = W / 2, cy = H / 2, sc = 1, clip = '';
    if (s.m < 1) {
      const T = tile || (tile = tileRect());
      if (T) {
        const s0 = Math.max(T.w / fw, T.h / fh); // cover the tile, like its crop
        const ix = Math.max((fw - T.w / s0) / 2, 0) * (1 - s.m), iy = Math.max((fh - T.h / s0) / 2, 0) * (1 - s.m);
        sc = s0 + (1 - s0) * s.m;
        cx = T.cx + (W / 2 - T.cx) * s.m;
        cy = T.cy + (H / 2 - T.cy) * s.m;
        if (ix > 0.5 || iy > 0.5) clip = `inset(${iy}px ${ix}px)`;
      }
    }
    const down = Math.max(s.y, 0);
    cy += s.y;
    sc *= 1 - Math.min(down / H, 1) * 0.1;
    img.style.transform = `translate3d(${cx - W / 2}px, ${cy - H / 2}px, 0) scale(${sc})`;
    img.style.clipPath = clip;
    const fade = Math.max(s.m, 0) * (1 - Math.min(down / 400, 0.6));
    scrim.style.opacity = String(0.96 * fade * s.o);
    ui.style.opacity = String(Math.min(fade, 1) * s.o);
    stage.style.opacity = String(s.o);
  };

  // ---- open, close, page --------------------------------------------------------------------------
  let closedBy = 'pointer';
  const finish = () => { if (dialog.open) dialog.close(); };

  const open = (i, animate) => {
    stop();
    vel = {};
    W = innerWidth; H = innerHeight;
    s.x = 0; s.y = 0; s.o = 1;
    setIndex(i);
    dialog.showModal();
    hideTile();
    tile = animate ? tileRect() : null;
    s.m = tile ? 0 : 1;
    render();
    if (tile) tween('m', 1, 300, EASE_DRAWER);
  };

  // how: 'key' (instant), 'tap' (eased back to the tile) or a release velocity in px/ms (spring back to the tile).
  const close = (how) => {
    stop();
    if (how === 'key') { closedBy = 'key'; finish(); return; }
    closedBy = 'pointer';
    tile = tileRect();
    if (!tile) {
      tween('o', 0, 150, EASE_OUT);
    } else if (how === 'tap') {
      tween('m', 0, 200, EASE_OUT);
      if (s.y) tween('y', 0, 200, EASE_OUT);
      if (s.x) tween('x', 0, 200, EASE_OUT);
    } else {
      spring('m', 0, { response: 0.35, damping: 1, velocity: 0 });
      spring('y', 0, { response: 0.35, damping: 1, velocity: how * 1000 });
      spring('x', 0, { response: 0.35, damping: 1 });
    }
    onIdle = finish;
  };

  // Back to rest from wherever the state is (after a tap or a cancelled drag).
  const settle = (vy = vel.y, damping = 1) => {
    spring('x', 0, { response: 0.3, damping: 1 });
    spring('y', 0, { response: 0.3, damping, velocity: (vy || 0) });
    spring('m', 1, { response: 0.3, damping: 1 });
    spring('o', 1, { response: 0.3, damping: 1 });
  };

  const step = (d) => { stop(); s.x = 0; s.y = 0; s.m = 1; s.o = 1; setIndex(index + d, d); render(); };

  links.forEach((link, i) => link.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(i, e.detail !== 0); // keyboard (Enter) opens instantly
  }));

  dialog.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-prev')) step(-1);
    else if (b.hasAttribute('data-next')) step(1);
    else if (b.hasAttribute('data-close')) close(e.detail === 0 ? 'key' : 'tap');
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  dialog.addEventListener('cancel', () => { closedBy = 'key'; stop(); }); // Escape closes instantly
  dialog.addEventListener('wheel', (e) => e.preventDefault(), { passive: false }); // the page behind stays put
  dialog.addEventListener('dragstart', (e) => e.preventDefault()); // a native drag would cancel the swipe (pointercancel)
  dialog.addEventListener('close', () => {
    stop();
    showTile();
    slides.forEach((sl) => { sl.firstChild.removeAttribute('src'); sl.firstChild.style.transform = ''; sl.firstChild.style.clipPath = ''; });
    s.x = 0; s.y = 0; s.m = 1; s.o = 1; tile = null; drag = null;
    render();
    links[index]?.focus({ preventScroll: closedBy !== 'key' });
    closedBy = 'pointer';
  });
  slides.forEach((sl) => sl.firstChild.addEventListener('error', (e) => {
    if (e.target !== cur() || !e.target.getAttribute('src')) return;
    count.textContent = `${index + 1} / ${n} · Photo could not load`;
  }));
  addEventListener('resize', () => {
    if (!dialog.open) return;
    W = innerWidth; H = innerHeight; tile = null;
    slides.forEach((sl) => { const [w, h] = fit(photo(+sl.dataset.i)); sl.firstChild.style.width = w + 'px'; sl.firstChild.style.height = h + 'px'; });
    place();
    render();
  });

  // ---- gestures -----------------------------------------------------------------------------------
  let drag = null;
  const velocity = (d, now) => {
    const pts = d.pts;
    const a = pts[0], b = pts[pts.length - 1];
    if (!a || a === b || now - b[0] > 80) return [0, 0]; // finger stopped before lifting: no fling
    const dt = b[0] - a[0];
    return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt]; // px/ms
  };

  // Fingers on the photo. A second finger (a pinch) cancels the drag: the photo springs back where it was,
  // with no flip to the next photo and no close, and nothing new starts until every finger has lifted.
  const fingers = new Set();
  let pinched = false;
  const lift = (e) => { fingers.delete(e.pointerId); if (!fingers.size) pinched = false; };
  stage.addEventListener('pointerdown', (e) => {
    fingers.add(e.pointerId);
    if (fingers.size > 1) {
      pinched = true;
      if (drag) { drag = null; settle(0); }
      return;
    }
    if (pinched || drag || !e.isPrimary || e.button !== 0) return; // one finger only
    stop(); // catch whatever is moving, exactly where it is
    drag = {
      id: e.pointerId, target: e.target, x0: e.clientX, y0: e.clientY, sx: s.x,
      syRaw: s.y < 0 ? unrubber(s.y, H) : s.y, axis: null, pts: [[e.timeStamp, e.clientX, e.clientY]],
    };
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 10) return; // small hysteresis before committing to a direction
      drag.axis = Math.abs(dx) > Math.abs(dy) && s.m > 0.98 ? 'x' : 'y';
    }
    drag.pts.push([e.timeStamp, e.clientX, e.clientY]);
    while (drag.pts.length > 2 && e.timeStamp - drag.pts[0][0] > 100) drag.pts.shift();
    if (drag.axis === 'x') {
      const x = drag.sx + dx;
      s.x = n > 1 ? x : rubber(x, W); // a single photo has nowhere to go: resist
    } else {
      const raw = drag.syRaw + dy;
      s.y = raw < 0 ? rubber(raw, H) : raw;
    }
    render();
  });

  const release = (e, cancelled) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.axis) {
      // A tap. On the backdrop it closes; on the photo it just lets an interrupted animation finish.
      if (!cancelled && d.target !== cur() && dialog.open) close('tap');
      else settle();
      return;
    }
    const [vx, vy] = velocity(d, e.timeStamp);
    if (d.axis === 'x') {
      let dir = 0;
      if (n > 1 && !cancelled) {
        if (Math.abs(vx) > 0.11) dir = Math.sign(vx) === Math.sign(s.x) ? -Math.sign(s.x) : 0;
        else if (Math.abs(s.x) > W * 0.25) dir = -Math.sign(s.x);
      }
      if (dir) { setIndex(index + dir, dir); s.x += dir * (W + GAP); } // same picture stays under the finger
      spring('x', 0, { response: 0.32, damping: 1, velocity: vx * 1000 });
      spring('m', 1, { response: 0.3, damping: 1 });
      spring('y', 0, { response: 0.3, damping: 1 });
      return;
    }
    if (!cancelled && s.y > 0 && (s.y > 120 || vy > 0.11) && vy > -0.11) close(vy);
    else settle(vy * 1000, 0.8); // released with momentum: a touch of bounce on the way back
  };
  stage.addEventListener('pointerup', (e) => { release(e, false); lift(e); });
  stage.addEventListener('pointercancel', (e) => { release(e, true); lift(e); });
  dialog.addEventListener('close', () => { fingers.clear(); pinched = false; });
})();
