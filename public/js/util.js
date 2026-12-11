// Small shared helpers.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const key = (k) => 'if:' + k;
  const store = {
    key,
    get(k, d) { try { const v = localStorage.getItem(key(k)); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch (_) {} },
  };

  async function api(path, opts = {}) {
    const init = { ...opts, headers: { ...(opts.headers || {}) } };
    if (opts.json !== undefined) { init.method = init.method || 'POST'; init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
    const r = await fetch(path, init);
    const ct = r.headers.get('content-type') || '';
    const body = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw Object.assign(new Error((body && body.error) || (typeof body === 'string' ? body : r.statusText)), { status: r.status, body });
    return body;
  }

  let toastT;
  function toast(t, ms = 2600) {
    const el = $('#toast'); el.textContent = t; el.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), ms);
  }

  let onModalClose = null;
  function modal(title, html, { onClose, wide } = {}) {
    $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html;
    $('.modal-box').style.width = wide ? 'min(980px, 96vw)' : '';
    $('#modal').classList.remove('hidden'); onModalClose = onClose || null;
    return $('#modalBody');
  }
  function closeModal() { $('#modal').classList.add('hidden'); const f = onModalClose; onModalClose = null; if (f) f(); }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });

  function confirmBox(title, text, okLabel = 'OK', danger = false) {
    return new Promise((resolve) => {
      const b = modal(title, `<p>${text}</p><div class="actions"><button class="btn" data-a="no">Cancel</button><button class="btn ${danger ? '' : 'primary'}" data-a="yes" style="${danger ? 'color:var(--red);border-color:var(--red)' : ''}">${esc(okLabel)}</button></div>`, { onClose: () => resolve(false) });
      b.querySelector('[data-a=no]').onclick = () => closeModal();
      b.querySelector('[data-a=yes]').onclick = () => { onModalClose = null; closeModal(); resolve(true); };
    });
  }
  function promptBox(title, label, value = '') {
    return new Promise((resolve) => {
      const b = modal(title, `<label class="f">${esc(label)}</label><input type="text" id="pbx" value="${esc(value)}"><div class="actions"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="yes">OK</button></div>`, { onClose: () => resolve(null) });
      const inp = b.querySelector('#pbx'); inp.focus(); inp.select();
      const ok = () => { const v = inp.value.trim(); onModalClose = null; closeModal(); resolve(v || null); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      b.querySelector('[data-a=no]').onclick = () => closeModal();
      b.querySelector('[data-a=yes]').onclick = ok;
    });
  }

  function download(name, data, type = 'text/plain;charset=utf-8') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function downloadPost(path, json, fallbackName) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
    if (!r.ok) { let m = r.statusText; try { m = (await r.json()).error; } catch (_) {} throw new Error(m); }
    const cd = r.headers.get('content-disposition') || '';
    const name = (/filename="([^"]+)"/.exec(cd) || [, fallbackName])[1];
    download(name, await r.blob());
  }

  // Copying is blocked by the browser when the page isn't focused or isn't served securely
  async function copyText(text, done) {
    try { await navigator.clipboard.writeText(text); toast(done); } catch (_) { toast('The browser blocked copying. Click the page and try again, or export to a file.', 4000); }
  }

  const nf = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  function fmtNum(v) { const n = Number(v); return isFinite(n) ? nf.format(n) : String(v); }
  function compact(v) {
    const n = Number(v); if (!isFinite(n)) return String(v);
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return nf.format(n);
  }
  function bytes(n) { if (!n && n !== 0) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return `${n.toFixed(i ? 1 : 0)} ${u[i]}`; }
  function ago(iso) {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return new Date(iso).toLocaleDateString();
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const safeFile = (s) => String(s || 'export').replace(/[^\w.-]+/g, '_').slice(0, 80);

  // report browser errors to the server log (a few per page load at most)
  let reported = 0;
  const report = (message, stack) => { if (reported++ >= 5) return; try { navigator.sendBeacon && navigator.sendBeacon('/api/client-error', new Blob([JSON.stringify({ message, stack, page: location.pathname })], { type: 'application/json' })); } catch (_) {} };
  window.addEventListener('error', (e) => report(e.message, e.error && e.error.stack));
  window.addEventListener('unhandledrejection', (e) => report(String(e.reason && e.reason.message || e.reason), e.reason && e.reason.stack));

  window.U = { $, $$, esc, store, api, toast, modal, closeModal, confirmBox, promptBox, download, downloadPost, copyText, fmtNum, compact, bytes, ago, debounce, safeFile };
})();
