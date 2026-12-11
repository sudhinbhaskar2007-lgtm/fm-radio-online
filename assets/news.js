(function () {
  "use strict";

  var C = window.RADIO_CONFIG || {};
  var P = window.MIZHI_NEWS_PAGE || {};
  var CATS = P.categories || [];
  var $ = function (id) { return document.getElementById(id); };
  var TZ = C.timezone || "Europe/London";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null && text !== "") e.textContent = text;
    return e;
  }
  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); }
  var catById = {};
  CATS.forEach(function (c) { catById[c.id] = c; });

  // News stories and photo albums live in data/news.json and data/gallery.json
  // (edited by the team on the admin page). Newest first, each with an id.
  function prep(list, prefix) {
    var seen = {};
    return (Array.isArray(list) ? list : []).filter(function (n) { return n && n.title; }).map(function (n, i) {
      n = Object.assign({}, n);
      n.date = String(n.date || "").slice(0, 10);
      var id = slug(n.id) || slug(n.date + "-" + n.title) || prefix + i;
      while (seen[id]) id += "-" + i;
      seen[id] = true;
      n.id = id;
      return n;
    }).sort(function (a, b) { return ((b.date || "") + (b.time || "")).localeCompare((a.date || "") + (a.time || "")); });
  }
  var NEWS = [], ALBUMS = [], dataReady = false;

  // (Branding, background video, menu and footer are handled by app.js;
  //  the news view lives inside index.html so the radio keeps playing.)
  if (P.title) $("newsTitle").textContent = P.title;
  if (P.titleMl) $("newsTitleMl").textContent = P.titleMl;
  $("newsTagline").textContent = P.tagline || "";
  $("newsTaglineMl").textContent = P.taglineMl || "";

  // Contact links (send news / advertise)
  var mail = C.email ? "mailto:" + C.email : "";
  var wa = C.whatsapp ? "https://wa.me/" + String(C.whatsapp).replace(/\D/g, "") : "";
  function contactHref(subject) {
    if (wa) return wa + "?text=" + encodeURIComponent(subject);
    if (mail) return mail + "?subject=" + encodeURIComponent(subject);
    return "index.html#contact";
  }
  var send = $("npSend");
  if (wa) { var w = el("a", "btn primary", "WhatsApp"); w.href = contactHref("News for Mizhi: "); w.target = "_blank"; w.rel = "noopener"; send.appendChild(w); }
  if (mail) { var m = el("a", "btn", "Email"); m.href = mail + "?subject=" + encodeURIComponent("News for Mizhi UK Malayalam News"); send.appendChild(m); }
  var phones = [].concat(C.phone || []).map(function (p) { return String(p).trim(); }).filter(Boolean);
  phones.forEach(function (ph) { var t = el("a", "btn", "📞 " + ph); t.href = "tel:" + ph.replace(/[^\d+]/g, "").replace(/^0/, "+44"); send.appendChild(t); });
  if (!wa && !mail && !phones.length) { var cl = el("a", "btn primary", "Contact us"); cl.href = "index.html#contact"; send.appendChild(cl); }
  $("adBtn").href = contactHref("Advertising on Mizhi FM / Mizhi News");
  $("mastAd").href = contactHref("Advertising on Mizhi FM / Mizhi News");

  // ---------------------------------------------------------------
  // Info bar: date, UK time, London weather, £ to ₹
  // ---------------------------------------------------------------
  function tick() {
    var now = new Date();
    $("npDate").textContent = now.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    $("npTime").textContent = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  }
  tick(); setInterval(tick, 20000);

  // "Last updated" time, written by each news run into data/updated.json
  function loadUpdated() {
    fetch("data/updated.json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (u) {
      var d = new Date(u.updated); if (isNaN(d)) return;
      var el = $("npUpdated"); if (!el) return;
      var day = d.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" });
      var t = d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
      el.innerHTML = '<b>Last updated</b> ' + day + ', ' + t + ' UK <span class="ml">· അവസാനം പുതുക്കിയത്</span>';
      el.hidden = false;
    }).catch(function () {});
  }
  loadUpdated(); setInterval(loadUpdated, 600000);

  function getJSON(url, opts) { return fetch(url, opts).then(function (r) { if (!r.ok) throw r; return r.json(); }); }

  // Weather and exchange rate come from outside services, so only after consent.
  var extrasLoaded = false;
  function loadExtras() {
    if (extrasLoaded) return;
    extrasLoaded = true;
    var WX = { 0: "☀️", 1: "🌤️", 2: "⛅", 3: "☁️", 45: "🌫️", 48: "🌫️", 51: "🌦️", 53: "🌦️", 55: "🌧️", 61: "🌧️", 63: "🌧️", 65: "🌧️", 71: "🌨️", 73: "🌨️", 75: "❄️", 80: "🌦️", 81: "🌧️", 82: "⛈️", 95: "⛈️" };
    getJSON("https://api.open-meteo.com/v1/forecast?latitude=51.51&longitude=-0.13&current=temperature_2m,weather_code&timezone=Europe%2FLondon")
      .then(function (d) {
        var c = d.current; if (!c) return;
        $("npWeather").textContent = (WX[c.weather_code] || "🌡️") + " London " + Math.round(c.temperature_2m) + "°C";
        $("npWeather").hidden = false;
      }).catch(function () {});
  }

  // Exchange rates: from our own server (functions/api/fx.js), so they show
  // for every reader without the consent pop-up. Refreshed every 30 minutes.
  function inr(n) { return "₹" + Number(n).toFixed(2); }
  function loadFx() {
    getJSON("/api/fx", { cache: "no-cache" }).then(function (d) {
      if (!d || !d.gbp_inr) return;
      $("npFx").textContent = "£1 = " + inr(d.gbp_inr) + " · €1 = " + inr(d.eur_inr) + " · $1 = " + inr(d.usd_inr);
      $("npFx").hidden = false;
      var box = $("npFxBox"); if (!box) return;
      $("fxGbpInr").textContent = inr(d.gbp_inr);
      $("fxEurInr").textContent = inr(d.eur_inr);
      $("fxUsdInr").textContent = inr(d.usd_inr);
      if (d.aed_inr) $("fxAedInr").textContent = inr(d.aed_inr); else $("fxAedRow").hidden = true;
      $("fxCross").textContent = "£1 = €" + Number(d.gbp_eur).toFixed(3) + " · £1 = $" + Number(d.gbp_usd).toFixed(3);
      if (d.updated) {
        var t = new Date(d.updated);
        if (!isNaN(t)) $("fxNote").innerHTML = "Rate as of " + t.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" }) + ", " + t.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) + " UK · <span class=\"ml\">ഇന്നത്തെ നിരക്ക്</span>";
      }
      box.hidden = false;
    }).catch(function () {});
  }
  loadFx(); setInterval(loadFx, 1800000);

  // ---------------------------------------------------------------
  // Consent pop-up
  // ---------------------------------------------------------------
  var CKEY = "mizhi-consent-v1";
  function getConsent() { try { return localStorage.getItem(CKEY); } catch (e) { return null; } }
  function setConsent(v) { try { localStorage.setItem(CKEY, v); } catch (e) {} }
  var consentBox = $("npConsent");
  function showConsent() {
    consentBox.hidden = false;
    document.body.classList.add("consent-open");
    $("csAccept").focus();
  }
  function decide(v) {
    setConsent(v);
    consentBox.hidden = true;
    document.body.classList.remove("consent-open");
    if (v === "all") loadExtras();
  }
  $("csAccept").addEventListener("click", function () { decide("all"); });
  $("csEssential").addEventListener("click", function () { decide("essential"); });
  $("csOpen").addEventListener("click", showConsent);
  var saved = getConsent();
  if (saved === "all") loadExtras();

  // ---------------------------------------------------------------
  // Category menu
  // ---------------------------------------------------------------
  var cats = $("npCats"), sideCats = $("npSideCats");
  function catLink(c, cls) {
    var a = el("a", cls);
    a.href = c ? "#cat=" + c.id : "#news";
    a.dataset.cat = c ? c.id : "";
    if (c) a.style.setProperty("--c", c.color || "var(--accent)");
    a.appendChild(el("span", "ml", c ? c.ml : "ഹോം"));
    a.appendChild(el("small", "", c ? c.en : "Home"));
    return a;
  }
  cats.appendChild(catLink(null, "np-cat"));
  CATS.forEach(function (c) { if (!c.parent) cats.appendChild(catLink(c, "np-cat")); });
  // Sub-sections (e.g. ELMA under Malayali Associations) show as a sub-tab row.
  function kids(id) { return CATS.filter(function (c) { return c.parent === id; }); }
  function inCat(n, cat) { return n.category === cat || kids(cat).some(function (k) { return k.id === n.category; }); }
  var galLink = el("a", "np-cat np-cat-gallery");
  galLink.href = "#gallery"; galLink.dataset.cat = "@gallery";
  galLink.appendChild(el("span", "ml", "ചിത്രങ്ങൾ"));
  galLink.appendChild(el("small", "", "Photo gallery"));
  cats.appendChild(galLink);

  function sideCounts() {
    sideCats.textContent = "";
    CATS.forEach(function (c) {
      if (c.parent) return;
      var count = NEWS.filter(function (n) { return inCat(n, c.id); }).length;
      var s = catLink(c, "np-side-cat");
      s.appendChild(el("b", "", String(count)));
      sideCats.appendChild(s);
    });
  }

  // ---------------------------------------------------------------
  // Breaking ticker
  // ---------------------------------------------------------------
  // Our own breaking stories first, then the latest Kerala, India and UK
  // headlines from other news sites, shown in Malayalam as plain text.
  function buildTicker() {
    // Only our own Mizhi stories (Sudhin chose no outside headlines, 17 Nov).
    var breaking = NEWS.filter(function (n) { return n.breaking; });
    var latest = NEWS.filter(function (n) { return !n.breaking && (n.category === "uk" || n.category === "kerala" || n.category === "sports"); }).slice(0, 14);
    var items = breaking.concat(latest);
    var track = $("npTicker");
    track.textContent = "";
    $("npBreaking").hidden = !items.length;
    if (!items.length) return;
    for (var r = 0; r < 2; r++) {
      items.forEach(function (n) {
        var a = el("a", n.breaking ? "np-tk-own" : "np-tk-item", n.titleMl || n.title);
        if (n.titleMl) a.classList.add("ml");
        a.href = "#story=" + n.id;
        track.appendChild(a);
      });
    }
    setTickerSpeed();
  }

  // Desktop: slow steady scroll. Phones (Sudhin, 19 Nov: too fast to read):
  // no scrolling, one headline at a time that changes every 6 seconds.
  var tkTimer = null;
  function setTickerSpeed() {
    var track = $("npTicker");
    if (!track || !track.children.length) return;
    var phone = window.innerWidth < 700;
    var box = track.parentNode;
    box.classList.toggle("np-ticker-rotate", phone);
    clearInterval(tkTimer);
    var kids = Array.prototype.slice.call(track.children);
    var half = Math.ceil(kids.length / 2);
    if (phone) {
      var i = 0;
      var show = function () { kids.forEach(function (k, n) { k.classList.toggle("on", n === i); }); };
      show();
      tkTimer = setInterval(function () {
        if (box.matches(":active")) return;
        i = (i + 1) % half; show();
      }, 6000);
      return;
    }
    kids.forEach(function (k) { k.classList.remove("on"); });
    if (!track.scrollWidth) return;
    track.style.animationDuration = Math.max(60, track.scrollWidth / 40) + "s";
  }
  window.addEventListener("resize", function () { clearTimeout(setTickerSpeed.t); setTickerSpeed.t = setTimeout(setTickerSpeed, 300); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(setTickerSpeed);

  // Side box: latest Mizhi headlines (our own stories only).
  function showOwnHeadlines() {
    var ol = $("npHlList");
    ol.textContent = "";
    NEWS.slice(0, 10).forEach(function (n) {
      var li = el("li");
      var a = el("a", n.titleMl ? "ml" : "", n.titleMl || n.title); a.href = "#story=" + n.id;
      li.appendChild(a);
      var c = catById[n.category] || {};
      var m = el("span", "np-hl-meta");
      var b = el("b", "src-own ml", c.ml || c.en || "");
      b.style.background = c.color || "#555";
      m.appendChild(b);
      if (n.date) m.appendChild(document.createTextNode(" · " + fmtDate(n.date) + fmtTime(n.time)));
      li.appendChild(m);
      ol.appendChild(li);
    });
    $("npHeadlines").hidden = !ol.children.length;
  }

  // ---------------------------------------------------------------
  // Cards
  // ---------------------------------------------------------------
  function fmtDate(s) {
    var d = new Date((s || "") + "T12:00:00");
    if (isNaN(d)) return s || "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  // Optional story time ("HH:MM", UK time) shown after the date
  function fmtTime(s) {
    s = String(s || "").trim();
    if (!/^\d{1,2}:\d{2}$/.test(s)) return "";
    var p = s.split(":"), h = +p[0], ap = h >= 12 ? "pm" : "am";
    return ", " + ((h % 12) || 12) + ":" + p[1] + " " + ap + " UK";
  }
  function safeImg(src) {
    src = String(src || "").trim();
    if (/^\/assets\//.test(src)) src = src.slice(1); // admin uploads may start with "/"
    return src && (/^https:\/\//.test(src) || /^[\w\-./%]+$/.test(src)) && !/\.\./.test(src) ? src : "";
  }
  function thumb(n, cls) {
    var c = catById[n.category] || {};
    var t = el("div", "np-thumb " + (cls || ""));
    t.style.setProperty("--c", c.color || "var(--accent)");
    var src = safeImg(n.image);
    if (src) {
      var i = new Image(); i.src = src; i.alt = ""; i.loading = "lazy";
      // Portrait posters (e.g. event flyers) are shown whole on the article page, never cropped (Sudhin, 4 Dec).
      if (/np-thumb-big/.test(cls || "")) i.onload = function () { if (i.naturalHeight > i.naturalWidth * 0.8) t.classList.add("np-fit"); };
      t.appendChild(i);
    } else {
      t.classList.add("np-thumb-empty");
      t.appendChild(el("span", "ml", c.ml || "മിഴി"));
    }
    return t;
  }
  function meta(n) {
    var c = catById[n.category];
    var m = el("div", "np-meta");
    if (c) {
      var b = el("span", "np-badge", c.en + " · ");
      b.style.setProperty("--c", c.color);
      b.appendChild(el("span", "ml", c.ml));
      m.appendChild(b);
    }
    var t = el("time", "", fmtDate(n.date) + fmtTime(n.time)); t.dateTime = n.date || "";
    m.appendChild(t);
    return m;
  }
  function byline(n) { return n.datelineMl + ": മിഴി സ്വന്തം ലേഖകൻ"; }
  function card(n, kind) {
    var a = el("a", "np-card np-card-" + kind);
    a.href = "#story=" + n.id;
    a.appendChild(thumb(n));
    var b = el("div", "np-card-body");
    b.appendChild(meta(n));
    if (n.titleMl) b.appendChild(el("h3", "np-h-ml ml", n.titleMl));
    // Malayalam only for now (Sudhin, 24 Nov): English line shown only when there is no Malayalam headline.
    if (!n.titleMl) b.appendChild(el("h3", "np-h-ml", n.title));
    if (n.author) b.appendChild(el("p", "np-byline np-byline-card", "Updated by " + n.author + (n.authorMl ? " · " + n.authorMl : "")));
    else if (n.datelineMl) b.appendChild(el("p", "np-byline np-byline-card ml", byline(n)));
    if (kind !== "small" && (n.summaryMl || n.summary)) {
      var sm = el("p", "np-sum" + (n.summaryMl ? " ml" : ""), n.summaryMl || n.summary);
      b.appendChild(sm);
    }
    a.appendChild(b);
    return a;
  }

  function render(cat) {
    showGalleryView(false);
    var list = cat ? NEWS.filter(function (n) { return inCat(n, cat); }) : NEWS;
    var cObj = catById[cat], parentId = cObj && cObj.parent ? cObj.parent : (cat && kids(cat).length ? cat : null);
    var sub = $("npSubCats");
    if (!sub) { sub = el("nav", "np-subcats"); sub.id = "npSubCats"; $("npHeading").insertAdjacentElement("beforebegin", sub); }
    sub.textContent = ""; sub.hidden = !parentId;
    if (parentId) {
      var pc = catById[parentId];
      var all = catLink(pc, "np-subcat"); all.querySelector(".ml").textContent = "എല്ലാം"; all.querySelector("small").textContent = "All " + pc.en;
      sub.appendChild(all);
      kids(parentId).forEach(function (k) { sub.appendChild(catLink(k, "np-subcat")); });
    }
    var lead = $("npLead"), grid = $("npGrid");
    lead.textContent = ""; grid.textContent = "";
    var c = catById[cat];
    var h = $("npHeading"); h.textContent = "";
    h.appendChild(document.createTextNode(c ? c.en + " " : "Top stories "));
    h.appendChild(el("span", "ml", c ? c.ml : "പ്രധാന വാർത്തകൾ"));

    document.querySelectorAll(".np-cat, .np-side-cat").forEach(function (a) {
      a.classList.toggle("active", (a.dataset.cat || "") === ((cObj && cObj.parent) || cat || ""));
    });
    document.querySelectorAll(".np-subcat").forEach(function (a) {
      a.classList.toggle("active", (a.dataset.cat || "") === (cat || ""));
    });

    if (!list.length) {
      lead.appendChild(el("p", "np-empty", dataReady ? "No news in this section yet. Check back soon." : "Loading news…"));
      return;
    }
    var homeSecs = $("npHomeSecs"); homeSecs.textContent = "";
    $("npLatestHead").style.display = cat ? "" : "none"; grid.style.display = cat ? "" : "none";
    if (!cat) { renderHome(list, lead, homeSecs); return; }
    // Associations (and ELMA): one story under another in a single column.
    var single = cat === "association" || (cObj && cObj.parent === "association") || kids(cat).length > 0;
    lead.classList.toggle("np-single", single); grid.classList.toggle("np-single", single);
    if (single) {
      list.forEach(function (n) { lead.appendChild(card(n, "lead")); });
      $("npLatestHead").style.display = "none"; grid.style.display = "none";
      return;
    }
    var top = list.filter(function (n) { return n.featured; })[0] || list[0];
    var rest = list.filter(function (n) { return n !== top; });
    lead.appendChild(card(top, "lead"));
    var side = el("div", "np-lead-side");
    rest.slice(0, 2).forEach(function (n) { side.appendChild(card(n, "small")); });
    if (side.children.length) lead.appendChild(side);
    rest.slice(2).forEach(function (n) { grid.appendChild(card(n, "grid")); });
    if (!rest.slice(2).length) grid.appendChild(el("p", "np-empty", rest.length ? "More news coming soon." : "More news coming soon. Send us yours!"));
  }

  // Front page: top stories, then one block per section (UK, Kerala, ...)
  // so updates don't all pile up in one mixed list.
  function renderHome(list, lead, box) {
    var main = list.filter(function (n) { return n.category === "uk" || n.category === "kerala"; });
    var top = list.filter(function (n) { return n.featured; })[0] || main[0] || list[0];
    var used = {}; used[top.id] = 1;
    var side = el("div", "np-lead-side");
    // Next newest UK and Kerala story beside the lead.
    ["uk", "kerala"].forEach(function (cid) {
      var n = list.filter(function (x) { return x.category === cid && !used[x.id]; })[0];
      if (n) { used[n.id] = 1; side.appendChild(card(n, "small")); }
    });
    lead.appendChild(card(top, "lead"));
    if (side.children.length) lead.appendChild(side);
    var ORDER = ["uk", "kerala", "association", "immigration", "jobs", "community", "sports", "cinema", "ads", "mizhi"];
    CATS.slice().sort(function (a, b) {
      var i = ORDER.indexOf(a.id), j = ORDER.indexOf(b.id);
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    }).forEach(function (c) {
      if (c.parent) return;
      var items = list.filter(function (n) { return inCat(n, c.id) && !used[n.id]; });
      if (!items.length) return;
      var sec = el("section", "np-home-sec");
      sec.style.setProperty("--c", c.color || "var(--accent)");
      var head = el("div", "np-home-sec-head");
      var t = el("h2", "np-home-sec-title");
      t.appendChild(el("span", "ml", c.ml)); t.appendChild(el("small", "", c.en));
      head.appendChild(t);
      var more = el("a", "np-home-more", "കൂടുതൽ · More →"); more.href = "#cat=" + c.id;
      head.appendChild(more);
      sec.appendChild(head);
      var body = el("div", "np-lead np-home-sec-body");
      body.appendChild(card(items[0], "grid"));
      var s2 = el("div", "np-lead-side");
      items.slice(1, 4).forEach(function (n) { s2.appendChild(card(n, "small")); });
      if (s2.children.length) body.appendChild(s2);
      sec.appendChild(body);
      box.appendChild(sec);
    });
  }

  // ---------------------------------------------------------------
  // Photo gallery: #gallery (all albums) and #album=id (one album)
  // ---------------------------------------------------------------
  function photosOf(a) {
    var p = Array.isArray(a.photos) ? a.photos : (a.photos ? [a.photos] : []);
    return p.map(function (x) { return safeImg(typeof x === "string" ? x : x && (x.image || x.src)); }).filter(Boolean);
  }
  function showGalleryView(on) {
    $("npNewsMain").hidden = on;
    $("npGalleryView").hidden = !on;
  }
  function galHeading(en, ml) {
    var h = $("glHeading"); h.textContent = "";
    h.appendChild(document.createTextNode(en + " "));
    h.appendChild(el("span", "ml", ml));
  }
  function setActiveCat(id) {
    document.querySelectorAll(".np-cat, .np-side-cat").forEach(function (a) {
      a.classList.toggle("active", (a.dataset.cat || "") === id);
    });
  }
  function photoTile(src, label, href, onClick) {
    var a = el(href ? "a" : "button", "np-gl-tile");
    if (href) a.href = href; else a.type = "button";
    var i = new Image(); i.src = src; i.alt = label || ""; i.loading = "lazy";
    a.appendChild(i);
    if (onClick) a.addEventListener("click", onClick);
    return a;
  }
  function renderGallery() {
    showGalleryView(true);
    setActiveCat("@gallery");
    galHeading("Photo gallery", "ചിത്രങ്ങൾ");
    $("glBack").hidden = true;
    var d = $("glDesc"); d.textContent = ""; d.hidden = true;
    var grid = $("glGrid"); grid.textContent = ""; grid.className = "np-gl-albums";
    var albums = ALBUMS.filter(function (a) { return photosOf(a).length; });
    if (!albums.length) {
      grid.appendChild(el("p", "np-empty", dataReady ? "No photos yet. Check back soon." : "Loading photos…"));
      return;
    }
    albums.forEach(function (a) {
      var ph = photosOf(a);
      var c = el("a", "np-card np-gl-album");
      c.href = "#album=" + a.id;
      var t = el("div", "np-thumb");
      var i = new Image(); i.src = ph[0]; i.alt = ""; i.loading = "lazy"; t.appendChild(i);
      t.appendChild(el("span", "np-gl-count", ph.length + (ph.length === 1 ? " photo" : " photos")));
      c.appendChild(t);
      var b = el("div", "np-card-body");
      var m = el("div", "np-meta"); var tm = el("time", "", fmtDate(a.date)); tm.dateTime = a.date; m.appendChild(tm); b.appendChild(m);
      if (a.titleMl) b.appendChild(el("h3", "np-h-ml ml", a.titleMl));
      b.appendChild(el(a.titleMl ? "p" : "h3", a.titleMl ? "np-h-en" : "np-h-ml", a.title));
      c.appendChild(b);
      grid.appendChild(c);
    });
  }
  function renderAlbum(id) {
    var a = ALBUMS.filter(function (x) { return x.id === id; })[0];
    if (!a) { renderGallery(); return; }
    showGalleryView(true);
    setActiveCat("@gallery");
    galHeading(a.title, a.titleMl || "");
    $("glBack").hidden = false;
    var d = $("glDesc"); d.textContent = "";
    var desc = [a.descriptionMl, a.description].filter(Boolean);
    desc.forEach(function (t, k) { d.appendChild(el("p", k === 0 && a.descriptionMl ? "ml" : "", t)); });
    var dt = el("p", "muted small", fmtDate(a.date)); d.insertBefore(dt, d.firstChild);
    d.hidden = false;
    var grid = $("glGrid"); grid.textContent = ""; grid.className = "np-gl-photos";
    var ph = photosOf(a);
    ph.forEach(function (src, k) {
      grid.appendChild(photoTile(src, a.title + " " + (k + 1), null, function () { openLightbox(ph, k, a.title); }));
    });
    document.title = a.title + " | " + (P.title || "Mizhi News");
  }
  function sideGallery() {
    var box = $("npSideGallery"), grid = $("npSideGalleryGrid");
    grid.textContent = "";
    var tiles = [];
    ALBUMS.forEach(function (a) { photosOf(a).slice(0, 3).forEach(function (src) { if (tiles.length < 6) tiles.push([src, a]); }); });
    box.hidden = !tiles.length;
    tiles.forEach(function (t) { grid.appendChild(photoTile(t[0], t[1].title, "#album=" + t[1].id)); });
  }

  // Lightbox (full-screen photo with previous / next)
  var lb = $("npLightbox"), lbList = [], lbIdx = 0, lbFocus = null;
  function lbShow() {
    $("lbImg").src = lbList[lbIdx];
    $("lbCap").textContent = (lbIdx + 1) + " / " + lbList.length;
    lb.querySelector("[data-lb=prev]").hidden = lb.querySelector("[data-lb=next]").hidden = lbList.length < 2;
  }
  function openLightbox(list, i, title) {
    lbList = list; lbIdx = i; lbFocus = document.activeElement;
    $("lbImg").alt = title || "";
    lbShow();
    lb.hidden = false;
    document.body.classList.add("reader-open");
    lb.querySelector("[data-lb=close]").focus();
  }
  function closeLightbox() {
    if (lb.hidden) return false;
    lb.hidden = true;
    document.body.classList.remove("reader-open");
    if (lbFocus && lbFocus.focus) lbFocus.focus();
    return true;
  }
  function lbStep(d) { lbIdx = (lbIdx + d + lbList.length) % lbList.length; lbShow(); }
  lb.addEventListener("click", function (e) {
    var b = e.target.closest("[data-lb]");
    if (b) { var k = b.dataset.lb; if (k === "close") closeLightbox(); else lbStep(k === "next" ? 1 : -1); }
    else if (e.target === lb) closeLightbox();
  });
  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    if (e.key === "ArrowRight") lbStep(1);
    else if (e.key === "ArrowLeft") lbStep(-1);
  });
  var tx = null;
  lb.addEventListener("touchstart", function (e) { tx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", function (e) {
    if (tx == null) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50 && lbList.length > 1) lbStep(dx < 0 ? 1 : -1);
  });

  // ---------------------------------------------------------------
  // Story reader
  // ---------------------------------------------------------------
  var reader = $("npReader"), lastFocus = null, readerLang = "ml", current = null;
  // Stories open as a full article page inside the news column (own link: #story=id).
  document.querySelector(".np-main").appendChild(reader);
  reader.classList.add("np-article");
  reader.querySelector(".np-reader-card").removeAttribute("aria-modal");
  reader.querySelector(".np-reader-card").removeAttribute("role");
  var backBtn = reader.querySelector(".np-reader-close");
  backBtn.textContent = "← Back to news";
  backBtn.setAttribute("aria-label", "Back to news");
  var moreBox = el("section", "np-article-more");
  reader.appendChild(moreBox);
  // Newspaper-style article (like uukmanews.com, Sudhin 24 Nov): headline first, then date and
  // share buttons, then the big picture, then the story; a "Latest news" list underneath.
  var rdBody = reader.querySelector(".np-reader-body");
  var topShare = el("div", "np-share-top");
  rdBody.insertBefore(topShare, $("rdLang"));
  rdBody.insertBefore($("rdImg"), $("rdLang"));
  function paragraphs(text, ml) {
    var box = $("rdText"); box.textContent = "";
    String(text || "").split(/\n\s*\n/).forEach(function (p) {
      p = p.trim();
      // A paragraph like [img: assets/uploads/x.jpg | caption] shows a picture inside the story.
      var m = p.match(/^\[img:\s*([^|\]]+?)\s*(?:\|\s*([^\]]*))?\]$/);
      if (m && safeImg(m[1])) {
        var fig = el("figure", "np-inline-fig");
        var im = new Image(); im.src = safeImg(m[1]); im.alt = m[2] || ""; im.loading = "lazy";
        fig.appendChild(im);
        if (m[2]) fig.appendChild(el("figcaption", ml ? "ml" : "", m[2]));
        box.appendChild(fig);
      } else if (p) box.appendChild(el("p", ml ? "ml" : "", p));
    });
  }
  function showLang(lang) {
    readerLang = lang;
    var n = current;
    var ml = lang === "ml";
    var text = ml ? (n.bodyMl || n.summaryMl) : (n.body || n.summary);
    paragraphs(text, ml);
    if (n.link && /^https?:\/\//.test(n.link)) {
      var a = el("a", "np-more", "Read more →"); a.href = n.link; a.target = "_blank"; a.rel = "noopener";
      $("rdText").appendChild(a);
    }
    document.querySelectorAll("#rdLang button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.lang === lang); });
  }
  function openStory(id) {
    var n = NEWS.filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    current = n;
    lastFocus = document.activeElement;
    var im = $("rdImg"); im.textContent = ""; im.appendChild(thumb(n, "np-thumb-big"));
    // No credit line under photos (Sudhin, 19 Nov): all photo credits are listed on credits.html, linked in the footer.
    var m = $("rdMeta"); m.replaceWith(meta(n)); reader.querySelector(".np-meta").id = "rdMeta";
    var oldBy = reader.querySelector(".np-byline"); if (oldBy) oldBy.remove();
    if (n.author) {
      var by = el("p", "np-byline", "Updated by " + n.author + (n.authorMl ? " · " + n.authorMl : ""));
      $("rdMeta").insertAdjacentElement("afterend", by);
    } else if (n.datelineMl) {
      // Dateline + own-correspondent byline (Sudhin, 4 Dec): e.g. "ലണ്ടൻ: മിഴി സ്വന്തം ലേഖകൻ"
      $("rdMeta").insertAdjacentElement("afterend", el("p", "np-byline ml", byline(n)));
    }
    // Malayalam headline is the main (big) heading; English goes underneath, smaller.
    var mainMl = !!n.titleMl;
    $("rdTitle").textContent = mainMl ? n.titleMl : n.title;
    $("rdTitle").classList.toggle("ml", mainMl);
    $("rdTitleMl").textContent = "";  // English subtitle hidden for now (Sudhin, 24 Nov)
    $("rdTitleMl").classList.toggle("ml", false);
    var hasEn = !!(n.body || n.summary), hasMl = !!(n.bodyMl || n.summaryMl);
    $("rdLang").hidden = true;  // Malayalam only for now (Sudhin, 24 Nov); English kept in the data
    showLang(hasMl && readerLang === "ml" ? "ml" : (hasEn ? "en" : "ml"));

    topShare.textContent = "";
    var shareUrl = location.origin + "/s/" + n.id;
    var shareMsg = (n.titleMl ? n.titleMl + "\n" : "") + n.title + "\n" + shareUrl;
    [["wa", "WhatsApp", "https://wa.me/?text=" + encodeURIComponent(shareMsg)],
     ["fb", "Facebook", "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(shareUrl)],
     ["x", "X", "https://twitter.com/intent/tweet?text=" + encodeURIComponent(n.titleMl || n.title) + "&url=" + encodeURIComponent(shareUrl)]
    ].forEach(function (s) {
      var a = el("a", "np-sh np-sh-" + s[0], s[1]); a.href = s[2]; a.target = "_blank"; a.rel = "noopener";
      a.setAttribute("aria-label", "Share on " + s[1]); topShare.appendChild(a);
    });
    var share = $("rdShare"); share.textContent = "";
    // Share link with its own preview photo (functions/s/[id].js).
    var url = location.origin + "/s/" + n.id;
    var msg = (n.titleMl ? n.titleMl + "\n" : "") + n.title + "\n" + url;
    var w = el("a", "btn primary", "Share on WhatsApp"); w.href = "https://wa.me/?text=" + encodeURIComponent(msg); w.target = "_blank"; w.rel = "noopener";
    share.appendChild(w);
    var f = el("a", "btn", "Facebook"); f.href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url); f.target = "_blank"; f.rel = "noopener";
    share.appendChild(f);
    if (navigator.clipboard) {
      var cp = el("button", "btn", "Copy link");
      cp.addEventListener("click", function () { navigator.clipboard.writeText(url).then(function () { cp.textContent = "Copied ✓"; }); });
      share.appendChild(cp);
    }
    // More stories under the article
    moreBox.textContent = "";
    var others = NEWS.filter(function (x) { return x !== n; });
    var same = others.filter(function (x) { return x.category === n.category; });
    var pick = same.slice(0, 4);
    others.forEach(function (x) { if (pick.length < 8 && pick.indexOf(x) < 0) pick.push(x); });
    if (pick.length) {
      var hh = el("h2", "np-section-title", "Latest news ");
      hh.appendChild(el("span", "ml", "പുതിയ വാർത്തകൾ"));
      moreBox.appendChild(hh);
      var list = el("div", "np-latest-list");
      pick.forEach(function (x) {
        var row = el("a", "np-latest-row"); row.href = "#story=" + x.id;
        var th = el("div", "np-latest-thumb"); th.appendChild(thumb(x, "np-thumb-sm")); row.appendChild(th);
        var tx = el("div", "np-latest-text");
        tx.appendChild(el("h3", x.titleMl ? "ml" : "", x.titleMl || x.title));
        var sm = x.summaryMl || x.summary; if (sm) tx.appendChild(el("p", x.summaryMl ? "ml" : "", sm));
        tx.appendChild(meta(x));
        row.appendChild(tx); list.appendChild(row);
      });
      moreBox.appendChild(list);
    }
    $("npNewsMain").hidden = true;
    $("npGalleryView").hidden = true;
    reader.hidden = false;
    document.title = (n.titleMl || n.title) + " | " + (P.title || "Mizhi News");
    var bars = (document.querySelector(".topbar") || {}).offsetHeight || 64;
    bars += (document.querySelector(".np-cats") || {}).offsetHeight || 0;
    window.scrollTo(0, Math.max(0, reader.getBoundingClientRect().top + window.scrollY - bars - 12));
    $("rdTitle").setAttribute("tabindex", "-1");
    $("rdTitle").focus({ preventScroll: true });
  }
  function closeStory() {
    if (reader.hidden) return;
    reader.hidden = true;
    $("npNewsMain").hidden = false;
    if (/^#story=/.test(location.hash)) {
      document.title = (P.title || "Mizhi News") + (P.titleMl ? " | " + P.titleMl : "");
      history.replaceState(null, "", location.pathname + (lastCat ? "#cat=" + lastCat : "#news"));
    }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  reader.addEventListener("click", function (e) { if (e.target.hasAttribute("data-close")) closeStory(); });
  $("rdLang").addEventListener("click", function (e) { var l = e.target.closest("button"); if (l) showLang(l.dataset.lang); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && consentBox.hidden && !closeLightbox()) closeStory(); });

  // ---------------------------------------------------------------
  // Routing: #cat=uk  /  #story=id
  // ---------------------------------------------------------------
  var lastCat = "";
  var newsView = $("newsView"), radioView = $("radioView"), siteTitle = document.title;
  function setView(v) {
    var isNews = v === "news";
    var changed = newsView.hidden === isNews;
    newsView.hidden = !isNews;
    radioView.hidden = isNews;
    document.body.classList.toggle("news-view", isNews);
    $("tabNews").classList.toggle("active", isNews);
    $("tabFm").classList.toggle("active", !isNews);
    if (isNews) { $("tabNews").setAttribute("aria-current", "page"); $("tabFm").removeAttribute("aria-current"); }
    else { $("tabFm").setAttribute("aria-current", "page"); $("tabNews").removeAttribute("aria-current"); }
    document.title = isNews ? (P.title || "Mizhi News") + (P.titleMl ? " | " + P.titleMl : "") : siteTitle;
    if (isNews && !getConsent()) showConsent();
    return changed;
  }
  function route() {
    var h = location.hash;
    // News is the first page: an empty address opens the news.
    var isNews = !h || h === "#" || /^#(news|cat=|story=|gallery|album=)/.test(h);
    var changed = setView(isNews ? "news" : "radio");
    if (!isNews) {
      closeStory(); closeLightbox();
      if (changed) {
        var target = h && h.length > 1 && document.getElementById(h.slice(1));
        if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
      }
      return;
    }
    if (changed && !/^#story=/.test(h)) window.scrollTo(0, 0);
    var mCat = h.match(/^#cat=([\w-]+)/), mStory = h.match(/^#story=([\w-]+)/), mAlbum = h.match(/^#album=([\w-]+)/);
    if (mStory) {
      if (!lastRendered) render(""); lastRendered = true; openStory(mStory[1]);
      // Put ?s=<id> in the address so a link copied from the address bar
      // also gets this story's photo in WhatsApp/Facebook previews (functions/index.js).
      if (new URLSearchParams(location.search).get("s") !== mStory[1]) {
        history.replaceState(null, "", location.pathname + "?s=" + mStory[1] + "#story=" + mStory[1]);
      }
      return;
    }
    if (/[?&]s=/.test(location.search)) history.replaceState(null, "", location.pathname + location.hash);
    closeStory(); closeLightbox();
    if (mAlbum) { renderAlbum(mAlbum[1]); lastRendered = true; window.scrollTo(0, 0); return; }
    if (/^#gallery/.test(h)) { renderGallery(); lastRendered = true; if (!changed) window.scrollTo({ top: document.querySelector(".np-cats").offsetTop - 64, behavior: "smooth" }); return; }
    lastCat = mCat && catById[mCat[1]] ? mCat[1] : "";
    render(lastCat); lastRendered = true;
    if (mCat) window.scrollTo({ top: document.querySelector(".np-cats").offsetTop - 64, behavior: "smooth" });
  }
  var lastRendered = false;
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", function () { setTimeout(route, 0); });
  route();

  // Load the team's latest news and photos, then draw the page again.
  // (Falls back to news-data.js if the files can't be read, e.g. opened from disk.)
  function loadData(url, fallback) {
    return getJSON(url, { cache: "no-store" }).catch(function () { return fallback || []; });
  }
  Promise.all([loadData("data/news.json", window.MIZHI_NEWS), loadData("data/gallery.json", window.MIZHI_GALLERY)]).then(function (d) {
    NEWS = prep(d[0], "story-");
    ALBUMS = prep(d[1], "album-");
    dataReady = true;
    sideCounts();
    buildTicker();
    showOwnHeadlines();
    sideGallery();
    route();
  });


  // ---------------------------------------------------------------
  // Sidebar radio button: controls the same player as the radio page,
  // so music keeps playing when you switch between News and FM.
  // ---------------------------------------------------------------
  var mainPlay = $("playBtn"), npNow = $("npNow"), mainTitle = $("npTitle");
  $("npPlay").addEventListener("click", function () { mainPlay.click(); });
  function syncNow() {
    var on = document.body.classList.contains("playing") || document.body.classList.contains("loading");
    $("npPlay").setAttribute("aria-label", on ? "Stop Mizhi FM" : "Play Mizhi FM");
    npNow.textContent = on ? "♪ " + (mainTitle.textContent || "Live") : "Press play to listen live";
  }
  new MutationObserver(syncNow).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(syncNow).observe(mainTitle, { childList: true, characterData: true, subtree: true });
  syncNow();
})();
