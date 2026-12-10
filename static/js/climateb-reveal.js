/* Scroll animations, loaded on every page.
   Data & Insights: figures fade in and the charts draw themselves once, when scrolled into view.
   Team cards, Research cards and the home photo fade in briefly if they start below the fold.
   Nothing moves with "reduce motion" switched on. Timing: SPEED below (ms). */
(function () {
  "use strict";
  var SPEED = { line: 1400, bar: 700, barStagger: 35, waitForChart: 5000, cardStagger: 90 };

  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // set in the page head, so hidden items never flash up before the page is ready
  var root = document.documentElement;
  root.classList.add("cb-motion");

  document.addEventListener("DOMContentLoaded", function () {
    try {
      setupFigures();
      setupItems();
    } catch (err) {
      root.classList.remove("cb-motion");   // something went wrong: show everything normally
      if (window.console) console.error(err);
    }
  });

  function setupFigures() {
    var figs = document.querySelectorAll(".di-fig");
    if (!figs.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        reveal(e.target);
      });
    }, { threshold: 0.25 });
    Array.prototype.forEach.call(figs, function (f) { io.observe(f); });
  }

  // Team cards, work package cards, home figure: short fade and slide up
  function setupItems() {
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var items = [];
    Array.prototype.forEach.call(document.querySelectorAll(".team-card"), function (n) { items.push(n); });
    Array.prototype.forEach.call(document.querySelectorAll(".wp-card, .cb-fig"), function (n) {
      if (n.closest(".di-fig")) return;
      var r = n.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) return;            // visible on opening: no animation
      n.classList.add("cb-rv");
      items.push(n);
    });
    if (!items.length) return;
    var io = new IntersectionObserver(function (entries) {
      var shown = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
      shown.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });   // page order
      shown.forEach(function (n, k) {
        io.unobserve(n);
        setTimeout(function () { n.classList.add("cb-in"); }, k * SPEED.cardStagger);
      });
    }, { threshold: 0.15 });
    items.forEach(function (n) { io.observe(n); });
  }

  function reveal(fig) {
    var view = fig.querySelector(".di-view") || fig;
    var svg = view.querySelector("svg.cb-svg");
    if (svg) prepare(svg);
    fig.classList.add("cb-in");
    if (svg) return start(svg);
    // the chart is still loading its data: animate it as soon as it appears
    var mo = new MutationObserver(function () {
      var s = view.querySelector("svg.cb-svg");
      if (!s) return;
      mo.disconnect();
      prepare(s);
      start(s);
    });
    mo.observe(view, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, SPEED.waitForChart);
  }

  function inHover(n) { return n.closest(".cb-hover"); }
  function chartType(svg) { var h = svg.closest("[data-cb-chart]"); return h ? h.getAttribute("data-cb-chart") : ""; }
  function all(svg, sel) { return Array.prototype.filter.call(svg.querySelectorAll(sel), function (n) { return !inHover(n); }); }

  // put every mark in its start position (before the browser shows the chart)
  function prepare(svg) {
    var jobs = [];
    var type = chartType(svg);

    // lines: solid paths without fill
    all(svg, "path").forEach(function (p) {
      if (p.closest("g.bar")) return;
      var fill = p.getAttribute("fill"), dash = p.getAttribute("stroke-dasharray");
      if (fill === "none" && p.getAttribute("stroke") && !dash) {
        var len = 0;
        try { len = p.getTotalLength(); } catch (e) {}
        if (len < 40) return;                         // short helper lines (label leaders) stay as they are
        p.style.strokeDasharray = len + " " + len;
        p.style.strokeDashoffset = len;
        jobs.push({ n: p, to: { strokeDashoffset: "0" }, ms: SPEED.line, ease: "cubic-bezier(.4,0,.2,1)", reset: ["strokeDasharray", "strokeDashoffset"] });
      } else if (fill && fill !== "none" && p.getAttribute("fill-opacity")) {
        // shaded areas under a line: fade in behind the line
        p.style.opacity = 0;
        jobs.push({ n: p, to: { opacity: "1" }, ms: SPEED.line, delay: SPEED.line * 0.4, reset: ["opacity"] });
      }
    });

    // bars
    all(svg, "g.bar").forEach(function (g, i) {
      var delay = i * SPEED.barStagger;
      if (type === "initiative-flows") {
        // joins grow up from the zero line, exits grow down from it
        var kids = Array.prototype.slice.call(g.children).filter(function (k) { return k.tagName === "path" || k.tagName === "rect"; });
        kids.sort(function (a, b) { return a.getBBox().y - b.getBBox().y; });
        kids.forEach(function (k, j) { grow(k, "scaleY(0)", j === 0 ? "bottom" : "top", delay + j * 250); });
      } else {
        grow(g, "scaleY(0)", "bottom", delay);   // stacked bars grow together
      }
    });

    // membership timeline: bars grow from left to right, exit rings fade in afterwards
    all(svg, "g.row rect[rx]").forEach(function (r, i) { grow(r, "scaleX(0)", "left", 200 + i * 12); });
    all(svg, "g.row circle").forEach(function (c) {
      c.style.opacity = 0;
      jobs.push({ n: c, to: { opacity: "1" }, ms: 300, delay: 900, reset: ["opacity"] });
    });

    // end points of lines appear when the line has arrived
    if (type !== "initiative-timeline") all(svg, "circle").forEach(function (c) {
      if (c.closest("g.row")) return;
      c.style.opacity = 0;
      jobs.push({ n: c, to: { opacity: "1" }, ms: 300, delay: SPEED.line * 0.9, reset: ["opacity"] });
    });

    function grow(n, from, origin, delay) {
      n.style.transformBox = "fill-box";
      n.style.transformOrigin = origin;
      n.style.transform = from;
      jobs.push({ n: n, to: { transform: "none" }, ms: SPEED.bar, delay: delay, ease: "cubic-bezier(.3,0,.2,1)", reset: ["transform", "transformBox", "transformOrigin"] });
    }
    svg._cbJobs = jobs;
  }

  function start(svg) {
    var jobs = svg._cbJobs || [];
    svg._cbJobs = null;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        jobs.forEach(function (j) {
          var props = Object.keys(j.to).map(function (k) { return k.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); }); });
          j.n.style.transition = props.map(function (p) { return p + " " + j.ms + "ms " + (j.ease || "ease") + " " + (j.delay || 0) + "ms"; }).join(", ");
          Object.keys(j.to).forEach(function (k) { j.n.style[k] = j.to[k]; });
          // afterwards remove all traces, so hover effects and redraws work as before
          setTimeout(function () {
            j.n.style.transition = "";
            j.reset.forEach(function (k) { j.n.style[k] = ""; });
          }, j.ms + (j.delay || 0) + 100);
        });
      });
    });
  }
})();
