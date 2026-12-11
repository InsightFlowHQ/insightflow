// Visualization engine: turns a query result into charts (ECharts), with a settings panel and exports.
(function () {
  const { esc, fmtNum, compact } = U;

  // ---------- palette (validated categorical order; separate light and dark steps) ----------
  const PALETTE = {
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'],
  };
  const SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
  const SEQ_DARK = ['#0d366b', '#184f95', '#256abf', '#3987e5', '#6da7ec', '#9ec5f4', '#cde2fb'];
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  function theme() {
    const dark = isDark();
    return { dark, colors: dark ? PALETTE.dark : PALETTE.light, seq: dark ? SEQ_DARK : SEQ, surface: dark ? '#1a1a19' : '#ffffff',
      text: css('--text'), muted: css('--muted'), line: css('--line'), line2: css('--line2'), font: css('--font') };
  }

  // ---------- chart catalogue ----------
  const G = (d) => `<svg viewBox="0 0 40 30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const TYPES = [
    { id: 'bar', label: 'Column', group: 'Compare', icon: G('<path d="M7 26V14M15 26V6M23 26V11M31 26V17"/>'), fields: 'x series measures' },
    { id: 'hbar', label: 'Bar', group: 'Compare', icon: G('<path d="M5 6h18M5 12h28M5 18h12M5 24h22"/>'), fields: 'x series measures' },
    { id: 'stacked', label: 'Stacked column', group: 'Compare', icon: G('<path d="M9 26V16M9 16V10M20 26V18M20 18V6M31 26V20M31 20V13" /><path d="M6 16h6M17 18h6M28 20h6" stroke-width="1.2"/>'), fields: 'x series measures' },
    { id: 'stacked100', label: '100% stacked', group: 'Compare', icon: G('<rect x="6" y="4" width="7" height="22"/><rect x="17" y="4" width="7" height="22"/><rect x="28" y="4" width="7" height="22"/><path d="M6 14h7M17 10h7M28 17h7" stroke-width="1.2"/>'), fields: 'x series measures' },
    { id: 'line', label: 'Line', group: 'Trend', icon: G('<path d="M4 23l9-8 7 5 7-11 9 4"/>'), fields: 'x series measures grain' },
    { id: 'area', label: 'Area', group: 'Trend', icon: G('<path d="M4 24l9-9 7 5 7-11 9 5v15H4z" fill="currentColor" fill-opacity=".2"/>'), fields: 'x series measures grain' },
    { id: 'stackedarea', label: 'Stacked area', group: 'Trend', icon: G('<path d="M4 26V18l10-5 9 3 13-6v16z" fill="currentColor" fill-opacity=".15"/><path d="M4 22l10-3 9 2 13-4"/>'), fields: 'x series measures grain' },
    { id: 'pie', label: 'Pie', group: 'Part of whole', icon: G('<circle cx="20" cy="15" r="11"/><path d="M20 4v11l9 6"/>'), fields: 'x measure' },
    { id: 'donut', label: 'Donut', group: 'Part of whole', icon: G('<circle cx="20" cy="15" r="11"/><circle cx="20" cy="15" r="5"/><path d="M20 4v6"/>'), fields: 'x measure' },
    { id: 'treemap', label: 'Treemap', group: 'Part of whole', icon: G('<rect x="4" y="3" width="32" height="24"/><path d="M20 3v24M20 15h16M28 15v12"/>'), fields: 'x series measure' },
    { id: 'sunburst', label: 'Sunburst', group: 'Part of whole', icon: G('<circle cx="20" cy="15" r="12"/><circle cx="20" cy="15" r="6"/><path d="M20 3v6M32 15h-6M20 21v6"/>'), fields: 'x series measure' },
    { id: 'funnel', label: 'Funnel', group: 'Part of whole', icon: G('<path d="M5 5h30l-6 7H11zM11 14h18l-4 6h-10zM15 22h10l-2 5h-6z"/>'), fields: 'x measure' },
    { id: 'waterfall', label: 'Waterfall', group: 'Part of whole', icon: G('<path d="M6 26V16M13 16V9M20 9V13M27 13V6M34 26V6"/>'), fields: 'x measure' },
    { id: 'scatter', label: 'Scatter', group: 'Relationship', icon: G('<path d="M5 26h31M5 26V4"/><circle cx="12" cy="19" r="1.5"/><circle cx="18" cy="13" r="1.5"/><circle cx="25" cy="16" r="1.5"/><circle cx="30" cy="8" r="1.5"/>'), fields: 'xnum ynum group' },
    { id: 'bubble', label: 'Bubble', group: 'Relationship', icon: G('<circle cx="12" cy="18" r="4"/><circle cx="24" cy="11" r="6"/><circle cx="31" cy="21" r="3"/>'), fields: 'xnum ynum size group' },
    { id: 'heatmap', label: 'Heatmap', group: 'Relationship', icon: G('<rect x="5" y="4" width="30" height="22"/><path d="M15 4v22M25 4v22M5 11h30M5 19h30"/>'), fields: 'x series measure' },
    { id: 'histogram', label: 'Histogram', group: 'Distribution', icon: G('<path d="M5 26h30M7 26V18h5v8M12 26V10h5v16M17 26V6h5v20M22 26V13h5v13M27 26V20h5v6"/>'), fields: 'value bins' },
    { id: 'boxplot', label: 'Box plot', group: 'Distribution', icon: G('<path d="M12 4v4M12 22v4M8 8h8v14H8zM8 15h8M28 6v5M28 20v5M24 11h8v9h-8zM24 16h8"/>'), fields: 'xopt value' },
    { id: 'radar', label: 'Radar', group: 'Other', icon: G('<path d="M20 3l12 9-5 14H13L8 12z"/><path d="M20 9l7 5-3 8h-8l-3-8z" fill="currentColor" fill-opacity=".2"/>'), fields: 'x series measures' },
    { id: 'gauge', label: 'Gauge', group: 'Other', icon: G('<path d="M6 24a14 14 0 0 1 28 0"/><path d="M20 24l7-9"/>'), fields: 'measure max' },
    { id: 'kpi', label: 'KPI cards', group: 'Other', icon: G('<rect x="3" y="7" width="15" height="16" rx="2"/><rect x="22" y="7" width="15" height="16" rx="2"/><path d="M7 17h7M26 17h7M7 12h4M26 12h4" stroke-width="1.5"/>'), fields: 'measures' },
    { id: 'calendar', label: 'Calendar heatmap', group: 'Other', icon: G('<rect x="4" y="5" width="32" height="21" rx="2"/><path d="M4 11h32M12 11v15M20 11v15M28 11v15M4 18h32" stroke-width="1.3"/>'), fields: 'date measure' },
    { id: 'sankey', label: 'Sankey flow', group: 'Other', icon: G('<path d="M5 6h4c10 0 12 18 22 18h4M5 22h4c10 0 12-14 22-14h4" stroke-width="3" stroke-opacity=".6"/>'), fields: 'x series measure' },
    { id: 'pivot', label: 'Pivot table', group: 'Other', icon: G('<rect x="4" y="4" width="32" height="22" rx="1"/><path d="M4 10h32M14 4v22M25 4v22M4 16h32M4 21h32" stroke-width="1.2"/>'), fields: 'x series measure' },
  ];
  const TYPE = Object.fromEntries(TYPES.map((t) => [t.id, t]));
  const AGGS = [['sum', 'Sum'], ['avg', 'Average'], ['count', 'Count'], ['countd', 'Count distinct'], ['min', 'Min'], ['max', 'Max'], ['median', 'Median'], ['none', 'Value (no grouping)']];

  // ---------- data helpers ----------
  const toNum = (v) => { if (v === null || v === undefined || v === '') return NaN; if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; const n = Number(v); return n; };
  const isNumCol = (c) => c.cat === 'number';
  const isDateCol = (c) => c.cat === 'date' || c.cat === 'datetime';
  const label = (v) => (v === null || v === undefined ? '(empty)' : typeof v === 'object' ? JSON.stringify(v) : String(v));

  function dateKey(v, grain) {
    if (v === null || v === undefined) return null;
    const s = String(v);
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (!m) return s;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    switch (grain) {
      case 'year': return String(y);
      case 'quarter': return `${y}-Q${Math.floor((mo - 1) / 3) + 1}`;
      case 'month': return `${m[1]}-${m[2]}`;
      case 'week': { const dt = new Date(Date.UTC(y, mo - 1, d)); const wd = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - wd); return dt.toISOString().slice(0, 10); }
      case 'day': return `${m[1]}-${m[2]}-${m[3]}`;
      default: return s.length > 10 ? s.replace('T', ' ').slice(0, 19) : s;
    }
  }

  function aggregate(values, agg) {
    if (agg === 'count') return values.length;
    if (agg === 'countd') return new Set(values.map((v) => label(v))).size;
    const nums = values.map(toNum).filter((n) => !isNaN(n));
    if (!nums.length) return null;
    switch (agg) {
      case 'avg': return nums.reduce((a, b) => a + b, 0) / nums.length;
      case 'min': return Math.min(...nums);
      case 'max': return Math.max(...nums);
      case 'median': { const s = [...nums].sort((a, b) => a - b); const k = Math.floor(s.length / 2); return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; }
      default: return nums.reduce((a, b) => a + b, 0);
    }
  }

  const idx = (data, name) => data.columns.findIndex((c) => c.name === name);

  /** Groups rows by x (and series) and aggregates measures. */
  function pivotData(data, st, { cap = 8, keepAllX = false } = {}) {
    const xi = idx(data, st.x), si = st.series ? idx(data, st.series) : -1;
    const measures = (st.measures || []).filter((m) => idx(data, m.col) >= 0 || m.agg === 'count');
    if (xi < 0 || !measures.length) return null;
    const xCol = data.columns[xi];
    const grain = isDateCol(xCol) ? (st.grain || 'auto') : null;
    const xKey = (v) => (grain && grain !== 'auto' ? dateKey(v, grain) : grain ? dateKey(v, null) : label(v));
    const xOrder = [], xSeen = new Map();
    const useSeries = si >= 0;
    const mList = useSeries ? [measures[0]] : measures;
    const buckets = new Map();   // key x|s -> arrays per measure
    const sOrder = [], sSeen = new Set();
    for (const row of data.rows) {
      const xk = xKey(row[xi]);
      if (!xSeen.has(xk)) { xSeen.set(xk, row[xi]); xOrder.push(xk); }
      const sk = useSeries ? label(row[si]) : null;
      if (useSeries && !sSeen.has(sk)) { sSeen.add(sk); sOrder.push(sk); }
      const key = xk + '\u0001' + sk;
      let b = buckets.get(key); if (!b) { b = mList.map(() => []); buckets.set(key, b); }
      mList.forEach((m, j) => { const ci = idx(data, m.col); b[j].push(ci >= 0 ? row[ci] : 1); });
    }
    const series = useSeries ? sOrder.map((s) => ({ name: s, key: s, m: mList[0] })) : mList.map((m, j) => ({ name: measureName(m), key: null, j, m }));
    const val = (xk, s, j) => { const b = buckets.get(xk + '\u0001' + s.key); if (!b) return null; const m = s.m; return aggregate(b[useSeries ? 0 : j], m.agg === 'none' ? 'sum' : m.agg); };
    let xs = xOrder;
    // order x
    const totals = new Map(xs.map((x) => [x, series.reduce((a, s, j) => a + (Number(val(x, s, s.j ?? 0)) || 0), 0)]));
    if (isDateCol(xCol) || isNumCol(xCol)) xs = [...xs].sort((a, b) => (isNumCol(xCol) ? Number(xSeen.get(a)) - Number(xSeen.get(b)) : String(a).localeCompare(String(b))));
    if (st.sort === 'desc') xs = [...xs].sort((a, b) => totals.get(b) - totals.get(a));
    else if (st.sort === 'asc') xs = [...xs].sort((a, b) => totals.get(a) - totals.get(b));
    else if (st.sort === 'label') xs = [...xs].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    // top N + Other for categories
    let otherX = false;
    const topN = Number(st.topN) || 0;
    if (!keepAllX && topN > 0 && xs.length > topN && !isDateCol(xCol)) {
      const keep = new Set([...xs].sort((a, b) => totals.get(b) - totals.get(a)).slice(0, topN));
      otherX = st.other !== false; xs = xs.filter((x) => keep.has(x));
      if (otherX) {
        const rest = xOrder.filter((x) => !keep.has(x));
        for (const s of series) {
          const merged = s.m ? (useSeries ? [[]] : mList.map(() => [])) : [];
          for (const x of rest) { const b = buckets.get(x + '\u0001' + s.key); if (b) b.forEach((arr, j) => merged[j] && merged[j].push(...arr)); }
          buckets.set('Other\u0001' + s.key, merged);
        }
        xs = [...xs, 'Other'];
      }
    }
    // cap series count: fold the smallest into "Other"
    let ser = series;
    if (useSeries && series.length > cap) {
      const tot = (s) => xs.reduce((a, x) => a + (Number(val(x, s, 0)) || 0), 0);
      const ranked = [...series].sort((a, b) => tot(b) - tot(a));
      const keep = new Set(ranked.slice(0, cap - 1).map((s) => s.key));
      const rest = series.filter((s) => !keep.has(s.key));
      for (const x of xs) {
        const merged = [[]];
        for (const s of rest) { const b = buckets.get(x + '\u0001' + s.key); if (b) merged[0].push(...b[0]); }
        buckets.set(x + '\u0001' + '\u0002other', merged);
      }
      ser = [...series.filter((s) => keep.has(s.key)), { name: 'Other', key: '\u0002other', m: mList[0] }];
    }
    const matrix = ser.map((s) => xs.map((x) => { const v = val(x, s, s.j ?? 0); return v === null ? null : Number(v); }));
    return { xs, series: ser, matrix, xCol, useSeries, mList, folded: useSeries && series.length > cap, otherX };
  }

  function measureName(m) {
    if (m.agg === 'count' && !m.col) return 'Count';
    const a = { sum: 'Sum of', avg: 'Average', count: 'Count of', countd: 'Distinct', min: 'Min', max: 'Max', median: 'Median', none: '' }[m.agg] || '';
    return (a ? a + ' ' : '') + m.col;
  }

  // ---------- recommendations ----------
  function suggest(data, prev) {
    const cols = data.columns;
    const nums = cols.filter(isNumCol), dates = cols.filter(isDateCol), texts = cols.filter((c) => !isNumCol(c) && !isDateCol(c));
    const card = (c) => new Set(data.rows.slice(0, 2000).map((r) => label(r[idx(data, c.name)]))).size;
    const st = { type: 'bar', x: null, series: null, measures: [], sort: 'none', topN: 0, labels: false, smooth: false, legend: 'auto', grain: 'auto', title: '', numberFormat: 'compact', stack: false, bins: 0, max: 0 };
    // keep the user's choices where they still fit the new columns
    if (prev && prev.userType) {
      Object.assign(st, prev, { x: has(cols, prev.x) ? prev.x : null, series: has(cols, prev.series) ? prev.series : null,
        measures: (prev.measures || []).filter((m) => has(cols, m.col) || (m.agg === 'count' && !m.col)), size: has(cols, prev.size) ? prev.size : null,
        y: has(cols, prev.y) ? prev.y : null, value: has(cols, prev.value) ? prev.value : null });
      fillMissing(st, data, { nums, dates, texts });
      return st;
    }
    if (!data.rows.length || !cols.length) return st;
    // keep non-type choices (title, labels...) from before
    if (prev) for (const k of ['labels', 'legend', 'title', 'numberFormat', 'smooth']) st[k] = prev[k];
    const idLike = (c) => /(^|_)(id|key|code|zip|phone|year)$/i.test(c.name) && c.cat === 'number';
    const measuresFrom = (list) => list.filter((c) => !idLike(c)).slice(0, 3).map((c) => ({ col: c.name, agg: 'sum' }));
    const meas = nums.filter((c) => !idLike(c));
    if (data.rows.length === 1 && nums.length && nums.length <= 6) { st.type = 'kpi'; st.measures = nums.map((c) => ({ col: c.name, agg: 'sum' })); return st; }
    if (dates.length && meas.length) {
      st.type = 'line'; st.x = dates[0].name; st.measures = measuresFrom(meas);
      const lowCard = texts.find((c) => { const k = card(c); return k >= 2 && k <= 8; });
      if (lowCard && st.measures.length === 1) st.series = lowCard.name;
      if (lowCard && st.measures.length > 1) { st.series = lowCard.name; st.measures = st.measures.slice(0, 1); }
      const n = new Set(data.rows.map((r) => r[idx(data, dates[0].name)])).size;
      st.grain = n > 120 ? 'month' : 'auto';
      return st;
    }
    if (texts.length && meas.length) {
      st.x = texts[0].name; st.measures = measuresFrom(meas);
      const k = card(texts[0]);
      if (texts.length >= 2 && st.measures.length === 1) {
        const k2 = card(texts[1]);
        if (k2 <= 8) { st.type = 'stacked'; st.series = texts[1].name; return st; }
        st.type = 'heatmap'; st.series = texts[1].name; return st;
      }
      if (k > 10 || texts[0].name.length > 0 && data.rows.some((r) => label(r[idx(data, texts[0].name)]).length > 14)) { st.type = 'hbar'; st.sort = 'desc'; st.topN = k > 25 ? 20 : 0; }
      else st.type = 'bar';
      return st;
    }
    if (texts.length && !meas.length) {
      st.x = texts[0].name; st.measures = [{ col: '', agg: 'count' }]; st.type = card(texts[0]) > 10 ? 'hbar' : 'bar'; st.sort = 'desc'; st.topN = card(texts[0]) > 25 ? 20 : 0;
      return st;
    }
    if (meas.length >= 2) {
      st.type = meas.length >= 3 ? 'bubble' : 'scatter'; st.x = meas[0].name; st.y = meas[1].name; if (meas.length >= 3) st.size = meas[2].name;
      return st;
    }
    if (meas.length === 1) { st.type = 'histogram'; st.value = meas[0].name; return st; }
    st.type = 'pivot';
    return st;
  }
  const has = (cols, name) => !!name && cols.some((c) => c.name === name);
  function fillMissing(st, data, { nums, dates, texts }) {
    const f = TYPE[st.type].fields;
    const colOf = (n) => data.columns.find((c) => c.name === n);
    const CAT_TYPES = ['pie', 'donut', 'funnel', 'treemap', 'sunburst', 'heatmap', 'sankey', 'radar', 'boxplot', 'pivot'];
    const TIME_TYPES = ['line', 'area', 'stackedarea', 'calendar'];
    // move the category to a column that suits the chart (names for pies, dates for trends)
    if (CAT_TYPES.includes(st.type) && st.x && isDateCol(colOf(st.x) || {}) && texts.length) st.x = texts[0].name;
    if (CAT_TYPES.includes(st.type) && st.x && isNumCol(colOf(st.x) || {}) && texts.length) st.x = texts[0].name;
    if (TIME_TYPES.includes(st.type) && dates.length && !isDateCol(colOf(st.x) || {})) st.x = dates[0].name;
    if (['heatmap', 'sankey'].includes(st.type) && (!st.series || st.series === st.x)) st.series = (texts.find((c) => c.name !== st.x) || dates.find((c) => c.name !== st.x) || {}).name || null;
    if (st.type === 'boxplot' && !st.x && texts.length) st.x = texts[0].name;
    if (/\bx\b/.test(f) && !st.x) st.x = ((CAT_TYPES.includes(st.type) ? texts[0] || dates[0] : dates[0] || texts[0]) || data.columns[0] || {}).name || null;
    if (/date/.test(f) && !st.x) st.x = (dates[0] || {}).name || null;
    if (/measure/.test(f) && !st.measures.length) st.measures = nums.length ? [{ col: nums[nums.length - 1].name, agg: 'sum' }] : [{ col: '', agg: 'count' }];
    if (/xnum/.test(f)) { if (!st.x || !nums.some((c) => c.name === st.x)) st.x = (nums[0] || {}).name || null; if (!st.y) st.y = (nums[1] || nums[0] || {}).name || null; }
    if (/size/.test(f) && !st.size) st.size = (nums[2] || nums[0] || {}).name || null;
    if (/value/.test(f) && !st.value) st.value = (nums[0] || {}).name || null;
  }

  // ---------- option builders ----------
  function fmtFn(st) {
    if (st.numberFormat === 'full') return fmtNum;
    if (st.numberFormat === 'percent') return (v) => (v === null ? '' : fmtNum(v * 100) + '%');
    if (st.numberFormat === 'currency') return (v) => (v === null ? '' : new Intl.NumberFormat(undefined, { style: 'currency', currency: st.currency || 'INR', maximumFractionDigits: 0 }).format(v));
    return compact;
  }
  function base(th, st, extra = {}) {
    return {
      animationDuration: 350, animationDurationUpdate: 300, backgroundColor: 'transparent', color: th.colors,
      textStyle: { fontFamily: th.font, color: th.text },
      title: st.title ? { text: st.title, left: 8, top: 4, textStyle: { fontSize: 15, fontWeight: 600, color: th.text } } : undefined,
      tooltip: { confine: true, backgroundColor: th.dark ? '#26272a' : '#ffffff', borderColor: th.line, textStyle: { color: th.text, fontSize: 12.5 }, extraCssText: 'box-shadow:0 4px 18px rgba(0,0,0,.18);border-radius:8px;' },
      ...extra,
    };
  }
  function legendFor(th, st, n) {
    if (st.legend === 'none' || n < 2) return { show: false };
    const pos = st.legend === 'auto' ? 'top' : st.legend;
    const L = { show: true, type: 'scroll', textStyle: { color: th.muted, fontSize: 12 }, itemWidth: 12, itemHeight: 12, icon: 'roundRect', pageTextStyle: { color: th.muted } };
    if (pos === 'right') return { ...L, orient: 'vertical', right: 6, top: 'middle' };
    if (pos === 'bottom') return { ...L, bottom: 4, left: 'center' };
    return { ...L, top: st.title ? 30 : 4, left: 'center' };
  }
  function gridFor(st, legend, horiz) {
    const top = (st.title ? 34 : 10) + (legend.show && legend.top !== undefined && legend.orient !== 'vertical' ? 26 : 0);
    return { left: 12, right: legend.orient === 'vertical' ? 130 : 20, top: top + 6, bottom: legend.bottom !== undefined ? 34 : 10, containLabel: true };
  }
  const axisCommon = (th) => ({ axisLine: { lineStyle: { color: th.line } }, axisTick: { show: false }, axisLabel: { color: th.muted, fontSize: 11.5, hideOverlap: true }, splitLine: { lineStyle: { color: th.line2 } } });

  function cartesian(data, st, th) {
    const p = pivotData(data, st, { cap: 8 });
    if (!p) return need('Pick a category (X axis) and at least one value.');
    const horiz = st.type === 'hbar';
    const isLine = /line|area/.test(st.type);
    const stack = /stacked/.test(st.type) || st.stack;
    const pct = st.type === 'stacked100';
    let matrix = p.matrix;
    if (pct) { const tot = p.xs.map((_, i) => matrix.reduce((a, r) => a + (r[i] || 0), 0)); matrix = matrix.map((r) => r.map((v, i) => (tot[i] ? (v || 0) / tot[i] : 0))); }
    const f = pct ? (v) => (v === null ? '' : (v * 100).toFixed(1) + '%') : fmtFn(st);
    const timeAxis = isLine && isDateCol(p.xCol) && (!st.grain || st.grain === 'auto' || st.grain === 'day' || st.grain === 'week');
    const legend = legendFor(th, st, p.series.length);
    const catAxis = { ...axisCommon(th), type: timeAxis ? 'time' : 'category', data: timeAxis ? undefined : p.xs, boundaryGap: !isLine, splitLine: { show: false },
      axisLabel: { ...axisCommon(th).axisLabel, formatter: timeAxis ? undefined : (v) => (String(v).length > 18 ? String(v).slice(0, 17) + '…' : v) } };
    const valAxis = { ...axisCommon(th), type: 'value', max: pct ? 1 : undefined, axisLabel: { ...axisCommon(th).axisLabel, formatter: (v) => f(v) } };
    const series = p.series.map((s, k) => {
      const d = timeAxis ? p.xs.map((x, i) => [x, matrix[k][i]]) : matrix[k];
      const last = k === p.series.length - 1;
      if (isLine) return {
        name: s.name, type: 'line', data: d, stack: stack ? 'total' : undefined, smooth: !!st.smooth, step: st.step ? 'middle' : undefined,
        showSymbol: p.xs.length <= 40, symbol: 'circle', symbolSize: 7, lineStyle: { width: 2 }, emphasis: { focus: 'series' },
        areaStyle: st.type === 'line' ? undefined : { opacity: stack ? 0.85 : 0.16 }, connectNulls: true,
        label: { show: !!st.labels && p.xs.length <= 30, position: 'top', color: th.muted, fontSize: 11, formatter: (o) => f(Array.isArray(o.value) ? o.value[1] : o.value) },
        endLabel: { show: isLine && !st.labels && p.series.length > 1 && p.series.length <= 4 && st.legend !== 'none', color: th.muted, fontSize: 11, formatter: '{a}' },
      };
      const r = horiz ? [0, 4, 4, 0] : [4, 4, 0, 0];
      return {
        name: s.name, type: 'bar', data: d, stack: stack ? 'total' : undefined, barMaxWidth: 46, barGap: '12%', barCategoryGap: p.series.length > 1 ? '28%' : '36%',
        itemStyle: { borderRadius: stack ? (last ? r : 0) : r, borderColor: th.surface, borderWidth: stack ? 1 : 0 }, emphasis: { focus: 'series' },
        label: { show: !!st.labels, position: stack ? 'inside' : horiz ? 'right' : 'top', color: stack ? '#fff' : th.muted, fontSize: 11, formatter: (o) => f(o.value) },
      };
    });
    const endLabels = isLine && !st.labels && p.series.length > 1 && p.series.length <= 4 && st.legend !== 'none';
    const grid = gridFor(st, legend, horiz);
    if (endLabels) grid.right = 12 + Math.min(110, 7 * Math.max(...p.series.map((s) => String(s.name).length)));
    return {
      option: {
        ...base(th, st), legend, grid,
        tooltip: { ...base(th, st).tooltip, trigger: 'axis', axisPointer: { type: isLine ? 'line' : 'shadow', lineStyle: { color: th.muted } }, valueFormatter: (v) => (pct ? f(v) : fmtNum(v)) },
        xAxis: horiz ? valAxis : catAxis, yAxis: horiz ? { ...catAxis, inverse: true } : valAxis,
        dataZoom: !horiz && p.xs.length > 60 ? [{ type: 'inside' }, { type: 'slider', height: 16, bottom: 4, borderColor: th.line }] : undefined,
        series,
      },
      notes: [p.folded ? `Showing the 7 largest series; the rest are grouped as "Other".` : '', p.otherX ? `Showing the top ${st.topN}; the rest are grouped as "Other".` : ''],
    };
  }

  function pieLike(data, st, th) {
    const s2 = { ...st, measures: st.measures.slice(0, 1), series: null };
    const p = pivotData(data, { ...s2, topN: 0 }, { keepAllX: true });
    if (!p) return need('Pick a category and a value.');
    let items = p.xs.map((x, i) => ({ name: String(x), value: p.matrix[0][i] })).filter((d) => d.value !== null && d.value > 0);
    items.sort((a, b) => b.value - a.value);
    const capN = st.type === 'funnel' ? 10 : Math.min(8, Number(st.topN) || 8);
    let note = '';
    if (items.length > capN) { const rest = items.slice(capN - 1); items = [...items.slice(0, capN - 1), { name: 'Other', value: rest.reduce((a, d) => a + d.value, 0) }]; note = `${rest.length} smaller slices are grouped as "Other".`; }
    const f = fmtFn(st);
    const legend = legendFor(th, { ...st, legend: st.legend === 'auto' ? 'right' : st.legend }, items.length);
    if (st.type === 'funnel') {
      const ramp = th.seq.slice(2);
      return { option: { ...base(th, st), tooltip: { ...base(th, st).tooltip, trigger: 'item', valueFormatter: fmtNum },
        series: [{ type: 'funnel', top: st.title ? 44 : 16, bottom: 16, left: '8%', width: '70%', sort: 'descending', gap: 2, minSize: '8%',
          itemStyle: { borderColor: th.surface, borderWidth: 1 }, label: { show: true, position: 'right', color: th.text, formatter: (o) => `${o.name}  ${f(o.value)}` },
          labelLine: { lineStyle: { color: th.line } },
          data: items.map((d, i) => ({ ...d, itemStyle: { color: ramp[Math.min(ramp.length - 1, Math.floor(i * ramp.length / items.length))] } })) }] }, notes: [note] };
    }
    const donut = st.type === 'donut';
    const total = items.reduce((a, d) => a + d.value, 0);
    return { option: { ...base(th, st), legend,
      tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => `${esc(o.name)}<br><b>${fmtNum(o.value)}</b> · ${o.percent}%` },
      graphic: donut ? [{ type: 'text', left: legend.show ? '34%' : 'center', top: 'middle', style: { text: `${f(total)}\nTotal`, align: 'center', fill: th.text, font: `600 18px ${th.font}`, lineHeight: 22 } }] : undefined,
      series: [{ type: 'pie', radius: donut ? ['46%', '72%'] : [0, '72%'], center: [legend.show ? '38%' : '50%', st.title ? '55%' : '52%'],
        itemStyle: { borderColor: th.surface, borderWidth: 2, borderRadius: 4 }, avoidLabelOverlap: true,
        label: { show: st.labels !== false, color: th.text, formatter: (o) => `${o.name}\n${o.percent}%`, fontSize: 11.5 }, labelLine: { lineStyle: { color: th.line } },
        data: items }] }, notes: [note] };
  }

  function hierarchy(data, st, th) {
    const xi = idx(data, st.x), si = st.series ? idx(data, st.series) : -1, m = st.measures[0];
    if (xi < 0 || !m) return need('Pick a category and a value.');
    const mi = idx(data, m.col);
    const groups = new Map();
    for (const row of data.rows) {
      const a = label(row[xi]), b = si >= 0 ? label(row[si]) : null;
      if (!groups.has(a)) groups.set(a, new Map());
      const g = groups.get(a), k = b ?? '\u0000';
      if (!g.has(k)) g.set(k, []); g.get(k).push(mi >= 0 ? row[mi] : 1);
    }
    const tree = [...groups].map(([a, g], i) => {
      const children = si >= 0 ? [...g].map(([b, vals]) => ({ name: b, value: aggregate(vals, m.agg) || 0 })).filter((c) => c.value > 0) : null;
      const value = children ? children.reduce((s, c) => s + c.value, 0) : aggregate(g.get('\u0000'), m.agg) || 0;
      return { name: a, value, children: children || undefined };
    }).filter((n) => n.value > 0).sort((a, b) => b.value - a.value);
    const f = fmtFn(st);
    if (st.type === 'sunburst') {
      return { option: { ...base(th, st), tooltip: { ...base(th, st).tooltip, trigger: 'item', valueFormatter: fmtNum },
        series: [{ type: 'sunburst', data: tree.map((n, i) => ({ ...n, itemStyle: { color: th.colors[i % 8] } })), radius: ['12%', '90%'], center: ['50%', st.title ? '54%' : '50%'], sort: null,
          itemStyle: { borderColor: th.surface, borderWidth: 2 }, label: { color: '#fff', fontSize: 11, minAngle: 8, rotate: 'radial' },
          levels: [{}, { r0: '12%', r: si >= 0 ? '55%' : '90%' }, { r0: '55%', r: '90%', itemStyle: { opacity: 0.75 }, label: { color: th.text, align: 'right' } }] }] }, notes: [tree.length > 8 ? 'Colours repeat after 8 groups.' : ''] };
    }
    return { option: { ...base(th, st), tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => `${esc(o.treePathInfo?.slice(1).map((t) => t.name).join(' › ') || o.name)}<br><b>${fmtNum(o.value)}</b>` },
      series: [{ type: 'treemap', data: tree.map((n, i) => ({ ...n, itemStyle: { color: th.colors[i % 8] } })), top: st.title ? 40 : 6, left: 6, right: 6, bottom: 6, roam: false, nodeClick: false, breadcrumb: { show: false },
        itemStyle: { borderColor: th.surface, borderWidth: 2, gapWidth: 2, borderRadius: 4 }, label: { color: '#fff', fontSize: 12, formatter: (o) => `${o.name}\n${f(o.value)}` },
        upperLabel: { show: si >= 0, height: 20, color: '#fff', fontWeight: 600 },
        levels: si >= 0 ? [{ itemStyle: { borderWidth: 0, gapWidth: 3 } }, { itemStyle: { gapWidth: 1, borderColorSaturation: 0.6 }, colorSaturation: [0.35, 0.6] }] : undefined }] }, notes: [] };
  }

  function waterfall(data, st, th) {
    const p = pivotData(data, { ...st, series: null, measures: st.measures.slice(0, 1) });
    if (!p) return need('Pick a category and a value (the change for each step).');
    const vals = p.matrix[0].map((v) => v || 0);
    const baseArr = [], up = [], down = []; let run = 0;
    vals.forEach((v) => { if (v >= 0) { baseArr.push(run); up.push(v); down.push(null); } else { baseArr.push(run + v); up.push(null); down.push(-v); } run += v; });
    const xs = [...p.xs, 'Total']; baseArr.push(0); up.push(null); down.push(null);
    const total = [...vals.map(() => null), run];
    const f = fmtFn(st);
    return { option: { ...base(th, st), legend: legendFor(th, st, 3), grid: gridFor(st, legendFor(th, st, 3)),
      tooltip: { ...base(th, st).tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps) => { const i = ps[0].dataIndex; return `${esc(xs[i])}<br><b>${fmtNum(i === xs.length - 1 ? run : vals[i])}</b>`; } },
      xAxis: { ...axisCommon(th), type: 'category', data: xs, splitLine: { show: false } }, yAxis: { ...axisCommon(th), type: 'value', axisLabel: { ...axisCommon(th).axisLabel, formatter: f } },
      series: [
        { type: 'bar', stack: 'w', data: baseArr, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false } },
        { name: 'Increase', type: 'bar', stack: 'w', data: up, itemStyle: { color: th.colors[0], borderRadius: 4 }, label: { show: !!st.labels, position: 'top', color: th.muted, formatter: (o) => f(o.value) } },
        { name: 'Decrease', type: 'bar', stack: 'w', data: down, itemStyle: { color: th.colors[7], borderRadius: 4 }, label: { show: !!st.labels, position: 'bottom', color: th.muted, formatter: (o) => '-' + f(o.value) } },
        { name: 'Total', type: 'bar', stack: 'w', data: total, itemStyle: { color: th.muted, borderRadius: 4 }, label: { show: true, position: 'top', color: th.text, formatter: (o) => f(o.value) } },
      ] }, notes: [] };
  }

  function scatter(data, st, th) {
    const xi = idx(data, st.x), yi = idx(data, st.y), gi = st.series ? idx(data, st.series) : -1, zi = st.type === 'bubble' && st.size ? idx(data, st.size) : -1;
    if (xi < 0 || yi < 0) return need('Pick two number columns: one for X and one for Y.');
    const groups = new Map();
    let zMax = 0;
    for (const r of data.rows) {
      const x = toNum(r[xi]), y = toNum(r[yi]); if (isNaN(x) || isNaN(y)) continue;
      const g = gi >= 0 ? label(r[gi]) : 'All'; const z = zi >= 0 ? Math.abs(toNum(r[zi])) || 0 : 0; zMax = Math.max(zMax, z);
      if (!groups.has(g)) groups.set(g, []); groups.get(g).push([x, y, z, ...data.columns.map((c, k) => r[k])]);
    }
    let entries = [...groups].sort((a, b) => b[1].length - a[1].length);
    let note = '';
    if (entries.length > 3) { const rest = entries.slice(2); entries = [...entries.slice(0, 2), ['Other', rest.flatMap((e) => e[1])]]; note = 'Scatter charts show up to 3 colour groups so they stay readable; smaller groups are combined as "Other".'; }
    const f = fmtFn(st);
    const legend = legendFor(th, st, entries.length);
    const size = (z) => (zi >= 0 && zMax ? 6 + 34 * Math.sqrt(z / zMax) : 9);
    return { option: { ...base(th, st), legend, grid: gridFor(st, legend),
      tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => { const v = o.value; return `${gi >= 0 ? `<b>${esc(o.seriesName)}</b><br>` : ''}${esc(st.x)}: ${fmtNum(v[0])}<br>${esc(st.y)}: ${fmtNum(v[1])}${zi >= 0 ? `<br>${esc(st.size)}: ${fmtNum(v[2])}` : ''}`; } },
      xAxis: { ...axisCommon(th), type: 'value', name: st.x, nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: th.muted }, scale: true, axisLabel: { ...axisCommon(th).axisLabel, formatter: f } },
      yAxis: { ...axisCommon(th), type: 'value', name: st.y, nameTextStyle: { color: th.muted, align: 'left' }, scale: true, axisLabel: { ...axisCommon(th).axisLabel, formatter: f } },
      series: entries.map(([g, pts]) => ({ name: g, type: 'scatter', data: pts.slice(0, 20000), symbolSize: (v) => size(v[2]), itemStyle: { borderColor: th.surface, borderWidth: 1, opacity: zi >= 0 ? 0.75 : 0.85 }, emphasis: { focus: 'series' }, large: pts.length > 5000 })) }, notes: [note] };
  }

  function heatmap(data, st, th, size = {}) {
    if (!st.series) return need('Pick a second category for the rows (the "Split by" field).');
    const p = pivotData(data, { ...st, measures: st.measures.slice(0, 1) }, { cap: 60, keepAllX: true });
    if (!p) return need('Pick categories and a value.');
    const cells = []; let lo = Infinity, hi = -Infinity;
    p.series.forEach((s, j) => p.xs.forEach((x, i) => { const v = p.matrix[j][i]; if (v !== null) { cells.push([i, j, v]); lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
    const f = fmtFn(st);
    return { option: { ...base(th, st),
      tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => `${esc(p.xs[o.value[0]])} · ${esc(p.series[o.value[1]].name)}<br><b>${fmtNum(o.value[2])}</b>` },
      grid: { left: 12, right: 70, top: st.title ? 40 : 12, bottom: 12, containLabel: true },
      xAxis: { ...axisCommon(th), type: 'category', data: p.xs, splitArea: { show: false }, splitLine: { show: false } },
      yAxis: { ...axisCommon(th), type: 'category', data: p.series.map((s) => s.name), splitLine: { show: false } },
      visualMap: { min: isFinite(lo) ? lo : 0, max: isFinite(hi) ? hi : 1, calculable: true, orient: 'vertical', right: 4, top: 'middle', itemHeight: 140, inRange: { color: th.seq }, textStyle: { color: th.muted }, formatter: (v) => f(v) },
      series: [{ type: 'heatmap', data: cells, itemStyle: { borderColor: th.surface, borderWidth: 2, borderRadius: 3 },
        label: { show: cells.length <= 150 && ((size.w || 600) - 160) / p.xs.length >= 46 && ((size.h || 400) - 80) / p.series.length >= 18, fontSize: 10.5, formatter: (o) => f(o.value[2]), color: th.text }, emphasis: { itemStyle: { borderColor: th.text, borderWidth: 1 } } }] }, notes: [] };
  }

  function histogram(data, st, th) {
    const vi = idx(data, st.value || (st.measures[0] || {}).col);
    if (vi < 0) return need('Pick a number column to see how its values are spread.');
    const vals = data.rows.map((r) => toNum(r[vi])).filter((n) => !isNaN(n));
    if (!vals.length) return need('That column has no numbers.');
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const n = Math.max(1, Math.min(80, Number(st.bins) || Math.ceil(Math.log2(vals.length) + 1)));
    if (lo === hi) { lo -= 0.5; hi += 0.5; }
    const w = (hi - lo) / n, counts = new Array(n).fill(0);
    for (const v of vals) counts[Math.min(n - 1, Math.floor((v - lo) / w))]++;
    const f = fmtFn(st);
    const labels = counts.map((_, i) => `${f(lo + i * w)}–${f(lo + (i + 1) * w)}`);
    return { option: { ...base(th, st), grid: gridFor(st, { show: false }),
      tooltip: { ...base(th, st).tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (ps) => `${esc(labels[ps[0].dataIndex])}<br><b>${fmtNum(ps[0].value)}</b> rows` },
      xAxis: { ...axisCommon(th), type: 'category', data: labels, name: st.value, nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: th.muted }, splitLine: { show: false } },
      yAxis: { ...axisCommon(th), type: 'value', name: 'Rows', nameTextStyle: { color: th.muted } },
      series: [{ type: 'bar', data: counts, barCategoryGap: 2, itemStyle: { color: th.colors[0], borderRadius: [4, 4, 0, 0] }, label: { show: !!st.labels, position: 'top', color: th.muted } }] },
      notes: [`${vals.length.toLocaleString()} values in ${n} bins.`] };
  }

  function boxplot(data, st, th) {
    const vi = idx(data, st.value || (st.measures[0] || {}).col), gi = st.x ? idx(data, st.x) : -1;
    if (vi < 0) return need('Pick a number column (and optionally a category to compare groups).');
    const groups = new Map();
    for (const r of data.rows) { const v = toNum(r[vi]); if (isNaN(v)) continue; const g = gi >= 0 ? label(r[gi]) : st.value; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(v); }
    let names = [...groups.keys()];
    if (names.length > 30) names = names.sort((a, b) => groups.get(b).length - groups.get(a).length).slice(0, 30);
    const q = (s, p) => { const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
    const boxes = [], outliers = [];
    names.forEach((g, k) => {
      const s = groups.get(g).sort((a, b) => a - b);
      const q1 = q(s, 0.25), q2 = q(s, 0.5), q3 = q(s, 0.75), iqr = q3 - q1;
      const lo = Math.max(s[0], q1 - 1.5 * iqr), hi = Math.min(s[s.length - 1], q3 + 1.5 * iqr);
      boxes.push([lo, q1, q2, q3, hi]);
      for (const v of s) if (v < lo || v > hi) outliers.push([k, v]);
    });
    const f = fmtFn(st);
    return { option: { ...base(th, st), grid: gridFor(st, { show: false }),
      tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => o.seriesType === 'boxplot' ? `<b>${esc(o.name)}</b><br>Max: ${fmtNum(o.value[5])}<br>Q3: ${fmtNum(o.value[4])}<br>Median: ${fmtNum(o.value[3])}<br>Q1: ${fmtNum(o.value[2])}<br>Min: ${fmtNum(o.value[1])}` : `Outlier: ${fmtNum(o.value[1])}` },
      xAxis: { ...axisCommon(th), type: 'category', data: names, splitLine: { show: false } }, yAxis: { ...axisCommon(th), type: 'value', scale: true, axisLabel: { ...axisCommon(th).axisLabel, formatter: f } },
      series: [{ type: 'boxplot', data: boxes, itemStyle: { color: th.dark ? '#1d2b3d' : '#e6f0fc', borderColor: th.colors[0], borderWidth: 1.5 }, boxWidth: ['20%', '50%'] },
        { type: 'scatter', data: outliers, symbolSize: 6, itemStyle: { color: th.colors[1], opacity: 0.7 } }] }, notes: [outliers.length ? `${outliers.length} outlier point(s) shown as dots.` : ''] };
  }

  function radar(data, st, th) {
    const p = pivotData(data, { ...st, topN: 0 }, { cap: 6, keepAllX: true });
    if (!p) return need('Pick a category for the spokes and at least one value.');
    const xs = p.xs.slice(0, 12);
    const max = Math.max(...p.matrix.flat().filter((v) => v !== null), 0) * 1.1 || 1;
    const legend = legendFor(th, st, p.series.length);
    return { option: { ...base(th, st), legend, tooltip: { ...base(th, st).tooltip, trigger: 'item', valueFormatter: fmtNum },
      radar: { indicator: xs.map((x) => ({ name: String(x), max })), center: ['50%', '56%'], radius: '64%', axisName: { color: th.muted, fontSize: 11.5 }, splitLine: { lineStyle: { color: th.line } }, splitArea: { show: false }, axisLine: { lineStyle: { color: th.line } } },
      series: [{ type: 'radar', symbolSize: 5, lineStyle: { width: 2 }, areaStyle: { opacity: 0.12 }, emphasis: { focus: 'series' },
        data: p.series.map((s, k) => ({ name: s.name, value: p.matrix[k].slice(0, 12).map((v) => v ?? 0) })) }] }, notes: [p.xs.length > 12 ? 'Radar shows the first 12 categories.' : ''] };
  }

  function overall(data, m) {
    const ci = idx(data, m.col);
    return aggregate(data.rows.map((r) => (ci >= 0 ? r[ci] : 1)), data.rows.length === 1 && m.agg === 'sum' ? 'sum' : m.agg);
  }
  function gauge(data, st, th) {
    const m = st.measures[0]; if (!m) return need('Pick a value.');
    const v = Number(overall(data, m)) || 0;
    const niceMax = (x) => { if (x <= 0) return 100; const p = Math.pow(10, Math.floor(Math.log10(x))); return Math.ceil(x / p) * p; };
    const max = Number(st.max) || niceMax(v * 1.15);
    const f = fmtFn(st);
    return { option: { ...base(th, st), series: [{ type: 'gauge', min: 0, max, startAngle: 210, endAngle: -30, center: ['50%', '58%'], radius: '82%',
      progress: { show: true, width: 16, roundCap: true, itemStyle: { color: th.colors[0] } }, axisLine: { roundCap: true, lineStyle: { width: 16, color: [[1, th.line2]] } },
      axisTick: { show: false }, splitLine: { show: false }, pointer: { show: false }, axisLabel: { show: false },
      title: { show: true, offsetCenter: [0, '32%'], color: th.muted, fontSize: 13 },
      detail: { valueAnimation: true, offsetCenter: [0, '2%'], fontSize: 34, fontWeight: 600, color: th.text, formatter: (x) => f(x) },
      data: [{ value: v, name: `${measureName(m)} · target ${f(max)}` }] }] }, notes: [] };
  }
  function kpi(data, st, th, size) {
    const ms = st.measures.length ? st.measures : data.columns.filter(isNumCol).map((c) => ({ col: c.name, agg: 'sum' }));
    if (!ms.length) return need('KPI cards need number columns.');
    const W = size.w || 600, H = size.h || 300, n = Math.min(ms.length, 8);
    const cols = Math.min(n, Math.max(1, Math.floor(W / 210))), rows = Math.ceil(n / cols);
    const top0 = st.title ? 40 : 10, gap = 12;
    const tw = (W - gap * (cols + 1)) / cols, thh = Math.min(130, (H - top0 - gap * (rows + 1)) / rows);
    const f = st.numberFormat === 'compact' ? (v) => compact(v) : fmtFn(st);
    const g = [];
    ms.slice(0, n).forEach((m, i) => {
      const c = i % cols, r = Math.floor(i / cols), x = gap + c * (tw + gap), y = top0 + gap + r * (thh + gap);
      const v = overall(data, m);
      g.push({ type: 'rect', shape: { x, y, width: tw, height: thh, r: 10 }, style: { fill: th.dark ? '#202124' : '#ffffff', stroke: th.line, lineWidth: 1 } });
      g.push({ type: 'rect', shape: { x, y: y + 14, width: 3, height: 18, r: 2 }, style: { fill: th.colors[i % 8] } });
      g.push({ type: 'text', x: x + 16, y: y + 16, style: { text: data.rows.length === 1 ? m.col : measureName(m), fill: th.muted, font: `13px ${th.font}`, width: tw - 30, overflow: 'truncate' } });
      g.push({ type: 'text', x: x + 16, y: y + 42, style: { text: v === null ? '–' : f(v), fill: th.text, font: `600 ${Math.max(22, Math.min(40, thh * 0.32))}px ${th.font}` } });
      if (v !== null && st.numberFormat === 'compact' && Math.abs(v) >= 1000) g.push({ type: 'text', x: x + 16, y: y + thh - 24, style: { text: fmtNum(v), fill: th.muted, font: `12px ${th.font}` } });
    });
    return { option: { ...base(th, st), tooltip: { show: false }, graphic: g }, notes: [ms.length > 8 ? 'Showing the first 8 values.' : ''], rerenderOnResize: true };
  }
  function calendar(data, st, th) {
    const xi = idx(data, st.x), m = st.measures[0];
    if (xi < 0 || !isDateCol(data.columns[xi]) || !m) return need('Pick a date column and a value.');
    const map = new Map(), mi = idx(data, m.col);
    for (const r of data.rows) { const d = dateKey(r[xi], 'day'); if (!d) continue; if (!map.has(d)) map.set(d, []); map.get(d).push(mi >= 0 ? r[mi] : 1); }
    const pts = [...map].map(([d, vs]) => [d, aggregate(vs, m.agg)]).sort((a, b) => a[0].localeCompare(b[0]));
    if (!pts.length) return need('No dates found.');
    const years = [...new Set(pts.map((p) => p[0].slice(0, 4)))].slice(-3);
    const vals = pts.map((p) => p[1]).filter((v) => v !== null);
    const f = fmtFn(st);
    const top0 = st.title ? 56 : 30;
    return { option: { ...base(th, st), tooltip: { ...base(th, st).tooltip, trigger: 'item', formatter: (o) => `${esc(o.value[0])}<br><b>${fmtNum(o.value[1])}</b>` },
      visualMap: { min: Math.min(...vals), max: Math.max(...vals), calculable: true, orient: 'horizontal', left: 'center', bottom: 4, inRange: { color: th.seq }, textStyle: { color: th.muted }, formatter: (v) => f(v), itemWidth: 12 },
      calendar: years.map((y, i) => ({ range: y, top: top0 + i * 150, left: 40, right: 16, cellSize: ['auto', 15], splitLine: { lineStyle: { color: th.line } }, itemStyle: { borderColor: th.surface, borderWidth: 2, color: th.dark ? '#202124' : '#f4f5f7' }, yearLabel: { color: th.muted }, monthLabel: { color: th.muted }, dayLabel: { color: th.muted, firstDay: 1, nameMap: 'EN' } })),
      series: years.map((y, i) => ({ type: 'heatmap', coordinateSystem: 'calendar', calendarIndex: i, data: pts.filter((p) => p[0].startsWith(y)) })) }, notes: [] };
  }
  function sankey(data, st, th) {
    const si = idx(data, st.x), ti = st.series ? idx(data, st.series) : -1, m = st.measures[0];
    if (si < 0 || ti < 0 || !m) return need('Pick a source (X) and a target ("Split by") column, plus a value.');
    const mi = idx(data, m.col), links = new Map();
    for (const r of data.rows) { const s = label(r[si]), t = label(r[ti]); if (s === t) continue; const k = s + '\u0001' + t; if (!links.has(k)) links.set(k, []); links.get(k).push(mi >= 0 ? r[mi] : 1); }
    const sources = new Set([...links.keys()].map((k) => k.split('\u0001')[0]));
    const tName = (t) => (sources.has(t) ? t + ' ' : t);   // keep the flow left-to-right (no cycles)
    const ls = [...links].map(([k, vs]) => { const [s, t] = k.split('\u0001'); return { source: s, target: tName(t), value: aggregate(vs, m.agg) || 0 }; }).filter((l) => l.value > 0);
    const nodes = [...new Set(ls.flatMap((l) => [l.source, l.target]))].map((n, i) => ({ name: n, itemStyle: { color: th.colors[i % 8] } }));
    return { option: { ...base(th, st), tooltip: { ...base(th, st).tooltip, trigger: 'item', valueFormatter: fmtNum },
      series: [{ type: 'sankey', data: nodes, links: ls, top: st.title ? 44 : 16, bottom: 16, left: 12, right: 110, nodeGap: 10, nodeWidth: 14, emphasis: { focus: 'adjacency' },
        lineStyle: { color: 'gradient', opacity: 0.35, curveness: 0.5 }, label: { color: th.text, fontSize: 11.5 }, itemStyle: { borderWidth: 0 } }] }, notes: [] };
  }
  function pivotTable(data, st, th) {
    const p = pivotData(data, { ...st, measures: st.measures.slice(0, 1), topN: 0 }, { cap: 40, keepAllX: true });
    if (!p) return need('Pick rows (X) and a value; "Split by" makes the columns.');
    const f = st.numberFormat === 'compact' ? fmtNum : fmtFn(st);
    const colTot = p.series.map((_, j) => p.matrix[j].reduce((a, v) => a + (v || 0), 0));
    const rowTot = p.xs.map((_, i) => p.matrix.reduce((a, r) => a + (r[i] || 0), 0));
    const grand = rowTot.reduce((a, b) => a + b, 0);
    const showTot = p.mList[0].agg !== 'avg' && p.mList[0].agg !== 'median';
    let h = `<table class="grid"><thead><tr><th>${esc(st.x)}</th>${p.series.map((s) => `<th>${esc(p.useSeries ? s.name : measureName(s.m))}</th>`).join('')}${showTot && p.series.length > 1 ? '<th>Total</th>' : ''}</tr></thead><tbody>`;
    p.xs.forEach((x, i) => { h += `<tr><td>${esc(x)}</td>${p.series.map((_, j) => `<td class="num">${p.matrix[j][i] === null ? '' : f(p.matrix[j][i])}</td>`).join('')}${showTot && p.series.length > 1 ? `<td class="num"><b>${f(rowTot[i])}</b></td>` : ''}</tr>`; });
    if (showTot) h += `<tr><td><b>Total</b></td>${colTot.map((v) => `<td class="num"><b>${f(v)}</b></td>`).join('')}${p.series.length > 1 ? `<td class="num"><b>${f(grand)}</b></td>` : ''}</tr>`;
    return { html: `<div class="ptable">${h}</tbody></table></div>`, notes: [], table: { cols: [st.x, ...p.series.map((s) => s.name)], rows: p.xs.map((x, i) => [x, ...p.series.map((_, j) => p.matrix[j][i])]) } };
  }
  function need(msg) { return { empty: msg }; }

  function build(data, st, size = {}) {
    if (!data || !data.columns || !data.columns.length) return need('Run a query, or type a SELECT, to see a chart.');
    if (!data.rows.length) return need('The query returned no rows.');
    const th = theme();
    switch (st.type) {
      case 'bar': case 'hbar': case 'stacked': case 'stacked100': case 'line': case 'area': case 'stackedarea': return cartesian(data, st, th);
      case 'pie': case 'donut': case 'funnel': return pieLike(data, st, th);
      case 'treemap': case 'sunburst': return hierarchy(data, st, th);
      case 'waterfall': return waterfall(data, st, th);
      case 'scatter': case 'bubble': return scatter(data, { ...st, series: st.series }, th);
      case 'heatmap': return heatmap(data, st, th, size);
      case 'histogram': return histogram(data, st, th);
      case 'boxplot': return boxplot(data, st, th);
      case 'radar': return radar(data, st, th);
      case 'gauge': return gauge(data, st, th);
      case 'kpi': return kpi(data, st, th, size);
      case 'calendar': return calendar(data, st, th);
      case 'sankey': return sankey(data, st, th);
      case 'pivot': return pivotTable(data, st, th);
      default: return need('Pick a chart type.');
    }
  }

  /** Data actually shown by a chart, for "chart data" exports. */
  function chartTable(data, st) {
    if (st.type === 'pivot') return build(data, st).table;
    if (['scatter', 'bubble', 'histogram', 'boxplot', 'kpi', 'gauge', 'calendar', 'sankey'].includes(st.type)) return { cols: data.columns.map((c) => c.name), rows: data.rows };
    const p = pivotData(data, st, { cap: 8 });
    if (!p) return { cols: data.columns.map((c) => c.name), rows: data.rows };
    return { cols: [st.x, ...p.series.map((s) => s.name)], rows: p.xs.map((x, i) => [x, ...p.series.map((_, j) => p.matrix[j][i])]) };
  }

  /** Renders a chart into an element; returns a handle. Used by the side panel and the dashboard. */
  function renderInto(el, data, st, handle = {}) {
    const res = build(data, st, { w: el.clientWidth, h: el.clientHeight });
    handle.res = res;
    if (res.html || res.empty) {
      if (handle.chart) { handle.chart.dispose(); handle.chart = null; }
      el.innerHTML = res.html || '';
      return handle;
    }
    if (!handle.chart || handle.chart.isDisposed() || handle.chart.getDom() !== el || handle.dark !== isDark()) {
      if (handle.chart && !handle.chart.isDisposed()) handle.chart.dispose();
      el.innerHTML = '';
      handle.chart = echarts.init(el, null, { renderer: 'canvas' });
      handle.dark = isDark();
    }
    handle.chart.setOption(res.option, { notMerge: true, lazyUpdate: false });
    return handle;
  }

  // ---------- exports ----------
  // Free plan: a small "Made with InsightFlow" mark in the corner of image exports.
  async function exportChart(kind, handle, data, st, name, opts = {}) {
    const fileBase = U.safeFile(st.title || name || 'chart');
    const bg = isDark() ? '#1a1b1d' : '#ffffff';
    if (kind === 'csv' || kind === 'json') {
      const t = chartTable(data, st);
      const cols = t.cols.map((n) => ({ name: String(n), cat: 'text' }));
      return kind === 'csv' ? U.download(fileBase + '.csv', Export.csv(cols, t.rows), 'text/csv') : U.download(fileBase + '.json', JSON.stringify(t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]]))), null, 2), 'application/json');
    }
    if (!handle.chart) { U.toast('This view is a table: download its data as CSV or JSON instead.'); return; }
    const c = handle.chart;
    if (kind === 'png' || kind === 'png4' || kind === 'jpg') {
      let url = c.getDataURL({ type: kind === 'jpg' ? 'jpeg' : 'png', pixelRatio: kind === 'png4' ? 4 : 2, backgroundColor: bg });

      return U.download(fileBase + (kind === 'jpg' ? '.jpg' : '.png'), await (await fetch(url)).blob());
    }
    if (kind === 'copy') {
      let curl = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: bg });

      const blob = await (await fetch(curl)).blob();
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); U.toast('Chart copied as an image'); } catch (e) { U.toast('Copy failed: ' + e.message); }
      return;
    }
    const w = c.getWidth(), h = c.getHeight();
    if (kind === 'svg') {
      const div = document.createElement('div'); div.style.cssText = `position:fixed;left:-10000px;width:${w}px;height:${h}px`; document.body.appendChild(div);
      const sc = echarts.init(div, null, { renderer: 'svg', width: w, height: h });
      let opt = build(data, st, { w, h }).option; opt.animation = false; opt.backgroundColor = bg;
      sc.setOption(opt); const svg = sc.renderToSVGString(); sc.dispose(); div.remove();
      return U.download(fileBase + '.svg', svg, 'image/svg+xml');
    }
    if (kind === 'pdf') {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: w >= h ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
      const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight(), m = 36;
      doc.setFontSize(16); doc.text(st.title || name || 'Chart', m, m + 6);
      doc.setFontSize(9); doc.setTextColor(120); doc.text(`InsightFlow · ${new Date().toLocaleString()}`, m, m + 22);
      const img = c.getDataURL({ type: 'jpeg', pixelRatio: 2.5, backgroundColor: bg });
      const s = Math.min((pw - 2 * m) / w, (ph - 2 * m - 40) / h);
      doc.addImage(img, 'JPEG', m, m + 36, w * s, h * s, undefined, 'FAST');
      return doc.save(fileBase + '.pdf');
    }
    if (kind === 'html') {
      const lib = await (await fetch('/lib/echarts.min.js')).text();
      let opt = build(data, st, { w, h }).option;
      const json = JSON.stringify(opt, (k, v) => (typeof v === 'function' ? undefined : v));
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(st.title || 'Chart')}</title><style>html,body{margin:0;height:100%;background:${bg};font-family:Segoe UI,system-ui,sans-serif}#c{position:absolute;inset:16px}</style></head><body><div id="c"></div><script>${lib.replace(/<\/script/gi, '<\\/script')}<\/script><script>const c=echarts.init(document.getElementById('c'));c.setOption(${json.replace(/</g, '\\u003c')});addEventListener('resize',()=>c.resize());<\/script></body></html>`;
      return U.download(fileBase + '.html', html, 'text/html');
    }
  }


  // ---------- chart settings form (shared by the side panel and the pop-out window) ----------
  function colOptions(data, sel, { numOnly, dateOnly, allowNone, noneLabel = '— none —' } = {}) {
    const cols = data ? data.columns : [];
    let h = allowNone ? `<option value="">${noneLabel}</option>` : '';
    for (const c of cols) { if (numOnly && !isNumCol(c)) continue; if (dateOnly && !isDateCol(c)) continue; h += `<option value="${esc(c.name)}" ${c.name === sel ? 'selected' : ''}>${esc(c.name)} · ${esc(c.cat)}</option>`; }
    return h;
  }
  function configHtml(st, data) {
    if (!st || !TYPE[st.type]) return '<div class="note">Chart settings appear once there is data.</div>';
    const f = TYPE[st.type].fields;
    const xLabel = { pie: 'Slices', donut: 'Slices', funnel: 'Stages', treemap: 'Group', sunburst: 'Inner ring', waterfall: 'Steps', heatmap: 'Columns', radar: 'Spokes', sankey: 'Source', pivot: 'Rows', calendar: 'Date', boxplot: 'Group by' }[st.type] || 'X axis / category';
    const sLabel = { treemap: 'Sub-group', sunburst: 'Outer ring', heatmap: 'Rows', sankey: 'Target', pivot: 'Columns', scatter: 'Colour by', bubble: 'Colour by' }[st.type] || 'Split by (series)';
    let h = '<h4>Data</h4>';
    if (/\bx\b|date|xopt/.test(f)) {
      h += `<label>${xLabel}</label><select data-k="x">${colOptions(data, st.x, { allowNone: /xopt/.test(f) })}</select>`;
      const xc = data && data.columns.find((c) => c.name === st.x);
      if (xc && isDateCol(xc) && /grain|series/.test(f) && st.type !== 'calendar') h += `<label>Group dates by</label><select data-k="grain">${[['auto', 'As is'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']].map(([v, l]) => `<option value="${v}" ${st.grain === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    }
    if (/xnum/.test(f)) h += `<label>X axis</label><select data-k="x">${colOptions(data, st.x, { numOnly: true })}</select><label>Y axis</label><select data-k="y">${colOptions(data, st.y, { numOnly: true })}</select>`;
    if (/size/.test(f)) h += `<label>Bubble size</label><select data-k="size">${colOptions(data, st.size, { numOnly: true, allowNone: true })}</select>`;
    if (/value/.test(f)) h += `<label>Values</label><select data-k="value">${colOptions(data, st.value, { numOnly: true })}</select>`;
    if (/measures?\b/.test(f)) {
      const multi = /measures/.test(f) && !st.series;
      h += `<label>${multi ? 'Values' : 'Value'}</label>`;
      (st.measures.length ? st.measures : [{ col: '', agg: 'sum' }]).slice(0, multi ? 8 : 1).forEach((m, i) => {
        h += `<div class="measure"><select data-m="${i}" data-mk="col"><option value="" ${!m.col ? 'selected' : ''}>(rows)</option>${colOptions(data, m.col)}</select>
          <select data-m="${i}" data-mk="agg">${AGGS.map(([v, l]) => `<option value="${v}" ${m.agg === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${i > 0 ? `<button data-rm="${i}" title="Remove">&times;</button>` : ''}</div>`;
      });
      if (multi) h += `<button class="add" data-addm="1">+ Add value</button>`;
    }
    if (/series|group/.test(f)) h += `<label>${sLabel}</label><select data-k="series">${colOptions(data, st.series, { allowNone: true })}</select>`;
    if (/series/.test(f) && st.series && /measures/.test(f)) h += `<div class="note">With a split, the chart shows one value split by this column.</div>`;
    if (/bins/.test(f)) h += `<label>Bins</label><input type="number" min="0" max="80" data-k="bins" value="${st.bins || ''}" placeholder="auto">`;
    if (/max/.test(f)) h += `<label>Target (max)</label><input type="number" data-k="max" value="${st.max || ''}" placeholder="auto">`;
    h += '<h4>Display</h4>';
    if (/^(bar|hbar|stacked|stacked100|line|area|stackedarea|radar|pivot)$/.test(st.type) || /pie|donut/.test(st.type)) {
      h += `<div class="row2"><div><label>Sort</label><select data-k="sort">${[['none', 'Query order'], ['desc', 'Largest first'], ['asc', 'Smallest first'], ['label', 'A → Z']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div><label>Top N</label><input type="number" min="0" data-k="topN" value="${st.topN || ''}" placeholder="all"></div></div>`;
    }
    h += `<label>Title</label><input type="text" data-k="title" value="${esc(st.title || '')}" placeholder="Chart title">`;
    h += `<label>Numbers</label><select data-k="numberFormat">${[['compact', 'Compact (12.5K)'], ['full', 'Full (12,500)'], ['currency', 'Currency'], ['percent', 'Percent (0.25 → 25%)']].map(([v, l]) => `<option value="${v}" ${st.numberFormat === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    if (st.numberFormat === 'currency') h += `<label>Currency code</label><input type="text" data-k="currency" value="${esc(st.currency || 'INR')}" maxlength="3">`;
    h += `<label>Legend</label><select data-k="legend">${[['auto', 'Automatic'], ['top', 'Top'], ['bottom', 'Bottom'], ['right', 'Right'], ['none', 'Hidden']].map(([v, l]) => `<option value="${v}" ${st.legend === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    h += `<label class="chk"><input type="checkbox" data-k="labels" ${st.labels ? 'checked' : ''}> Show value labels</label>`;
    if (/line|area/.test(st.type)) h += `<label class="chk"><input type="checkbox" data-k="smooth" ${st.smooth ? 'checked' : ''}> Smooth lines</label><label class="chk"><input type="checkbox" data-k="step" ${st.step ? 'checked' : ''}> Step line</label>`;
    if (/^(bar|hbar|line|area)$/.test(st.type)) h += `<label class="chk"><input type="checkbox" data-k="stack" ${st.stack ? 'checked' : ''}> Stack series</label>`;
    h += '<div class="note" id="vizNotes"></div>';
    return h;
  }
  /** Wires a settings form: getState() returns the live state object, commit(rerenderForm) applies changes. */
  function bindConfig(box, { getState, getData, commit }) {
    const apply = (e) => {
      const st = getState(); if (!st) return;
      const t = e.target;
      if (t.dataset.k) { const k = t.dataset.k; st[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) || 0 : t.value || null; if (k === 'legend' || k === 'numberFormat' || k === 'sort') st[k] = t.value; }
      if (t.dataset.m) { const m = st.measures[Number(t.dataset.m)] || (st.measures[0] = { col: '', agg: 'sum' }); m[t.dataset.mk] = t.value; if (t.dataset.mk === 'col' && !t.value) m.agg = 'count'; }
      if (!t.dataset.k && !t.dataset.m) return;
      st.userType = true;
      commit(t.dataset.k === 'x' || t.dataset.k === 'series' || t.dataset.k === 'numberFormat' || !!t.dataset.m);
    };
    let timer;
    box.addEventListener('change', apply);
    box.addEventListener('input', (e) => { if (e.target.type === 'text' || e.target.type === 'number') { clearTimeout(timer); timer = setTimeout(() => apply(e), 300); } });
    box.addEventListener('click', (e) => {
      const st = getState(); if (!st) return;
      if (e.target.dataset.addm) { const used = new Set(st.measures.map((m) => m.col)); const c = ((getData() || {}).columns || []).find((c) => isNumCol(c) && !used.has(c.name)); st.measures.push({ col: c ? c.name : '', agg: c ? 'sum' : 'count' }); commit(true); }
      if (e.target.dataset.rm) { st.measures.splice(Number(e.target.dataset.rm), 1); commit(true); }
    });
  }

  window.Viz = { configHtml, bindConfig, TYPES, TYPE, AGGS, suggest, build, renderInto, exportChart, chartTable, isNumCol, isDateCol, measureName, theme };
})();
