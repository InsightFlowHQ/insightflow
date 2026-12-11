// Homepage behaviour: scroll reveals, counters, the typing demo, the dialect demo and the chart story.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#year').textContent = new Date().getFullYear();

  // ---------- nav shadow ----------
  const nav = $('#nav');
  addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 10), { passive: true });

  // ---------- SQL highlighting for the demos ----------
  const KW = new Set(('select from where and or not in is null as on join left right inner outer group by order having limit offset distinct ' +
    'union all with case when then else end asc desc top fetch first rows only nulls interval between like').split(' '));
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function highlight(src) {
    return src.replace(/(--[^\n]*)|('(?:[^']|'')*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()|([A-Za-z_][A-Za-z0-9_]*)|([^A-Za-z0-9_'-]+|-)/g,
      (m, c, s, n, f, w, o) => {
        if (c) return `<span class="c">${esc(c)}</span>`;
        if (s) return `<span class="s">${esc(s)}</span>`;
        if (n) return `<span class="n">${n}</span>`;
        if (f) return KW.has(f.toLowerCase()) ? `<span class="k">${esc(f)}</span>` : `<span class="f">${esc(f)}</span>`;
        if (w) return KW.has(w.toLowerCase()) ? `<span class="k">${esc(w)}</span>` : esc(w);
        return esc(o);
      });
  }

  // ---------- data used by the demo charts ----------
  const months = []; for (let y = 2024; y <= 2025; y++) for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
  const seasonal = (i, base, amp, trend) => Math.round(base * (1 + trend * i) * (1 + amp * Math.sin((i % 12) / 12 * Math.PI * 2 - 1.2) + (i % 12 >= 9 ? 0.28 : 0)) * (0.94 + ((i * 37) % 11) / 90));
  const instore = months.map((_, i) => seasonal(i, 4.1e6, 0.12, 0.012));
  const online = months.map((_, i) => seasonal(i, 2.2e6, 0.18, 0.03));
  const categories = [['Laptops', 128.4e6], ['Phones', 66.1e6], ['Audio', 23.7e6], ['Wearables', 20.5e6], ['Smart Home', 9.8e6], ['Accessories', 7.9e6]];
  const C = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
  const compact = (v) => { const a = Math.abs(v); return a >= 1e6 ? (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(v); };
  const axis = { axisLine: { lineStyle: { color: '#cfc9bb' } }, axisTick: { show: false }, axisLabel: { color: '#6b6f76', fontSize: 11 }, splitLine: { lineStyle: { color: '#ebe6db' } } };
  const base = { animationDuration: 700, animationDurationUpdate: 600, color: C, textStyle: { fontFamily: 'Segoe UI, system-ui, sans-serif' },
    tooltip: { confine: true, backgroundColor: '#fffdf9', borderColor: '#14161b', textStyle: { color: '#14161b', fontSize: 12 } } };

  const OPTIONS = {
    line: () => ({ ...base, legend: { top: 0, icon: 'roundRect', itemWidth: 11, itemHeight: 11, textStyle: { color: '#5f636b' } }, grid: { left: 8, right: 64, top: 30, bottom: 6, containLabel: true },
      tooltip: { ...base.tooltip, trigger: 'axis' }, xAxis: { ...axis, type: 'category', data: months, boundaryGap: false, splitLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: (v) => (v.endsWith('-01') ? v.slice(0, 4) : v.endsWith('-07') ? 'Jul' : ''), interval: 0, hideOverlap: true } },
      yAxis: { ...axis, type: 'value', axisLabel: { ...axis.axisLabel, formatter: compact } },
      series: [{ name: 'In-store', type: 'line', data: instore, showSymbol: false, lineStyle: { width: 2.2 }, endLabel: { show: true, formatter: '{a}', color: '#5f636b', fontSize: 11 } },
        { name: 'Online', type: 'line', data: online, showSymbol: false, lineStyle: { width: 2.2 }, endLabel: { show: true, formatter: '{a}', color: '#5f636b', fontSize: 11 } }] }),
    hbar: () => ({ ...base, grid: { left: 8, right: 46, top: 6, bottom: 6, containLabel: true }, tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { ...axis, type: 'value', axisLabel: { ...axis.axisLabel, formatter: compact } }, yAxis: { ...axis, type: 'category', inverse: true, data: categories.map((c) => c[0]), splitLine: { show: false } },
      series: [{ type: 'bar', data: categories.map((c) => c[1]), barMaxWidth: 26, itemStyle: { borderRadius: [0, 4, 4, 0] }, label: { show: true, position: 'right', color: '#5f636b', fontSize: 11, formatter: (o) => compact(o.value) } }] }),
    // Legend underneath, so it never sits on the ring in a narrow panel. The total is the ring's own
    // centre label (one copy kept by hideOverlap), so it stays in the hole wherever the ring is.
    donut: () => ({ ...base, legend: { bottom: 0, left: 'center', icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 10, textStyle: { color: '#5f636b', fontSize: 12 } }, tooltip: { ...base.tooltip, trigger: 'item' },
      series: [{ type: 'pie', radius: ['40%', '60%'], center: ['50%', '43%'], itemStyle: { borderColor: '#fffdf9', borderWidth: 2, borderRadius: 4 },
        label: { show: true, position: 'center', formatter: '256M\nrevenue', fontSize: 17, fontWeight: 600, fontFamily: 'Segoe UI, sans-serif', color: '#14161b', lineHeight: 21 },
        labelLayout: { hideOverlap: true }, emphasis: { scale: true, scaleSize: 4, label: { show: true } },
        data: categories.map(([name, value]) => ({ name, value })) }] }),
    stacked: () => {
      const q = ['Q1', 'Q2', 'Q3', 'Q4', 'Q1 25', 'Q2 25', 'Q3 25', 'Q4 25'];
      const seg = ['Consumer', 'Small Business', 'Corporate'];
      const val = (i, k) => Math.round([9.1, 3.9, 2.4][k] * (1 + i * 0.05) * (i % 4 === 3 ? 1.3 : 1) * 1e6);
      return { ...base, legend: { top: 0, icon: 'roundRect', itemWidth: 11, itemHeight: 11, textStyle: { color: '#5f636b' } }, grid: { left: 8, right: 10, top: 30, bottom: 6, containLabel: true },
        tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' } }, xAxis: { ...axis, type: 'category', data: q, splitLine: { show: false } }, yAxis: { ...axis, type: 'value', axisLabel: { ...axis.axisLabel, formatter: compact } },
        series: seg.map((s, k) => ({ name: s, type: 'bar', stack: 't', data: q.map((_, i) => val(i, k)), barMaxWidth: 34, itemStyle: { borderColor: '#fffdf9', borderWidth: 1, borderRadius: k === 2 ? [4, 4, 0, 0] : 0 } })) };
    },
  };

  // ---------- hero: typing demo ----------
  const heroQueries = [
    { sql: "SELECT date_trunc('month', order_date) AS month,\n       channel,\n       sum(revenue) AS revenue\nFROM order_revenue\nGROUP BY 1, 2\nORDER BY 1;", chart: 'line', cap: 'Line · 48 rows · 21 ms' },
    { sql: "SELECT c.category_name,\n       sum(i.quantity * i.unit_price) AS sales\nFROM order_items i\nJOIN products p USING (product_id)\nJOIN categories c USING (category_id)\nGROUP BY 1\nORDER BY 2 DESC;", chart: 'hbar', cap: 'Bar · 6 rows · 14 ms' },
    { sql: "SELECT category_name, sum(sales) AS sales\nFROM category_sales\nGROUP BY 1;", chart: 'donut', cap: 'Donut · 6 rows · 9 ms' },
  ];
  const heroCode = $('#heroCode');
  const heroChart = echarts.init($('#heroChart'), null, { renderer: 'canvas' });
  let heroStarted = false;
  async function heroLoop() {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let k = 0;
    // start with the first chart already drawn, so the panel is never empty while the query is typed
    heroChart.setOption(OPTIONS[heroQueries[0].chart](), true); $('#heroCaption').textContent = heroQueries[0].cap;
    for (;;) {
      const q = heroQueries[k % heroQueries.length];
      if (reduced) { heroCode.innerHTML = highlight(q.sql); heroChart.setOption(OPTIONS[q.chart](), true); $('#heroCaption').textContent = q.cap; await sleep(5000); k++; continue; }
      for (let i = 0; i <= q.sql.length; i++) {
        heroCode.innerHTML = highlight(q.sql.slice(0, i)) + '<span class="caret"></span>';
        const ch = q.sql[i - 1];
        await sleep(ch === '\n' ? 140 : ch === ' ' ? 45 : 26 + Math.random() * 30);
      }
      await sleep(350);
      heroChart.setOption(OPTIONS[q.chart](), true);
      $('#heroCaption').textContent = q.cap;
      await sleep(3600);
      k++;
    }
  }

  // ---------- dialect demo ----------
  const DIALECTS = [
    { in: "-- SQL Server\nSELECT TOP 5 [product_name],\n       ISNULL(unit_price, 0) AS price,\n       DATEPART(year, launched_on) AS yr\nFROM [dbo].[products]\nORDER BY price DESC;",
      out: "SELECT product_name,\n       COALESCE(unit_price, 0) AS price,\n       EXTRACT(year FROM launched_on) AS yr\nFROM products\nORDER BY price DESC NULLS LAST\nLIMIT 5;" },
    { in: "-- MySQL\nSELECT `channel`,\n       COUNT(*) AS orders,\n       IFNULL(MAX(`status`), 'n/a') AS last_status\nFROM `orders`\nGROUP BY `channel`;",
      out: "SELECT channel,\n       COUNT(*) AS orders,\n       COALESCE(MAX(status), 'n/a') AS last_status\nFROM orders\nGROUP BY channel;" },
    { in: "-- Oracle\nSELECT full_name,\n       NVL(segment, 'Unknown') AS segment,\n       TO_CHAR(signup_date, 'YYYY-MM') AS cohort\nFROM customers\nORDER BY full_name\nFETCH FIRST 10 ROWS ONLY;",
      out: "SELECT full_name,\n       COALESCE(segment, 'Unknown') AS segment,\n       TO_CHAR(signup_date, 'YYYY-MM') AS cohort\nFROM customers\nORDER BY full_name\nFETCH FIRST 10 ROWS ONLY;" },
  ];
  let dIdx = 0, dAuto = true, dTimer = null;
  function showDialect(i) {
    dIdx = i;
    $$('.tabs button').forEach((b) => b.classList.toggle('on', Number(b.dataset.d) === i));
    const a = $('#trIn'), b = $('#trOut');
    a.classList.add('fade'); b.classList.add('fade');
    setTimeout(() => { a.innerHTML = highlight(DIALECTS[i].in); a.classList.remove('fade'); }, 220);
    setTimeout(() => { b.innerHTML = highlight(DIALECTS[i].out); b.classList.remove('fade'); }, 520);
  }
  $('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; dAuto = false; clearInterval(dTimer); showDialect(Number(b.dataset.d)); });
  showDialect(0);
  function startDialectCycle() { if (reduced || dTimer) return; dTimer = setInterval(() => { if (dAuto) showDialect((dIdx + 1) % DIALECTS.length); }, 4200); }

  // ---------- chart story ----------
  const STORY = [
    { type: 'Line', rows: 48, chart: 'line', sql: "SELECT date_trunc('month', order_date) AS month, channel,\n       sum(revenue) AS revenue\nFROM order_revenue GROUP BY 1, 2 ORDER BY 1;" },
    { type: 'Bar · sorted', rows: 6, chart: 'hbar', sql: "SELECT category_name, sum(quantity * unit_price) AS sales\nFROM order_items JOIN products USING (product_id)\nJOIN categories USING (category_id) GROUP BY 1;" },
    { type: 'Donut', rows: 6, chart: 'donut', sql: "-- same query, different chart: picked from the gallery\nSELECT category_name, sum(quantity * unit_price) AS sales ..." },
    { type: 'Stacked column', rows: 24, chart: 'stacked', sql: "SELECT quarter, segment, sum(revenue) AS revenue\nFROM order_revenue JOIN customers USING (customer_id)\nGROUP BY 1, 2;   -- then Download → PDF" },
  ];
  const storyChart = echarts.init($('#storyChart'), null, { renderer: 'canvas' });
  let storyIdx = -1;
  function showStory(i) {
    if (i === storyIdx) return; storyIdx = i;
    const s = STORY[i];
    $$('.step').forEach((el) => el.classList.toggle('active', Number(el.dataset.step) === i));
    $('#storyType').textContent = s.type; $('#storyRows').textContent = s.rows;
    $('#storySql').innerHTML = highlight(s.sql);
    storyChart.setOption(OPTIONS[s.chart](), true);
  }
  showStory(0);
  const stepObs = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) showStory(Number(e.target.dataset.step));
  }, { rootMargin: '-45% 0px -45% 0px' });
  $$('.step').forEach((el) => stepObs.observe(el));

  // ---------- chart type chips ----------
  const TYPES = ['Column', 'Bar', 'Stacked column', '100% stacked', 'Line', 'Area', 'Stacked area', 'Pie', 'Donut', 'Treemap', 'Sunburst', 'Funnel',
    'Waterfall', 'Scatter', 'Bubble', 'Heatmap', 'Histogram', 'Box plot', 'Radar', 'Gauge', 'KPI cards', 'Calendar heatmap', 'Sankey flow', 'Pivot table'];
  $('#types').innerHTML = TYPES.map((t, i) => `<span style="--i:${i}">${t}</span>`).join('');

  // ---------- counters ----------
  function countUp(el) {
    const target = Number(el.dataset.count);
    if (reduced || target === 0) { el.textContent = target; return; }
    const t0 = performance.now(), dur = 1100;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  // ---------- reveal on scroll ----------
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      el.classList.add('in');
      io.unobserve(el);
      if (el.matches('.num')) countUp($('b', el));
      if (el.id === 'importBoard') setTimeout(() => el.classList.add('done'), reduced ? 0 : 1500);
      if (el.classList.contains('hero-demo') && !heroStarted) { heroStarted = true; heroLoop(); }
      if (el.id === 'translate') startDialectCycle();
    }
  }, { threshold: 0.18 });
  $$('.reveal, #importBoard, #types, #translate').forEach((el) => io.observe(el));

  addEventListener('resize', () => { heroChart.resize(); storyChart.resize(); });
})();
