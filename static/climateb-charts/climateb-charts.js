/*!
 * climateB charts: interactive figures for the climateB website (needs d3 v7).
 *   <div data-cb-chart="share-trend" data-src="../climateb-data/" data-title="..."></div>
 * Chart types: share-trend, share-by-region, volume, gsib-spaghetti,
 *              initiative-count, initiative-flows, initiative-timeline
 * Data: the aggregated CSV files in static/climateb-data/.
 */
(function () {
  "use strict";
  const d3 = window.d3;
  const CB = (window.climateBCharts = window.climateBCharts || {});

  // ---------- Colours (change here to restyle every chart) ----------
  const T = (CB.theme = Object.assign(
    {
      // colours of the climateB website (static/css/climateb.css)
      fossil: "#1f4f6e",        // site navy: the main colour (fossil fuel, highlighted bank, members)
      other: "#c9dce8",         // light blue from the map scale: other energy
      context: "#d3dade",       // grey lines (other banks)
      contextDark: "#93a3ae",   // global reference line
      median: "#6b7a85",        // median bank
      accent: "#1f4f6e",
      accentLight: "#9fc0d5",
      gold: "#c48614",          // site gold accent, used for "left the initiative"
      compare: ["#2a78d6", "#c48614", "#b83a8a", "#008300"],   // banks picked for comparison (validated: all pairs, colour-blind checks)
      series: ["#1f4f6e", "#c48614", "#3a9ad6", "#2f8a50"],   // four initiatives
      node: "#b9c3ca",
      link: "#d5dde2",
      ink: "#2b2b2b",
      ink2: "#555555",
      muted: "#777777",
      grid: "#eceff1",
      axis: "#cfd6db",
      surface: "#ffffff",
    },
    CB.theme || {}
  ));

  // ---------- Formatting ----------
  const pct0 = d3.format(".0%");
  const pct1 = d3.format(".1%");
  const int = d3.format(",");
  const num1 = d3.format(",.1f");
  const compact = (v) => (Math.abs(v) >= 10000 ? d3.format(".2~s")(v).replace("G", "B") : int(v));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const niceMaxShare = (m) => Math.min(1, Math.ceil(m * 10 + 0.4) / 10);
  // all text inside the charts is drawn this much larger than the sizes written below
  const FS = (CB.textScale = CB.textScale || 1.2);
  // all chart heights are multiplied by this number (1 = original size, smaller = flatter charts, less scrolling)
  const HS = (CB.heightScale = CB.heightScale || 0.9);

  // ---------- Defaults (titles can be overridden with data-* attributes) ----------
  const DEFAULTS = {
    "share-trend": {
      kicker: "Deals",
      title: "Fossil fuels' share of bank-financed energy deals, 2013–2025",
      subtitle: "Share of all energy deals that finance fossil fuels (top) and the number of energy deals each year (bottom).",
    },
    "share-by-region": {
      kicker: "Deals by region",
      title: "Fossil fuel share of energy deals by region, 2013–2025",
      subtitle: "Each panel shows one region in colour; the grey line is the global share, for comparison. All panels use the same scale.",
    },
    volume: {
      kicker: "Volumes",
      title: "Fossil fuel financing volumes, 2013–2025",
      subtitle: "Energy financing in billions of US dollars, split into fossil fuel and other energy deals.",
    },
    "gsib-spaghetti": {
      kicker: "Global systemically important banks",
      title: "Fossil fuel share of energy deals, G-SIBs, 2013–2025",
      subtitle: "Each grey line is one bank. Pick up to four banks to compare them; the dark grey line shows the median bank.",
    },
    "initiative-count": {
      kicker: "Climate initiatives",
      title: "Number of member banks in climate-related initiatives",
      subtitle: "Banks that were members of each initiative at the end of each year.",
    },
    "initiative-flows": {
      kicker: "Climate initiatives",
      title: "Banks joining and leaving climate-related initiatives",
      subtitle: "Number of banks that joined (up) and left (down) each initiative per year.",
    },
    "initiative-timeline": {
      kicker: "Climate initiatives",
      title: "Membership timeline of the G-SIBs",
      subtitle: "One row per bank; the bar shows the years in which the bank was a member at the end of the year.",
    },
  };

  // ---------- Countries / regions ----------
  // Country codes in the data (US, DE, ...) are shown with their English names.
  // "Europe" is built by adding up the European countries if the file has no "Europe" rows.
  const EUROPE = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT",
    "NL","PL","PT","RO","SK","SI","ES","SE","GB","UK","CH","NO","IS","LI"];
  const GROUPS = (CB.groups = Object.assign({ Europe: EUROPE }, CB.groups || {}));
  const regionNames = (() => {
    try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { return null; }
  })();
  const NAME_FIX = { US: "United States", GB: "United Kingdom", UK: "United Kingdom", KR: "South Korea", CN: "China" };
  function placeName(code) {
    const c = String(code || "").trim();
    if (/^[A-Za-z]{2}$/.test(c)) {
      const up = c.toUpperCase();
      if (NAME_FIX[up]) return NAME_FIX[up];
      try {
        const n = regionNames && regionNames.of(up);
        if (n && n !== up) return n;
      } catch (e) { /* not a country code */ }
    }
    return c;
  }
  // rows: [{place, year, ...numbers}] -> one series for `key` (a place in the file, or a group like "Europe")
  function placeSeries(rows, key, cols) {
    let sel = rows.filter((d) => d.place === key);
    if (!sel.length && GROUPS[key]) {
      const members = new Set(GROUPS[key]);
      sel = rows.filter((d) => members.has(String(d.place).toUpperCase()));
    }
    if (!sel.length) return null;
    return d3.rollups(sel, (v) => Object.fromEntries(cols.map((c) => [c, d3.sum(v, (d) => d[c])])), (d) => d.year)
      .map(([year, o]) => Object.assign({ year }, o))
      .sort((a, b) => a.year - b.year);
  }
  async function firstCsv(api, files) {
    let lastErr;
    for (const f of files) {
      try { return await api.csv(f); } catch (e) { lastErr = e; }
    }
    throw new Error(`Missing or unreadable file: ${files[0]}`);
  }

  // ---------- Small DOM helpers ----------
  function el(parent, tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function txt(g, x, y, s, o = {}) {
    return g
      .append("text")
      .attr("x", x)
      .attr("y", y)
      .attr("font-size", (o.size || 11) * FS)
      .attr("font-weight", o.weight || 400)
      .attr("fill", o.fill || T.muted)
      .attr("text-anchor", o.anchor || "start")
      .attr("dominant-baseline", o.baseline || "auto")
      .style("font-variant-numeric", o.tabular ? "tabular-nums" : null)
      .text(s);
  }
  function halo(sel) {
    return sel.attr("stroke", T.surface).attr("stroke-width", 4).attr("stroke-linejoin", "round").attr("paint-order", "stroke");
  }
  // Bar with rounded data-end (top) and square baseline
  function barPath(x, y, w, h, r = 4) {
    if (h <= 0.5) return "";
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
  }
  function measure(s, size = 11, weight = 400, font) {
    const c = measure.c || (measure.c = document.createElement("canvas").getContext("2d"));
    c.font = `${weight} ${size * FS}px ${font || "system-ui, sans-serif"}`;
    return c.measureText(s).width;
  }
  function wrapWords(s, maxW, size, weight, font) {
    const words = String(s).split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (measure(t, size, weight, font) > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // ---------- Chart frame: header, controls, plot, footer, table ----------
  function frame(host, type) {
    const ds = host.dataset;
    const def = DEFAULTS[type] || {};
    host.classList.add("cb-chart");
    if (ds.static === "true") host.classList.add("cb-static");
    host.replaceChildren();
    const api = { host, type, legend: [] };
    api.font = getComputedStyle(host).fontFamily;

    api.titleText = ds.title || def.title || "";
    api.subText = ds.subtitle != null ? ds.subtitle : def.subtitle || "";
    if (ds.header === "false") {
      // the page shows the title and text itself; the title is still used in downloads
      host.classList.add("cb-nohead");
    } else {
      const head = el(host, "div", "cb-head");
      const kicker = ds.kicker != null ? ds.kicker : def.kicker;
      if (kicker) el(head, "p", "cb-kicker", kicker);
      const h = el(head, "div", "cb-title", api.titleText);
      h.setAttribute("role", "heading");
      h.setAttribute("aria-level", "3");
      if (api.subText) el(head, "p", "cb-subtitle", api.subText);
    }

    api.controls = el(host, "div", "cb-controls");
    api.plot = el(host, "div", "cb-plot");
    api.tip = el(api.plot, "div", "cb-tip");
    api.tip.setAttribute("aria-hidden", "true");
    api.live = el(host, "div", "cb-sr");
    api.live.setAttribute("aria-live", "polite");
    const tableWrap = el(host, "div", "cb-table-wrap");

    api.illustrative = ds.illustrative === "true";
    api.noteText = ds.note || "Source: climateB project, University of St. Gallen.";
    const showTools = ds.tools === "true";
    const foot = el(host, "div", "cb-foot");
    if (!ds.note && !api.illustrative && !showTools) foot.style.display = "none";
    const note = el(foot, "div", "cb-note");
    if (api.illustrative) el(note, "span", "cb-flag", "Illustrative data");
    if (ds.note || api.illustrative) note.appendChild(document.createTextNode(api.noteText));
    const actions = el(foot, "div", "cb-actions");
    if (!showTools) actions.style.display = "none";
    const tb = el(actions, "button", null, "Show data");
    tb.type = "button";
    tb.addEventListener("click", () => {
      const on = host.classList.toggle("show-table");
      tb.textContent = on ? "Hide data" : "Show data";
      if (on) api.renderTable();
    });
    for (const fmt of ["SVG", "PNG"]) {
      const b = el(actions, "button", null, "Download " + fmt);
      b.type = "button";
      b.addEventListener("click", () => exportChart(api, fmt.toLowerCase()));
    }

    api.tableSpec = null;
    api.setTable = (spec) => {
      api.tableSpec = spec;
      if (host.classList.contains("show-table")) api.renderTable();
    };
    api.renderTable = () => {
      tableWrap.replaceChildren();
      if (!api.tableSpec) return;
      const { columns, rows } = api.tableSpec();
      const t = el(tableWrap, "table", "cb-table");
      const tr = el(el(t, "thead"), "tr");
      columns.forEach((c) => el(tr, "th", null, c));
      const tbody = el(t, "tbody");
      rows.forEach((r) => {
        const row = el(tbody, "tr");
        r.forEach((v) => el(row, "td", null, v));
      });
    };

    api.legendBox = null;
    api.setLegend = (items) => {
      api.legend = items;
      if (!api.legendBox) api.legendBox = el(api.controls, "div", "cb-legend");
      api.legendBox.replaceChildren();
      items.forEach((it) => {
        const k = el(api.legendBox, "span", "cb-key");
        const i = el(k, "i", it.type === "line" ? "ln" : it.type === "dot" ? "dot" : "sw");
        if (it.type === "line") i.style.borderTopColor = it.color;
        else if (it.type === "ring") {
          i.className = "dot";
          i.style.border = `1.6px solid ${it.color}`;
        } else i.style.background = it.color;
        if (it.size) {
          i.style.width = i.style.height = it.size + "px";
        }
        el(k, "span", null, it.label);
      });
    };

    // Tooltip
    api.showTip = (x, y, build) => {
      const t = api.tip;
      t.replaceChildren();
      build({
        head: (s) => el(t, "div", "t-head", s),
        row: (color, value, label) => {
          const r = el(t, "div", "t-row");
          const i = el(r, "i");
          i.style.borderTopColor = color || "transparent";
          el(r, "b", null, value);
          if (label) el(r, "span", null, label);
        },
        note: (s) => el(t, "div", "t-note", s),
      });
      t.classList.add("on");
      const pw = api.plot.clientWidth;
      const tw = t.offsetWidth, th = t.offsetHeight;
      let left = x + 16;
      if (left + tw > pw) left = x - tw - 16;
      if (left < 0) left = clamp(x - tw / 2, 0, Math.max(0, pw - tw));
      const top = clamp(y - th / 2, -8, api.plot.clientHeight - th + 8);
      t.style.left = left + "px";
      t.style.top = top + "px";
    };
    api.hideTip = () => api.tip.classList.remove("on");
    api.announce = (s) => (api.live.textContent = s);

    api.svg = (w, hgt) => {
      d3.select(api.plot).select("svg.cb-svg").remove();
      return d3
        .select(api.plot)
        .insert("svg", ".cb-tip")
        .attr("class", "cb-svg")
        .attr("width", w)
        .attr("height", hgt)
        .attr("viewBox", `0 0 ${w} ${hgt}`)
        .attr("role", "img")
        .attr("aria-label", api.titleText + (api.host.dataset.tools === "true" ? ". Use the Show data button for the values." : ". Hover or use the arrow keys for the values."));
    };

    api.error = (err) => {
      console.error(err);
      api.plot.replaceChildren();
      const msg = err && err.message ? err.message : "";
      const m = msg.match(/Missing or unreadable file: (.*)$/);
      el(api.plot, "div", "cb-placeholder", m ? `This figure appears once the data file ${m[1]} is in static/climateb-data/.` : "This figure could not be drawn. " + msg);
    };

    // CSV loader (cached per URL)
    const base = ds.src || CB.dataPath || "data/";
    api.csv = (file) => {
      CB._cache = CB._cache || {};
      const url = base.replace(/\/?$/, "/") + file;
      if (!CB._cache[url])
        CB._cache[url] = d3.csv(url).catch(() => {
          throw new Error(`Missing or unreadable file: ${file}`);
        });
      return CB._cache[url];
    };

    // Re-render on width change
    api.onResize = (render) => {
      let last = 0, raf = 0;
      const run = () => {
        const w = Math.floor(api.plot.clientWidth);
        if (w && w !== last) {
          last = w;
          render(w);
        }
      };
      api.rerender = () => {
        last = 0;
        run();
      };
      if ("ResizeObserver" in window)
        new ResizeObserver(() => {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(run);
        }).observe(api.plot);
      else window.addEventListener("resize", run);
      run();
    };

    api.addSeg = (label, options, value, onChange) => {
      const c = el(api.controls, "div", "cb-control");
      if (label) el(c, "span", "cb-label", label);
      const seg = el(c, "div", "cb-seg");
      seg.setAttribute("role", "group");
      const btns = options.map(([v, l]) => {
        const b = el(seg, "button", null, l);
        b.type = "button";
        b.setAttribute("aria-pressed", String(v === value));
        b.addEventListener("click", () => {
          btns.forEach((x) => x.setAttribute("aria-pressed", "false"));
          b.setAttribute("aria-pressed", "true");
          onChange(v);
        });
        return b;
      });
      return c;
    };
    api.addSelect = (label, options, value, onChange) => {
      const c = el(api.controls, "label", "cb-control");
      if (label) el(c, "span", "cb-label", label);
      const s = el(c, "select");
      options.forEach(([v, l]) => {
        const o = el(s, "option", null, l);
        o.value = v;
      });
      s.value = value;
      s.addEventListener("change", () => onChange(s.value));
      return s;
    };
    return api;
  }

  // ---------- Export (SVG / PNG) incl. title, legend and source ----------
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  function exportChart(api, fmt) {
    const svg = api.plot.querySelector("svg.cb-svg");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.querySelectorAll(".cb-hover, .cb-overlay").forEach((n) => n.remove());
    const w = +svg.getAttribute("width"), h = +svg.getAttribute("height");
    const pad = 32;
    const W = Math.max(w + pad * 2, 560);
    const font = api.font.replace(/"/g, "'");
    let y = pad + 20;
    let out = "";
    wrapWords(api.titleText, W - pad * 2, 20, 650, api.font).forEach((l, i) => {
      out += `<text x="${pad}" y="${y + i * 26}" font-size="20" font-weight="650" fill="${T.ink}">${esc(l)}</text>`;
      y += i ? 26 : 0;
    });
    y += 24;
    if (api.subText)
      wrapWords(api.subText, W - pad * 2, 13.5, 400, api.font).forEach((l) => {
        out += `<text x="${pad}" y="${y}" font-size="13.5" fill="${T.ink2}">${esc(l)}</text>`;
        y += 19;
      });
    // legend
    if (api.legend.length) {
      y += 6;
      let lx = pad;
      api.legend.forEach((it) => {
        const lw = measure(it.label, 12, 400, api.font);
        if (lx + 22 + lw > W - pad) {
          lx = pad;
          y += 20;
        }
        if (it.type === "line") out += `<line x1="${lx}" x2="${lx + 16}" y1="${y - 4}" y2="${y - 4}" stroke="${it.color}" stroke-width="2"/>`;
        else if (it.type === "dot") out += `<circle cx="${lx + 6}" cy="${y - 4}" r="5" fill="${it.color}"/>`;
        else if (it.type === "ring") out += `<circle cx="${lx + 6}" cy="${y - 4}" r="4.5" fill="none" stroke="${it.color}" stroke-width="1.6"/>`;
        else out += `<rect x="${lx}" y="${y - 9}" width="10" height="10" rx="2" fill="${it.color}"/>`;
        out += `<text x="${lx + 22}" y="${y}" font-size="12" fill="${T.ink2}">${esc(it.label)}</text>`;
        lx += 22 + lw + 22;
      });
      y += 8;
    }
    y += 16;
    out += `<g transform="translate(${pad + (W - pad * 2 - w) / 2},${y})">${clone.innerHTML}</g>`;
    y += h + 26;
    const noteLines = wrapWords((api.illustrative ? "ILLUSTRATIVE DATA. " : "") + api.noteText, W - pad * 2, 11, 400, api.font);
    noteLines.forEach((l) => {
      out += `<text x="${pad}" y="${y}" font-size="11" fill="${T.muted}">${esc(l)}</text>`;
      y += 15;
    });
    const H = y + pad - 10;
    const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${esc(font)}"><rect width="100%" height="100%" fill="#fff"/>${out}</svg>`;
    const name = "climateB-" + api.type;
    const blob = new Blob([doc], { type: "image/svg+xml;charset=utf-8" });
    if (fmt === "svg") return download(blob, name + ".svg");
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const s = 3; // high resolution for slides and print
      const c = document.createElement("canvas");
      c.width = W * s;
      c.height = H * s;
      const ctx = c.getContext("2d");
      ctx.scale(s, s);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => b && download(b, name + ".png"), "image/png");
    };
    img.src = url;
  }
  function download(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  // ---------- Shared axis pieces ----------
  function yGrid(g, y, ticks, iw, fmt, opts = {}) {
    ticks.forEach((t) => {
      g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", y(t)).attr("y2", y(t))
        .attr("stroke", t === 0 ? T.axis : T.grid).attr("stroke-width", 1).attr("shape-rendering", "crispEdges");
      if (!opts.noLabels) txt(g, -8, y(t), fmt(t), { anchor: "end", baseline: "middle", tabular: true, size: 10.5 });
    });
  }
  function yearLabels(g, years, xpos, yPos, avail) {
    const step = avail / years.length;
    const every = step >= 34 ? 1 : step >= 17 ? 2 : 3;   // full four-digit years need about 30px
    const last = years.length - 1;
    years.forEach((yr, i) => {
      const keep = i === last || (i % every === 0 && (last - i >= every || every === 1));
      if (!keep) return;
      txt(g, xpos(yr), yPos, String(yr), {
        anchor: "middle", size: 10.5, tabular: true,
      });
    });
  }
  function keyNav(node, get, set, max) {
    node.on("keydown", (e) => {
      let i = get();
      if (e.key === "ArrowRight") i = i == null ? 0 : Math.min(max(), i + 1);
      else if (e.key === "ArrowLeft") i = i == null ? max() : Math.max(0, i - 1);
      else if (e.key === "Escape") return set(null);
      else return;
      e.preventDefault();
      set(i);
    });
  }

  const charts = (CB.charts = CB.charts || {});

  // =====================================================================
  // 1. Fossil share of energy deals by year + number of deals
  // =====================================================================
  charts["share-trend"] = async function (api) {
    const raw = await api.csv("deals_by_year.csv");
    const data = raw
      .map((d) => ({ year: +d.year, total: +d.deals_total, fossil: +d.deals_fossil }))
      .filter((d) => d.year && d.total > 0)
      .sort((a, b) => a.year - b.year);
    data.forEach((d) => {
      d.other = d.total - d.fossil;
      d.share = d.fossil / d.total;
    });
    const years = data.map((d) => d.year);
    api.setLegend([
      { type: "line", color: T.fossil, label: "Fossil fuel share" },
      { type: "sw", color: T.fossil, label: "Fossil fuel deals" },
      { type: "sw", color: T.other, label: "Other energy deals" },
    ]);
    api.setTable(() => ({
      columns: ["Year", "Energy deals", "Fossil fuel deals", "Fossil fuel share"],
      rows: data.map((d) => [d.year, int(d.total), int(d.fossil), pct1(d.share)]),
    }));

    let active = null;
    api.onResize((width) => {
      const m = { t: 30, r: 58, b: 26, l: 44 };
      const h1 = Math.round(clamp(width * 0.34, 190, 280) * HS), gap = 62, h2 = Math.round(clamp(width * 0.19, 110, 160) * HS);
      const iw = width - m.l - m.r;
      const svg = api.svg(width, m.t + h1 + gap + h2 + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleBand().domain(years).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
      const cx = (yr) => x(yr) + x.bandwidth() / 2;

      // --- top panel: share ---
      const y1 = d3.scaleLinear().domain([0, niceMaxShare(d3.max(data, (d) => d.share))]).range([h1, 0]);
      txt(g, -m.l, -16, "Fossil fuel share of energy deals", { size: 12, weight: 600, fill: T.ink2 });
      yGrid(g, y1, y1.ticks(4), iw, pct0);
      g.append("path").datum(data).attr("fill", T.fossil).attr("fill-opacity", 0.1)
        .attr("d", d3.area().x((d) => cx(d.year)).y0(h1).y1((d) => y1(d.share)).curve(d3.curveMonotoneX));
      g.append("path").datum(data).attr("fill", "none").attr("stroke", T.fossil).attr("stroke-width", 2.25)
        .attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
        .attr("d", d3.line().x((d) => cx(d.year)).y((d) => y1(d.share)).curve(d3.curveMonotoneX));
      const first = data[0], last = data[data.length - 1];
      [first, last].forEach((d) =>
        g.append("circle").attr("cx", cx(d.year)).attr("cy", y1(d.share)).attr("r", 4.5)
          .attr("fill", T.fossil).attr("stroke", T.surface).attr("stroke-width", 2));
      halo(txt(g, cx(first.year), y1(first.share) - 12, pct0(first.share), { anchor: "middle", size: 12, weight: 650, fill: T.ink }));
      txt(g, cx(last.year) + 10, y1(last.share), pct0(last.share), { baseline: "middle", size: 13, weight: 700, fill: T.ink });

      // --- bottom panel: number of deals ---
      const gb = g.append("g").attr("transform", `translate(0,${h1 + gap})`);
      const y2 = d3.scaleLinear().domain([0, d3.max(data, (d) => d.total)]).nice(3).range([h2, 0]);
      txt(gb, -m.l, -16, "Number of energy deals", { size: 12, weight: 600, fill: T.ink2 });
      yGrid(gb, y2, y2.ticks(3), iw, compact);
      const bw = Math.min(24, x.bandwidth());
      const bars = gb.selectAll("g.bar").data(data).join("g").attr("class", "bar");
      bars.append("rect").attr("x", (d) => cx(d.year) - bw / 2).attr("y", (d) => y2(d.fossil))
        .attr("width", bw).attr("height", (d) => h2 - y2(d.fossil)).attr("fill", T.fossil);
      bars.append("path").attr("fill", T.other)
        .attr("d", (d) => barPath(cx(d.year) - bw / 2, y2(d.total), bw, y2(d.fossil) - y2(d.total) - 2));
      yearLabels(gb, years, cx, h2 + 17, iw);

      // --- hover layer ---
      const hov = g.append("g").attr("class", "cb-hover").style("display", "none").attr("pointer-events", "none");
      const vline = hov.append("line").attr("y1", -6).attr("y2", h1 + gap + h2).attr("stroke", T.ink).attr("stroke-opacity", 0.22);
      const hdot = hov.append("circle").attr("r", 5).attr("fill", T.fossil).attr("stroke", T.surface).attr("stroke-width", 2);
      const set = (i) => {
        active = i;
        if (i == null) {
          hov.style("display", "none");
          bars.attr("opacity", 1);
          return api.hideTip();
        }
        const d = data[i];
        hov.style("display", null);
        vline.attr("x1", cx(d.year)).attr("x2", cx(d.year));
        hdot.attr("cx", cx(d.year)).attr("cy", y1(d.share));
        bars.attr("opacity", (b) => (b === d ? 1 : 0.45));
        api.showTip(m.l + cx(d.year), m.t + y1(d.share), (t) => {
          t.head(String(d.year));
          t.row(T.fossil, pct1(d.share), "fossil fuel share");
          t.row(T.fossil, int(d.fossil), "fossil fuel deals");
          t.row(T.other, int(d.other), "other energy deals");
          t.note(int(d.total) + " energy deals in total");
        });
        api.announce(`${d.year}: ${pct1(d.share)} fossil fuel share, ${int(d.total)} deals`);
      };
      const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", 0)
        .attr("aria-label", "Explore years with the arrow keys")
        .attr("x", 0).attr("y", -8).attr("width", iw).attr("height", h1 + gap + h2 + 8).attr("fill", "transparent")
        .on("pointermove", (e) => {
          const [mx] = d3.pointer(e);
          set(d3.minIndex(data, (d) => Math.abs(cx(d.year) - mx)));
        })
        .on("pointerleave blur", () => set(null));
      keyNav(ov, () => active, set, () => data.length - 1);
      if (active != null) set(active);
    });
  };

  // =====================================================================
  // 2. Fossil share by region — small multiples with global reference
  // =====================================================================
  charts["share-by-region"] = async function (api) {
    const raw = await firstCsv(api, ["deals_by_country_year.csv", "deals_by_region_year.csv"]);
    // Grey reference line = all countries in the file added up, so it is counted the same
    // way as the country lines (bank participations), not unique deals.
    let world = null;
    const rows = raw.map((d) => ({ place: (d.country || d.region || "").trim(), year: +d.year, total: +d.deals_total, fossil: +d.deals_fossil }))
      .filter((d) => d.place && d.year && d.total > 0);
    const want = (api.host.dataset.regions || "US|CN|Europe|JP|IN|AU").split("|").map((s) => s.trim()).filter(Boolean);
    const series = want.map((key) => {
      const v = placeSeries(rows, key, ["total", "fossil"]);
      if (!v) return null;
      v.forEach((d) => (d.share = d.fossil / d.total));
      return { region: placeName(key), values: v.filter((d) => d.total > 0) };
    }).filter(Boolean);
    const years = [...new Set(rows.map((d) => d.year))].sort((a, b) => a - b);
    if (!world) {
      world = years.map((yr) => {
        const rs = rows.filter((d) => d.year === yr);
        return { year: yr, share: d3.sum(rs, (d) => d.fossil) / d3.sum(rs, (d) => d.total) };
      });
    }
    const wMap = new Map(world.map((d) => [d.year, d.share]));
    api.setLegend([
      { type: "line", color: T.fossil, label: "Country or region" },
      { type: "line", color: T.contextDark, label: "All countries" },
    ]);
    api.setTable(() => ({
      columns: ["Year", ...series.map((s) => s.region), "All countries"],
      rows: years.map((yr) => [yr, ...series.map((s) => {
        const v = s.values.find((d) => d.year === yr);
        return v ? pct1(v.share) : "–";
      }), wMap.has(yr) ? pct1(wMap.get(yr)) : "–"]),
    }));

    let active = null;
    api.onResize((width) => {
      const cols = width >= 860 ? 3 : width >= 520 ? 2 : 1;
      const gx = 30, gy = 40, ph = Math.round(132 * HS);
      const pm = { t: 30, r: 10, b: 20, l: 34 };
      const pw = (width - gx * (cols - 1)) / cols;
      const nrows = Math.ceil(series.length / cols);
      const H = nrows * (ph + pm.t + pm.b) + (nrows - 1) * gy;
      const svg = api.svg(width, H);
      const iw = pw - pm.l - pm.r;
      const x = d3.scaleLinear().domain(d3.extent(years)).range([0, iw]);
      const ymax = niceMaxShare(Math.max(d3.max(series, (s) => d3.max(s.values, (d) => d.share)), d3.max(world, (d) => d.share)));
      const y = d3.scaleLinear().domain([0, ymax]).range([ph, 0]);
      const ticks = y.ticks(3).filter((t) => t <= ymax);
      const line = d3.line().x((d) => x(d.year)).y((d) => y(d.share)).curve(d3.curveMonotoneX);
      const area = d3.area().x((d) => x(d.year)).y0(ph).y1((d) => y(d.share)).curve(d3.curveMonotoneX);

      const panels = series.map((s, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        const ox = c * (pw + gx), oy = r * (ph + pm.t + pm.b + gy);
        const g = svg.append("g").attr("transform", `translate(${ox + pm.l},${oy + pm.t})`);
        txt(g, -pm.l, -14, s.region, { size: 13, weight: 650, fill: T.ink });
        const val = txt(g, iw, -14, "", { anchor: "end", size: 13, weight: 650, fill: T.ink, tabular: true });
        yGrid(g, y, ticks, iw, pct0, { noLabels: c !== 0 });
        g.append("path").datum(world).attr("fill", "none").attr("stroke", T.contextDark).attr("stroke-width", 1.4)
          .attr("stroke-opacity", 0.75).attr("d", line);
        g.append("path").datum(s.values).attr("fill", T.fossil).attr("fill-opacity", 0.09).attr("d", area);
        g.append("path").datum(s.values).attr("fill", "none").attr("stroke", T.fossil).attr("stroke-width", 2.25)
          .attr("stroke-linejoin", "round").attr("d", line);
        const lastV = s.values[s.values.length - 1];
        g.append("circle").attr("cx", x(lastV.year)).attr("cy", y(lastV.share)).attr("r", 4)
          .attr("fill", T.fossil).attr("stroke", T.surface).attr("stroke-width", 2);
        txt(g, 0, ph + 15, String(years[0]), { size: 10.5, tabular: true });
        txt(g, iw, ph + 15, String(years[years.length - 1]), { size: 10.5, anchor: "end", tabular: true });
        const hov = g.append("g").attr("class", "cb-hover").style("display", "none").attr("pointer-events", "none");
        const vl = hov.append("line").attr("y1", 0).attr("y2", ph).attr("stroke", T.ink).attr("stroke-opacity", 0.22);
        const wd = hov.append("circle").attr("r", 3).attr("fill", T.contextDark).attr("stroke", T.surface).attr("stroke-width", 1.5);
        const rd = hov.append("circle").attr("r", 4.5).attr("fill", T.fossil).attr("stroke", T.surface).attr("stroke-width", 2);
        const setVal = (yr) => {
          const v = s.values.find((d) => d.year === yr);
          val.text(null);
          val.append("tspan").attr("fill", T.muted).attr("font-weight", 400).attr("font-size", 11 * FS).text(yr + "  ");
          val.append("tspan").text(v ? pct0(v.share) : "–");
          return v;
        };
        setVal(lastV.year);
        const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", i === 0 ? 0 : -1)
          .attr("aria-label", "Explore years with the arrow keys").attr("x", -4).attr("y", -4)
          .attr("width", iw + 8).attr("height", ph + 8).attr("fill", "transparent");
        return { s, g, ox: ox + pm.l, oy: oy + pm.t, hov, vl, wd, rd, setVal, ov, lastV };
      });

      const set = (i) => {
        active = i;
        if (i == null) {
          panels.forEach((p) => {
            p.hov.style("display", "none");
            p.setVal(p.lastV.year);
          });
          return api.hideTip();
        }
        const yr = years[i];
        panels.forEach((p) => {
          const v = p.setVal(yr);
          p.hov.style("display", null);
          p.vl.attr("x1", x(yr)).attr("x2", x(yr));
          p.wd.attr("cx", x(yr)).attr("cy", y(wMap.get(yr) || 0)).style("display", wMap.has(yr) ? null : "none");
          p.rd.attr("cx", x(yr)).attr("cy", v ? y(v.share) : -99);
        });
        api.hideTip();
        api.announce(yr + ": " + panels.map((p) => {
          const v = p.s.values.find((d) => d.year === yr);
          return p.s.region + " " + (v ? pct0(v.share) : "no data");
        }).join(", "));
      };
      panels.forEach((p) => {
        p.ov.on("pointermove", (e) => {
          const [mx] = d3.pointer(e);
          set(d3.minIndex(years, (yr) => Math.abs(x(yr) - mx)));
        }).on("pointerleave blur", () => set(null));
        keyNav(p.ov, () => active, set, () => years.length - 1);
      });
      if (active != null) set(active);
    });
  };

  // =====================================================================
  // 3. Financing volumes — region selector, volume / share toggle
  //    The file has volume_total / volume_fossil in USD MILLION (deal_amount_usd).
  //    Shown in USD billion: the only conversion is dividing by 1,000 for display.
  // =====================================================================
  charts.volume = async function (api) {
    const raw = await firstCsv(api, ["volume_by_year.csv", "volume_by_region_year.csv"]);
    const cols = raw.columns;
    if (!cols.includes("volume_total") || !cols.includes("volume_fossil")) {
      throw new Error("volume_by_year.csv needs the columns volume_total and volume_fossil (USD million)");
    }
    const all = raw.map((d) => ({ place: (d.country || d.region || "World").trim(), year: +d.year, total: +d.volume_total / 1000, fossil: +d.volume_fossil / 1000 }))
      .filter((d) => d.place && d.year && d.total > 0);
    if (!all.length) throw new Error("volume_by_year.csv has no rows with a volume above 0");
    // menu: World, Europe, then countries by total volume (largest first)
    const totals = d3.rollups(all.filter((d) => d.place !== "World"), (v) => d3.sum(v, (d) => d.total), (d) => d.place)
      .sort((a, b) => b[1] - a[1]).map((d) => d[0]);
    const extra = api.host.dataset.regions ? api.host.dataset.regions.split("|").map((s) => s.trim()) : ["World", "Europe"];
    const regions = [...new Set([...extra, ...totals.slice(0, +(api.host.dataset.maxCountries || 25))])]
      .filter((k) => placeSeries(all, k, ["total"]));
    const seriesCache = new Map();
    const getSeries = (k) => {
      if (!seriesCache.has(k)) {
        const v = placeSeries(all, k, ["total", "fossil"]) || [];
        v.forEach((d) => {
          d.region = placeName(k);
          d.other = Math.max(0, d.total - d.fossil);
          d.share = d.fossil / d.total;
        });
        seriesCache.set(k, v);
      }
      return seriesCache.get(k);
    };
    let region = api.host.dataset.region || regions[0];
    let mode = "volume";
    const usd = (v) => "$" + (v >= 100 ? int(Math.round(v)) : num1(v)) + "bn";
    api.addSelect("Show", regions.map((r) => [r, placeName(r)]), region, (v) => {
      region = v;
      api.rerender();
    });
    api.addSeg(null, [["volume", "Volume (USD)"], ["share", "Share of energy volume"]], mode, (v) => {
      mode = v;
      api.setLegend(mode === "volume" ? legendVol : legendShare);
      api.rerender();
    });
    const legendVol = [
      { type: "sw", color: T.fossil, label: "Fossil fuel financing" },
      { type: "sw", color: T.other, label: "Other energy financing" },
    ];
    const legendShare = [{ type: "line", color: T.fossil, label: "Fossil fuel share of energy financing volume" }];
    api.setLegend(legendVol);
    api.setTable(() => ({
      columns: ["Country / region", "Year", "Fossil fuel (USD bn)", "All energy (USD bn)", "Fossil fuel share"],
      rows: getSeries(region).map((d) => [d.region, d.year, num1(d.fossil), num1(d.total), pct1(d.share)]),
    }));

    let active = null;
    api.onResize((width) => {
      const data = getSeries(region);
      const years = data.map((d) => d.year);
      const m = { t: 24, r: 62, b: 28, l: 52 };
      const h = Math.round(clamp(width * 0.4, 230, 330) * HS);
      const iw = width - m.l - m.r;
      const svg = api.svg(width, m.t + h + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleBand().domain(years).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
      const cx = (yr) => x(yr) + x.bandwidth() / 2;
      let y, marks;
      if (mode === "volume") {
        y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.total)]).nice(4).range([h, 0]);
        txt(g, -m.l, -12, "USD billion", { size: 11, fill: T.muted });
        yGrid(g, y, y.ticks(4), iw, int);
        const bw = Math.min(24, x.bandwidth());
        marks = g.selectAll("g.bar").data(data).join("g").attr("class", "bar");
        marks.append("rect").attr("x", (d) => cx(d.year) - bw / 2).attr("y", (d) => y(d.fossil)).attr("width", bw)
          .attr("height", (d) => h - y(d.fossil)).attr("fill", T.fossil);
        marks.append("path").attr("fill", T.other)
          .attr("d", (d) => barPath(cx(d.year) - bw / 2, y(d.total), bw, y(d.fossil) - y(d.total) - 2));
        const L = data[data.length - 1];
        halo(txt(g, cx(L.year) + bw / 2 + 6, y(L.fossil) + 4, usd(L.fossil), { size: 12, weight: 700, fill: T.ink, baseline: "hanging" }));
      } else {
        y = d3.scaleLinear().domain([0, niceMaxShare(d3.max(data, (d) => d.share))]).range([h, 0]);
        yGrid(g, y, y.ticks(4), iw, pct0);
        g.append("path").datum(data).attr("fill", T.fossil).attr("fill-opacity", 0.1)
          .attr("d", d3.area().x((d) => cx(d.year)).y0(h).y1((d) => y(d.share)).curve(d3.curveMonotoneX));
        g.append("path").datum(data).attr("fill", "none").attr("stroke", T.fossil).attr("stroke-width", 2.25)
          .attr("d", d3.line().x((d) => cx(d.year)).y((d) => y(d.share)).curve(d3.curveMonotoneX));
        const L = data[data.length - 1];
        g.append("circle").attr("cx", cx(L.year)).attr("cy", y(L.share)).attr("r", 4.5).attr("fill", T.fossil)
          .attr("stroke", T.surface).attr("stroke-width", 2);
        txt(g, cx(L.year) + 10, y(L.share), pct0(L.share), { baseline: "middle", size: 13, weight: 700, fill: T.ink });
      }
      yearLabels(g, years, cx, h + 18, iw);

      const hov = g.append("g").attr("class", "cb-hover").style("display", "none").attr("pointer-events", "none");
      const vl = hov.append("line").attr("y1", 0).attr("y2", h).attr("stroke", T.ink).attr("stroke-opacity", 0.22);
      const dot = hov.append("circle").attr("r", 5).attr("fill", T.fossil).attr("stroke", T.surface).attr("stroke-width", 2);
      const set = (i) => {
        active = i;
        if (i == null || !data[i]) {
          active = null;
          hov.style("display", "none");
          if (marks) marks.attr("opacity", 1);
          return api.hideTip();
        }
        const d = data[i];
        hov.style("display", null);
        vl.attr("x1", cx(d.year)).attr("x2", cx(d.year)).style("display", mode === "share" ? null : "none");
        dot.attr("cx", cx(d.year)).attr("cy", y(d.share)).style("display", mode === "share" ? null : "none");
        if (marks) marks.attr("opacity", (b) => (b === d ? 1 : 0.45));
        const ty = mode === "share" ? y(d.share) : y(d.total);
        api.showTip(m.l + cx(d.year), m.t + ty, (t) => {
          t.head(`${d.region}, ${d.year}`);
          t.row(T.fossil, usd(d.fossil), "fossil fuel");
          t.row(T.other, usd(d.other), "other energy");
          t.row(null, pct1(d.share), "fossil fuel share");
        });
        api.announce(`${d.region} ${d.year}: ${usd(d.fossil)} fossil fuel financing, ${pct1(d.share)} of energy financing`);
      };
      const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", 0).attr("aria-label", "Explore years with the arrow keys")
        .attr("width", iw).attr("height", h).attr("fill", "transparent")
        .on("pointermove", (e) => {
          const [mx] = d3.pointer(e);
          set(d3.minIndex(data, (d) => Math.abs(cx(d.year) - mx)));
        })
        .on("pointerleave blur", () => set(null));
      keyNav(ov, () => active, set, () => data.length - 1);
      if (active != null) set(active);
    });
  };

  // =====================================================================
  // 4. G-SIB spaghetti — focus + context
  // =====================================================================
  charts["gsib-spaghetti"] = async function (api) {
    const raw = await api.csv("gsib_share_by_year.csv");
    // years in which a bank had fewer than `min-deals` deals are left out (a share based on 1-2 deals is misleading)
    const minDeals = +(api.host.dataset.minDeals || 10);
    const rows = raw.map((d) => ({ bank: d.bank, hq: d.hq_region || "", year: +d.year, total: +d.deals_total, fossil: +d.deals_fossil }))
      .filter((d) => d.bank && d.year && d.total >= Math.max(1, minDeals));
    rows.forEach((d) => (d.share = d.fossil / d.total));
    const years = [...new Set(rows.map((d) => d.year))].sort((a, b) => a - b);
    const banks = d3.groups(rows, (d) => d.bank).map(([bank, v]) => {
      const byYear = new Map(v.map((d) => [d.year, d]));
      return { bank, hq: v[0].hq, byYear, values: years.map((yr) => byYear.get(yr) || null) };
    }).sort((a, b) => d3.ascending(a.bank, b.bank));
    const byName = new Map(banks.map((b) => [b.bank, b]));
    const median = years.map((yr, i) => ({ year: yr, share: d3.median(banks, (b) => (b.values[i] ? b.values[i].share : undefined)) }));

    // up to four banks can be compared; each keeps its colour while it is picked (checked with the palette validator,
    // and every line also carries its name at the end, so colour is never the only cue)
    const PICK_COLORS = T.compare || ["#2a78d6", "#c48614", "#b83a8a", "#008300"];
    const MAX = PICK_COLORS.length;
    const picked = new Map();   // bank -> colour
    const freeColor = () => PICK_COLORS.find((c) => ![...picked.values()].includes(c));
    let hovered = null;

    const ctl = el(api.controls, "div", "cb-control cb-compare");
    const sel = el(ctl, "select");
    sel.setAttribute("aria-label", "Add a bank to the comparison");
    const chips = el(ctl, "div", "cb-chips");
    const refreshControls = () => {
      sel.replaceChildren();
      const full = picked.size >= MAX;
      const first = el(sel, "option", null, full ? `Up to ${MAX} banks at a time` : picked.size ? "Add another bank…" : "Compare banks…");
      first.value = "";
      banks.filter((b) => !picked.has(b.bank)).forEach((b) => {
        const o = el(sel, "option", null, b.bank);
        o.value = b.bank;
      });
      sel.disabled = full;
      sel.value = "";
      chips.replaceChildren();
      picked.forEach((color, bank) => {
        const c = el(chips, "button", "cb-chip");
        c.type = "button";
        c.setAttribute("aria-label", `Remove ${bank} from the comparison`);
        const sw = el(c, "i");
        sw.style.background = color;
        el(c, "span", null, bank);
        el(c, "b", null, "×");
        c.addEventListener("click", () => toggle(bank));
      });
      if (picked.size > 1) {
        const c = el(chips, "button", "cb-chip cb-chip-clear", "Clear all");
        c.type = "button";
        c.addEventListener("click", () => { picked.clear(); refreshControls(); api.draw && api.draw(); });
      }
    };
    const toggle = (bank) => {
      if (picked.has(bank)) picked.delete(bank);
      else if (picked.size < MAX) picked.set(bank, freeColor());
      refreshControls();
      api.draw && api.draw();
    };
    sel.addEventListener("change", () => { if (sel.value) toggle(sel.value); });
    (api.host.dataset.highlight || "").split("|").map((s) => s.trim()).filter((b) => byName.has(b)).slice(0, MAX)
      .forEach((b) => picked.set(b, freeColor()));
    refreshControls();

    api.setLegend([
      { type: "line", color: T.context, label: "Individual G-SIB" },
      { type: "line", color: T.median, label: "Median G-SIB" },
    ]);
    api.setTable(() => ({
      columns: ["Bank", ...years],
      rows: banks.map((b) => [b.bank, ...b.values.map((v) => (v ? pct0(v.share) : "–"))]),
    }));

    api.onResize((width) => {
      const m = { t: 16, r: clamp(width * 0.24, 96, 190), b: 28, l: 44 };
      const h = Math.round(clamp(width * 0.48, 280, 430) * HS);
      const iw = width - m.l - m.r;
      const svg = api.svg(width, m.t + h + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleLinear().domain(d3.extent(years)).range([0, iw]);
      const y = d3.scaleLinear().domain([0, 1]).range([h, 0]);
      yGrid(g, y, [0, 0.25, 0.5, 0.75, 1], iw, pct0);
      yearLabels(g, years, x, h + 18, iw);
      const line = d3.line().defined((d) => d).x((d) => x(d.year)).y((d) => y(d.share)).curve(d3.curveMonotoneX);
      const gl = g.append("g");
      const paths = gl.selectAll("path").data(banks).join("path").attr("fill", "none").attr("stroke", T.context)
        .attr("stroke-width", 1.2).attr("stroke-opacity", 0.8).attr("stroke-linejoin", "round").attr("d", (b) => line(b.values));
      g.append("path").datum(median).attr("fill", "none").attr("stroke", T.median).attr("stroke-width", 2.5)
        .attr("stroke-linejoin", "round").attr("d", line);
      const mLast = median[median.length - 1];
      const hl = g.append("g").attr("pointer-events", "none");
      const labels = g.append("g").attr("pointer-events", "none");
      const hov = g.append("g").attr("class", "cb-hover").attr("pointer-events", "none");
      const lastOf = (b) => [...b.values].reverse().find((v) => v);

      const drawLine = (b, color, w) => {
        hl.append("path").attr("fill", "none").attr("stroke", T.surface).attr("stroke-width", w + 3.5).attr("d", line(b.values));
        hl.append("path").attr("fill", "none").attr("stroke", color).attr("stroke-width", w)
          .attr("stroke-linejoin", "round").attr("stroke-linecap", "round").attr("d", line(b.values));
        const L = lastOf(b);
        hl.append("circle").attr("cx", x(L.year)).attr("cy", y(L.share)).attr("r", 4).attr("fill", color)
          .attr("stroke", T.surface).attr("stroke-width", 2);
      };
      const draw = () => {
        const focus = [...picked.keys()].map((n) => byName.get(n));
        const hov_b = hovered && !picked.has(hovered) ? byName.get(hovered) : null;
        paths.attr("stroke-opacity", focus.length || hov_b ? 0.55 : 0.8);
        hl.selectAll("*").remove();
        labels.selectAll("*").remove();
        if (hov_b) drawLine(hov_b, T.ink, 2);
        focus.forEach((b) => drawLine(b, picked.get(b.bank), 2.75));
        // end labels: picked banks and the median, nudged apart so they never overlap
        const ends = focus.map((b) => {
          const L = lastOf(b);
          return { name: b.bank, val: pct0(L.share) + (L.year !== mLast.year ? ` (${L.year})` : ""), y0: y(L.share), x0: x(L.year), color: picked.get(b.bank) };
        });
        ends.push({ name: "Median", val: pct0(mLast.share), y0: y(mLast.share), x0: x(mLast.year), color: T.median, median: true });
        ends.sort((a, b) => a.y0 - b.y0);
        const gap = 30;
        ends.forEach((e, k) => { e.ly = k ? Math.max(e.y0, ends[k - 1].ly + gap) : e.y0; });
        const over = ends.length ? ends[ends.length - 1].ly - (h - 6) : 0;
        if (over > 0) ends.forEach((e) => { e.ly -= over; });
        for (let k = ends.length - 2; k >= 0; k--) ends[k].ly = Math.min(ends[k].ly, ends[k + 1].ly - gap);
        ends.forEach((e) => {
          const lx = iw + 10;
          if (Math.abs(e.ly - e.y0) > 3) labels.append("path").attr("fill", "none").attr("stroke", T.axis)
            .attr("d", `M${e.x0 + 5},${e.y0}L${lx - 3},${e.ly}`);
          txt(labels, lx, e.ly - 7, e.name, { size: 11.5, weight: 700, fill: e.median ? T.ink2 : e.color, baseline: "middle" });
          txt(labels, lx, e.ly + 8, e.val, { size: 11, fill: T.ink2, baseline: "middle", tabular: true });
        });
      };
      api.draw = draw;
      draw();

      const vl = hov.append("line").attr("y1", 0).attr("y2", h).attr("stroke", T.ink).attr("stroke-opacity", 0.18).style("display", "none");
      const hd = hov.append("circle").attr("r", 5.5).attr("stroke", T.surface).attr("stroke-width", 2).style("display", "none");
      const clear = () => {
        hovered = null;
        vl.style("display", "none");
        hd.style("display", "none");
        api.hideTip();
        draw();
      };
      const pick = (mx, my) => {
        const f = clamp(x.invert(mx), years[0], years[years.length - 1]);
        const i = d3.minIndex(years, (yr) => Math.abs(yr - f));
        let best = null, bd = Infinity;
        banks.forEach((b) => {
          const v = b.values[i];
          if (!v) return;
          const dd = Math.abs(y(v.share) - my) - (picked.has(b.bank) ? 4 : 0);   // picked lines are a little easier to hit
          if (dd < bd) { bd = dd; best = b; }
        });
        return { i, bank: bd < 26 ? best : null };
      };
      g.append("rect").attr("class", "cb-overlay").attr("width", iw).attr("height", h).attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("pointermove", (e) => {
          const [mx, my] = d3.pointer(e);
          const { i, bank } = pick(mx, my);
          if (!bank) return clear();
          if (hovered !== bank.bank) { hovered = bank.bank; draw(); }
          const v = bank.values[i];
          const color = picked.get(bank.bank) || T.ink;
          vl.style("display", null).attr("x1", x(v.year)).attr("x2", x(v.year));
          hd.style("display", null).attr("cx", x(v.year)).attr("cy", y(v.share)).attr("fill", color);
          api.showTip(m.l + x(v.year), m.t + y(v.share), (t) => {
            t.head(`${bank.bank}, ${v.year}`);
            t.row(color, pct1(v.share), "fossil fuel share");
            t.row(T.median, pct1(median[i].share), "median G-SIB");
            t.note(`${int(v.fossil)} of ${int(v.total)} energy deals · click to ${picked.has(bank.bank) ? "remove from" : "add to"} the comparison`);
          });
        })
        .on("click", () => { if (hovered) toggle(hovered); })
        .on("pointerleave", clear);
    });
  };

  // =====================================================================
  // Shared: initiative membership parsing
  // =====================================================================
  const truthy = (v) => ["true", "1", "yes", "y", "t"].includes(String(v).trim().toLowerCase());
  async function loadMembership(api) {
    let raw, wide = true;
    try {
      raw = await api.csv("membership_by_bank_year.csv");
    } catch (e) {
      try { raw = await api.csv("initiative_membership.csv"); } catch (e2) { throw new Error("Missing or unreadable file: membership_by_bank_year.csv"); }
      wide = false;
    }
    let M;
    if (wide) {
      // one row per bank and year; one TRUE/FALSE column per initiative
      const skip = new Set(["bank", "year", "bank_id", "hq_region", "country", "country_id"]);
      const inits = raw.columns.filter((c) => !skip.has(c.trim().toLowerCase()));
      const rows = raw.map((d) => ({ bank: (d.bank || "").trim(), year: +d.year, on: new Set(inits.filter((i) => truthy(d[i]))) }))
        .filter((d) => d.bank && d.year);
      const byBank = d3.group(rows, (d) => d.bank);
      byBank.forEach((v) => v.sort((a, b) => a.year - b.year));
      const banks = [...byBank.keys()];
      const maxYear = d3.max(rows, (d) => d.year);
      const key = new Map();
      banks.forEach((b) => inits.forEach((i) => {
        const yrs = byBank.get(b).filter((r) => r.on.has(i)).map((r) => r.year);
        if (!yrs.length) return;
        const last = d3.max(yrs);
        const after = byBank.get(b).find((r) => r.year > last);
        key.set(b + "\u0000" + i, { joined: d3.min(yrs), left: after ? after.year : null });
      }));
      // status at end of year Y; years without a row carry the last known status forward
      const status = (bank, init, Y) => {
        const r = key.get(bank + "\u0000" + init);
        if (Y == null) return r ? (r.left ? "left" : "member") : "none";
        if (!r) return "none";
        if (r.joined > Y) return "future";
        const cur = d3.greatest(byBank.get(bank).filter((x) => x.year <= Y), (x) => x.year);
        return cur && cur.on.has(init) ? "member" : "left";
      };
      M = { banks, hq: new Map(), inits, key, hasYears: true, maxYear, status };
    } else {
      const recs = raw.map((d) => ({
        bank: (d.bank || "").trim(), hq: (d.hq_region || "").trim(), init: (d.initiative || "").trim(),
        joined: d.joined_year ? +d.joined_year : null, left: d.left_year ? +d.left_year : null,
      })).filter((d) => d.bank && d.init);
      const key = new Map(recs.map((d) => [d.bank + "\u0000" + d.init, d]));
      const hasYears = recs.some((d) => d.joined);
      const allYears = recs.flatMap((d) => [d.joined, d.left]).filter(Boolean);
      const status = (bank, init, Y) => {
        const r = key.get(bank + "\u0000" + init);
        if (!r) return "none";
        if (Y == null || !hasYears) return r.left ? "left" : "member";
        if (r.joined && r.joined > Y) return "future";
        if (r.left && r.left <= Y) return "left";
        return "member";
      };
      M = { banks: [...new Set(recs.map((d) => d.bank))], hq: new Map(recs.map((d) => [d.bank, d.hq])),
        inits: [...new Set(recs.map((d) => d.init))], key, hasYears,
        maxYear: Math.max(2025, ...(allYears.length ? allYears : [2025])), status };
    }
    // optional: only the G-SIBs (banks that appear in gsib_share_by_year.csv)
    if (api.host.dataset.banks === "gsib") {
      try {
        const g = new Set((await api.csv("gsib_share_by_year.csv")).map((d) => (d.bank || "").trim()));
        M.banks = M.banks.filter((b) => g.has(b));
      } catch (e) { /* keep all banks */ }
    }
    return M;
  }

  // =====================================================================
  // 5b. Number of member banks per initiative over time (line chart)
  // =====================================================================
  charts["initiative-count"] = async function (api) {
    // Uses initiative_signatories.csv (year + one column of counts per initiative) if it exists,
    // otherwise counts the banks in membership_by_bank_year.csv.
    let counts = null, inits, years;
    try {
      const raw = await api.csv("initiative_signatories.csv");
      inits = raw.columns.filter((c) => c.trim().toLowerCase() !== "year");
      counts = new Map(raw.map((d) => [+d.year, d]));
      years = d3.range(+(api.host.dataset.from || d3.min(raw, (d) => +d.year)), d3.max(raw, (d) => +d.year) + 1);
    } catch (e) { /* fall back to the bank-level file */ }
    let M = null;
    if (!counts) {
      try { M = await loadMembership(api); } catch (e) { throw new Error("Missing or unreadable file: initiative_signatories.csv"); }
    }
    if (!counts) {
      inits = M.inits;
      years = d3.range(+(api.host.dataset.from || 2013), M.maxYear + 1);
    }
    const order = api.host.dataset.initiatives ? api.host.dataset.initiatives.split("|").map((s) => s.trim()) : inits;
    const palette = T.series;
    const series = order.filter((i) => inits.includes(i)).map((ini, k) => {
      const values = years.map((y) => ({ year: y, n: counts
        ? (counts.has(y) ? +counts.get(y)[ini] || 0 : 0)
        : M.banks.filter((b) => M.status(b, ini, y) === "member").length }));
      // draw the line from the year before the first member (so it starts at 0 when the initiative starts)
      const first = values.findIndex((v) => v.n > 0);
      values.forEach((v, i) => (v.on = first >= 0 && i >= first - 1));
      return { init: ini, color: palette[k % palette.length], values };
    });
    api.setLegend(series.map((s) => ({ type: "line", color: s.color, label: s.init })));
    api.setTable(() => ({
      columns: ["Year", ...series.map((s) => s.init)],
      rows: years.map((y, i) => [y, ...series.map((s) => s.values[i].n)]),
    }));

    let active = null;
    api.onResize((width) => {
      const m = { t: 14, r: 92, b: 28, l: 36 };
      const h = Math.round(clamp(width * 0.5, 240, 340) * HS);
      const iw = width - m.l - m.r;
      const svg = api.svg(width, m.t + h + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleLinear().domain(d3.extent(years)).range([0, iw]);
      const y = d3.scaleLinear().domain([0, d3.max(series, (s) => d3.max(s.values, (v) => v.n)) || 1]).nice(4).range([h, 0]);
      yGrid(g, y, y.ticks(4).filter(Number.isInteger), iw, int);
      yearLabels(g, years, x, h + 18, iw);
      const line = d3.line().defined((v) => v.on).x((v) => x(v.year)).y((v) => y(v.n)).curve(d3.curveMonotoneX);
      series.forEach((s) => {
        g.append("path").datum(s.values).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", 2.25)
          .attr("stroke-linejoin", "round").attr("stroke-linecap", "round").attr("d", line);
      });
      // end labels, nudged apart if lines end close together
      const ends = series.map((s) => ({ s, v: s.values[s.values.length - 1] })).filter((e) => e.v.on)
        .map((e) => ({ ...e, y0: y(e.v.n), ly: y(e.v.n) })).sort((a, b) => a.y0 - b.y0);
      for (let i = 1; i < ends.length; i++) if (ends[i].ly - ends[i - 1].ly < 15) ends[i].ly = ends[i - 1].ly + 15;
      ends.forEach((e) => {
        g.append("circle").attr("cx", iw).attr("cy", e.y0).attr("r", 4).attr("fill", e.s.color)
          .attr("stroke", T.surface).attr("stroke-width", 2);
        if (Math.abs(e.ly - e.y0) > 2)
          g.append("line").attr("x1", iw + 5).attr("x2", iw + 11).attr("y1", e.y0).attr("y2", e.ly).attr("stroke", T.axis);
        const t = txt(g, iw + 13, e.ly, "", { baseline: "middle", size: 12 });
        t.append("tspan").attr("font-weight", 650).attr("fill", T.ink).text(e.s.init + " ");
        t.append("tspan").attr("fill", T.ink2).style("font-variant-numeric", "tabular-nums").text(e.v.n);
      });

      const hov = g.append("g").attr("class", "cb-hover").style("display", "none").attr("pointer-events", "none");
      const vl = hov.append("line").attr("y1", 0).attr("y2", h).attr("stroke", T.ink).attr("stroke-opacity", 0.22);
      const dots = series.map((s) => hov.append("circle").attr("r", 4.5).attr("fill", s.color).attr("stroke", T.surface).attr("stroke-width", 2));
      const set = (i) => {
        active = i;
        if (i == null) {
          hov.style("display", "none");
          return api.hideTip();
        }
        const yr = years[i];
        hov.style("display", null);
        vl.attr("x1", x(yr)).attr("x2", x(yr));
        series.forEach((s, k) => dots[k].attr("cx", x(yr)).attr("cy", y(s.values[i].n)).style("display", s.values[i].on ? null : "none"));
        api.showTip(m.l + x(yr), m.t + h * 0.35, (t) => {
          t.head(String(yr));
          [...series].sort((a, b) => b.values[i].n - a.values[i].n).forEach((s) =>
            t.row(s.color, String(s.values[i].n), s.init + (s.values[i].on ? "" : " (not yet launched)")));
          t.note("member banks at the end of the year");
        });
        api.announce(yr + ": " + series.map((s) => `${s.init} ${s.values[i].n}`).join(", "));
      };
      const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", 0).attr("aria-label", "Explore years with the arrow keys")
        .attr("width", iw).attr("height", h).attr("fill", "transparent")
        .on("pointermove", (e) => {
          const [mx] = d3.pointer(e);
          set(d3.minIndex(years, (yr) => Math.abs(x(yr) - mx)));
        })
        .on("pointerleave blur", () => set(null));
      keyNav(ov, () => active, set, () => years.length - 1);
      if (active != null) set(active);
    });
  };

  // =====================================================================
  // 5c. Banks joining and leaving per initiative and year (all banks, counts only)
  //     Reads initiative_flows.csv: initiative, year, joined, left, members
  // =====================================================================
  charts["initiative-flows"] = async function (api) {
    let raw;
    try { raw = await api.csv("initiative_flows.csv"); } catch (e) { throw new Error("Missing or unreadable file: initiative_flows.csv"); }
    const rows = raw.map((d) => ({ init: (d.initiative || "").trim(), year: +d.year, joined: +d.joined || 0, left: +d.left || 0, members: +d.members || 0 }))
      .filter((d) => d.init && d.year);
    if (!rows.length) throw new Error("initiative_flows.csv has no rows");
    const all = [...new Set(rows.map((d) => d.init))];
    const order = (api.host.dataset.initiatives ? api.host.dataset.initiatives.split("|").map((s) => s.trim()) : all).filter((i) => all.includes(i));
    let init = order.includes(api.host.dataset.initiative) ? api.host.dataset.initiative : order[0];
    const years = d3.range(+(api.host.dataset.from || d3.min(rows, (d) => d.year)), d3.max(rows, (d) => d.year) + 1);
    const get = (i) => years.map((y) => rows.find((r) => r.init === i && r.year === y) || { init: i, year: y, joined: 0, left: 0, members: 0 });
    api.addSeg(null, order.map((i) => [i, i]), init, (v) => { init = v; api.rerender(); });
    api.setLegend([
      { type: "sw", color: T.fossil, label: "Banks that joined" },
      { type: "sw", color: T.gold, label: "Banks that left" },
    ]);
    api.setTable(() => ({
      columns: ["Initiative", "Year", "Joined", "Left", "Members at end of year"],
      rows: get(init).map((d) => [d.init, d.year, d.joined, d.left, d.members]),
    }));
    const downPath = (x0, y0, w, hh, r = 4) => {
      if (hh <= 0.5) return "";
      r = Math.min(r, hh, w / 2);
      return `M${x0},${y0}V${y0 + hh - r}A${r},${r} 0 0 0 ${x0 + r},${y0 + hh}H${x0 + w - r}A${r},${r} 0 0 0 ${x0 + w},${y0 + hh - r}V${y0}Z`;
    };

    let active = null;
    api.onResize((width) => {
      const data = get(init);
      const m = { t: 22, r: 12, b: 30, l: 44 };
      const h = Math.round(clamp(width * 0.42, 230, 320) * HS);
      const iw = width - m.l - m.r;
      const svg = api.svg(width, m.t + h + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleBand().domain(years).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
      const cx = (yr) => x(yr) + x.bandwidth() / 2;
      const up = d3.max(data, (d) => d.joined) || 1;
      const dn = Math.max(d3.max(data, (d) => d.left) || 0, up * 0.15, 1);
      const y = d3.scaleLinear().domain([-dn, up]).nice(6).range([h, 0]);
      const ticks = y.ticks(6).filter(Number.isInteger);
      yGrid(g, y, ticks, iw, (v) => int(Math.abs(v)));
      g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", T.ink2).attr("stroke-width", 1)
        .attr("shape-rendering", "crispEdges");
      txt(g, -m.l, -10, "Joined ↑", { size: 11, fill: T.muted });
      txt(g, 6, h - 6, "Left ↓", { size: 11, fill: T.muted });
      const bw = Math.min(26, x.bandwidth());
      const marks = g.selectAll("g.bar").data(data).join("g").attr("class", "bar");
      marks.append("path").attr("fill", T.fossil)
        .attr("d", (d) => barPath(cx(d.year) - bw / 2, y(d.joined), bw, y(0) - y(d.joined) - 1));
      marks.append("path").attr("fill", T.gold)
        .attr("d", (d) => downPath(cx(d.year) - bw / 2, y(0) + 1, bw, y(-d.left) - y(0) - 1));
      // every bar carries its number (zeros get none); same style for joins and exits
      const lab = g.append("g").attr("pointer-events", "none");
      data.forEach((d) => {
        if (d.joined) halo(txt(lab, cx(d.year), y(d.joined) - 5, int(d.joined), { anchor: "middle", size: 10.5, weight: 600, fill: T.ink, tabular: true }));
        if (d.left) halo(txt(lab, cx(d.year), y(-d.left) + 5, int(d.left), { anchor: "middle", size: 10.5, weight: 600, fill: T.ink, tabular: true, baseline: "hanging" }));
      });
      yearLabels(g, years, cx, h + 26, iw);

      const set = (i) => {
        active = i;
        if (i == null || !data[i]) {
          active = null;
          marks.attr("opacity", 1);
          return api.hideTip();
        }
        const d = data[i];
        marks.attr("opacity", (b) => (b === d ? 1 : 0.45));
        api.showTip(m.l + cx(d.year), m.t + y(0), (t) => {
          t.head(`${d.init}, ${d.year}`);
          t.row(T.fossil, int(d.joined), d.joined === 1 ? "bank joined" : "banks joined");
          t.row(T.gold, int(d.left), d.left === 1 ? "bank left" : "banks left");
          t.row(null, int(d.members), "members at the end of the year");
        });
        api.announce(`${d.init} ${d.year}: ${d.joined} joined, ${d.left} left, ${d.members} members at the end of the year`);
      };
      const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", 0).attr("aria-label", "Explore years with the arrow keys")
        .attr("width", iw).attr("height", h).attr("fill", "transparent")
        .on("pointermove", (e) => {
          const [mx] = d3.pointer(e);
          set(d3.minIndex(data, (d) => Math.abs(cx(d.year) - mx)));
        })
        .on("pointerleave blur", () => set(null));
      keyNav(ov, () => active, set, () => data.length - 1);
      if (active != null) set(active);
    });
  };

  // =====================================================================
  // 5d. Membership timeline: one row per bank, a bar for the years it was a member
  //     Reads membership_by_bank_year.csv (status at the end of each year)
  // =====================================================================
  charts["initiative-timeline"] = async function (api) {
    const M = await loadMembership(api);
    if (!M.hasYears) throw new Error("membership_by_bank_year.csv has no years");
    const order = (api.host.dataset.initiatives ? api.host.dataset.initiatives.split("|").map((s) => s.trim()) : M.inits).filter((i) => M.inits.includes(i));
    let init = order.includes(api.host.dataset.initiative) ? api.host.dataset.initiative : order[0];
    const from = +(api.host.dataset.from || 2015);
    const years = d3.range(from, M.maxYear + 1);
    // per bank: runs of consecutive member years, and the years it left
    const build = (ini) => {
      const out = [];
      M.banks.forEach((b) => {
        const on = years.map((y) => M.status(b, ini, y) === "member");
        const runs = [];
        on.forEach((v, i) => {
          if (v && (i === 0 || !on[i - 1])) runs.push({ start: years[i], end: years[i] });
          else if (v) runs[runs.length - 1].end = years[i];
        });
        const exits = runs.filter((r) => r.end < years[years.length - 1]).map((r) => r.end + 1);
        out.push({ bank: b, runs, exits, first: runs.length ? runs[0].start : Infinity });
      });
      out.sort((a, b) => a.first - b.first || (a.exits.length ? a.exits[0] : 9999) - (b.exits.length ? b.exits[0] : 9999) || d3.ascending(a.bank, b.bank));
      return { members: out.filter((r) => r.runs.length), never: out.filter((r) => !r.runs.length).map((r) => r.bank),
        all: out };   // members first (by the year they joined), then the banks that never were members
    };
    api.addSeg(null, order.map((i) => [i, i]), init, (v) => { init = v; active = null; api.rerender(); });
    api.setLegend([
      { type: "sw", color: T.fossil, label: "Member at the end of the year" },
      { type: "ring", color: T.gold, label: "Left during the year" },
      { type: "line", color: T.axis, label: "Never a member" },
    ]);
    api.setTable(() => ({
      columns: ["Bank", "Member (end of year)", "Left in"],
      rows: build(init).all.map((r) => [r.bank, r.runs.map((x) => (x.start === x.end ? x.start : `${x.start}–${x.end}`)).join(", ") || "never", r.exits.join(", ") || "–"]),
    }));

    let active = null;
    api.onResize((width) => {
      const B = build(init);
      const list = B.all;
      const fs = width < 520 ? 10 : 10.5;
      const labelW = Math.min(width * 0.36, d3.max(list.concat([{ bank: "" }]), (r) => measure(r.bank, fs, 400, api.font)) + 10);
      const m = { t: 24, r: 8, b: 4, l: labelW };
      const rowH = Math.max(15, Math.round(18 * HS));
      const iw = width - m.l - m.r;
      const h = Math.max(1, list.length) * rowH;
      const svg = api.svg(width, m.t + h + m.b);
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleBand().domain(years).range([0, iw]);
      const bw = x.bandwidth();
      years.forEach((yr) => g.append("line").attr("x1", x(yr)).attr("x2", x(yr)).attr("y1", -4).attr("y2", h)
        .attr("stroke", T.grid).attr("shape-rendering", "crispEdges"));
      g.append("line").attr("x1", iw).attr("x2", iw).attr("y1", -4).attr("y2", h).attr("stroke", T.grid).attr("shape-rendering", "crispEdges");
      yearLabels(g, years, (yr) => x(yr) + bw / 2, -9, iw);
      // thin line between members and banks that never were members
      if (B.members.length && B.never.length) g.append("line").attr("x1", -m.l).attr("x2", iw)
        .attr("y1", B.members.length * rowH).attr("y2", B.members.length * rowH).attr("stroke", T.axis).attr("stroke-dasharray", "3 3");
      const rowsG = g.selectAll("g.row").data(list).join("g").attr("class", "row")
        .attr("transform", (r, i) => `translate(0,${i * rowH})`);
      const bg = rowsG.append("rect").attr("x", -m.l).attr("y", 0).attr("width", m.l + iw).attr("height", rowH)
        .attr("fill", T.grid).attr("opacity", 0);
      rowsG.append("text").attr("x", -8).attr("y", rowH / 2).attr("text-anchor", "end").attr("dominant-baseline", "middle")
        .attr("font-size", fs * FS).attr("fill", (r) => (r.runs.length ? T.ink : T.muted)).text((r) => r.bank);
      const barH = 8;
      rowsG.each(function (r) {
        const rg = d3.select(this);
        if (!r.runs.length) {
          rg.append("line").attr("x1", 2).attr("x2", iw - 2).attr("y1", rowH / 2).attr("y2", rowH / 2)
            .attr("stroke", T.axis).attr("stroke-width", 1);
          return;
        }
        r.runs.forEach((run) => {
          const x0 = x(run.start) + 2, x1 = x(run.end) + bw - 2;
          rg.append("rect").attr("x", x0).attr("y", (rowH - barH) / 2).attr("width", Math.max(2, x1 - x0)).attr("height", barH)
            .attr("rx", barH / 2).attr("fill", T.fossil);
        });
        r.exits.forEach((yr) => {
          rg.append("circle").attr("cx", x(yr) + bw / 2).attr("cy", rowH / 2).attr("r", 3.6)
            .attr("fill", T.surface).attr("stroke", T.gold).attr("stroke-width", 1.8);
        });
      });

      const describe = (r) => ({
        member: r.runs.map((x) => (x.start === x.end ? String(x.start) : `${x.start}–${x.end}`)).join(", "),
        left: r.exits.join(", "),
      });
      const set = (i) => {
        active = i;
        if (i == null || !list[i]) {
          active = null;
          bg.attr("opacity", 0);
          return api.hideTip();
        }
        const r = list[i], d = describe(r);
        bg.attr("opacity", (b) => (b === r ? 0.8 : 0));
        const ax = r.runs.length ? x(r.runs[r.runs.length - 1].end) + bw : iw / 2;
        api.showTip(m.l + ax, m.t + i * rowH + rowH / 2, (t) => {
          t.head(`${r.bank} · ${init}`);
          if (!r.runs.length) return t.note(`not a member of ${init} in ${years[0]}–${years[years.length - 1]}`);
          t.row(T.fossil, d.member, "member at the end of the year");
          if (d.left) t.row(T.gold, d.left, "left during the year");
          else t.note("still a member at the end of " + years[years.length - 1]);
        });
        api.announce(`${r.bank}, ${init}: ${r.runs.length ? "member " + d.member + (d.left ? ", left in " + d.left : "") : "never a member"}`);
      };
      const ov = g.append("rect").attr("class", "cb-overlay").attr("tabindex", 0).attr("aria-label", "Explore banks with the arrow keys")
        .attr("x", -m.l).attr("width", m.l + iw).attr("height", h).attr("fill", "transparent")
        .on("pointermove", (e) => {
          const [, my] = d3.pointer(e);
          set(clamp(Math.floor(my / rowH), 0, list.length - 1));
        })
        .on("pointerleave blur", () => set(null));
      keyNav(ov, () => active, set, () => list.length - 1);
      if (active != null) set(active);
    });
  };

  // ---------- Boot ----------
  CB.init = function (root) {
    (root || document).querySelectorAll("[data-cb-chart]").forEach((host) => {
      if (host.dataset.cbDone) return;
      host.dataset.cbDone = "1";
      const type = host.dataset.cbChart;
      const fn = charts[type];
      const api = frame(host, type);
      if (!fn) return api.error(new Error(`Unknown chart type "${type}".`));
      fn(api).catch(api.error);
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => CB.init());
  else CB.init();
})();
