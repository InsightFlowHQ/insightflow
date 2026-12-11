// Guided tour: a spotlight that glides between parts of the app, with a card that explains each one.
// Steps can wait for the user to actually do something (press Run, open a panel) before moving on.
(function () {
  let state = null;

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function start(steps, { onFinish, onSkip } = {}) {
    stop(true);
    const spot = el('div', 'tour-spot');
    const card = el('div', 'tour-card');
    const blockers = [0, 1, 2, 3].map(() => el('div', 'tour-veil'));   // four panels around the spotlight block clicks elsewhere
    blockers.forEach((b) => document.body.appendChild(b));
    document.body.append(spot, card);
    state = { steps, i: -1, spot, card, blockers, onFinish, onSkip, cleanup: null, done: false };
    const onKey = (e) => {
      if (!state) return;
      if (e.key === 'Escape') { e.preventDefault(); skip(); }
      if (e.key === 'ArrowRight' && !state.waiting) { e.preventDefault(); next(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    };
    const onResize = () => state && place();
    // Clicking outside the highlight lets you use the app: the tour fades out of the way
    // and comes back when the pointer returns to the highlighted part or the card.
    blockers.forEach((b) => b.addEventListener('mousedown', (e) => { e.preventDefault(); setPeek(true); }));
    const onMove = (e) => {
      if (!state || !state.peek) return;
      const r = state.rect, c = state.card.getBoundingClientRect();
      const inRect = (x, y, b) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if ((r && r.w && inRect(e.clientX, e.clientY, r)) || inRect(e.clientX, e.clientY, { x: c.left, y: c.top, w: c.width, h: c.height })) setPeek(false);
    };
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize);
    state.unbind = () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousemove', onMove, true); removeEventListener('resize', onResize); document.body.classList.remove('tour-peek'); };
    go(0);
  }

  function setPeek(on) {
    if (!state || state.peek === on) return;
    state.peek = on;
    document.body.classList.toggle('tour-peek', on);
    if (!on) place();
  }

  function go(i) {
    const s = state; if (!s) return;
    if (s.peek) setPeek(false);
    if (s.cleanup) { s.cleanup(); s.cleanup = null; }
    if (i >= s.steps.length) return finish();
    s.i = Math.max(0, i);
    const step = s.steps[s.i];
    if (step.before) step.before();
    s.waiting = !!step.waitFor;
    s.card.classList.remove('swap'); void s.card.offsetWidth; s.card.classList.add('swap');
    render();
    // wait for the target to exist/settle (panels animate open)
    setTimeout(() => { place(); }, step.delay || 30);
    if (step.waitFor) {
      const handler = () => {
        s.waiting = false;
        const doBox = s.card.querySelector('.tc-do'); if (doBox) { doBox.classList.add('done'); doBox.querySelector('span:last-child').textContent = step.doneText || 'Nice, that worked.'; }
        const nb = s.card.querySelector('[data-t=next]'); if (nb) { nb.disabled = false; nb.focus(); }
        if (step.autoAdvance !== false) setTimeout(() => state && state.i === s.steps.indexOf(step) && next(), 900);
      };
      window.addEventListener(step.waitFor, handler, { once: true });
      s.cleanup = () => window.removeEventListener(step.waitFor, handler);
    }
  }

  function render() {
    const s = state, step = s.steps[s.i], n = s.steps.length;
    const center = !step.target;
    s.card.className = 'tour-card swap' + (center ? ' center' : '');
    s.spot.classList.toggle('pulse', !!step.waitFor);
    const pct = Math.round(((s.i + 1) / n) * 100);
    s.card.innerHTML = `
      <div class="tc-arrow"></div>
      <div class="tc-body">
        ${step.hero || ''}
        ${center ? '' : `<div class="tc-step">${s.i + 1} / ${n}</div>`}
        <h3>${step.title}</h3>
        <p>${step.text}</p>
        ${step.list ? `<ul class="tour-list">${step.list.map((x, k) => `<li style="animation-delay:${0.15 + k * 0.08}s">${x}</li>`).join('')}</ul>` : ''}
        ${step.waitFor ? `<div class="tc-do"><span class="dot"></span><span>${step.doText}</span></div>` : ''}
      </div>
      <div class="tc-foot">
        ${s.i === 0 ? `<button class="tc-skip" data-t="skip">${step.skipLabel || 'Skip tour'}</button>` : `<button class="tc-skip" data-t="back">&larr; Back</button>`}
        ${center ? '' : `<div class="tc-bar"><i style="width:${pct}%"></i></div>`}
        <div style="display:flex;gap:6px">
          ${s.i > 0 && s.i < n - 1 ? '<button class="tc-skip" data-t="skip">Skip</button>' : ''}
          <button class="btn primary" data-t="next" ${step.waitFor ? 'disabled' : ''}>${step.nextLabel || (s.i === n - 1 ? 'Start exploring' : 'Next')}</button>
        </div>
      </div>`;
    s.card.querySelector('[data-t=next]').onclick = () => next();
    const sk = s.card.querySelectorAll('[data-t=skip]'); sk.forEach((b) => (b.onclick = skip));
    const bk = s.card.querySelector('[data-t=back]'); if (bk) bk.onclick = back;
    setTimeout(() => { const nb = s.card.querySelector('[data-t=next]'); if (nb && !nb.disabled) nb.focus({ preventScroll: true }); }, 50);
  }

  function place() {
    const s = state; if (!s) return;
    const step = s.steps[s.i];
    const target = step.target && (typeof step.target === 'function' ? step.target() : document.querySelector(step.target));
    const vw = innerWidth, vh = innerHeight;
    let r, radius = 10;
    if (target && target.getBoundingClientRect().width) {
      const b = target.getBoundingClientRect(), cs = getComputedStyle(target);
      const own = parseFloat(cs.borderTopLeftRadius) || 0;
      const pad = step.pad ?? (own >= 8 || cs.borderTopWidth !== '0px' && b.width > 200 ? 0 : 4);   // panels: hug the border; buttons: a little room
      r = { x: b.left - pad, y: b.top - pad, w: b.width + pad * 2, h: b.height + pad * 2 };
      radius = own + pad;
    } else {
      r = { x: vw / 2, y: vh / 2, w: 0, h: 0 };
    }
    s.rect = r;
    s.spot.style.borderRadius = radius + 'px';
    Object.assign(s.spot.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    s.spot.classList.toggle('center', !r.w);
    // click blockers around the hole
    const [t, bo, l, ri] = s.blockers;
    Object.assign(t.style, { left: 0, top: 0, width: vw + 'px', height: Math.max(0, r.y) + 'px' });
    Object.assign(bo.style, { left: 0, top: r.y + r.h + 'px', width: vw + 'px', height: Math.max(0, vh - r.y - r.h) + 'px' });
    Object.assign(l.style, { left: 0, top: r.y + 'px', width: Math.max(0, r.x) + 'px', height: r.h + 'px' });
    Object.assign(ri.style, { left: r.x + r.w + 'px', top: r.y + 'px', width: Math.max(0, vw - r.x - r.w) + 'px', height: r.h + 'px' });
    // card position
    const c = s.card, cw = c.offsetWidth, ch = c.offsetHeight, gap = 16;
    const arrow = c.querySelector('.tc-arrow');
    if (!r.w) { c.style.left = (vw - cw) / 2 + 'px'; c.style.top = Math.max(20, (vh - ch) / 2) + 'px'; arrow.style.display = 'none'; return; }
    const fits = {
      right: r.x + r.w + gap + cw < vw - 10, left: r.x - gap - cw > 10,
      bottom: r.y + r.h + gap + ch < vh - 10, top: r.y - gap - ch > 10,
    };
    const order = [step.side || 'right', 'right', 'bottom', 'left', 'top'];
    const side = order.find((k) => fits[k]) || 'bottom';
    let x, y;
    if (side === 'right') { x = r.x + r.w + gap; y = r.y + r.h / 2 - ch / 2; }
    if (side === 'left') { x = r.x - gap - cw; y = r.y + r.h / 2 - ch / 2; }
    if (side === 'bottom') { x = r.x + r.w / 2 - cw / 2; y = r.y + r.h + gap; }
    if (side === 'top') { x = r.x + r.w / 2 - cw / 2; y = r.y - gap - ch; }
    x = Math.max(10, Math.min(vw - cw - 10, x)); y = Math.max(10, Math.min(vh - ch - 10, y));
    c.style.left = x + 'px'; c.style.top = y + 'px';
    arrow.style.display = 'block';
    const ax = Math.max(16, Math.min(cw - 30, r.x + r.w / 2 - x - 7)), ay = Math.max(16, Math.min(ch - 30, r.y + r.h / 2 - y - 7));
    const A = { right: { left: '-8.5px', top: ay + 'px', borderRight: 0, borderTop: 0 }, left: { left: cw - 6.5 + 'px', top: ay + 'px', borderLeft: 0, borderBottom: 0 },
      bottom: { top: '-8.5px', left: ax + 'px', borderRight: 0, borderBottom: 0 }, top: { top: ch - 6.5 + 'px', left: ax + 'px', borderLeft: 0, borderTop: 0 } }[side];
    arrow.style.cssText = 'display:block'; Object.assign(arrow.style, A);
  }

  function next() { if (!state || state.waiting) return; go(state.i + 1); }
  function back() { if (!state || state.i === 0) return; go(state.i - 1); }
  function skip() { const f = state && state.onSkip; stop(); if (f) f(); }
  function finish() { const f = state && state.onFinish; stop(); if (f) f(); }
  function stop() {
    if (!state) return;
    if (state.cleanup) state.cleanup();
    state.unbind();
    const { spot, card, blockers } = state;
    card.style.opacity = 0; spot.style.opacity = 0;
    setTimeout(() => { spot.remove(); card.remove(); blockers.forEach((b) => b.remove()); }, 250);
    state = null;
  }

  window.Tour = { start, stop, next, active: () => !!state };
})();
