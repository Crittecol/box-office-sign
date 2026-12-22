(function () {
  "use strict";

  var params = new URLSearchParams(location.search);
  var cfg = Object.assign({}, window.SIGN_CONFIG || {});

  function num(name, fallback) {
    var v = params.get(name);
    return v !== null && v !== "" && !isNaN(+v) ? +v : fallback;
  }

  var demo = params.has("demo");
  var apiBase = (cfg.API_BASE || "https://api.us.veezi.com").replace(/\/+$/, "");
  var keepMin = num("keep", cfg.KEEP_AFTER_START_MIN != null ? cfg.KEEP_AFTER_START_MIN : 10);
  var sortBy = params.get("sort") || cfg.SORT || "title";
  var pageSec = Math.max(4, num("page", cfg.PAGE_SEC || 12));
  var refreshSec = Math.max(30, num("refresh", cfg.REFRESH_SEC || 120));
  var reloadHours = num("reload", cfg.RELOAD_HOURS || 6);
  var showPrivate = params.has("private") ? params.get("private") !== "0" : !!cfg.SHOW_PRIVATE;
  var showTheater = cfg.SHOW_THEATER !== false;
  var token = getToken();

  function getToken() {
    var t = params.get("token");
    try {
      if (t) localStorage.setItem("veeziToken", t);
      return t || cfg.VEEZI_TOKEN || localStorage.getItem("veeziToken") || "";
    } catch (e) {
      return t || cfg.VEEZI_TOKEN || "";
    }
  }

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    site: $("site"), day: $("day"), clock: $("clock"), list: $("list"),
    measure: $("measure-list"), pager: $("pager"), status: $("status"),
  };

  // ---- time ----------------------------------------------------------------
  // Veezi times are theater-local with no zone. theaterNow() returns a Date
  // whose local fields read as theater wall-clock time, so comparisons are
  // right even if the player's own zone is wrong (e.g. a Pi left on UTC).
  var timeZone = params.get("tz") || cfg.TIME_ZONE || "";
  var tzFmt = null;
  try {
    if (timeZone) {
      tzFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone, hourCycle: "h23", year: "numeric", month: "numeric",
        day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
      });
    }
  } catch (e) { console.warn("Bad TIME_ZONE " + timeZone + ", using device time"); }

  function theaterNow() {
    if (!tzFmt) return new Date();
    var p = {};
    tzFmt.formatToParts(new Date()).forEach(function (x) { p[x.type] = +x.value; });
    return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  }

  function parseTime(s) { return s ? new Date(s) : null; }
  function showTime(s) { return parseTime(s.PreShowStartTime) || parseTime(s.FeatureStartTime); }

  // Hand-formatted so a 24-hour player locale can't change it.
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function hm(d) { var m = d.getMinutes(); return (d.getHours() % 12 || 12) + ":" + (m < 10 ? "0" : "") + m; }
  function ampm(d) { return d.getHours() < 12 ? "AM" : "PM"; }
  function fmtTime(d) { return hm(d) + " " + ampm(d); }
  function dayKey(d) { return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); }
  function fmtDay(d, now) {
    var tmr = new Date(now); tmr.setDate(now.getDate() + 1);
    var lead = dayKey(d) === dayKey(now) ? "Today" : dayKey(d) === dayKey(tmr) ? "Tomorrow" : DAYS[d.getDay()];
    return lead + " · " + DAYS[d.getDay()].slice(0, 3) + ", " + MONTHS[d.getMonth()] + " " + d.getDate();
  }

  function fmtRating(r) {
    if (!r) return "";
    r = String(r).trim();
    var m = r.match(/^(PG|NC)\s*-?\s*(13|17)$/i);
    return m ? m[1].toUpperCase() + "-" + m[2] : r.toUpperCase();
  }
  function fmtRuntime(min) {
    if (!min) return "";
    var h = Math.floor(min / 60), m = min % 60;
    return (h ? h + "h " : "") + (m ? m + "m" : "");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---- data ------------------------------------------------------------------
  var state = { site: null, screens: {}, sessions: [], films: {}, posters: {}, lastOk: null, error: null };
  var CACHE_KEY = "boxOfficeCache";

  function api(path) {
    return fetch(apiBase + path, {
      headers: { VeeziAccessToken: token, Accept: "application/json" },
      cache: "no-store",
    }).then(function (r) {
      if (!r.ok) throw new Error("Veezi " + r.status + " on " + path);
      return r.json();
    });
  }

  function getFilm(id) {
    if (state.films[id]) return Promise.resolve(state.films[id]);
    return api("/v4/film/" + encodeURIComponent(id)).then(function (f) { state.films[id] = f; return f; });
  }

  // Posters from the public ticketing page, matched by title.
  var POSTER_TTL = 30 * 60e3, postersAt = 0;
  function normTitle(t) {
    return String(t || "").toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function refreshPosters() {
    var base = (cfg.TICKETING_BASE || "").replace(/\/+$/, "");
    var site = params.get("site") || cfg.TICKETING_SITE_TOKEN;
    if (!base || !site || Date.now() - postersAt < POSTER_TTL) return Promise.resolve();
    return fetch(base + "/sessions/?siteToken=" + encodeURIComponent(site), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("Ticketing " + r.status); return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var map = {};
        Array.prototype.forEach.call(doc.querySelectorAll('img[src*="Media/Poster"]'), function (img) {
          var code = (img.getAttribute("src").match(/[?&]code=([^&]+)/) || [])[1];
          var key = normTitle(img.getAttribute("alt"));
          if (!code || !key || map[key]) return;
          map[key] = base + "/Media/Poster?siteToken=" + encodeURIComponent(site) +
            "&code=" + encodeURIComponent(code) + "&isHighRes=true";
        });
        if (Object.keys(map).length) state.posters = map;
        postersAt = Date.now();
      })
      .catch(function (e) { console.warn("Poster lookup failed:", e); });
  }
  function posterFor(film, s) {
    return state.posters[normTitle(film && film.Title)] ||
      state.posters[normTitle(film && film.ShortName)] ||
      state.posters[normTitle(s && s.Title)] || null;
  }

  function refresh() {
    if (demo) { loadDemo(); render(); return; }
    if (!token) { state.error = "No Veezi token. Add ?token=YOUR_TOKEN to the URL"; render(); return; }

    var setup = [];
    if (!state.site) setup.push(api("/v1/site").then(function (s) { state.site = s; }).catch(function () {}));
    if (!Object.keys(state.screens).length) {
      setup.push(api("/v1/screen").then(function (list) {
        (list || []).forEach(function (s) { state.screens[s.Id] = s; });
      }).catch(function () {}));
    }

    Promise.all(setup)
      .then(function () { return api("/v1/session"); })
      .then(function (all) {
        var sessions = (all || []).filter(function (s) {
          return (showPrivate || s.ShowType !== "Private") && s.Status !== "Planned";
        });
        sessions.sort(function (a, b) { return showTime(a) - showTime(b); });
        state.sessions = sessions;

        var horizon = theaterNow().getTime() + 48 * 3600e3;
        var ids = {};
        sessions.forEach(function (s) { if (showTime(s) < horizon) ids[s.FilmId] = 1; });
        return Promise.all(Object.keys(ids).map(function (id) {
          return getFilm(id).catch(function () { return null; });
        }).concat(refreshPosters()));
      })
      .then(function () {
        state.lastOk = theaterNow();
        state.error = null;
        saveCache();
        render();
      })
      .catch(function (e) {
        console.error(e);
        state.error = e.message;
        if (!state.sessions.length) loadCache();
        render();
      });
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        site: state.site, screens: state.screens, sessions: state.sessions, films: state.films, posters: state.posters,
      }));
    } catch (e) { /* ignore */ }
  }
  function loadCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (!c) return;
      state.site = state.site || c.site;
      if (!Object.keys(state.screens).length) state.screens = c.screens || {};
      state.sessions = c.sessions || [];
      state.films = Object.assign(c.films || {}, state.films);
      if (!Object.keys(state.posters).length) state.posters = c.posters || {};
    } catch (e) { /* ignore */ }
  }

  // ---- build the day's grid ---------------------------------------------------
  // Shows the first day that still has listable showtimes (today, or tomorrow
  // once today's last show has started).
  function buildDay(now) {
    var keepMs = keepMin * 60e3;
    var listable = state.sessions.filter(function (s) { return showTime(s).getTime() + keepMs > now.getTime(); });
    if (!listable.length) return null;

    var day = showTime(listable[0]);
    var key = dayKey(day);
    var byFilm = {};
    listable.forEach(function (s) {
      if (dayKey(showTime(s)) !== key) return;
      (byFilm[s.FilmId] = byFilm[s.FilmId] || []).push(s);
    });

    var films = Object.keys(byFilm).map(function (id) {
      var sessions = byFilm[id];
      var film = state.films[id] || {};
      return { id: id, film: film, title: film.Title || sessions[0].Title || "", sessions: sessions };
    });
    films.sort(sortBy === "time"
      ? function (a, b) { return showTime(a.sessions[0]) - showTime(b.sessions[0]); }
      : function (a, b) { return a.title.replace(/^the\s+/i, "").localeCompare(b.title.replace(/^the\s+/i, "")); });

    return { day: day, films: films };
  }

  function theaterLabel(screenId) {
    var s = state.screens[screenId];
    if (!s) return "Theater " + screenId;
    return s.Name || ("Theater " + (s.ScreenNumber || screenId));
  }

  function filmHtml(f, now) {
    var film = f.film;
    var poster = posterFor(film, f.sessions[0]);
    var meta = [];
    var rating = fmtRating(film.Rating);
    if (rating) meta.push('<span class="rating">' + esc(rating) + "</span>");
    var rt = fmtRuntime(film.Duration);
    if (rt) meta.push("<span>" + esc(rt) + "</span>");
    if (film.Genre) meta.push("<span>" + esc(film.Genre) + "</span>");
    if (f.sessions.some(function (s) { return /3D/i.test(s.FilmFormat || ""); })) meta.push('<span class="tag">3D</span>');

    var nextMarked = false;
    var times = f.sessions.map(function (s) {
      var t = showTime(s);
      var cls = "time";
      var sub = showTheater ? theaterLabel(s.ScreenId) : "";
      if (s.TicketsSoldOut) { cls += " soldout"; sub = "Sold out"; }
      else {
        if (!nextMarked && t > now) { cls += " next"; nextMarked = true; }
        if (s.FewTicketsLeft) { cls += " few"; sub = (sub ? sub + " · " : "") + "Few left"; }
      }
      return '<div class="' + cls + '"><div class="t">' + esc(hm(t)) + "<small>" + ampm(t) + "</small></div>" +
        (sub ? '<div class="s">' + esc(sub) + "</div>" : "") + "</div>";
    }).join("");

    return '<article class="film">' +
      '<div class="poster' + (poster ? " has-img" : "") + '">' +
      (poster ? '<img src="' + esc(poster) + '" alt="">' : esc(f.title)) + "</div>" +
      '<div class="info"><h2 class="title">' + esc(f.title) + "</h2>" +
      '<div class="meta">' + meta.join("") + "</div>" +
      '<div class="times">' + times + "</div></div></article>";
  }

  // ---- paging ------------------------------------------------------------------
  var pages = [[]], pageIdx = 0, lastSig = "", pageTimer = null;

  // Pack rows into pages that fit the list area, measured off-screen.
  function paginate(rows) {
    el.measure.innerHTML = rows.join("");
    var avail = el.list.clientHeight;
    var out = [], cur = [], used = 0;
    Array.prototype.forEach.call(el.measure.children, function (node, i) {
      var h = node.getBoundingClientRect().height;
      if (cur.length && used + h > avail) { out.push(cur); cur = []; used = 0; }
      cur.push(rows[i]);
      used += h;
    });
    if (cur.length) out.push(cur);
    el.measure.innerHTML = "";
    return out.length ? out : [[]];
  }

  function showPage(i, animate) {
    pageIdx = i;
    var apply = function () {
      el.list.innerHTML = pages[pageIdx].join("");
      el.list.classList.remove("fade");
      el.pager.innerHTML = pages.length > 1
        ? pages.map(function (_, j) { return "<i" + (j === pageIdx ? ' class="on"' : "") + "></i>"; }).join("")
        : "";
    };
    if (animate) {
      el.list.classList.add("fade");
      setTimeout(apply, 600);
    } else {
      apply();
    }
  }

  function nextPage() {
    if (pages.length > 1) showPage((pageIdx + 1) % pages.length, true);
  }

  // ---- render ------------------------------------------------------------------
  function render() {
    var now = theaterNow();
    el.clock.textContent = fmtTime(now);
    el.site.textContent = cfg.SITE_NAME || (state.site && state.site.Name) || "Showtimes";

    var day = buildDay(now);
    var rows, sig;
    if (!day) {
      el.day.textContent = fmtDay(now, now);
      var msg = !state.lastOk ? (state.error ? "Showtimes unavailable" : "Loading…") : "No more shows today";
      rows = ['<div class="empty">' + esc(msg) + "</div>"];
    } else {
      el.day.textContent = fmtDay(day.day, now);
      rows = day.films.map(function (f) { return filmHtml(f, now); });
    }
    sig = rows.join("");

    if (sig !== lastSig) {
      lastSig = sig;
      pages = day ? paginate(rows) : [rows];
      showPage(Math.min(pageIdx, pages.length - 1), false);
    }

    el.status.textContent = state.error
      ? (state.lastOk ? "Offline — last updated " + fmtTime(state.lastOk) : state.error)
      : "";
  }

  // ---- demo (?demo) -------------------------------------------------------------
  function loadDemo() {
    var base = theaterNow(); base.setSeconds(0, 0);
    var p = function (n) { return String(n).padStart(2, "0"); };
    function at(min) {
      var d = new Date(base.getTime() + min * 60e3);
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":00";
    }
    var titles = [["The Long Way Home", "PG-13", 128, "Drama"], ["Rocket Raccoons", "PG", 94, "Animation"],
      ["Night Shift", "R", 112, "Thriller"], ["Summer at the Lake", "PG-13", 104, "Comedy"],
      ["The Last Lighthouse", "PG-13", 141, "Adventure"], ["Static", "R", 99, "Horror"]];
    state.site = { Name: "Demo Cinema" };
    state.screens = {};
    state.films = {};
    state.sessions = [];
    titles.forEach(function (t, i) {
      state.films["F" + i] = { Id: "F" + i, Title: t[0], Rating: t[1], Duration: t[2], Genre: t[3] };
      state.screens[i + 1] = { Id: i + 1, Name: "Theater " + (i + 1) };
      for (var k = 0; k < 3 + (i % 3); k++) {
        state.sessions.push({ FilmId: "F" + i, ScreenId: i + 1, ShowType: "Public", Status: "Open",
          PreShowStartTime: at(20 + i * 15 + k * 150), TicketsSoldOut: i === 2 && k === 0, FewTicketsLeft: i === 0 && k === 0 });
      }
    });
    state.sessions.sort(function (a, b) { return showTime(a) - showTime(b); });
    state.lastOk = theaterNow();
    state.error = null;
  }

  // ---- go ---------------------------------------------------------------------------
  loadCache();
  render();
  refresh();
  setInterval(refresh, refreshSec * 1000);
  setInterval(render, 15 * 1000);
  setInterval(nextPage, pageSec * 1000);
  window.addEventListener("resize", function () { lastSig = ""; render(); });
  // Re-measure pages once the web font arrives (it changes row heights).
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { lastSig = ""; render(); });
  if (reloadHours > 0) setTimeout(function () { location.reload(); }, reloadHours * 3600e3);
})();
