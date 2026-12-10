/* Data & Insights: highlights the current section in the list on the left
   (the last heading above 35% of the window height; the last section at the bottom of the page). */
(function () {
  var links = document.querySelectorAll(".dv-nav a");
  if (!links.length) return;
  var items = [];
  Array.prototype.forEach.call(links, function (a) {
    var s = document.getElementById(a.getAttribute("href").slice(1));
    if (s) items.push({ a: a, s: s });
  });
  if (!items.length) return;
  var current = null, ticking = false;
  function update() {
    ticking = false;
    var line = window.innerHeight * 0.35, pick = items[0];
    items.forEach(function (it) { if (it.s.getBoundingClientRect().top <= line) pick = it; });
    if (window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2) pick = items[items.length - 1];
    if (pick === current) return;
    if (current) current.a.classList.remove("is-on");
    pick.a.classList.add("is-on");
    current = pick;
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();
})();
