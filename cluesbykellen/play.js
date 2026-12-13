(function () {
  "use strict";

  var N = 16;
  var app = document.getElementById("app");
  var statusEl = document.getElementById("status");
  var eyebrowEl = document.getElementById("eyebrow");
  var dateEl = document.getElementById("date");
  var statsEl = document.getElementById("stats");
  var boardWrapEl = document.getElementById("board-wrap");
  var startGateEl = document.getElementById("start-gate");
  var startTitleEl = document.getElementById("start-title");
  var boardEl = document.getElementById("board");
  var actionEl = document.getElementById("action");
  var verdictEl = document.getElementById("verdict");
  var winEl = document.getElementById("win");
  var practiceEl = document.getElementById("practice");
  var daysEl = document.getElementById("days");
  var helpEl = document.getElementById("help");
  var noteText = "";
  var verdictErr = "";
  var jobClickTimer = 0;
  var lastMissAt = 0;
  var lastMissKey = "";
  var lastJobClick = { job: "", at: 0 };
  var lastNav = 0;
  var hoveredCard = null;
  var flashTimers = {};
  var pinMenu = null;
  var pinDrag = null;
  var suppressPinClickUntil = 0;
  var state = null;
  var PIN_KEYS = ["g", "r", "y", "b", "p", "o", "k", "t", "w"];
  var PIN_ORDER = ["", "g", "r", "y", "b", "p"];
  var PIN_CHOICES = ["g", "r", "y", "b", "p", ""];
  var PIN_LABELS = {
    "": "clear tag",
    g: "green tag",
    r: "red tag",
    y: "yellow tag",
    b: "blue tag",
    p: "purple tag",
    o: "orange tag",
    k: "pink tag",
    t: "teal tag",
    w: "gray tag"
  };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { }
  }

  function storageDel(key) {
    try { localStorage.removeItem(key); } catch (e) { }
  }

  function validYmd(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var parts = s.split("-").map(Number);
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
  }

  function chosenPractice() {
    var p = "";
    var s = "";
    try {
      var qs = new URLSearchParams(location.search);
      p = (qs.get("p") || "").toLowerCase();
      s = qs.get("s") || "";
    } catch (e) { p = ""; s = ""; }
    if (!p || !Clues.TIER_BANDS || !Object.prototype.hasOwnProperty.call(Clues.TIER_BANDS, p)) return null;
    var seed = /^\d+$/.test(s) ? (Number(s) >>> 0) : 0;
    return { tier: p, seed: seed };
  }

  function chosenYmd() {
    var today = Clues.todayYmd();
    var param = "";
    try { param = new URLSearchParams(location.search).get("d") || ""; } catch (e) { param = ""; }
    if (!validYmd(param) || param > today) return today;
    return param;
  }

  function storageKeyFor(puzzle) {
    if (puzzle && puzzle.practice) return "cluesbykellen:practice:last";
    return "cluesbykellen:" + Clues.VERSION + ":" + puzzle.ymd;
  }

  function practicePid(puzzle) {
    return Clues.VERSION + ":" + puzzle.practiceTier + ":" + puzzle.seed;
  }

  function puzzleNames(pz) {
    var p = pz || (state && state.puzzle);
    return (p && p.names) ? p.names : Clues.NAMES;
  }

  function puzzlePeople(pz) {
    var p = pz || (state && state.puzzle);
    return (p && p.people) ? p.people : Clues.PEOPLE;
  }

  function puzzleJobs(pz) {
    var p = pz || (state && state.puzzle);
    return (p && p.jobs) ? p.jobs : Clues.JOBS;
  }

  function clueHtml(text) {
    var safe = esc(text);
    var rawNames = puzzleNames();
    var rawJobs = puzzleJobs();
    var names = rawNames.slice().sort(function (a, b) { return b.length - a.length; });
    var jobs = rawJobs.map(function (j) { return j + "s?"; });
    var re = new RegExp("\\b(" + names.join("|") + "|" + jobs.join("|") + ")\\b", "gi");
    return safe.replace(re, function (word) {
      var i = rawNames.indexOf(word);
      if (i >= 0) {
        return '<button type="button" class="who-link" data-i="' + i + '">' + esc(word) + "</button>";
      }
      var lower = word.toLowerCase();
      var base = lower.charAt(lower.length - 1) === "s" ? lower.slice(0, -1) : lower;
      if (rawJobs.indexOf(base) >= 0) {
        return '<button type="button" class="job-link" data-job="' + esc(base) + '">' + esc(word) + "</button>";
      }
      return word;
    });
  }

  function formatList(indices, pz) {
    var rawNames = puzzleNames(pz);
    var names = indices.map(function (i) { return rawNames[i]; });
    if (names.length === 0) return "";
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + " and " + names[1];
    return names.slice(0, -1).join(", ") + ", and " + names[names.length - 1];
  }

  function openingNote(puzzle) {
    var face = puzzle.faceUp || [];
    if (!face.length) return "Mark someone only when the open statements force it.";
    return formatList(face, puzzle) + (face.length === 1 ? " starts with an open statement." : " start with open statements.") +
      " Trace both sides.";
  }

  function solvedCount(st) {
    var n = 0;
    var i;
    for (i = 0; i < N; i++) if (st.marks[i]) n++;
    return n;
  }

  function absorbPops(st) {
    var solved = solvedCount(st);
    var pops = st.puzzle.pops || [];
    var i, pop, clue;
    var popped = [];
    for (i = 0; i < pops.length; i++) {
      pop = pops[i];
      if (solved < pop.after) continue;
      if (st.visible[pop.person] || st.marks[pop.person]) continue;
      clue = st.puzzle.clues[pop.person];
      if (!clue || clue.aside) continue;
      st.visible[pop.person] = true;
      st.possible = Clues.applyBiconditional(st.possible, pop.person, clue);
      popped.push(pop.person);
    }
    return popped;
  }

  function fresh(puzzle) {
    var marks = [];
    var visible = {};
    var face = puzzle.faceUp || [];
    var i;
    for (i = 0; i < N; i++) marks.push(null);
    for (i = 0; i < face.length; i++) visible[face[i]] = true;
    var st = {
      puzzle: puzzle,
      possible: Clues.openingPossible(puzzle),
      marks: marks,
      visible: visible,
      lastPopped: null,
      order: [],
      mistakes: 0,
      nudges: 0,
      cellMistakes: {},
      cellNudges: {},
      pins: {},
      hlJob: null,
      nudgeTarget: null,
      nudgeClues: [],
      nudgeLevel: 0,
      dimmed: {},
      selected: null,
      started: false,
      running: false,
      elapsedBase: 0,
      runningSince: 0,
      won: false
    };
    absorbPops(st);
    return st;
  }

  function elapsed() {
    if (!state.started) return 0;
    var extra = state.running && !state.won ? Date.now() - state.runningSince : 0;
    return state.elapsedBase + extra;
  }

  function formatTime(ms) {
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    var h = Math.floor(m / 60);
    var ss = String(s % 60).padStart(2, "0");
    if (h) return h + ":" + String(m % 60).padStart(2, "0") + ":" + ss;
    return m + ":" + ss;
  }

  function pause() {
    if (!state || !state.running || state.won) return;
    state.elapsedBase += Date.now() - state.runningSince;
    state.running = false;
  }

  function begin() {
    if (!state || state.won || state.running) {
      if (state && !state.started && !state.won) state.started = true;
      return;
    }
    state.started = true;
    state.running = true;
    state.runningSince = Date.now();
  }

  function save() {
    if (!state) return;
    if (state.running && !state.won) {
      state.elapsedBase += Date.now() - state.runningSince;
      state.runningSince = Date.now();
    }
    var moves = state.order.map(function (i) {
      return { i: i, t: state.marks[i] };
    });
    var payload = {
      moves: moves,
      mistakes: state.mistakes,
      nudges: state.nudges,
      cellMistakes: state.cellMistakes,
      cellNudges: state.cellNudges,
      pins: state.pins,
      elapsed: state.started ? state.elapsedBase : 0,
      started: state.started,
      won: state.won,
      dimmed: Object.keys(state.dimmed).filter(function (k) { return state.dimmed[k]; }).map(Number)
    };
    if (state.puzzle.practice) payload.pid = practicePid(state.puzzle);
    storageSet(storageKeyFor(state.puzzle), JSON.stringify(payload));
  }

  function restore(puzzle) {
    var next = fresh(puzzle);
    var raw = storageGet(storageKeyFor(puzzle));
    if (!raw) return next;
    var data;
    try { data = JSON.parse(raw); } catch (e) { return next; }
    if (!data || !Array.isArray(data.moves)) return next;
    if (puzzle.practice && data.pid !== practicePid(puzzle)) return next;
    var i;
    for (i = 0; i < data.moves.length; i++) {
      absorbPops(next);
      var move = data.moves[i];
      if (!move || typeof move.i !== "number" || move.i < 0 || move.i >= N || (move.i | 0) !== move.i) break;
      if (move.t !== "innocent" && move.t !== "criminal") break;
      if (next.marks[move.i]) break;
      if (Clues.forcedType(next.possible, move.i) !== move.t) break;
      var already = !!next.visible[move.i];
      var clue = puzzle.clues[move.i];
      next.marks[move.i] = move.t;
      next.order.push(move.i);
      if (clue && !clue.aside) next.visible[move.i] = true;
      next.possible = Clues.applyMark(next.possible, move.i, move.t, clue, already);
      if (!next.possible.length) break;
      absorbPops(next);
    }
    next.mistakes = Number(data.mistakes) || 0;
    next.nudges = Number(data.nudges) || 0;
    if (data.cellMistakes && typeof data.cellMistakes === "object") {
      Object.keys(data.cellMistakes).forEach(function (k) {
        var idx = Number(k);
        if (idx >= 0 && idx < N && Number(data.cellMistakes[k]) > 0) next.cellMistakes[idx] = Number(data.cellMistakes[k]);
      });
    }
    if (data.cellNudges && typeof data.cellNudges === "object") {
      Object.keys(data.cellNudges).forEach(function (k) {
        var idx = Number(k);
        if (idx >= 0 && idx < N && Number(data.cellNudges[k]) > 0) next.cellNudges[idx] = Number(data.cellNudges[k]);
      });
    }
    if (data.pins && typeof data.pins === "object") {
      Object.keys(data.pins).forEach(function (k) {
        var idx = Number(k);
        var val = data.pins[k];
        if (idx < 0 || idx >= N || next.marks[idx]) return;
        if (Array.isArray(val)) {
          var t = PIN_KEYS.indexOf(val[0]) >= 0 ? val[0] : "";
          var b = PIN_KEYS.indexOf(val[1]) >= 0 ? val[1] : "";
          if (t || b) next.pins[idx] = [t, b];
        } else if (PIN_KEYS.indexOf(val) >= 0) {
          next.pins[idx] = [val, ""];
        }
      });
    }
    next.elapsedBase = Number(data.elapsed) || 0;
    next.started = !!data.started || next.order.length > 0 || next.mistakes > 0 || next.nudges > 0;
    next.won = next.marks.every(Boolean);
    if (next.started && !next.won && !document.hidden) {
      next.running = true;
      next.runningSince = Date.now();
    }
    if (next.order.length) next.selected = next.order[next.order.length - 1];
    if (Array.isArray(data.dimmed)) {
      data.dimmed.forEach(function (idx) {
        if (next.marks[idx] || next.visible[idx]) next.dimmed[idx] = true;
      });
    }
    return next;
  }

  function openCount() {
    var n = 0;
    var i;
    for (i = 0; i < N; i++) if (!state.marks[i]) n++;
    return n;
  }

  function statsText() {
    var parts = [
      state.mistakes + (state.mistakes === 1 ? " mistake" : " mistakes"),
      openCount() + " left"
    ];
    if (state.started) parts.push(formatTime(elapsed()));
    return parts.join(" · ");
  }

  function setNote(text) {
    noteText = text || "";
  }

  function cardLabel(i) {
    var p = puzzlePeople()[i];
    var status = state.marks[i] || "unmarked";
    var extra = !state.marks[i] && state.visible[i] ? ", statement open" : "";
    return p.name + ", " + p.job + ", row " + (p.row + 1) + " column " + Clues.COLS[p.col] + ", " + status + extra;
  }

  function renderBoard() {
    var html = '<div class="axis"></div>';
    var people = puzzlePeople();
    var c, r, i, p, cls, tag, clue, polCls, polText, stmtCls, bodyHtml;
    for (c = 0; c < 4; c++) html += '<div class="axis">' + Clues.COLS[c] + "</div>";
    for (r = 0; r < 4; r++) {
      html += '<div class="axis">' + (r + 1) + "</div>";
      for (c = 0; c < 4; c++) {
        i = r * 4 + c;
        p = people[i];
        cls = "card";
        if (state.marks[i] === "innocent") cls += " innocent";
        else if (state.marks[i] === "criminal") cls += " criminal";
        else cls += " open";
        if (!state.marks[i] && state.visible[i]) cls += " faceup";
        if (!state.marks[i] && state.lastPopped === i) cls += " popped";
        if (state.hlJob && p.job === state.hlJob) cls += " hl-job";
        if (state.nudgeTarget === i && state.nudgeLevel >= 2 && !state.marks[i]) cls += " nudged";
        tag = "";
        if (state.marks[i] === "innocent") tag = "Innocent";
        else if (state.marks[i] === "criminal") tag = "Criminal";
        html += '<div class="' + cls + '" data-i="' + i + '" data-col="' + c + '" data-job="' + esc(p.job) + '">';
        html += '<button type="button" class="head" data-i="' + i + '" aria-label="' + esc(cardLabel(i)) + '">' +
          '<span class="head-top"><span class="name">' + esc(p.name) + "</span>" +
          (tag ? '<span class="tag">' + esc(tag) + "</span>" : "") +
          "</span>" +
          '<span class="job" data-job="' + esc(p.job) + '">' + esc(p.job) + "</span>" +
          "</button>";
        if (!state.marks[i]) {
          var pair = state.pins[i] || ["", ""];
          var topC = pair[0] || "";
          var botC = pair[1] || "";
          html += '<button type="button" class="pin pin-top" data-pin="' + i + '" data-slot="0" data-color="' + topC + '" title="Hold or click to pick top tag" aria-label="Top tag for ' + esc(p.name) + ': ' + (topC ? PIN_LABELS[topC] : "no tag") + '"><span class="pin-dot"></span></button>';
          html += '<button type="button" class="pin pin-bot" data-pin="' + i + '" data-slot="1" data-color="' + botC + '" title="Hold or click to pick bottom tag" aria-label="Bottom tag for ' + esc(p.name) + ': ' + (botC ? PIN_LABELS[botC] : "no tag") + '"><span class="pin-dot"></span></button>';
        }
        if (state.marks[i] || state.visible[i]) {
          clue = state.puzzle.clues[i];
          var isHintClue = state.nudgeClues && state.nudgeClues.indexOf(i) >= 0;
          var isDouble = !!(clue && !clue.aside && clue.extra);
          stmtCls = "statement" + (state.dimmed[i] ? " dim" : "") + (isHintClue ? " hint-clue" : "") + (isDouble ? " double" : "");
          if (state.marks[i]) {
            if (clue && clue.aside) {
              stmtCls += " aside";
              polCls = "aside";
              polText = "Aside";
              bodyHtml = esc(clue.text);
            } else {
              var lie = state.marks[i] === "criminal";
              polCls = lie ? "lie" : "true";
              polText = lie ? (isDouble ? "Both lies" : "Lie") : (isDouble ? "Both true" : "True");
              bodyHtml = isDouble
                ? '<span class="stmt-line">' + clueHtml(clue.text) + '</span><span class="stmt-line stmt-extra">' + clueHtml(clue.extra.text) + "</span>"
                : clueHtml(clue.text);
            }
          } else {
            stmtCls += " unverified";
            polCls = "unknown";
            polText = isDouble ? "2× Truth or lie" : "Truth or lie";
            bodyHtml = isDouble
              ? '<span class="stmt-line">' + clueHtml(clue.text) + '</span><span class="stmt-line stmt-extra">' + clueHtml(clue.extra.text) + "</span>"
              : clueHtml(clue.text);
          }
          html += '<div class="' + stmtCls + '" data-dim="' + i + '" tabindex="0" aria-pressed="' + (state.dimmed[i] ? "true" : "false") + '" aria-label="' + (state.dimmed[i] ? "Restore" : "Dim") + " " + esc(p.name) + '\'s statement">' +
            '<span class="pol ' + polCls + '">' + polText + "</span>" +
            bodyHtml +
            "</div>";
        }
        html += "</div>";
      }
    }
    boardEl.innerHTML = html;
    pinMenu = null;
  }

  function renderAction() {
    if (isGated()) {
      actionEl.innerHTML = '<p class="note" id="note" aria-live="polite"></p>';
      return;
    }
    actionEl.innerHTML = '<p class="note" id="note" aria-live="polite">' + esc(noteText) + "</p>";
  }

  function renderVerdict() {
    if (!verdictEl) return;
    var i = state ? state.selected : null;
    if (i == null || state.marks[i] || state.won) {
      if (verdictEl.open && verdictEl.close) verdictEl.close();
      verdictEl.innerHTML = "";
      return;
    }
    var p = puzzlePeople()[i];
    var quoteHtml = "";
    if (state.visible[i] && state.puzzle.clues[i] && !state.puzzle.clues[i].aside) {
      var vc = state.puzzle.clues[i];
      if (vc.extra) {
        quoteHtml = '<p class="verdict-quote">“' + esc(vc.text) + '”<br>“' + esc(vc.extra.text) + "”</p>";
      } else {
        quoteHtml = '<p class="verdict-quote">“' + esc(vc.text) + "”</p>";
      }
    }
    verdictEl.innerHTML =
      '<h2 id="verdict-title">' + esc(p.name) + "</h2>" +
      '<p class="verdict-meta">' + esc(p.job + " · " + Clues.COLS[p.col] + (p.row + 1)) + "</p>" +
      quoteHtml +
      '<div class="choices">' +
      '<button type="button" class="choice inn" data-mark="innocent">Innocent</button>' +
      '<button type="button" class="choice crim" data-mark="criminal">Criminal</button>' +
      "</div>" +
      '<p class="verdict-err" aria-live="polite">' + esc(verdictErr) + "</p>" +
      '<button type="button" class="close" id="verdict-close">Cancel</button>';
  }

  function openVerdict(i) {
    if (!state || isGated() || i < 0 || i >= N || state.marks[i] || state.won) return;
    lastNav = i;
    state.selected = i;
    verdictErr = "";
    if (state.lastPopped === i) {
      state.lastPopped = null;
      renderBoard();
    }
    renderVerdict();
    if (verdictEl && !verdictEl.open && verdictEl.showModal) {
      try { verdictEl.showModal(); } catch (e) { }
    }
  }

  function closeVerdict() {
    verdictErr = "";
    if (state) state.selected = null;
    if (verdictEl && verdictEl.open && verdictEl.close) verdictEl.close();
  }

  function resultBits() {
    return [
      state.mistakes === 0 ? "no mistakes" : state.mistakes + (state.mistakes === 1 ? " mistake" : " mistakes"),
      state.nudges === 0 ? "no nudges" : state.nudges + (state.nudges === 1 ? " nudge" : " nudges"),
      formatTime(elapsed())
    ];
  }

  function dateLabel(puzzle) {
    var tier = puzzle.difficulty && puzzle.difficulty.tier ? " · " + puzzle.difficulty.tier : "";
    return puzzle.label + tier;
  }

  function shareGridRows() {
    var rows = [];
    var r, c, i, line;
    for (r = 0; r < 4; r++) {
      line = "";
      for (c = 0; c < 4; c++) {
        i = r * 4 + c;
        var n = state.cellNudges[i] || 0;
        var m = state.cellMistakes[i] || 0;
        if (n >= 3) line += "🟥";
        else if (n === 2 || m > 0) line += "🟧";
        else if (n === 1) line += "🟨";
        else line += "🟩";
      }
      rows.push(line);
    }
    return rows;
  }

  function shareText() {
    var rows = shareGridRows();
    var url = "https://kellensun.com/cluesbykellen/";
    if (state.puzzle.practice) {
      url += "?p=" + encodeURIComponent(state.puzzle.practiceTier) + "&s=" + state.puzzle.seed;
    } else if (state.puzzle.ymd !== Clues.todayYmd()) {
      url += "?d=" + state.puzzle.ymd;
    }
    return [
      "Clues by Kellen",
      dateLabel(state.puzzle),
      rows.join("\n"),
      resultBits().join(" · "),
      url
    ].join("\n");
  }

  function renderWin() {
    var resultBtn = document.getElementById("result-btn");
    if (resultBtn) resultBtn.hidden = !state.won;
    if (!state.won) {
      if (winEl && winEl.open && winEl.close) winEl.close();
      winEl.innerHTML = "";
      return;
    }
    var extraBtn = state.puzzle.practice
      ? '<button type="button" class="tool" id="win-next">New puzzle</button>'
      : "";
    winEl.innerHTML =
      '<h2 id="win-title">Settled</h2>' +
      '<p class="win-date">' + esc(dateLabel(state.puzzle)) + "</p>" +
      '<div class="win-grid" aria-label="Result grid">' + esc(shareGridRows().join("\n")) + "</div>" +
      '<p class="win-stats">' + esc(resultBits().join(" · ")) + "</p>" +
      '<div class="win-actions">' +
      '<button type="button" class="share" id="share">Copy result</button>' +
      extraBtn +
      '<button type="button" class="close" id="win-close">Close</button>' +
      "</div>";
  }

  function openWin() {
    if (!state || !state.won || !winEl) return;
    renderWin();
    if (!winEl.open && winEl.showModal) {
      try { winEl.showModal(); } catch (e) { }
    }
  }

  function renderDays() {
    if (state.puzzle.practice) {
      var tierLabel = (Clues.TIER_BANDS && Clues.TIER_BANDS[state.puzzle.practiceTier])
        ? Clues.TIER_BANDS[state.puzzle.practiceTier].label
        : state.puzzle.practiceTier;
      daysEl.innerHTML =
        '<button type="button" class="link-btn" id="next-practice">New ' + esc(tierLabel.toLowerCase()) + " puzzle</button>" +
        '<span class="sep">·</span><button type="button" class="link-btn" id="switch-practice">Change tier</button>' +
        '<span class="sep">·</span><a href="/cluesbykellen/">Today’s puzzle</a>';
      return;
    }
    var today = Clues.todayYmd();
    var ymd = state.puzzle.ymd;
    var prev = Clues.addDays(ymd, -1);
    var next = Clues.addDays(ymd, 1);
    var html = '<a href="?d=' + prev + '">' + (ymd === today ? "Yesterday" : "Previous day") + "</a>";
    if (next <= today) html += '<span class="sep">·</span><a href="?d=' + next + '">Next day</a>';
    if (ymd !== today) html += '<span class="sep">·</span><a href="/cluesbykellen/">Today</a>';
    html += '<span class="sep">·</span><span>New puzzle at midnight, New York</span>';
    html += '<span class="sep">·</span><button type="button" class="link-btn" id="practice-btn">Practice</button>';
    daysEl.innerHTML = html;
  }

  function isGated() {
    if (!state || state.started || state.won || state.puzzle.practice) return false;
    return state.puzzle.ymd === Clues.todayYmd();
  }

  function startPuzzle() {
    if (!state || state.started || state.won) return;
    begin();
    save();
    render();
  }

  function pinCounts() {
    var top = 0;
    var bot = 0;
    if (!state || !state.pins) return { top: 0, bot: 0 };
    var keys = Object.keys(state.pins);
    for (var k = 0; k < keys.length; k++) {
      var pair = state.pins[keys[k]];
      if (!pair) continue;
      if (pair[0]) top++;
      if (pair[1]) bot++;
    }
    return { top: top, bot: bot };
  }

  function renderGate() {
    var gated = isGated();
    if (boardWrapEl) {
      if (gated) boardWrapEl.classList.add("gated");
      else boardWrapEl.classList.remove("gated");
    }
    if (boardEl && boardEl.setAttribute) {
      if (gated) boardEl.setAttribute("aria-hidden", "true");
      else if (boardEl.removeAttribute) boardEl.removeAttribute("aria-hidden");
    }
    if (startGateEl) startGateEl.hidden = !gated;
    if (startTitleEl && state) startTitleEl.textContent = dateLabel(state.puzzle);
  }

  function renderTagTools() {
    var wrap = document.getElementById("tag-tools");
    var singleBtn = document.getElementById("clear-tags-btn");
    var splitWrap = document.getElementById("clear-tags-split");
    if (!wrap) return;
    var c = pinCounts();
    if (!c.top && !c.bot) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    var both = c.top > 0 && c.bot > 0;
    if (singleBtn) singleBtn.hidden = both;
    if (splitWrap) splitWrap.hidden = !both;
  }

  function render() {
    if (eyebrowEl) eyebrowEl.textContent = state.puzzle.practice ? "Practice" : "Daily puzzle";
    dateEl.textContent = dateLabel(state.puzzle);
    document.title = "Clues by Kellen — " + dateLabel(state.puzzle);
    statsEl.textContent = statsText();
    renderBoard();
    renderGate();
    renderAction();
    renderVerdict();
    renderWin();
    renderDays();
    var nudgeBtn = document.getElementById("nudge-btn");
    if (nudgeBtn) nudgeBtn.disabled = !!state.won || isGated();
    renderTagTools();
  }

  function focusCard(i) {
    if (i < 0 || i >= N) return;
    lastNav = i;
    if (state.lastPopped === i) state.lastPopped = null;
    var head = boardEl.querySelector ? boardEl.querySelector('.head[data-i="' + i + '"]') : null;
    if (head && head.focus) {
      try { head.focus({ preventScroll: true }); } catch (e) { head.focus(); }
    }
    flashCard(i);
  }

  function flashCard(i) {
    if (i < 0 || i >= N) return;
    lastNav = i;
    var card = boardEl.querySelector ? boardEl.querySelector('.card[data-i="' + i + '"]') : null;
    if (!card) return;
    if (flashTimers[i]) clearTimeout(flashTimers[i]);
    card.classList.remove("flash");
    void card.offsetWidth;
    card.classList.add("flash");
    if (card.scrollIntoView) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashTimers[i] = setTimeout(function () {
      card.classList.remove("flash");
      delete flashTimers[i];
    }, 580);
  }

  function bounceJob(job) {
    if (!state || !job) return;
    var people = puzzlePeople();
    for (var i = 0; i < N; i++) {
      if (people[i].job !== job) continue;
      var card = boardEl.querySelector ? boardEl.querySelector('.card[data-i="' + i + '"]') : null;
      if (!card) continue;
      if (flashTimers["b:" + i]) clearTimeout(flashTimers["b:" + i]);
      card.classList.remove("bounce");
      void card.offsetWidth;
      card.classList.add("bounce");
      (function (el, key) {
        flashTimers[key] = setTimeout(function () {
          el.classList.remove("bounce");
          delete flashTimers[key];
        }, 620);
      })(card, "b:" + i);
    }
  }

  function toggleJob(job) {
    if (!state || !job) return;
    bounceJob(job);
  }

  function setPin(i, slot, color) {
    if (!state || i < 0 || i >= N || state.marks[i]) return;
    var s = slot === 1 ? 1 : 0;
    closePinMenu();
    var cur = state.pins[i] ? [state.pins[i][0] || "", state.pins[i][1] || ""] : ["", ""];
    cur[s] = color && PIN_KEYS.indexOf(color) >= 0 ? color : "";
    if (cur[0] || cur[1]) state.pins[i] = cur;
    else delete state.pins[i];
    save();
    render();
  }

  function togglePinColor(i, slot, color) {
    if (!state || i < 0 || i >= N || state.marks[i]) return;
    var s = slot === 1 ? 1 : 0;
    var pair = state.pins[i] || ["", ""];
    setPin(i, s, pair[s] === color ? "" : color);
  }

  function digitFromKey(e) {
    if (e.code) {
      var m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      if (m) return Number(m[1]);
    }
    if (e.key && e.key.length === 1) {
      if (e.key >= "0" && e.key <= "9") return Number(e.key);
      var shifted = ")!@#$%^&*(";
      var si = shifted.indexOf(e.key);
      if (si >= 0) return si;
    }
    return -1;
  }

  function cyclePin(i, slot) {
    if (!state || i < 0 || i >= N || state.marks[i]) return;
    var s = slot === 1 ? 1 : 0;
    var pair = state.pins[i] || ["", ""];
    var cur = pair[s] || "";
    var idx = PIN_ORDER.indexOf(cur);
    setPin(i, s, PIN_ORDER[(idx + 1) % PIN_ORDER.length]);
  }

  function clearPinsSlot(slot) {
    if (!state) return;
    closePinMenu();
    if (slot == null) {
      state.pins = {};
    } else {
      var s = slot === 1 ? 1 : 0;
      var keys = Object.keys(state.pins);
      for (var k = 0; k < keys.length; k++) {
        var pair = state.pins[keys[k]];
        if (!pair) continue;
        pair[s] = "";
        if (!pair[0] && !pair[1]) delete state.pins[keys[k]];
      }
    }
    save();
    render();
  }

  function closePinMenu() {
    if (boardEl && boardEl.querySelectorAll) {
      var menus = boardEl.querySelectorAll(".pin-menu");
      for (var k = 0; k < menus.length; k++) if (menus[k].remove) menus[k].remove();
    }
    pinMenu = null;
    pinDrag = null;
  }

  function openPinMenu(i, slot) {
    if (!state || i < 0 || i >= N || state.marks[i]) return;
    var s = slot === 1 ? 1 : 0;
    closePinMenu();
    var card = boardEl.querySelector ? boardEl.querySelector('.card[data-i="' + i + '"]') : null;
    if (!card || !document.createElement) return;
    var pair = state.pins[i] || ["", ""];
    var cur = pair[s] || "";
    var menu = document.createElement("div");
    menu.className = "pin-menu" + (s === 1 ? " pin-menu-bot" : "");
    menu.dataset.for = String(i);
    menu.dataset.slot = String(s);
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", (s === 1 ? "Bottom" : "Top") + " tag color for " + puzzleNames()[i]);
    menu.innerHTML = PIN_CHOICES.map(function (c) {
      var isCur = c === cur ? " current" : "";
      var label = c ? PIN_LABELS[c] : "Clear tag";
      var inner = c ? "" : "×";
      return '<button type="button" class="pin-opt' + isCur + '" data-pick="' + c + '" data-for="' + i + '" data-slot="' + s + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + inner + "</button>";
    }).join("");
    card.appendChild(menu);
    pinMenu = { idx: i, slot: s };
  }

  function setRefMask(mask) {
    if (!boardEl || !boardEl.querySelectorAll) return;
    var cards = boardEl.querySelectorAll(".card");
    var idx, card;
    for (idx = 0; idx < cards.length; idx++) {
      card = cards[idx];
      var ci = Number(card.dataset.i);
      if (mask && (mask & (1 << ci))) card.classList.add("hl-ref");
      else card.classList.remove("hl-ref");
    }
  }

  function toggleDim(i) {
    if (!state.marks[i] && !state.visible[i]) return;
    if (state.dimmed[i]) delete state.dimmed[i];
    else state.dimmed[i] = true;
    save();
    render();
    var box = boardEl.querySelector('.statement[data-dim="' + i + '"]');
    if (box) box.focus();
  }

  function mark(type) {
    var i = state.selected;
    if (i == null || state.marks[i] || state.won) return;
    var legal = Clues.forcedType(state.possible, i);
    if (legal !== type) {
      var stamp = i + ":" + type;
      var now = Date.now();
      if (stamp === lastMissKey && now - lastMissAt < 450) return;
      lastMissKey = stamp;
      lastMissAt = now;
      begin();
      state.mistakes++;
      state.cellMistakes[i] = (state.cellMistakes[i] || 0) + 1;
      verdictErr = "Not proved yet. That is mistake " + state.mistakes + ". A refusal is not a verdict.";
      setNote(verdictErr);
      save();
      render();
      var shakeEl = verdictEl && verdictEl.open ? verdictEl : actionEl;
      shakeEl.classList.remove("shake");
      void shakeEl.offsetWidth;
      shakeEl.classList.add("shake");
      return;
    }
    begin();
    verdictErr = "";
    var already = !!state.visible[i];
    var clue = state.puzzle.clues[i];
    state.marks[i] = type;
    delete state.pins[i];
    state.order.push(i);
    if (clue && !clue.aside) state.visible[i] = true;
    state.lastPopped = null;
    state.selected = null;
    lastNav = i;
    if (verdictEl && verdictEl.open && verdictEl.close) verdictEl.close();
    state.possible = Clues.applyMark(state.possible, i, type, clue, already);
    if (state.nudgeTarget === i || (state.nudgeClues && state.nudgeClues.length)) {
      state.nudgeTarget = null;
      state.nudgeClues = [];
      state.nudgeLevel = 0;
    }
    if (!state.possible.length) {
      setNote("These statements contradicted each other. Clear the day and reload.");
      save();
      render();
      return;
    }
    var popped = absorbPops(state);
    if (popped.length) state.lastPopped = popped[popped.length - 1];
    state.won = state.marks.every(Boolean);
    if (state.won) {
      pause();
      state.won = true;
      setNote("The grid is settled.");
    } else {
      setNote(popped.length ? formatList(popped) + " spoke up." : "");
    }
    save();
    render();
    if (state.won) {
      openWin();
    } else {
      var card = boardEl.querySelector('.card[data-i="' + i + '"]');
      if (card && card.scrollIntoView) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function settledOptions() {
    var out = [];
    var i, t;
    for (i = 0; i < N; i++) {
      if (state.marks[i]) continue;
      t = Clues.forcedType(state.possible, i);
      if (t) out.push({ i: i, t: t });
    }
    return out;
  }

  function nudge() {
    if (state.won) return;
    var options = settledOptions();
    if (!options.length) {
      setNote("Nobody is settled yet.");
      render();
      return;
    }
    begin();
    var current = null;
    var n;
    for (n = 0; n < options.length; n++) if (options[n].i === state.nudgeTarget) current = options[n];
    if (current && state.nudgeLevel >= 3) {
      lastNav = current.i;
      setNote(puzzleNames()[current.i] + " is " + (current.t === "criminal" ? "a criminal" : "innocent") + ".");
      render();
      flashCard(current.i);
      return;
    }
    if (current && state.nudgeLevel === 2) {
      state.nudgeLevel = 3;
      state.nudges++;
      state.cellNudges[current.i] = Math.max(state.cellNudges[current.i] || 0, 3);
      lastNav = current.i;
      setNote(puzzleNames()[current.i] + " is " + (current.t === "criminal" ? "a criminal" : "innocent") + ".");
      save();
      render();
      flashCard(current.i);
      return;
    }
    if (current && state.nudgeLevel === 1) {
      state.nudgeLevel = 2;
      state.nudges++;
      state.cellNudges[current.i] = Math.max(state.cellNudges[current.i] || 0, 2);
      lastNav = current.i;
      setNote("Those statements settle " + puzzleNames()[current.i] + ".");
      save();
      render();
      flashCard(current.i);
      return;
    }
    // Tier 1: pick the settled target with the smallest minimal clue subset and highlight those clues
    var pick = options[0];
    var bestClues = null;
    if (Clues.hintClues) {
      for (n = 0; n < options.length; n++) {
        var subset = Clues.hintClues(state.puzzle, state.marks, state.visible, options[n].i);
        if (!bestClues || (subset.length > 0 && subset.length < bestClues.length)) {
          bestClues = subset;
          pick = options[n];
          if (bestClues.length === 1) break;
        }
      }
    }
    state.nudgeTarget = pick.i;
    state.nudgeClues = bestClues || [];
    state.nudgeLevel = 1;
    state.nudges++;
    state.cellNudges[pick.i] = Math.max(state.cellNudges[pick.i] || 0, 1);
    if (state.nudgeClues.length === 1) {
      setNote("Look closely at " + puzzleNames()[state.nudgeClues[0]] + "’s statement.");
    } else if (state.nudgeClues.length > 1 && state.nudgeClues.length <= 3) {
      setNote("Look closely at the statements from " + formatList(state.nudgeClues) + ".");
    } else {
      setNote("Combine the highlighted statements.");
    }
    save();
    render();
  }

  function copyResult() {
    var text = shareText();
    var btn = document.getElementById("share");
    function done(ok) {
      if (btn) btn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(function () { if (btn) btn.textContent = "Copy result"; }, 1600);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function openHelp() {
    if (!helpEl.open) {
      pause();
      helpEl.showModal();
    }
  }

  function openPractice() {
    if (!practiceEl || practiceEl.open) return;
    pause();
    if (practiceEl.showModal) {
      try { practiceEl.showModal(); } catch (e) { }
    }
  }

  function loadPractice(tier, seed) {
    if (practiceEl && practiceEl.open && practiceEl.close) practiceEl.close();
    if (winEl && winEl.open && winEl.close) winEl.close();
    if (verdictEl && verdictEl.open && verdictEl.close) verdictEl.close();
    pause();
    var label = (Clues.TIER_BANDS && Clues.TIER_BANDS[tier]) ? Clues.TIER_BANDS[tier].label.toLowerCase() : tier;
    statusEl.textContent = "Setting a " + label + " practice grid…";
    statusEl.hidden = false;
    app.hidden = true;
    setTimeout(function () {
      var puzzle;
      try {
        puzzle = Clues.generatePractice(tier, seed);
      } catch (err) {
        statusEl.textContent = "Could not build a practice grid.";
        return;
      }
      if (typeof history !== "undefined" && history.replaceState) {
        try { history.replaceState(null, "", "?p=" + encodeURIComponent(puzzle.practiceTier) + "&s=" + puzzle.seed); } catch (e) { }
      }
      mountPuzzle(puzzle, false);
    }, 20);
  }

  function mountPuzzle(puzzle, checkFirstVisit) {
    state = restore(puzzle);
    if (state.won) setNote("The grid is settled.");
    else if (state.order.length) setNote("");
    else setNote(openingNote(puzzle));
    statusEl.hidden = true;
    app.hidden = false;
    var firstVisit = checkFirstVisit && !storageGet("cluesbykellen:seen");
    if (!state.started && !state.won && (puzzle.practice || puzzle.ymd !== Clues.todayYmd()) && !firstVisit) {
      begin();
    }
    render();
    if (firstVisit) {
      storageSet("cluesbykellen:seen", "1");
      try { openHelp(); } catch (e) { }
    }
  }

  function onKey(e) {
    if (!state || (helpEl && helpEl.open) || (winEl && winEl.open) || (practiceEl && practiceEl.open)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    if (isGated()) {
      if (e.key === "?") openHelp();
      return;
    }
    if (verdictEl && verdictEl.open) {
      if (e.key === "i" || e.key === "I") { e.preventDefault(); mark("innocent"); }
      else if (e.key === "c" || e.key === "C") { e.preventDefault(); mark("criminal"); }
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      var col = lastNav % 4;
      var row = (lastNav / 4) | 0;
      if (e.key === "ArrowLeft") col = (col + 3) % 4;
      if (e.key === "ArrowRight") col = (col + 1) % 4;
      if (e.key === "ArrowUp") row = (row + 3) % 4;
      if (e.key === "ArrowDown") row = (row + 1) % 4;
      focusCard(row * 4 + col);
      return;
    }
    if (e.key === "i" || e.key === "I") {
      if (!state.marks[lastNav]) { e.preventDefault(); state.selected = lastNav; mark("innocent"); }
      return;
    }
    if (e.key === "c" || e.key === "C") {
      if (!state.marks[lastNav]) { e.preventDefault(); state.selected = lastNav; mark("criminal"); }
      return;
    }
    var digit = digitFromKey(e);
    if (digit >= 0) {
      var tagIdx = hoveredCard != null ? hoveredCard : lastNav;
      if (tagIdx != null && !state.marks[tagIdx]) {
        e.preventDefault();
        var slot = e.shiftKey ? 1 : 0;
        if (digit === 0) setPin(tagIdx, slot, "");
        else togglePinColor(tagIdx, slot, PIN_KEYS[digit - 1]);
      }
      return;
    }
    if (e.key === "t" || e.key === "T") {
      var cycIdx = hoveredCard != null ? hoveredCard : lastNav;
      if (!state.marks[cycIdx]) { e.preventDefault(); cyclePin(cycIdx, e.shiftKey ? 1 : 0); }
      return;
    }
    if (e.key === "Escape") {
      if (pinMenu != null) {
        e.preventDefault();
        closePinMenu();
        return;
      }
      if (state.hlJob) {
        e.preventDefault();
        state.hlJob = null;
        render();
        return;
      }
    }
    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      nudge();
    }
    if (e.key === "?") openHelp();
  }

  function boot() {
    var prac = chosenPractice();
    var puzzle;
    if (prac) {
      try {
        puzzle = Clues.generatePractice(prac.tier, prac.seed || undefined);
      } catch (err) {
        statusEl.textContent = "Practice grid could not be built.";
        return;
      }
      if (!prac.seed && typeof history !== "undefined" && history.replaceState) {
        try { history.replaceState(null, "", "?p=" + encodeURIComponent(puzzle.practiceTier) + "&s=" + puzzle.seed); } catch (e) { }
      }
      mountPuzzle(puzzle, true);
      return;
    }
    var ymd = chosenYmd();
    try {
      puzzle = Clues.generate(Clues.seedFromYmd(ymd));
    } catch (err) {
      statusEl.textContent = "Today’s grid could not be built.";
      return;
    }
    mountPuzzle(puzzle, true);
  }

  var resultBtn = document.getElementById("result-btn");
  if (resultBtn) resultBtn.addEventListener("click", openWin);
  var startBtn = document.getElementById("start-btn");
  if (startBtn) startBtn.addEventListener("click", startPuzzle);
  var clearTagsBtn = document.getElementById("clear-tags-btn");
  if (clearTagsBtn) clearTagsBtn.addEventListener("click", function () { clearPinsSlot(null); });
  var clearTopBtn = document.getElementById("clear-top-btn");
  if (clearTopBtn) clearTopBtn.addEventListener("click", function () { clearPinsSlot(0); });
  var clearBotBtn = document.getElementById("clear-bot-btn");
  if (clearBotBtn) clearBotBtn.addEventListener("click", function () { clearPinsSlot(1); });
  document.getElementById("help-btn").addEventListener("click", openHelp);
  document.getElementById("help-close").addEventListener("click", function () { helpEl.close(); });
  helpEl.addEventListener("click", function (e) { if (e.target === helpEl) helpEl.close(); });
  helpEl.addEventListener("close", function () {
    if (!state || state.won || document.hidden) return;
    if (state.started) {
      state.running = true;
      state.runningSince = Date.now();
    } else if (state.puzzle.practice || state.puzzle.ymd !== Clues.todayYmd()) {
      begin();
      render();
    }
  });
  if (practiceEl) {
    practiceEl.addEventListener("click", function (e) {
      if (e.target === practiceEl || (e.target && e.target.id === "practice-close")) {
        if (practiceEl.close) practiceEl.close();
        return;
      }
      var btn = e.target.closest ? e.target.closest("[data-tier]") : null;
      if (btn && btn.dataset.tier) loadPractice(btn.dataset.tier);
    });
    practiceEl.addEventListener("close", function () {
      if (!state || state.won || document.hidden) return;
      if (state.started) {
        state.running = true;
        state.runningSince = Date.now();
      }
    });
  }
  daysEl.addEventListener("click", function (e) {
    if (!state || !e.target) return;
    if (e.target.id === "practice-btn" || e.target.id === "switch-practice") {
      openPractice();
    } else if (e.target.id === "next-practice" && state.puzzle.practice) {
      loadPractice(state.puzzle.practiceTier);
    }
  });
  document.getElementById("nudge-btn").addEventListener("click", function () { if (state && !isGated()) nudge(); });

  boardEl.addEventListener("pointerdown", function (e) {
    var pin = e.target.closest ? e.target.closest(".pin") : null;
    if (!pin || !state) return;
    if (e.button && e.button !== 0) return;
    var idx = Number(pin.dataset.pin);
    var slot = Number(pin.dataset.slot) === 1 ? 1 : 0;
    if (state.marks[idx]) return;
    e.preventDefault();
    var wasOpen = pinMenu && pinMenu.idx === idx && pinMenu.slot === slot;
    if (!wasOpen) openPinMenu(idx, slot);
    pinDrag = { idx: idx, slot: slot, closeOnTap: wasOpen, hotOpt: null };
  });

  document.addEventListener("pointermove", function (e) {
    if (!pinDrag || !document.elementFromPoint) return;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var opt = el && el.closest ? el.closest(".pin-opt") : null;
    if (pinDrag.hotOpt && pinDrag.hotOpt !== opt) pinDrag.hotOpt.classList.remove("hot");
    if (opt && Number(opt.dataset.for) === pinDrag.idx && Number(opt.dataset.slot) === pinDrag.slot) {
      opt.classList.add("hot");
      pinDrag.hotOpt = opt;
    } else {
      pinDrag.hotOpt = null;
    }
  });

  document.addEventListener("pointerup", function (e) {
    if (!pinDrag) return;
    var drag = pinDrag;
    pinDrag = null;
    var el = document.elementFromPoint ? document.elementFromPoint(e.clientX, e.clientY) : null;
    var opt = (el && el.closest ? el.closest(".pin-opt") : null) || drag.hotOpt;
    if (opt && Number(opt.dataset.for) === drag.idx && Number(opt.dataset.slot) === drag.slot) {
      suppressPinClickUntil = Date.now() + 250;
      setPin(drag.idx, drag.slot, opt.dataset.pick);
      return;
    }
    if (drag.closeOnTap) {
      suppressPinClickUntil = Date.now() + 250;
      closePinMenu();
    } else {
      suppressPinClickUntil = Date.now() + 250;
    }
  });

  boardEl.addEventListener("click", function (e) {
    var opt = e.target.closest(".pin-opt");
    if (opt) {
      setPin(Number(opt.dataset.for), Number(opt.dataset.slot), opt.dataset.pick);
      return;
    }
    var pin = e.target.closest(".pin");
    if (pin) {
      if (Date.now() < suppressPinClickUntil) return;
      var pinIdx = Number(pin.dataset.pin);
      var pinSlot = Number(pin.dataset.slot) === 1 ? 1 : 0;
      if (pinMenu && pinMenu.idx === pinIdx && pinMenu.slot === pinSlot) closePinMenu();
      else openPinMenu(pinIdx, pinSlot);
      return;
    }
    if (pinMenu != null) closePinMenu();
    var link = e.target.closest(".who-link");
    if (link) {
      flashCard(Number(link.dataset.i));
      return;
    }
    var jobLink = e.target.closest(".job-link");
    if (jobLink && jobLink.dataset.job) {
      bounceJob(jobLink.dataset.job);
      return;
    }
    var statement = e.target.closest(".statement");
    if (statement) {
      toggleDim(Number(statement.dataset.dim));
      return;
    }
    var jobEl = e.target.closest(".job");
    var head = e.target.closest(".head") || e.target.closest(".card");
    if (!head) return;
    var idx = Number(head.dataset.i);
    if (jobEl && jobEl.dataset.job) {
      var now = Date.now();
      if (lastJobClick.job === jobEl.dataset.job && now - lastJobClick.at < 450) {
        if (jobClickTimer) { clearTimeout(jobClickTimer); jobClickTimer = 0; }
        lastJobClick = { job: "", at: 0 };
        bounceJob(jobEl.dataset.job);
        return;
      }
      lastJobClick = { job: jobEl.dataset.job, at: now };
      if (!state.marks[idx]) {
        if (jobClickTimer) clearTimeout(jobClickTimer);
        jobClickTimer = setTimeout(function () {
          jobClickTimer = 0;
          openVerdict(idx);
        }, 320);
        return;
      }
      flashCard(idx);
      return;
    }
    lastJobClick = { job: "", at: 0 };
    if (jobClickTimer) { clearTimeout(jobClickTimer); jobClickTimer = 0; }
    if (state.marks[idx]) {
      flashCard(idx);
      return;
    }
    openVerdict(idx);
  });

  boardEl.addEventListener("contextmenu", function (e) {
    var card = e.target.closest(".card");
    if (!card || !state) return;
    var idx = Number(card.dataset.i);
    if (state.marks[idx]) return;
    e.preventDefault();
    var pair = state.pins[idx] || ["", ""];
    openPinMenu(idx, pair[0] && !pair[1] ? 1 : 0);
  });

  document.addEventListener("click", function (e) {
    if (pinMenu == null) return;
    if (e.target && e.target.closest && (e.target.closest(".pin-menu") || e.target.closest(".pin"))) return;
    closePinMenu();
  });

  boardEl.addEventListener("mouseover", function (e) {
    if (!state) return;
    var card = e.target.closest ? e.target.closest(".card") : null;
    hoveredCard = card ? Number(card.dataset.i) : null;
    var stmt = e.target.closest ? e.target.closest(".statement") : null;
    if (!stmt) { setRefMask(0); return; }
    var idx = Number(stmt.dataset.dim);
    setRefMask(Clues.clueTargets ? Clues.clueTargets(state.puzzle.clues[idx]) : 0);
  });

  boardEl.addEventListener("mouseleave", function () {
    hoveredCard = null;
    setRefMask(0);
  });

  boardEl.addEventListener("focusin", function (e) {
    if (!state) return;
    var stmt = e.target.closest ? e.target.closest(".statement") : null;
    if (!stmt) { setRefMask(0); return; }
    var idx = Number(stmt.dataset.dim);
    setRefMask(Clues.clueTargets ? Clues.clueTargets(state.puzzle.clues[idx]) : 0);
  });

  boardEl.addEventListener("focusout", function () { setRefMask(0); });

  boardEl.addEventListener("keydown", function (e) {
    var statement = e.target && e.target.closest ? e.target.closest(".statement") : null;
    if (!statement || e.target !== statement) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    toggleDim(Number(statement.dataset.dim));
  });

  actionEl.addEventListener("click", function (e) {
    var link = e.target.closest(".who-link");
    if (link) { flashCard(Number(link.dataset.i)); return; }
    var choice = e.target.closest("[data-mark]");
    if (choice) mark(choice.dataset.mark);
  });

  if (verdictEl) {
    verdictEl.addEventListener("click", function (e) {
      if (e.target === verdictEl || (e.target && e.target.id === "verdict-close")) {
        closeVerdict();
        return;
      }
      var choice = e.target.closest ? e.target.closest("[data-mark]") : null;
      if (choice) mark(choice.dataset.mark);
    });
    verdictEl.addEventListener("close", function () {
      verdictErr = "";
      if (state) state.selected = null;
    });
  }

  winEl.addEventListener("click", function (e) {
    if (e.target === winEl || (e.target && e.target.id === "win-close")) {
      if (winEl.close) winEl.close();
      return;
    }
    if (e.target && e.target.id === "win-next" && state && state.puzzle.practice) {
      loadPractice(state.puzzle.practiceTier);
      return;
    }
    if (e.target && e.target.id === "share") copyResult();
  });

  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", function () {
    if (!state) return;
    if (document.hidden) {
      pause();
      save();
    } else if (state.started && !state.won) {
      state.running = true;
      state.runningSince = Date.now();
    }
  });
  window.addEventListener("pagehide", function () { if (state) save(); });
  setInterval(function () {
    if (state && state.started && !state.won) statsEl.textContent = statsText();
  }, 1000);

  boot();
})();
