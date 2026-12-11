// The connect page: shows the right command for this computer, then checks that InsightFlow is running on it.
(function () {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const site = document.body.dataset.site.replace(/\/+$/, '');
  const APP = document.body.dataset.published ? 'http://localhost:8790' : location.origin;   // the website, or a running InsightFlow
  const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem('if-connect:' + k); localStorage.setItem('if-connect:' + k, v); } catch (_) { /* private window */ } return null; };
  const ua = navigator.userAgent;
  let os = /Windows/.test(ua) ? 'win' : /Mac|iPhone|iPad/.test(ua) ? 'mac' : /Linux|X11/.test(ua) ? 'linux' : 'win';
  let mode = remember('done') ? 'back' : 'new';

  const COMMANDS = {
    new: { win: `irm ${site}/install.ps1 | iex`, mac: `curl -fsSL ${site}/install.sh | sh`, linux: `curl -fsSL ${site}/install.sh | sh` },
    back: { win: '& "$HOME\\.insightflow\\start.cmd"', mac: 'sh ~/.insightflow/start.sh', linux: 'sh ~/.insightflow/start.sh' },
  };
  function show() {
    $$('.choice button').forEach((b) => { const on = b.dataset.mode === mode; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    $$('.os button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.os === os));
    $$('[data-for]').forEach((e) => { e.hidden = e.dataset.for !== os; });
    $$('[data-mode-only]').forEach((e) => { e.hidden = e.dataset.modeOnly !== mode; });
    $('#steps').setAttribute('aria-labelledby', mode === 'new' ? 'tabNew' : 'tabBack');
    $('#command').textContent = COMMANDS[mode][os];
    $('#exampleFolder').textContent = os === 'win' ? 'C:\\Users\\you\\InsightFlow' : os === 'mac' ? '/Users/you/InsightFlow' : '/home/you/InsightFlow';
    $('#copy').textContent = 'Copy';
  }
  $$('.choice button').forEach((b) => {
    b.onclick = () => { mode = b.dataset.mode; show(); };
    b.onkeydown = (e) => { if (!/^Arrow(Left|Right)$/.test(e.key)) return; mode = mode === 'new' ? 'back' : 'new'; show(); $(`.choice [data-mode=${mode}]`).focus(); };
  });
  $$('.os button').forEach((b) => { b.onclick = () => { os = b.dataset.os; show(); }; });
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#command').textContent); $('#copy').textContent = 'Copied'; }
    catch (_) { getSelection().selectAllChildren($('#command')); $('#copy').textContent = 'Press Ctrl+C'; }
    setTimeout(() => { $('#copy').textContent = 'Copy'; }, 2500);
  };

  const result = (kind, html) => { $('#result').className = 'result ' + kind; $('#result').innerHTML = html; };
  const portal = `<a class="btn btn-accent" href="${APP}/app">Open InsightFlow <span class="arr">&rarr;</span></a>`;
  $('#test').onclick = async () => {
    const btn = $('#test'); btn.disabled = true; btn.textContent = 'Testing…';
    result('', '<p>Looking for InsightFlow on this computer. If your browser asks to reach apps on this device, press <b>Allow</b>.</p>');
    try {
      const r = await fetch(APP + '/api/ping', { signal: AbortSignal.timeout(30000), cache: 'no-store' });
      const j = await r.json();
      if (j.app !== 'InsightFlow') throw new Error('something else answered');
      remember('done', '1');
      result('ok', `<h3>Connected</h3><p>InsightFlow ${String(j.version).replace(/[^\w.-]/g, '')} is running on this computer.</p>${portal}`);
      $('#result a').focus();
    } catch (_) {
      const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(ua);
      result('bad', safari
        ? `<h3>Safari can't run this test</h3><p>It doesn't let websites check your computer. If the terminal says <b>InsightFlow is running</b>, you can open it.</p>${portal}`
        : `<h3>Not connected yet</h3><ul><li>Does the terminal say <b>InsightFlow is running</b>? Keep it open, then test again.</li><li>Closed it? Choose <b>Already set up</b> above and run that command.</li><li>If your browser asked for permission and you said no, allow it from the icon beside the address.</li></ul><p>Still stuck, but it is running? <a href="${APP}/app">Open it directly</a>.</p>`);
    }
    btn.disabled = false; btn.textContent = 'Test connection';
  };
  show();
})();
