/* Data & Insights: fills the key figures (data-kf="...") from the CSV files in static/climateb-data/.
   The numbers typed into the page stay if a file can't be loaded.
     world-share-first/-last   fossil share of all energy deals, first/last year (deals_by_year.csv)
     us-share-first/-last      same for US banks (deals_by_country_year.csv)
     us-fossil-total           US fossil fuel deal participations, all years
     us-vs-cn-jp               US total vs. the larger of China and Japan, as "twice", "three times", ...
     nzba-left-last2           NZBA exits in the last two years (initiative_flows.csv)
     year-first/-last, flows-year-2nd-last/-last   years shown in the texts */
(function () {
  var box = document.querySelector(".dv-keys[data-src]");
  if (!box || !window.d3) return;
  var base = box.getAttribute("data-src").replace(/\/?$/, "/");
  var pct = function (f, t) { return Math.round((100 * f) / t) + "%"; };
  var words = { 2: "twice", 3: "three times", 4: "four times", 5: "five times", 6: "six times", 7: "seven times", 8: "eight times", 9: "nine times", 10: "ten times" };
  function set(key, value) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-kf="' + key + '"]'), function (n) { n.textContent = value; });
  }
  Promise.all([d3.csv(base + "deals_by_year.csv"), d3.csv(base + "deals_by_country_year.csv"), d3.csv(base + "initiative_flows.csv")])
    .then(function (r) {
      var world = r[0].map(function (d) { return { year: +d.year, total: +d.deals_total, fossil: +d.deals_fossil }; }).sort(function (a, b) { return a.year - b.year; });
      var first = world[0], last = world[world.length - 1];
      set("year-first", first.year);
      set("year-last", last.year);
      set("world-share-first", pct(first.fossil, first.total));
      set("world-share-last", pct(last.fossil, last.total));

      var byCountry = r[1];
      var row = function (c, y) { return byCountry.find(function (d) { return d.country === c && +d.year === y; }); };
      var usF = row("US", first.year), usL = row("US", last.year);
      if (usF) set("us-share-first", pct(+usF.deals_fossil, +usF.deals_total));
      if (usL) set("us-share-last", pct(+usL.deals_fossil, +usL.deals_total));
      var total = function (c) { return d3.sum(byCountry, function (d) { return d.country === c ? +d.deals_fossil : 0; }); };
      var us = total("US"), other = Math.max(total("CN"), total("JP"));
      set("us-fossil-total", us.toLocaleString("en-US"));
      if (other > 0) { var k = Math.round(us / other); set("us-vs-cn-jp", words[k] || k + " times"); }

      var nzba = r[2].filter(function (d) { return d.initiative === "NZBA"; }).map(function (d) { return { year: +d.year, left: +d.left }; }).sort(function (a, b) { return a.year - b.year; });
      if (nzba.length >= 2) {
        var a = nzba[nzba.length - 2], b = nzba[nzba.length - 1];
        set("nzba-left-last2", a.left + b.left);
        set("flows-year-2nd-last", a.year);
        set("flows-year-last", b.year);
      }
    })
    .catch(function (err) { if (window.console) console.warn("climateB key figures: kept the typed values", err); });
})();
