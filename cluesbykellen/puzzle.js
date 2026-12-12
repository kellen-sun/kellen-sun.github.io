// 4×4 daily grid. Innocents' statements hold; criminals' statements do not.
// A mark is legal only when every assignment still allowed by the revealed
// statements agrees on that person. Statements stay hidden until then,
// so a liar's sentence is applied only after its polarity is known.
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Clues = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var N = 16;
  var SIDE = 4;
  var VERSION = 1;
  var NAMES = [
    "Avery", "Blake", "Casey", "Drew",
    "Ellis", "Finley", "Gray", "Harper",
    "Indigo", "Jules", "Kai", "Logan",
    "Morgan", "Noah", "Parker", "Quinn"
  ];
  var PERSON_JOB = [
    "baker", "coder", "guard", "medic",
    "pilot", "poet", "smith", "tutor",
    "coder", "guard", "baker", "poet",
    "smith", "tutor", "pilot", "medic"
  ];
  var JOBS = ["baker", "coder", "guard", "medic", "pilot", "poet", "smith", "tutor"];
  var COLS = ["A", "B", "C", "D"];
  var PEOPLE = NAMES.map(function (name, i) {
    return {
      name: name,
      job: PERSON_JOB[i],
      row: (i / SIDE) | 0,
      col: i % SIDE
    };
  });

  var ROW_MASK = [0x000f, 0x00f0, 0x0f00, 0xf000];
  var COL_MASK = [0x1111, 0x2222, 0x4444, 0x8888];
  var NB_MASK = new Array(N);
  var ORTHO = new Array(N);
  var JOB_MASK = {};

  var DIRS = [
    { id: 0, dr: -1, dc: 0, prep: "directly above" },
    { id: 1, dr: 1, dc: 0, prep: "directly below" },
    { id: 2, dr: 0, dc: -1, prep: "directly to the left of" },
    { id: 3, dr: 0, dc: 1, prep: "directly to the right of" }
  ];

  (function initGeometry() {
    var r, c, i, dr, dc, rr, cc, mask, job, list;
    for (i = 0; i < N; i++) {
      r = (i / SIDE) | 0;
      c = i % SIDE;
      mask = 0;
      for (dr = -1; dr <= 1; dr++) {
        for (dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          rr = r + dr;
          cc = c + dc;
          if (rr >= 0 && rr < SIDE && cc >= 0 && cc < SIDE) mask |= 1 << (rr * SIDE + cc);
        }
      }
      NB_MASK[i] = mask;
      ORTHO[i] = [-1, -1, -1, -1];
      for (var d = 0; d < DIRS.length; d++) {
        rr = r + DIRS[d].dr;
        cc = c + DIRS[d].dc;
        if (rr >= 0 && rr < SIDE && cc >= 0 && cc < SIDE) ORTHO[i][d] = rr * SIDE + cc;
      }
    }
    for (job = 0; job < JOBS.length; job++) JOB_MASK[JOBS[job]] = 0;
    for (i = 0; i < N; i++) JOB_MASK[PERSON_JOB[i]] |= 1 << i;
    for (job = 0; job < JOBS.length; job++) {
      if (countBits(JOB_MASK[JOBS[job]]) !== 2) {
        throw new Error("job " + JOBS[job] + " should appear twice");
      }
    }
    list = JOBS;
    return list;
  })();

  function countBits(x) {
    x &= 0xffff;
    x = x - ((x >>> 1) & 0x5555);
    x = (x & 0x3333) + ((x >>> 2) & 0x3333);
    x = (x + (x >>> 4)) & 0x0f0f;
    return (x + (x >>> 8)) & 0x1f;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    var i, j, tmp;
    for (i = arr.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function holds(clue, m) {
    switch (clue.kind) {
      case "tot":
        return countBits(m) === clue.k;
      case "req":
        return countBits(m & ROW_MASK[clue.a]) === clue.k;
      case "rge":
        return countBits(m & ROW_MASK[clue.a]) >= clue.k;
      case "rev":
        return (countBits(m & ROW_MASK[clue.a]) & 1) === 0;
      case "ceq":
        return countBits(m & COL_MASK[clue.a]) === clue.k;
      case "cge":
        return countBits(m & COL_MASK[clue.a]) >= clue.k;
      case "cev":
        return (countBits(m & COL_MASK[clue.a]) & 1) === 0;
      case "bit":
        return ((m >>> clue.a) & 1) === clue.k;
      case "neq":
        return countBits(m & NB_MASK[clue.a]) === clue.k;
      case "nn":
        return (m & NB_MASK[clue.a]) === 0;
      case "na":
        return (m & NB_MASK[clue.a]) === NB_MASK[clue.a];
      case "orth":
        return ((m >>> ORTHO[clue.a][clue.b]) & 1) === clue.k;
      case "bothc":
        return ((m >>> clue.a) & 1) === 1 && ((m >>> clue.b) & 1) === 1;
      case "bothi":
        return ((m >>> clue.a) & 1) === 0 && ((m >>> clue.b) & 1) === 0;
      case "one":
        return (((m >>> clue.a) ^ (m >>> clue.b)) & 1) === 1;
      case "rgt":
        return countBits(m & ROW_MASK[clue.a]) > countBits(m & ROW_MASK[clue.b]);
      case "cgt":
        return countBits(m & COL_MASK[clue.a]) > countBits(m & COL_MASK[clue.b]);
      case "rsame":
        return countBits(m & ROW_MASK[clue.a]) === countBits(m & ROW_MASK[clue.b]);
      case "csame":
        return countBits(m & COL_MASK[clue.a]) === countBits(m & COL_MASK[clue.b]);
      case "job":
        return countBits(m & JOB_MASK[clue.job]) === clue.k;
      default:
        return false;
    }
  }

  function rowWhere(r) {
    return " in row " + (r + 1);
  }

  function colWhere(c) {
    return " in column " + COLS[c];
  }

  function exactlyPhrase(k, where) {
    if (k === 0) return "There are no criminals" + where + ".";
    if (k === 1) return "There is exactly 1 criminal" + where + ".";
    return "There are exactly " + k + " criminals" + where + ".";
  }

  function atLeastPhrase(k, where) {
    if (k === 1) return "There is a criminal" + where + ".";
    return "There are at least " + k + " criminals" + where + ".";
  }

  var CATALOG = null;

  function buildCatalog() {
    var list = [];
    var texts = {};
    var sigs = {};

    function add(clue) {
      if (texts[clue.text]) throw new Error("duplicate clue: " + clue.text);
      if (sigs[clue.sig]) throw new Error("duplicate sig: " + clue.sig);
      texts[clue.text] = 1;
      sigs[clue.sig] = 1;
      list.push(clue);
    }

    var k, r, c, i, j, nbCount, d, nb, a, b, job, plural;
    var plurals = {
      baker: "bakers",
      coder: "coders",
      guard: "guards",
      medic: "medics",
      pilot: "pilots",
      poet: "poets",
      smith: "smiths",
      tutor: "tutors"
    };

    for (k = 0; k <= N; k++) {
      add({
        family: "total",
        kind: "tot",
        k: k,
        sig: "tot:" + k,
        text: exactlyPhrase(k, "")
      });
    }

    for (r = 0; r < SIDE; r++) {
      for (k = 0; k <= SIDE; k++) {
        add({
          family: "row",
          kind: "req",
          a: r,
          k: k,
          sig: "req:" + r + ":" + k,
          text: k === SIDE
            ? "Everyone in row " + (r + 1) + " is a criminal."
            : k === 0
              ? "Everyone in row " + (r + 1) + " is innocent."
              : exactlyPhrase(k, rowWhere(r))
        });
      }
      for (k = 1; k <= 3; k++) {
        add({
          family: "row",
          kind: "rge",
          a: r,
          k: k,
          sig: "rge:" + r + ":" + k,
          text: atLeastPhrase(k, rowWhere(r))
        });
      }
      add({
        family: "parity",
        kind: "rev",
        a: r,
        sig: "rev:" + r,
        text: "Row " + (r + 1) + " has an even number of criminals."
      });
    }

    for (c = 0; c < SIDE; c++) {
      for (k = 0; k <= SIDE; k++) {
        add({
          family: "col",
          kind: "ceq",
          a: c,
          k: k,
          sig: "ceq:" + c + ":" + k,
          text: k === SIDE
            ? "Everyone in column " + COLS[c] + " is a criminal."
            : k === 0
              ? "Everyone in column " + COLS[c] + " is innocent."
              : exactlyPhrase(k, colWhere(c))
        });
      }
      for (k = 1; k <= 3; k++) {
        add({
          family: "col",
          kind: "cge",
          a: c,
          k: k,
          sig: "cge:" + c + ":" + k,
          text: atLeastPhrase(k, colWhere(c))
        });
      }
      add({
        family: "parity",
        kind: "cev",
        a: c,
        sig: "cev:" + c,
        text: "Column " + COLS[c] + " has an even number of criminals."
      });
    }

    for (r = 0; r < SIDE; r++) {
      for (c = 0; c < SIDE; c++) {
        if (r === c) continue;
        add({
          family: "compare",
          kind: "rgt",
          a: r,
          b: c,
          sig: "rgt:" + r + ":" + c,
          text: "Row " + (r + 1) + " has more criminals than row " + (c + 1) + "."
        });
        add({
          family: "compare",
          kind: "cgt",
          a: r,
          b: c,
          sig: "cgt:" + r + ":" + c,
          text: "Column " + COLS[r] + " has more criminals than column " + COLS[c] + "."
        });
      }
    }
    for (a = 0; a < SIDE; a++) {
      for (b = a + 1; b < SIDE; b++) {
        add({
          family: "compare",
          kind: "rsame",
          a: a,
          b: b,
          sig: "rsame:" + a + ":" + b,
          text: "Row " + (a + 1) + " and row " + (b + 1) + " have the same number of criminals."
        });
        add({
          family: "compare",
          kind: "csame",
          a: a,
          b: b,
          sig: "csame:" + a + ":" + b,
          text: "Column " + COLS[a] + " and column " + COLS[b] + " have the same number of criminals."
        });
      }
    }

    for (i = 0; i < N; i++) {
      add({
        family: "identity",
        kind: "bit",
        a: i,
        k: 1,
        sig: "bit:" + i + ":1",
        text: NAMES[i] + " is a criminal."
      });
      add({
        family: "identity",
        kind: "bit",
        a: i,
        k: 0,
        sig: "bit:" + i + ":0",
        text: NAMES[i] + " is innocent."
      });

      nbCount = countBits(NB_MASK[i]);
      add({
        family: "neighbor",
        kind: "nn",
        a: i,
        sig: "nn:" + i,
        text: "Every neighbor of " + NAMES[i] + " is innocent."
      });
      add({
        family: "neighbor",
        kind: "na",
        a: i,
        sig: "na:" + i,
        text: "Every neighbor of " + NAMES[i] + " is a criminal."
      });
      for (k = 1; k < nbCount; k++) {
        add({
          family: "neighbor",
          kind: "neq",
          a: i,
          k: k,
          sig: "neq:" + i + ":" + k,
          text: NAMES[i] + " has exactly " + k + " criminal neighbor" + (k === 1 ? "" : "s") + "."
        });
      }

      for (d = 0; d < DIRS.length; d++) {
        nb = ORTHO[i][d];
        if (nb < 0) continue;
        add({
          family: "ortho",
          kind: "orth",
          a: i,
          b: d,
          k: 1,
          sig: "orth:" + i + ":" + d + ":1",
          text: "The person " + DIRS[d].prep + " " + NAMES[i] + " is a criminal."
        });
        add({
          family: "ortho",
          kind: "orth",
          a: i,
          b: d,
          k: 0,
          sig: "orth:" + i + ":" + d + ":0",
          text: "The person " + DIRS[d].prep + " " + NAMES[i] + " is innocent."
        });
      }
    }

    for (a = 0; a < N; a++) {
      for (b = a + 1; b < N; b++) {
        add({
          family: "pair",
          kind: "bothc",
          a: a,
          b: b,
          sig: "bothc:" + a + ":" + b,
          text: NAMES[a] + " and " + NAMES[b] + " are both criminals."
        });
        add({
          family: "pair",
          kind: "bothi",
          a: a,
          b: b,
          sig: "bothi:" + a + ":" + b,
          text: NAMES[a] + " and " + NAMES[b] + " are both innocent."
        });
        add({
          family: "pair",
          kind: "one",
          a: a,
          b: b,
          sig: "one:" + a + ":" + b,
          text: "Exactly one of " + NAMES[a] + " and " + NAMES[b] + " is a criminal."
        });
      }
    }

    for (j = 0; j < JOBS.length; j++) {
      job = JOBS[j];
      plural = plurals[job];
      add({
        family: "job",
        kind: "job",
        job: job,
        k: 2,
        sig: "job:" + job + ":2",
        text: "Both " + plural + " are criminals."
      });
      add({
        family: "job",
        kind: "job",
        job: job,
        k: 0,
        sig: "job:" + job + ":0",
        text: "Both " + plural + " are innocent."
      });
      add({
        family: "job",
        kind: "job",
        job: job,
        k: 1,
        sig: "job:" + job + ":1",
        text: "Exactly one " + job + " is a criminal."
      });
    }

    return list;
  }

  function catalog() {
    if (!CATALOG) CATALOG = buildCatalog();
    return CATALOG;
  }

  function bitClue(subject, criminal) {
    return {
      family: "identity",
      kind: "bit",
      a: subject,
      k: criminal ? 1 : 0,
      sig: "bit:" + subject + ":" + (criminal ? 1 : 0),
      text: NAMES[subject] + (criminal ? " is a criminal." : " is innocent.")
    };
  }

  function knownSplit(masks) {
    var ones = 0xffff;
    var zeros = 0xffff;
    var i, m;
    for (i = 0; i < masks.length; i++) {
      m = masks[i];
      ones &= m;
      zeros &= ~m;
    }
    ones &= 0xffff;
    zeros &= 0xffff;
    return { ones: ones, zeros: zeros, known: (ones | zeros) & 0xffff };
  }

  function filterStart(person, clue) {
    var flag = 1 << person;
    var out = [];
    var m;
    for (m = 0; m < 65536; m++) {
      if (m & flag) continue;
      if (!holds(clue, m)) continue;
      out.push(m);
    }
    return out;
  }

  function applyType(possible, person, type, clue) {
    var bit = type === "criminal" ? 1 : 0;
    var flag = 1 << person;
    var next = [];
    var i, m;
    for (i = 0; i < possible.length; i++) {
      m = possible[i];
      if (bit === 1) {
        if ((m & flag) === 0) continue;
      } else if (m & flag) continue;
      if (holds(clue, m) !== (bit === 0)) continue;
      next.push(m);
    }
    return next;
  }

  function forcedType(possible, person) {
    if (!possible.length) return null;
    var flag = 1 << person;
    var seen0 = false;
    var seen1 = false;
    var i;
    for (i = 0; i < possible.length; i++) {
      if (possible[i] & flag) seen1 = true;
      else seen0 = true;
      if (seen0 && seen1) return null;
    }
    if (seen1) return "criminal";
    if (seen0) return "innocent";
    return null;
  }

  function initialPossible(puzzle) {
    return filterStart(puzzle.start, puzzle.clues[puzzle.start]);
  }

  function canPlay(puzzle, solution) {
    var possible = initialPossible(puzzle);
    var marks = new Array(N);
    var i, t, guard;
    if (((solution >>> puzzle.start) & 1) !== 0) return false;
    if (!holds(puzzle.clues[puzzle.start], solution)) return false;
    if (possible.indexOf(solution) < 0) return false;
    marks[puzzle.start] = "innocent";
    guard = 0;
    while (true) {
      var open = false;
      for (i = 0; i < N; i++) if (!marks[i]) open = true;
      if (!open) break;
      if (++guard > N + 2) return false;
      var moved = false;
      for (i = 0; i < N; i++) {
        if (marks[i]) continue;
        t = forcedType(possible, i);
        if (!t) continue;
        if (((solution >>> i) & 1) !== (t === "criminal" ? 1 : 0)) return false;
        marks[i] = t;
        possible = applyType(possible, i, t, puzzle.clues[i]);
        if (possible.indexOf(solution) < 0) return false;
        moved = true;
        break;
      }
      if (!moved) return false;
    }
    return possible.length === 1 && possible[0] === solution;
  }

  function buildBanks(rng, solution, allowIdentity) {
    var all = catalog();
    var banks = [];
    var p, innocent, groups, g, clue, fam, copy, take, bank, i;
    for (p = 0; p < N; p++) {
      innocent = ((solution >>> p) & 1) === 0;
      groups = {};
      for (g = 0; g < all.length; g++) {
        clue = all[g];
        if (clue.family === "identity" && !allowIdentity) continue;
        if (clue.family === "identity" && clue.a === p) continue;
        if (holds(clue, solution) !== innocent) continue;
        fam = clue.family;
        if (!groups[fam]) groups[fam] = [];
        groups[fam].push(clue);
      }
      bank = [];
      for (fam in groups) {
        if (!Object.prototype.hasOwnProperty.call(groups, fam)) continue;
        copy = groups[fam].slice();
        shuffle(copy, rng);
        take = fam === "pair" ? 5 : fam === "identity" ? 4 : 3;
        for (i = 0; i < copy.length && i < take; i++) bank.push(copy[i]);
      }
      shuffle(bank, rng);
      banks.push(bank);
    }
    return banks;
  }

  function findOpening(rng, solution, banks, maxNew, allowIdentity) {
    var starters = [];
    var i, s, person, pool, t, clue, possible, gained, base;
    for (i = 0; i < N; i++) if (((solution >>> i) & 1) === 0) starters.push(i);
    shuffle(starters, rng);
    for (s = 0; s < starters.length && s < 4; s++) {
      person = starters[s];
      pool = [];
      for (i = 0; i < banks[person].length; i++) {
        if (banks[person][i].family !== "identity") pool.push(banks[person][i]);
      }
      shuffle(pool, rng);
      for (t = 0; t < pool.length && t < 8; t++) {
        clue = pool[t];
        possible = filterStart(person, clue);
        if (!possible.length) continue;
        base = 1 << person;
        gained = countBits(knownSplit(possible).known & ~base & 0xffff);
        if (gained >= 1 && gained <= maxNew) {
          return { person: person, clue: clue, possible: possible };
        }
      }
    }
    if (!allowIdentity) return null;
    person = starters[0];
    var others = [];
    for (i = 0; i < N; i++) if (i !== person) others.push(i);
    shuffle(others, rng);
    var subject = others[0];
    var claim = ((solution >>> subject) & 1) === 1;
    clue = bitClue(subject, claim);
    possible = filterStart(person, clue);
    return { person: person, clue: clue, possible: possible };
  }

  function applySolution(possible, person, clue, solution) {
    var type = ((solution >>> person) & 1) === 1 ? "criminal" : "innocent";
    return applyType(possible, person, type, clue);
  }

  function pickFrontier(frontier, banks, possible, solution, used, rng, maxNew) {
    var before = knownSplit(possible).known;
    var attempt, allowLoose, order, local, chosen, cur, curKnown, failed, pi, person, clue;
    for (attempt = 0; attempt < 16; attempt++) {
      allowLoose = attempt >= 10;
      order = frontier.slice();
      shuffle(order, rng);
      local = {};
      for (var u in used) if (Object.prototype.hasOwnProperty.call(used, u)) local[u] = 1;
      chosen = {};
      cur = possible;
      curKnown = before;
      failed = false;
      for (pi = 0; pi < order.length; pi++) {
        person = order[pi];
        var candidates = [];
        var bi;
        for (bi = 0; bi < banks[person].length; bi++) {
          clue = banks[person][bi];
          if (local[clue.text] || local[clue.sig]) continue;
          candidates.push(clue);
        }
        shuffle(candidates, rng);
        var best = null;
        var limit = Math.min(candidates.length, 8);
        var ci;
        for (ci = 0; ci < limit; ci++) {
          var cand = candidates[ci];
          var next = applySolution(cur, person, cand, solution);
          if (!next.length) continue;
          var nk = knownSplit(next).known;
          var g = countBits(nk & ~curKnown & 0xffff);
          if (g > maxNew && !allowLoose) continue;
          var done = countBits(curKnown) === N;
          if (g === 0 && !done && !allowLoose) continue;
          var score = (g === 0 ? 0 : 100 + g * 10) + (cand.family === "identity" ? 0 : 8);
          if (!best || score > best.score) best = { clue: cand, next: next, nk: nk, score: score };
        }
        if (!best) {
          failed = true;
          break;
        }
        chosen[person] = best.clue;
        local[best.clue.text] = 1;
        local[best.clue.sig] = 1;
        cur = best.next;
        curKnown = best.nk;
      }
      if (failed) continue;
      if (countBits(curKnown & ~before & 0xffff) < 1 && countBits(before) !== N) continue;
      return { clues: chosen, possible: cur };
    }
    return null;
  }

  function tryOnce(rng, plan) {
    var solution = 0;
    var idx = [];
    var i;
    for (i = 0; i < N; i++) idx.push(i);
    shuffle(idx, rng);
    for (i = 0; i < plan.liars; i++) solution |= 1 << idx[i];
    if (countBits(solution) !== plan.liars) return null;
    if (countBits(solution) === 0 || countBits(solution) === N) return null;

    var banks = buildBanks(rng, solution, plan.identity);
    for (i = 0; i < N; i++) if (!banks[i].length) return null;

    var opening = findOpening(rng, solution, banks, plan.maxNew, plan.identity);
    if (!opening) return null;
    if (opening.possible.indexOf(solution) < 0) return null;

    var clues = new Array(N);
    clues[opening.person] = opening.clue;
    var revealed = {};
    revealed[opening.person] = 1;
    var revealedCount = 1;
    var used = {};
    used[opening.clue.text] = 1;
    used[opening.clue.sig] = 1;
    var possible = opening.possible;
    var waves = 1;
    var guard = 0;

    while (revealedCount < N) {
      if (++guard > N + 2) return null;
      var split = knownSplit(possible);
      var frontier = [];
      for (i = 0; i < N; i++) {
        if ((split.known & (1 << i)) && !revealed[i]) frontier.push(i);
      }
      if (!frontier.length) return null;

      if (countBits(split.known) === N) {
        for (i = 0; i < frontier.length; i++) {
          var person = frontier[i];
          var clue = null;
          var bi;
          for (bi = 0; bi < banks[person].length; bi++) {
            if (!used[banks[person][bi].text] && !used[banks[person][bi].sig]) {
              clue = banks[person][bi];
              break;
            }
          }
          if (!clue) clue = banks[person][0];
          if (!clue) return null;
          clues[person] = clue;
          used[clue.text] = 1;
          used[clue.sig] = 1;
          revealed[person] = 1;
          revealedCount++;
          possible = applySolution(possible, person, clue, solution);
          if (possible.indexOf(solution) < 0) return null;
        }
        waves++;
        continue;
      }

      var picked = pickFrontier(frontier, banks, possible, solution, used, rng, plan.maxNew);
      if (!picked) return null;
      for (i = 0; i < frontier.length; i++) {
        person = frontier[i];
        clue = picked.clues[person];
        clues[person] = clue;
        used[clue.text] = 1;
        used[clue.sig] = 1;
        revealed[person] = 1;
        revealedCount++;
      }
      possible = picked.possible;
      waves++;
    }

    if (possible.length !== 1 || possible[0] !== solution) return null;
    if (waves < plan.minWaves) return null;
    for (i = 0; i < N; i++) if (!clues[i]) return null;

    return {
      solution: solution,
      waves: waves,
      puzzle: {
        start: opening.person,
        clues: clues
      }
    };
  }

  function fallback(seed, liars) {
    var rng = mulberry32((seed ^ 0x51f15e) >>> 0);
    var idx = [];
    var i;
    for (i = 0; i < N; i++) idx.push(i);
    shuffle(idx, rng);
    var start = idx[0];
    var solution = 0;
    for (i = 1; i <= liars; i++) solution |= 1 << idx[i];
    var order = idx.slice();
    var clues = new Array(N);
    for (i = 0; i < N - 1; i++) {
      var speaker = order[i];
      var subject = order[i + 1];
      var subjectCrim = ((solution >>> subject) & 1) === 1;
      var speakerInnoc = ((solution >>> speaker) & 1) === 0;
      var claim = speakerInnoc ? subjectCrim : !subjectCrim;
      clues[speaker] = bitClue(subject, claim);
    }
    var last = order[N - 1];
    var total = countBits(solution);
    var lastInnoc = ((solution >>> last) & 1) === 0;
    var say = lastInnoc ? total : (total === 0 ? 1 : 0);
    clues[last] = {
      family: "total",
      kind: "tot",
      k: say,
      sig: "tot:" + say,
      text: exactlyPhrase(say, "")
    };
    return {
      solution: solution,
      waves: N,
      fallback: true,
      puzzle: { start: start, clues: clues }
    };
  }

  // Sunday has the most liars. Monday is the gentlest.
  var LIARS = [6, 2, 3, 3, 4, 5, 5];
  var MAX_NEW = [2, 4, 4, 3, 3, 2, 2];
  var MIN_WAVES = [5, 3, 3, 4, 4, 5, 5];

  function planForSeed(seed) {
    var wd = weekdayFromSeed(seed);
    return {
      weekday: wd,
      liars: LIARS[wd],
      maxNew: MAX_NEW[wd],
      minWaves: MIN_WAVES[wd],
      identity: wd !== 0 && wd !== 6
    };
  }

  function packagePuzzle(built, seed, meta, opts) {
    var puzzle = {
      version: VERSION,
      seed: seed,
      ymd: ymdFromSeed(seed),
      label: labelFromSeed(seed),
      weekday: weekdayFromSeed(seed),
      start: built.puzzle.start,
      clues: built.puzzle.clues.map(function (c) {
        return {
          family: c.family,
          kind: c.kind,
          a: c.a,
          b: c.b,
          k: c.k,
          job: c.job,
          sig: c.sig,
          text: c.text
        };
      })
    };
    if (opts && opts.debug) {
      puzzle.solution = built.solution;
      puzzle.waves = built.waves;
      puzzle.fallback = !!built.fallback;
      puzzle.meta = meta;
      var families = {};
      var liars = 0;
      var i;
      for (i = 0; i < N; i++) {
        var fam = puzzle.clues[i].family;
        families[fam] = (families[fam] || 0) + 1;
        if ((built.solution >>> i) & 1) liars++;
      }
      puzzle.families = families;
      puzzle.liarCount = liars;
    }
    return puzzle;
  }

  function generate(seed, opts) {
    seed = seed >>> 0;
    var plan = planForSeed(seed);
    var t0 = Date.now();
    var attempts = 0;
    var relax;
    for (relax = 0; relax <= 3; relax++) {
      var rng = mulberry32((seed + relax * 9973) >>> 0);
      var tuned = {
        liars: plan.liars,
        maxNew: plan.maxNew + relax,
        minWaves: Math.max(2, plan.minWaves - relax),
        identity: plan.identity || relax >= 2
      };
      var a;
      for (a = 0; a < 18; a++) {
        attempts++;
        var built = tryOnce(rng, tuned);
        if (!built) continue;
        if (!canPlay(built.puzzle, built.solution)) continue;
        return packagePuzzle(built, seed, {
          attempts: attempts,
          relax: relax,
          ms: Date.now() - t0,
          fallback: false
        }, opts);
      }
    }
    var fb = fallback(seed, plan.liars);
    if (!canPlay(fb.puzzle, fb.solution)) {
      throw new Error("Clues by Kellen failed to build a puzzle");
    }
    return packagePuzzle(fb, seed, {
      attempts: attempts,
      relax: "fallback",
      ms: Date.now() - t0,
      fallback: true
    }, opts);
  }

  function ymdFromSeed(seed) {
    var y = Math.floor(seed / 10000);
    var m = Math.floor((seed % 10000) / 100);
    var d = seed % 100;
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function seedFromYmd(ymd) {
    var parts = ymd.split("-");
    return (Number(parts[0]) * 10000) + (Number(parts[1]) * 100) + Number(parts[2]);
  }

  function weekdayFromSeed(seed) {
    var y = Math.floor(seed / 10000);
    var m = Math.floor((seed % 10000) / 100);
    var d = seed % 100;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  function labelFromSeed(seed) {
    var y = Math.floor(seed / 10000);
    var m = Math.floor((seed % 10000) / 100);
    var d = seed % 100;
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(y, m - 1, d)));
  }

  function todayYmd() {
    var fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    return fmt.format(new Date());
  }

  function addDays(ymd, delta) {
    var parts = ymd.split("-").map(Number);
    var utc = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    utc.setUTCDate(utc.getUTCDate() + delta);
    return utc.toISOString().slice(0, 10);
  }

  function jobPairs() {
    var map = {};
    var order = [];
    var i, job;
    for (i = 0; i < N; i++) {
      job = PERSON_JOB[i];
      if (!map[job]) {
        map[job] = [];
        order.push(job);
      }
      map[job].push(NAMES[i]);
    }
    return order.map(function (name) {
      return { job: name, names: map[name] };
    });
  }

  function playRandom(puzzle, solution, rng) {
    var possible = initialPossible(puzzle);
    var marks = new Array(N);
    marks[puzzle.start] = "innocent";
    var guard = 0;
    while (true) {
      var open = false;
      var i;
      for (i = 0; i < N; i++) if (!marks[i]) open = true;
      if (!open) break;
      if (++guard > N + 2) return false;
      var options = [];
      for (i = 0; i < N; i++) {
        if (marks[i]) continue;
        var t = forcedType(possible, i);
        if (!t) continue;
        if (((solution >>> i) & 1) !== (t === "criminal" ? 1 : 0)) return false;
        options.push({ i: i, t: t });
      }
      if (!options.length) return false;
      var pick = options[Math.floor(rng() * options.length)];
      marks[pick.i] = pick.t;
      possible = applyType(possible, pick.i, pick.t, puzzle.clues[pick.i]);
      if (possible.indexOf(solution) < 0) return false;
    }
    return possible.length === 1;
  }

  return {
    VERSION: VERSION,
    N: N,
    SIDE: SIDE,
    NAMES: NAMES,
    PEOPLE: PEOPLE,
    JOBS: JOBS,
    COLS: COLS,
    holds: holds,
    countBits: countBits,
    catalog: catalog,
    generate: generate,
    initialPossible: initialPossible,
    applyType: applyType,
    forcedType: forcedType,
    knownSplit: knownSplit,
    canPlay: canPlay,
    playRandom: playRandom,
    jobPairs: jobPairs,
    todayYmd: todayYmd,
    addDays: addDays,
    seedFromYmd: seedFromYmd,
    ymdFromSeed: ymdFromSeed,
    weekdayFromSeed: weekdayFromSeed,
    planForSeed: planForSeed
  };
});
