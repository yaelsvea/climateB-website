/* climateB world map: fossil fuel deal participations per country, read from deals_by_country_year.csv
   (folder in data-src on #climateb-map). Needs climateb-world.js (country outlines) loaded first. */
(function () {
  var root = document.getElementById("climateb-map");
  var W = window.CLIMATEB_WORLD;
  if (!root || !W) { return; }

  /* two-letter country codes (as in the CSV) -> numeric codes (as in the country outlines), ISO 3166 */
  var ISO = {};
  "AD:020,AE:784,AF:004,AG:028,AI:660,AL:008,AM:051,AO:024,AQ:010,AR:032,AS:016,AT:040,AU:036,AW:533,AX:248,AZ:031,BA:070,BB:052,BD:050,BE:056,BF:854,BG:100,BH:048,BI:108,BJ:204,BL:652,BM:060,BN:096,BO:068,BQ:535,BR:076,BS:044,BT:064,BV:074,BW:072,BY:112,BZ:084,CA:124,CC:166,CD:180,CF:140,CG:178,CH:756,CI:384,CK:184,CL:152,CM:120,CN:156,CO:170,CR:188,CU:192,CV:132,CW:531,CX:162,CY:196,CZ:203,DE:276,DJ:262,DK:208,DM:212,DO:214,DZ:012,EC:218,EE:233,EG:818,EH:732,ER:232,ES:724,ET:231,FI:246,FJ:242,FK:238,FM:583,FO:234,FR:250,GA:266,GB:826,GD:308,GE:268,GF:254,GG:831,GH:288,GI:292,GL:304,GM:270,GN:324,GP:312,GQ:226,GR:300,GS:239,GT:320,GU:316,GW:624,GY:328,HK:344,HM:334,HN:340,HR:191,HT:332,HU:348,ID:360,IE:372,IL:376,IM:833,IN:356,IO:086,IQ:368,IR:364,IS:352,IT:380,JE:832,JM:388,JO:400,JP:392,KE:404,KG:417,KH:116,KI:296,KM:174,KN:659,KP:408,KR:410,KW:414,KY:136,KZ:398,LA:418,LB:422,LC:662,LI:438,LK:144,LR:430,LS:426,LT:440,LU:442,LV:428,LY:434,MA:504,MC:492,MD:498,ME:499,MF:663,MG:450,MH:584,MK:807,ML:466,MM:104,MN:496,MO:446,MP:580,MQ:474,MR:478,MS:500,MT:470,MU:480,MV:462,MW:454,MX:484,MY:458,MZ:508,NA:516,NC:540,NE:562,NF:574,NG:566,NI:558,NL:528,NO:578,NP:524,NR:520,NU:570,NZ:554,OM:512,PA:591,PE:604,PF:258,PG:598,PH:608,PK:586,PL:616,PM:666,PN:612,PR:630,PS:275,PT:620,PW:585,PY:600,QA:634,RE:638,RO:642,RS:688,RU:643,RW:646,SA:682,SB:090,SC:690,SD:729,SE:752,SG:702,SH:654,SI:705,SJ:744,SK:703,SL:694,SM:674,SN:686,SO:706,SR:740,SS:728,ST:678,SV:222,SX:534,SY:760,SZ:748,TC:796,TD:148,TF:260,TG:768,TH:764,TJ:762,TK:772,TL:626,TM:795,TN:788,TO:776,TR:792,TT:780,TV:798,TW:158,TZ:834,UA:804,UG:800,UM:581,US:840,UY:858,UZ:860,VA:336,VC:670,VE:862,VG:092,VI:850,VN:704,VU:548,WF:876,WS:882,YE:887,YT:175,ZA:710,ZM:894,ZW:716".split(",").forEach(function (p) { var kv = p.split(":"); ISO[kv[0]] = kv[1]; });

  function parseCsv(text) {        // simple CSV: header line, comma-separated values, no quoted commas
    var lines = text.replace(/\r/g, "").split("\n").filter(function (l) { return l.trim() !== ""; });
    var head = lines.shift().split(",").map(function (h) { return h.trim(); });
    return lines.map(function (l) {
      var v = l.split(","), o = {};
      head.forEach(function (h, i) { o[h] = (v[i] || "").trim(); });
      return o;
    });
  }
  function build(rows) {           // -> { years, fuels, countries: { numeric id: [[fossil, other], ... per year] } }
    var years = [], countries = {}, unknown = [];
    rows.forEach(function (r) { var y = +r.year; if (years.indexOf(y) === -1) { years.push(y); } });
    years.sort(function (a, b) { return a - b; });
    rows.forEach(function (r) {
      var id = ISO[r.country];
      if (!id) { if (unknown.indexOf(r.country) === -1) { unknown.push(r.country); } return; }
      if (!countries[id]) { countries[id] = years.map(function () { return [0, 0]; }); }
      var f = +r.deals_fossil, t = +r.deals_total;
      countries[id][years.indexOf(+r.year)] = [f, t - f];
    });
    if (unknown.length && window.console) { console.warn("climateB map: unknown country codes, not shown:", unknown.join(", ")); }
    return { years: years, fuels: ["Fossil fuel", "Other energy"], countries: countries };
  }
  var base = (root.getAttribute("data-src") || "../climateb-data/").replace(/\/?$/, "/");
  fetch(base + "deals_by_country_year.csv")
    .then(function (r) { if (!r.ok) { throw new Error("HTTP " + r.status); } return r.text(); })
    .then(function (text) { draw(build(parseCsv(text))); })
    .catch(function (err) {
      if (window.console) { console.error("climateB map: could not read deals_by_country_year.csv", err); }
      root.innerHTML = '<p class="cm-note">The map could not be loaded (missing file deals_by_country_year.csv in static/climateb-data/).</p>';
    });

  function draw(D) {

  var NS = "http://www.w3.org/2000/svg";
  var COLORS = ["#eaf0f4", "#c9dce8", "#9fc0d5", "#6e9fbd", "#40789b", "#1f4f6e"]; // 0 deals, then 5 steps
  // countries too small for this map (shown as buttons under the legend)
  var SMALL = { "702": "Singapore", "344": "Hong Kong", "048": "Bahrain", "480": "Mauritius" };
  var years = D.years, fuels = D.fuels;
  var yearIdx = -1;          // -1 = all years
  var selectedId = null;
  var vb = { x: 0, y: 0, w: W.w, h: W.h };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) { e.setAttribute(k, attrs[k]); }
    return e;
  }
  function fmt(n) { return Number(n).toLocaleString("en-US"); }   // 45,960

  /* ---------- numbers ---------- */
  function byFuel(id) {            // [fossil fuel deals, other energy deals] for the selected period
    var rows = D.countries[id];
    if (!rows) { return null; }
    var out = fuels.map(function () { return 0; });
    for (var y = 0; y < rows.length; y++) {
      if (yearIdx !== -1 && y !== yearIdx) { continue; }
      for (var f = 0; f < fuels.length; f++) { out[f] += rows[y][f]; }
    }
    return out;
  }
  function total(id) {             // the map shows fossil fuel deals
    var f = byFuel(id);
    return f ? f[0] : null;
  }
  function maxTotal() {
    var m = 1;
    for (var id in D.countries) { m = Math.max(m, total(id)); }
    return m;
  }
  var currentMax = 1;
  function bin(v) {
    if (v === 0) { return 0; }
    return Math.min(5, Math.max(1, Math.ceil(5 * Math.sqrt(v / currentMax))));
  }

  /* ---------- page structure ---------- */
  root.innerHTML = "";
  var bar = el("div", "cm-bar");
  var title = el("div", "cm-title", "Bank participations in fossil fuel energy deals, by home country of the bank");
  var yearWrap = el("label", "cm-year", "Period ");
  var select = document.createElement("select");
  var optAll = el("option", "", "All years (" + years[0] + "–" + years[years.length - 1] + ")");
  optAll.value = "-1"; select.appendChild(optAll);
  years.forEach(function (y, i) { var o = el("option", "", String(y)); o.value = String(i); select.appendChild(o); });
  yearWrap.appendChild(select);
  bar.appendChild(title); bar.appendChild(yearWrap);
  if (D.sample) { bar.appendChild(el("span", "cm-badge", "Sample data (made up), for testing only")); }

  var body = el("div", "cm-body");
  var mapCol = el("div", "cm-mapcol");
  var wrap = el("div", "cm-wrap");
  var svg = svgEl("svg", { viewBox: "0 0 " + W.w + " " + W.h, class: "cm-svg", role: "group", "aria-label": "World map of bank participations in fossil fuel energy deals. Select a country for details." });
  var defs = svgEl("defs", {});
  var pat = svgEl("pattern", { id: "cm-hatch", width: 5, height: 5, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
  pat.appendChild(svgEl("rect", { width: 5, height: 5, fill: "#f5f5f5" }));
  pat.appendChild(svgEl("line", { x1: 0, y1: 0, x2: 0, y2: 5, stroke: "#d9d9d9", "stroke-width": 1.4 }));
  defs.appendChild(pat); svg.appendChild(defs);
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W.w, height: W.h, fill: "transparent", class: "cm-bg" }));
  var g = svgEl("g", {});
  var paths = {};
  W.countries.forEach(function (c) {
    var p = svgEl("path", { d: c.d, class: "cm-c" });
    p.setAttribute("data-id", c.id);
    p.setAttribute("data-name", c.name);
    if (D.countries[c.id]) {
      p.setAttribute("tabindex", "0");
      p.setAttribute("role", "button");
    }
    g.appendChild(p);
    if (c.id) { paths[c.id] = p; }
  });
  svg.appendChild(g);
  var overlay = svgEl("path", { d: "", class: "cm-sel" });
  svg.appendChild(overlay);
  wrap.appendChild(svg);
  var tip = el("div", "cm-tip"); tip.style.display = "none"; wrap.appendChild(tip);

  var zoom = el("div", "cm-zoom");
  function zbtn(label, aria) { var b = el("button", "cm-zbtn", label); b.type = "button"; b.setAttribute("aria-label", aria); return b; }
  var zin = zbtn("+", "Zoom in"), zout = zbtn("−", "Zoom out"), zreset = zbtn("↺", "Reset zoom");
  zoom.appendChild(zin); zoom.appendChild(zout); zoom.appendChild(zreset);
  wrap.appendChild(zoom);

  var legend = el("div", "cm-legend");
  mapCol.appendChild(wrap); mapCol.appendChild(legend);

  // country details: one compact strip right under the map, hidden until a country is chosen
  var panel = el("div", "cm-panel cm-card is-empty");
  panel.setAttribute("aria-live", "polite");
  mapCol.insertBefore(panel, legend);
  // clicks, drags and scrolling on the card must not move or zoom the map
  ["pointerdown", "mousedown", "touchstart", "wheel", "click", "dblclick"].forEach(function (ev) {
    panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
  });
  body.appendChild(mapCol);
  root.appendChild(bar); root.appendChild(body);

  /* ---------- drawing ---------- */
  function colorize() {
    currentMax = maxTotal();
    var all = g.childNodes;
    for (var i = 0; i < all.length; i++) {
      var p = all[i], id = p.getAttribute("data-id"), name = p.getAttribute("data-name");
      var t = id ? total(id) : null;
      if (t === null) {
        p.setAttribute("fill", "url(#cm-hatch)");
        p.removeAttribute("aria-label");
      } else {
        p.setAttribute("fill", COLORS[bin(t)]);
        p.setAttribute("aria-label", name + ": " + fmt(t) + " participations in fossil fuel deals");
      }
    }
    drawLegend();
  }
  function drawLegend() {
    legend.innerHTML = "";
    legend.appendChild(el("span", "cm-lg-title", "Participations in fossil fuel deals"));
    function item(color, label, hatch) {
      var it = el("span", "cm-lg-item");
      var sw = el("span", "cm-lg-sw" + (hatch ? " is-hatch" : ""));
      if (color) { sw.style.background = color; }
      it.appendChild(sw); it.appendChild(document.createTextNode(label));
      legend.appendChild(it);
    }
    item(COLORS[0], "0");
    for (var k = 1; k <= 5; k++) {
      var lo = Math.floor(currentMax * Math.pow((k - 1) / 5, 2)) + 1;
      var hi = k === 5 ? currentMax : Math.floor(currentMax * Math.pow(k / 5, 2));
      if (lo > hi) { continue; }
      item(COLORS[k], lo === hi ? fmt(lo) : fmt(lo) + "–" + fmt(hi));
    }
    item(null, "No data", true);
  }
  function periodLabel() { return yearIdx === -1 ? years[0] + "–" + years[years.length - 1] : String(years[yearIdx]); }

  function drawPanel() {
    panel.innerHTML = "";
    panel.classList.toggle("is-empty", selectedId === null);
    if (selectedId === null) { return; }
    var name = paths[selectedId] ? paths[selectedId].getAttribute("data-name") : (SMALL[selectedId] || "");
    var clear = el("button", "cm-clear", "×");
    clear.type = "button";
    clear.setAttribute("aria-label", "Close");
    clear.addEventListener("click", function () { select_(null); });
    panel.appendChild(clear);
    var head = el("div", "cm-phead");
    head.appendChild(el("h3", "cm-name", name));
    head.appendChild(el("div", "cm-period", yearIdx === -1 ? "All years, " + periodLabel() : periodLabel()));
    panel.appendChild(head);
    var f = byFuel(selectedId);
    if (!f) { panel.appendChild(el("p", "cm-hint", "No data for this country.")); return; }
    var tot = f[0] + f[1];

    var stats = el("div", "cm-stats");
    [[fmt(f[0]), "participations in fossil fuel deals"],
     [(tot ? Math.round(100 * f[0] / tot) : 0) + "%", "of " + fmt(tot) + " energy deal participations"]].forEach(function (s) {
      var c = el("div", "cm-stat");
      c.appendChild(el("div", "cm-sval", s[0]));
      c.appendChild(el("div", "cm-slab", s[1]));
      stats.appendChild(c);
    });
    panel.appendChild(stats);

    // small bars per year: fossil fuel (dark) under other energy (light); hover a bar for the numbers
    var rows = D.countries[selectedId];
    var Wd = 236, Hc = 64, gap = 3;
    var top = 1;
    rows.forEach(function (r) { top = Math.max(top, r[0] + r[1]); });
    var band = Wd / rows.length, bw = band - gap;
    var y = function (v) { return Hc - Hc * v / top; };
    var spark = svgEl("svg", { viewBox: "0 0 " + Wd + " " + (Hc + 16), class: "cm-spark", role: "img",
      "aria-label": "Participations of " + name + "'s banks in energy deals per year" });
    rows.forEach(function (r, i) {
      var x = band * i + gap / 2;
      var g = svgEl("g", { opacity: yearIdx === -1 || yearIdx === i ? 1 : 0.35 });
      var yf = y(r[0]), yt = y(r[0] + r[1]);
      if (r[0] > 0) g.appendChild(svgEl("rect", { x: x, y: yf, width: bw, height: Math.max(0.5, Hc - yf), fill: "#1f4f6e" }));
      if (r[1] > 0) g.appendChild(svgEl("rect", { x: x, y: yt, width: bw, height: Math.max(0.5, yf - yt - (r[0] > 0 ? 1 : 0)), fill: "#b9cfdc" }));
      var hit = svgEl("rect", { x: band * i, y: 0, width: band, height: Hc, fill: "transparent" });
      var tt = svgEl("title"), rt = r[0] + r[1];
      tt.textContent = years[i] + ": " + fmt(r[0]) + " fossil fuel, " + fmt(r[1]) + " other energy" + (rt ? " (" + Math.round(100 * r[0] / rt) + "% fossil fuel)" : "");
      hit.appendChild(tt); g.appendChild(hit);
      spark.appendChild(g);
    });
    [[0, "start"], [rows.length - 1, "end"]].forEach(function (e) {
      var t = svgEl("text", { x: e[1] === "start" ? 0 : Wd, y: Hc + 14, "text-anchor": e[1], class: "cm-xtick" });
      t.textContent = String(years[e[0]]); spark.appendChild(t);
    });
    if (yearIdx !== -1 && yearIdx !== 0 && yearIdx !== rows.length - 1) {
      var ts = svgEl("text", { x: band * yearIdx + band / 2, y: Hc + 14, "text-anchor": "middle", class: "cm-xtick is-on" });
      ts.textContent = String(years[yearIdx]); spark.appendChild(ts);
    }
    var sparkBox = el("div", "cm-sparkbox");
    var sub = el("div", "cm-sub");
    sub.appendChild(document.createTextNode("Per year: "));
    [["#1f4f6e", "fossil fuel"], ["#b9cfdc", "other energy"]].forEach(function (k, n) {
      var sw = el("span", "cm-lg-sw"); sw.style.background = k[0]; sub.appendChild(sw);
      sub.appendChild(document.createTextNode(" " + k[1] + (n === 0 ? "  " : "")));
    });
    sparkBox.appendChild(sub);
    sparkBox.appendChild(spark);
    panel.appendChild(sparkBox);
    if (D.sample) { panel.appendChild(el("p", "cm-note", "Sample data (made up).")); }
  }
  function select_(id) {
    selectedId = id;
    overlay.setAttribute("d", id && paths[id] ? paths[id].getAttribute("d") : "");
    drawPanel();
  }
  // buttons for countries that are too small to click on the map
  var smallIds = Object.keys(SMALL).filter(function (id) { return D.countries[id]; });
  if (smallIds.length) {
    var smallBox = el("div", "cm-small");
    smallBox.appendChild(el("span", "cm-small-label", "Too small to show on the map:"));
    smallIds.forEach(function (id) {
      var b = el("button", "cm-small-btn", SMALL[id]); b.type = "button";
      b.addEventListener("click", function () { select_(id === selectedId ? null : id); });
      smallBox.appendChild(b);
    });
    mapCol.appendChild(smallBox);
  }
  mapCol.appendChild(el("p", "cm-note", "Counted per bank: a deal counts once for every participating bank, under the bank's home country. A deal with three US banks counts three times for the US."));

  /* ---------- zoom and pan ---------- */
  function applyVB() {
    vb.x = Math.min(Math.max(0, vb.x), W.w - vb.w);
    vb.y = Math.min(Math.max(0, vb.y), W.h - vb.h);
    svg.setAttribute("viewBox", vb.x + " " + vb.y + " " + vb.w + " " + vb.h);
    wrap.classList.toggle("is-zoomed", vb.w < W.w - 1);
  }
  function zoomBy(f) {
    var cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
    var nw = Math.min(W.w, Math.max(W.w / 8, vb.w / f));
    vb.w = nw; vb.h = nw * W.h / W.w; vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2;
    applyVB();
  }
  zin.addEventListener("click", function () { zoomBy(1.6); });
  zout.addEventListener("click", function () { zoomBy(1 / 1.6); });
  zreset.addEventListener("click", function () { vb = { x: 0, y: 0, w: W.w, h: W.h }; applyVB(); });

  var drag = null, dragged = false;
  // drag to move the zoomed map: mouse, finger or pen (when zoomed out, a swipe scrolls the page)
  svg.addEventListener("pointerdown", function (e) {
    if (drag) { return; }                       // ignore a second finger
    dragged = false;
    if ((e.pointerType === "mouse" && e.button !== 0) || vb.w >= W.w - 1) { return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y };
  });
  window.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) { return; }
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!dragged && Math.abs(dx) + Math.abs(dy) < 5) { return; }
    dragged = true; tip.style.display = "none";
    var scale = vb.w / svg.getBoundingClientRect().width;
    vb.x = drag.vx - dx * scale; vb.y = drag.vy - dy * scale; applyVB();
  });
  window.addEventListener("pointerup", function () { drag = null; });
  window.addEventListener("pointercancel", function () { drag = null; });

  /* ---------- events ---------- */
  svg.addEventListener("click", function (e) {
    if (dragged) { dragged = false; return; }
    var t = e.target;
    if (t.classList && t.classList.contains("cm-c")) {
      var id = t.getAttribute("data-id");
      select_(id && id === selectedId ? null : id || null);
    } else { select_(null); }
  });
  svg.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("cm-c")) {
      e.preventDefault(); select_(e.target.getAttribute("data-id"));
    }
  });
  svg.addEventListener("pointermove", function (e) {
    if (drag || e.pointerType !== "mouse") { return; }
    var t = e.target;
    if (!t.classList || !t.classList.contains("cm-c")) { tip.style.display = "none"; return; }
    var id = t.getAttribute("data-id"), v = id ? total(id) : null;
    tip.textContent = t.getAttribute("data-name") + ": " + (v === null ? "no data" : fmt(v) + " participations in fossil fuel deals");
    var r = wrap.getBoundingClientRect();
    tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 14) + "px";
    tip.style.display = "block";
  });
  svg.addEventListener("pointerleave", function () { tip.style.display = "none"; });
  select.addEventListener("change", function () {
    yearIdx = parseInt(select.value, 10); colorize(); drawPanel();
  });

  colorize();
  drawPanel();
  root.classList.add("is-ready");
  }
})();
