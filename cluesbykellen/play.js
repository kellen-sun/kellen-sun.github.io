(function () {
  "use strict";

  var N = 16;
  var app = document.getElementById("app");
  var statusEl = document.getElementById("status");
  var dateEl = document.getElementById("date");
  var statsEl = document.getElementById("stats");
  var boardEl = document.getElementById("board");
  var jobsEl = document.getElementById("jobs");
  var actionEl = document.getElementById("action");
  var winEl = document.getElementById("win");
  var daysEl = document.getElementById("days");
  var helpEl = document.getElementById("help");
  var noteText = "";
  var resetArmed = false;
  var resetTimer = 0;
  var lastMissAt = 0;
  var lastMissKey = "";
  var state = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function storageDel(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  function validYmd(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var parts = s.split("-").map(Number);
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
  }

  function chosenYmd() {
    var today = Clues.todayYmd();
    var param = "";
    try { param = new URLSearchParams(location.search).get("d") || ""; } catch (e) { param = ""; }
    if (!validYmd(param) || param > today) return today;
    return param;
  }

  function keyFor(ymd) {
    return "cluesbykellen:" + Clues.VERSION + ":" + ymd;
  }

  function clueHtml(text) {
    var safe = esc(text);
    var names = Clues.NAMES.slice().sort(function (a, b) { return b.length - a.length; });
    var re = new RegExp("\\b(" + names.join("|") + ")\\b", "g");
    return safe.replace(re, function (name) {
      var i = Clues.NAMES.indexOf(name);
      return '<button type="button" class="who-link" data-i="' + i + '">' + esc(name) + "</button>";
    });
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
    var i, pop, clue, who;
    who = null;
    for (i = 0; i < pops.length; i++) {
      pop = pops[i];
      if (solved < pop.after) continue;
      if (st.visible[pop.person] || st.marks[pop.person]) continue;
      clue = st.puzzle.clues[pop.person];
      if (!clue || clue.aside) continue;
      st.visible[pop.person] = true;
      st.possible = Clues.applyBiconditional(st.possible, pop.person, clue);
      who = pop.person;
    }
    return who;
  }

  function fresh(puzzle) {
    var marks = [];
    var visible = {};
    var face = puzzle.faceUp || [];
    var i;
    for (i = 0; i < N; i++) marks.push(null);
    for (i = 0; i < face.length; i++) visible[face[i]] = true;
    return {
      puzzle: puzzle,
      possible: Clues.openingPossible(puzzle),
      marks: marks,
      visible: visible,
      order: [],
      mistakes: 0,
      nudges: 0,
      nudgeTarget: null,
      nudgeLevel: 0,
      dimmed: {},
      selected: null,
      started: false,
      running: false,
      elapsedBase: 0,
      runningSince: 0,
      won: false
    };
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
    storageSet(keyFor(state.puzzle.ymd), JSON.stringify({
      moves: moves,
      mistakes: state.mistakes,
      nudges: state.nudges,
      elapsed: state.started ? state.elapsedBase : 0,
      started: state.started,
      won: state.won,
      dimmed: Object.keys(state.dimmed).filter(function (k) { return state.dimmed[k]; }).map(Number)
    }));
  }

  function restore(puzzle) {
    var next = fresh(puzzle);
    var raw = storageGet(keyFor(puzzle.ymd));
    if (!raw) return next;
    var data;
    try { data = JSON.parse(raw); } catch (e) { return next; }
    if (!data || !Array.isArray(data.moves)) return next;
    var i;
    for (i = 0; i < data.moves.length; i++) {
      var move = data.moves[i];
      if (!move || move.i === puzzle.start || next.marks[move.i]) break;
      if (Clues.forcedType(next.possible, move.i) !== move.t) break;
      next.marks[move.i] = move.t;
      next.order.push(move.i);
      next.possible = Clues.applyType(next.possible, move.i, move.t, puzzle.clues[move.i]);
      if (!next.possible.length) break;
    }
    next.mistakes = Number(data.mistakes) || 0;
    next.nudges = Number(data.nudges) || 0;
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
        if (next.marks[idx]) next.dimmed[idx] = true;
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
      openCount() + " open"
    ];
    if (state.started) parts.push(formatTime(elapsed()));
    return parts.join(" · ");
  }

  function setNote(text) {
    noteText = text || "";
  }

  function cardLabel(i) {
    var p = Clues.PEOPLE[i];
    var status = state.marks[i] || "unmarked";
    var given = i === state.puzzle.start ? ", given at the start" : "";
    return p.name + ", " + p.job + ", row " + (p.row + 1) + " column " + Clues.COLS[p.col] + ", " + status + given;
  }

  function renderBoard() {
    var html = '<div class="axis"></div>';
    var c, r, i, p, cls, tag;
    for (c = 0; c < 4; c++) html += '<div class="axis">' + Clues.COLS[c] + "</div>";
    for (r = 0; r < 4; r++) {
      html += '<div class="axis">' + (r + 1) + "</div>";
      for (c = 0; c < 4; c++) {
        i = r * 4 + c;
        p = Clues.PEOPLE[i];
        cls = "card";
        if (state.marks[i] === "innocent") cls += " innocent";
        else if (state.marks[i] === "criminal") cls += " criminal";
        else cls += " open";
        if (state.selected === i) cls += " selected";
        if (state.nudgeTarget === i && !state.marks[i]) cls += " nudged";
        tag = "";
        if (state.marks[i] === "innocent") tag = "Innocent";
        else if (state.marks[i] === "criminal") tag = "Criminal";
        html += '<div class="' + cls + '" data-i="' + i + '">';
        html += '<button type="button" class="head" data-i="' + i + '" aria-label="' + esc(cardLabel(i)) + '">' +
          '<span class="name">' + esc(p.name) + "</span>" +
          '<span class="job">' + esc(p.job) + "</span>" +
          (tag ? '<span class="tag">' + esc(tag) + "</span>" : "") +
          "</button>";
        if (state.marks[i]) {
          var lie = state.marks[i] === "criminal";
          html += '<div class="statement' + (state.dimmed[i] ? " dim" : "") + '" data-dim="' + i + '" tabindex="0" aria-pressed="' + (state.dimmed[i] ? "true" : "false") + '" aria-label="' + (state.dimmed[i] ? "Restore" : "Dim") + " " + esc(p.name) + '\'s statement">' +
            '<span class="pol ' + (lie ? "lie" : "true") + '">' + (lie ? "Lie" : "True") + "</span>" +
            clueHtml(state.puzzle.clues[i].text) +
            "</div>";
        }
        html += "</div>";
      }
    }
    boardEl.innerHTML = html;
  }

  function renderJobs() {
    var pairs = Clues.jobPairs();
    jobsEl.textContent = pairs.map(function (pair) {
      var title = pair.job.charAt(0).toUpperCase() + pair.job.slice(1) + "s";
      return title + " " + pair.names.join(" and ");
    }).join(" · ");
  }

  function renderAction() {
    var i = state.selected;
    var html = '<p class="note" id="note" aria-live="polite">' + esc(noteText) + "</p>";
    if (i != null && !state.marks[i]) {
      html += '<p class="prompt">Mark ' + esc(Clues.NAMES[i]) + "</p>";
      html += '<div class="choices">' +
        '<button type="button" class="choice inn" data-mark="innocent">Innocent</button>' +
        '<button type="button" class="choice crim" data-mark="criminal">Criminal</button>' +
        "</div>";
    }
    actionEl.innerHTML = html;
  }

  function resultBits() {
    var lies = 0;
    var i;
    for (i = 0; i < N; i++) if (state.marks[i] === "criminal") lies++;
    var truths = N - lies;
    return [
      lies + (lies === 1 ? " lie" : " lies"),
      truths + (truths === 1 ? " truth" : " truths"),
      state.mistakes === 0 ? "no mistakes" : state.mistakes + (state.mistakes === 1 ? " mistake" : " mistakes"),
      state.nudges === 0 ? "no nudges" : state.nudges + (state.nudges === 1 ? " nudge" : " nudges"),
      formatTime(elapsed())
    ];
  }

  function shareText() {
    var rows = [];
    var r, c, i, line;
    for (r = 0; r < 4; r++) {
      line = "";
      for (c = 0; c < 4; c++) {
        i = r * 4 + c;
        line += state.marks[i] === "criminal" ? "🟥" : "🟩";
      }
      rows.push(line);
    }
    var url = "https://kellensun.com/cluesbykellen/";
    if (state.puzzle.ymd !== Clues.todayYmd()) url += "?d=" + state.puzzle.ymd;
    return [
      "Clues by Kellen",
      state.puzzle.label,
      rows.join("\n"),
      resultBits().join(" · "),
      url
    ].join("\n");
  }

  function renderWin() {
    if (!state.won) {
      winEl.hidden = true;
      winEl.innerHTML = "";
      return;
    }
    winEl.hidden = false;
    winEl.innerHTML =
      "<h2>Settled</h2>" +
      "<p>" + esc(resultBits().join(" · ")) + "</p>" +
      '<button type="button" class="share" id="share">Copy result</button>';
  }

  function renderDays() {
    var today = Clues.todayYmd();
    var ymd = state.puzzle.ymd;
    var prev = Clues.addDays(ymd, -1);
    var next = Clues.addDays(ymd, 1);
    var html = '<a href="?d=' + prev + '">' + (ymd === today ? "Yesterday" : "Previous day") + "</a>";
    if (next <= today) html += '<span class="sep">·</span><a href="?d=' + next + '">Next day</a>';
    if (ymd !== today) html += '<span class="sep">·</span><a href="/cluesbykellen/">Today</a>';
    html += '<span class="sep">·</span><span>New puzzle at midnight, New York</span>';
    daysEl.innerHTML = html;
  }

  function render() {
    dateEl.textContent = state.puzzle.label;
    document.title = "Clues by Kellen — " + state.puzzle.label;
    statsEl.textContent = statsText();
    renderBoard();
    renderAction();
    renderWin();
    renderDays();
    var nudgeBtn = document.getElementById("nudge-btn");
    if (nudgeBtn) nudgeBtn.disabled = !!state.won;
  }

  function select(i) {
    if (i < 0 || i >= N) return;
    state.selected = i;
    disarmReset();
    render();
    var head = boardEl.querySelector('.head[data-i="' + i + '"]');
    if (head) head.focus();
  }

  function toggleDim(i) {
    if (!state.marks[i]) return;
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
      setNote("Not proved yet. That is mistake " + state.mistakes + ". A refusal is not a verdict.");
      save();
      render();
      actionEl.classList.remove("shake");
      void actionEl.offsetWidth;
      actionEl.classList.add("shake");
      return;
    }
    begin();
    state.marks[i] = type;
    state.order.push(i);
    state.possible = Clues.applyType(state.possible, i, type, state.puzzle.clues[i]);
    if (state.nudgeTarget === i) {
      state.nudgeTarget = null;
      state.nudgeLevel = 0;
    }
    if (!state.possible.length) {
      setNote("These statements contradicted each other. Clear the day and reload.");
      save();
      render();
      return;
    }
    state.won = state.marks.every(Boolean);
    if (state.won) {
      pause();
      state.won = true;
      setNote("The grid is settled.");
    } else {
      setNote(type === "criminal"
        ? Clues.NAMES[i] + " lied. Read the sentence as false."
        : Clues.NAMES[i] + " told the truth.");
    }
    save();
    render();
    var card = boardEl.querySelector('.card[data-i="' + i + '"]');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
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
    if (current && state.nudgeLevel === 1) {
      state.nudgeLevel = 2;
      state.nudges++;
      state.selected = current.i;
      setNote(Clues.NAMES[current.i] + " is " + (current.t === "criminal" ? "a criminal" : "innocent") + ".");
      save();
      render();
      return;
    }
    var pick = options[0];
    state.nudgeTarget = pick.i;
    state.nudgeLevel = 1;
    state.nudges++;
    state.selected = pick.i;
    setNote("The open statements settle " + Clues.NAMES[pick.i] + ".");
    save();
    render();
  }

  function disarmReset() {
    resetArmed = false;
    var btn = document.getElementById("reset-btn");
    if (btn) btn.textContent = "Clear";
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = 0;
  }

  function clearDay() {
    if (!resetArmed) {
      resetArmed = true;
      document.getElementById("reset-btn").textContent = "Confirm clear";
      setNote("This wipes your marks for this day.");
      render();
      resetTimer = setTimeout(disarmReset, 4000);
      return;
    }
    disarmReset();
    var puzzle = state.puzzle;
    storageDel(keyFor(puzzle.ymd));
    state = fresh(puzzle);
    setNote(Clues.NAMES[puzzle.start] + " is already cleared, so this first statement is true.");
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
    if (!helpEl.open) helpEl.showModal();
  }

  function onKey(e) {
    if (!state || (helpEl && helpEl.open)) return;
    var target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    var i = state.selected == null ? state.puzzle.start : state.selected;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      var col = i % 4;
      var row = (i / 4) | 0;
      if (e.key === "ArrowLeft") col = (col + 3) % 4;
      if (e.key === "ArrowRight") col = (col + 1) % 4;
      if (e.key === "ArrowUp") row = (row + 3) % 4;
      if (e.key === "ArrowDown") row = (row + 1) % 4;
      e.preventDefault();
      select(row * 4 + col);
      return;
    }
    if (e.key === "i" || e.key === "I") {
      if (!state.marks[i]) { e.preventDefault(); mark("innocent"); }
      return;
    }
    if (e.key === "c" || e.key === "C") {
      if (!state.marks[i]) { e.preventDefault(); mark("criminal"); }
      return;
    }
    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      nudge();
    }
    if (e.key === "?" ) openHelp();
  }

  function boot() {
    var ymd = chosenYmd();
    var puzzle;
    try {
      puzzle = Clues.generate(Clues.seedFromYmd(ymd));
    } catch (err) {
      statusEl.textContent = "Today’s grid could not be built.";
      return;
    }
    state = restore(puzzle);
    if (state.won) setNote("The grid is settled.");
    else if (state.order.length) setNote("");
    else setNote(Clues.NAMES[puzzle.start] + " is already cleared, so this first statement is true.");
    statusEl.hidden = true;
    app.hidden = false;
    renderJobs();
    render();
    if (!storageGet("cluesbykellen:seen")) {
      storageSet("cluesbykellen:seen", "1");
      try { openHelp(); } catch (e) {}
    }
  }

  document.getElementById("help-btn").addEventListener("click", openHelp);
  document.getElementById("help-close").addEventListener("click", function () { helpEl.close(); });
  helpEl.addEventListener("click", function (e) { if (e.target === helpEl) helpEl.close(); });
  document.getElementById("nudge-btn").addEventListener("click", function () { if (state) nudge(); });
  document.getElementById("reset-btn").addEventListener("click", function () { if (state) clearDay(); });

  boardEl.addEventListener("click", function (e) {
    var link = e.target.closest(".who-link");
    if (link) {
      select(Number(link.dataset.i));
      return;
    }
    var statement = e.target.closest(".statement");
    if (statement) {
      toggleDim(Number(statement.dataset.dim));
      return;
    }
    var head = e.target.closest(".head") || e.target.closest(".card");
    if (!head) return;
    select(Number(head.dataset.i));
  });

  boardEl.addEventListener("keydown", function (e) {
    var statement = e.target && e.target.closest ? e.target.closest(".statement") : null;
    if (!statement || e.target !== statement) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    toggleDim(Number(statement.dataset.dim));
  });

  actionEl.addEventListener("click", function (e) {
    var link = e.target.closest(".who-link");
    if (link) { select(Number(link.dataset.i)); return; }
    var choice = e.target.closest("[data-mark]");
    if (choice) mark(choice.dataset.mark);
  });

  winEl.addEventListener("click", function (e) {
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
