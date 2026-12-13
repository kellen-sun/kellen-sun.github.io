// 4×4 daily grid. A real statement is true exactly when its speaker is innocent.
// Some statements start face up, before the role is known. Some cards only talk.
// The rest of a speaker's statement appears once that person is cleared.
// A mark is legal only when every grid still allowed by the open statements agrees.
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Clues = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var N = 16;
  var SIDE = 4;
  var VERSION = 7;
  var NAME_POOL_START_SEED = 20261214; // Keep <= 2026-12-13 daily puzzles identical to live v7
  // Permanent keepers (real friends — always keep if swapping names): Bennie, Bill, Eric, Kenneth
  var NAME_POOL = [
    "Avery", "Bennie", "Bill", "Drew",
    "Eric", "Finley", "Gray", "Harper",
    "Indigo", "Jules", "Kenneth", "Logan",
    "Morgan", "Noah", "Parker", "Quinn",
    "Alice", "Caleb", "Chloe", "Clara",
    "Devon", "Elena", "Felix", "Grace",
    "Hazel", "Isaac", "Lucas", "Maya",
    "Olive", "Owen", "Riley", "Tessa"
  ];
  var NAMES = NAME_POOL.slice(0, N);
  var PERSON_JOB = [
    "baker", "coder", "guard", "medic",
    "pilot", "poet", "smith", "tutor",
    "coder", "guard", "baker", "poet",
    "smith", "tutor", "pilot", "medic"
  ];
  var JOBS = ["baker", "coder", "guard", "medic", "pilot", "poet", "smith", "tutor"];
  var JOB_PARTITIONS = [
    [5, 4, 4, 3],
    [4, 4, 4, 4],
    [5, 4, 3, 2, 2],
    [4, 4, 3, 3, 2],
    [4, 3, 3, 3, 3]
  ];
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
  var CORNER_MASK = (1 << 0) | (1 << 3) | (1 << 12) | (1 << 15);
  var CENTER_MASK = (1 << 5) | (1 << 6) | (1 << 9) | (1 << 10);
  var DIAG_MASKS = [
    (1 << 0) | (1 << 5) | (1 << 10) | (1 << 15),
    (1 << 3) | (1 << 6) | (1 << 9) | (1 << 12)
  ];
  var DIAG_NAMES = ["A1–D4", "D1–A4"];
  var BETWEEN_LINES = [
    { a: 0, b: 3, mask: (1 << 1) | (1 << 2) },
    { a: 4, b: 7, mask: (1 << 5) | (1 << 6) },
    { a: 8, b: 11, mask: (1 << 9) | (1 << 10) },
    { a: 12, b: 15, mask: (1 << 13) | (1 << 14) },
    { a: 0, b: 12, mask: (1 << 4) | (1 << 8) },
    { a: 1, b: 13, mask: (1 << 5) | (1 << 9) },
    { a: 2, b: 14, mask: (1 << 6) | (1 << 10) },
    { a: 3, b: 15, mask: (1 << 7) | (1 << 11) },
    { a: 0, b: 15, mask: (1 << 5) | (1 << 10) },
    { a: 3, b: 12, mask: (1 << 6) | (1 << 9) }
  ];
  // 4-bit connectedness: 1 iff no innocent (0) sits between two criminals (1).
  var CONN4 = [1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1];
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
      case "rconn":
        return CONN4[(m >>> (clue.a * 4)) & 0xf] === 1;
      case "ceq":
        return countBits(m & COL_MASK[clue.a]) === clue.k;
      case "cge":
        return countBits(m & COL_MASK[clue.a]) >= clue.k;
      case "cev":
        return (countBits(m & COL_MASK[clue.a]) & 1) === 0;
      case "cconn": {
        var c = clue.a;
        var bits = ((m >>> c) & 1)
          | (((m >>> (c + 4)) & 1) << 1)
          | (((m >>> (c + 8)) & 1) << 2)
          | (((m >>> (c + 12)) & 1) << 3);
        return CONN4[bits] === 1;
      }
      case "bit":
        return ((m >>> clue.a) & 1) === clue.k;
      case "neq":
        return countBits(m & NB_MASK[clue.a]) === clue.k;
      case "nev":
        return (countBits(m & NB_MASK[clue.a]) & 1) === 0;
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
      case "same":
        return (((m >>> clue.a) ^ (m >>> clue.b)) & 1) === 0;
      case "corner":
        return countBits(m & CORNER_MASK) === clue.k;
      case "rgt":
        return countBits(m & ROW_MASK[clue.a]) > countBits(m & ROW_MASK[clue.b]);
      case "cgt":
        return countBits(m & COL_MASK[clue.a]) > countBits(m & COL_MASK[clue.b]);
      case "rsame":
        return countBits(m & ROW_MASK[clue.a]) === countBits(m & ROW_MASK[clue.b]);
      case "csame":
        return countBits(m & COL_MASK[clue.a]) === countBits(m & COL_MASK[clue.b]);
      case "job":
        return countBits(m & (clue.mask != null ? clue.mask : JOB_MASK[clue.job])) === clue.k;
      case "center":
      case "diag":
      case "betw":
      case "jrow":
      case "jcol":
      case "jnb":
        return countBits(m & clue.mask) === clue.k;
      case "jobge":
        return countBits(m & clue.mask) >= clue.k;
      case "centev":
      case "diagev":
      case "jobev":
        return (countBits(m & clue.mask) & 1) === 0;
      case "jgt":
        return countBits(m & clue.mask) > countBits(m & clue.mask2);
      case "jsame":
        return countBits(m & clue.mask) === countBits(m & clue.mask2);
      case "cond":
        return (((m >>> clue.a) & 1) !== (clue.negA ? 0 : 1)) || holds(clue.q, m);
      case "relay":
        return (((m >>> clue.a) & 1) === 0) === holds(clue.q, m);
      case "never":
        return false;
      case "always":
        return true;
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

  function buildCast(seed, isPractice) {
    var rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    var usePool = isPractice || seed >= NAME_POOL_START_SEED;
    var names = usePool ? shuffle(NAME_POOL.slice(), rng).slice(0, N) : shuffle(NAMES.slice(), rng);
    var part = JOB_PARTITIONS[Math.floor(rng() * JOB_PARTITIONS.length)];
    var pool = shuffle(JOBS.slice(), rng);
    var activeJobs = pool.slice(0, part.length);
    var personJob = [];
    var j, c, i;
    for (j = 0; j < activeJobs.length; j++) {
      for (c = 0; c < part[j]; c++) personJob.push(activeJobs[j]);
    }
    shuffle(personJob, rng);
    var jobMask = {};
    for (j = 0; j < activeJobs.length; j++) jobMask[activeJobs[j]] = 0;
    var people = new Array(N);
    for (i = 0; i < N; i++) {
      jobMask[personJob[i]] |= 1 << i;
      people[i] = {
        name: names[i],
        job: personJob[i],
        row: (i / SIDE) | 0,
        col: i % SIDE
      };
    }
    return {
      names: names,
      jobs: activeJobs,
      personJob: personJob,
      jobMask: jobMask,
      people: people
    };
  }

  function defaultCast() {
    return {
      names: NAMES,
      jobs: JOBS,
      personJob: PERSON_JOB,
      jobMask: JOB_MASK,
      people: PEOPLE
    };
  }

  var CATALOG = null;

  function buildCatalog(cast) {
    var curCast = cast || defaultCast();
    var names = curCast.names;
    var activeJobs = curCast.jobs;
    var jobMask = curCast.jobMask;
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

    function cap(s) {
      return s.charAt(0).toUpperCase() + s.slice(1);
    }

    var k, r, c, i, j, j2, nbCount, d, nb, a, b, job, job2, plural, plural2, mask, cnt;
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

    for (k = 0; k <= 8; k++) {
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
      add({
        family: "connect",
        kind: "rconn",
        a: r,
        sig: "rconn:" + r,
        text: "All criminals in row " + (r + 1) + " are connected."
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
      add({
        family: "connect",
        kind: "cconn",
        a: c,
        sig: "cconn:" + c,
        text: "All criminals in column " + COLS[c] + " are connected."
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
        text: names[i] + " is a criminal."
      });
      add({
        family: "identity",
        kind: "bit",
        a: i,
        k: 0,
        sig: "bit:" + i + ":0",
        text: names[i] + " is innocent."
      });

      nbCount = countBits(NB_MASK[i]);
      add({
        family: "neighbor",
        kind: "nn",
        a: i,
        sig: "nn:" + i,
        text: "Every neighbor of " + names[i] + " is innocent."
      });
      add({
        family: "neighbor",
        kind: "na",
        a: i,
        sig: "na:" + i,
        text: "Every neighbor of " + names[i] + " is a criminal."
      });
      for (k = 1; k < nbCount; k++) {
        add({
          family: "neighbor",
          kind: "neq",
          a: i,
          k: k,
          sig: "neq:" + i + ":" + k,
          text: names[i] + " has exactly " + k + " criminal neighbor" + (k === 1 ? "" : "s") + "."
        });
      }
      add({
        family: "parity",
        kind: "nev",
        a: i,
        sig: "nev:" + i,
        text: names[i] + " has an even number of criminal neighbors."
      });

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
          text: "The person " + DIRS[d].prep + " " + names[i] + " is a criminal."
        });
        add({
          family: "ortho",
          kind: "orth",
          a: i,
          b: d,
          k: 0,
          sig: "orth:" + i + ":" + d + ":0",
          text: "The person " + DIRS[d].prep + " " + names[i] + " is innocent."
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
          text: names[a] + " and " + names[b] + " are both criminals."
        });
        add({
          family: "pair",
          kind: "bothi",
          a: a,
          b: b,
          sig: "bothi:" + a + ":" + b,
          text: names[a] + " and " + names[b] + " are both innocent."
        });
        add({
          family: "pair",
          kind: "one",
          a: a,
          b: b,
          sig: "one:" + a + ":" + b,
          text: "Exactly one of " + names[a] + " and " + names[b] + " is a criminal."
        });
        add({
          family: "pair",
          kind: "same",
          a: a,
          b: b,
          sig: "same:" + a + ":" + b,
          text: names[a] + " and " + names[b] + " are on the same side."
        });
      }
    }

    for (k = 0; k <= 4; k++) {
      add({
        family: "corner",
        kind: "corner",
        k: k,
        sig: "corner:" + k,
        text: k === 4
          ? "Every corner is a criminal."
          : k === 0
            ? "Every corner is innocent."
            : exactlyPhrase(k, " in the corners")
      });
    }

    // Center 2x2 clues
    for (k = 0; k <= 4; k++) {
      add({
        family: "spatial",
        kind: "center",
        k: k,
        mask: CENTER_MASK,
        size: 4,
        sig: "center:" + k,
        text: k === 4
          ? "Everyone in the center 4 is a criminal."
          : k === 0
            ? "Everyone in the center 4 is innocent."
            : exactlyPhrase(k, " in the center 4")
      });
    }
    add({
      family: "spatial",
      kind: "centev",
      mask: CENTER_MASK,
      size: 4,
      sig: "centev",
      text: "The center 4 has an even number of criminals."
    });

    // Main diagonal clues (A1-D4 and D1-A4)
    for (d = 0; d < DIAG_MASKS.length; d++) {
      for (k = 0; k <= 4; k++) {
        add({
          family: "spatial",
          kind: "diag",
          a: d,
          k: k,
          mask: DIAG_MASKS[d],
          size: 4,
          sig: "diag:" + d + ":" + k,
          text: k === 4
            ? "Everyone on the " + DIAG_NAMES[d] + " diagonal is a criminal."
            : k === 0
              ? "Everyone on the " + DIAG_NAMES[d] + " diagonal is innocent."
              : exactlyPhrase(k, " on the " + DIAG_NAMES[d] + " diagonal")
        });
      }
      add({
        family: "spatial",
        kind: "diagev",
        a: d,
        mask: DIAG_MASKS[d],
        size: 4,
        sig: "diagev:" + d,
        text: "The " + DIAG_NAMES[d] + " diagonal has an even number of criminals."
      });
    }

    // Between clues (strictly 2 cells between endpoints on a row, col, or main diagonal)
    for (i = 0; i < BETWEEN_LINES.length; i++) {
      var line = BETWEEN_LINES[i];
      add({
        family: "spatial",
        kind: "betw",
        a: line.a,
        b: line.b,
        k: 0,
        mask: line.mask,
        size: 2,
        sig: "betw:" + line.a + ":" + line.b + ":0",
        text: "Everyone between " + names[line.a] + " and " + names[line.b] + " is innocent."
      });
      add({
        family: "spatial",
        kind: "betw",
        a: line.a,
        b: line.b,
        k: 2,
        mask: line.mask,
        size: 2,
        sig: "betw:" + line.a + ":" + line.b + ":2",
        text: "Everyone between " + names[line.a] + " and " + names[line.b] + " is a criminal."
      });
      add({
        family: "spatial",
        kind: "betw",
        a: line.a,
        b: line.b,
        k: 1,
        mask: line.mask,
        size: 2,
        sig: "betw:" + line.a + ":" + line.b + ":1",
        text: "Exactly 1 criminal sits between " + names[line.a] + " and " + names[line.b] + "."
      });
    }

    // Job count, at-least, and parity clues
    for (j = 0; j < activeJobs.length; j++) {
      job = activeJobs[j];
      plural = plurals[job];
      mask = jobMask[job];
      cnt = countBits(mask);
      for (k = 0; k <= cnt; k++) {
        add({
          family: "job",
          kind: "job",
          job: job,
          k: k,
          mask: mask,
          size: cnt,
          sig: "job:" + job + ":" + k,
          text: k === cnt
            ? (cnt === 2 ? "Both " + plural + " are criminals." : "Every " + job + " is a criminal.")
            : k === 0
              ? (cnt === 2 ? "Both " + plural + " are innocent." : "Every " + job + " is innocent.")
              : "Exactly " + k + " " + (k === 1 ? job : plural) + (k === 1 ? " is a criminal." : " are criminals.")
        });
      }
      if (cnt >= 3) {
        for (k = 1; k < cnt; k++) {
          add({
            family: "job",
            kind: "jobge",
            job: job,
            k: k,
            mask: mask,
            size: cnt,
            sig: "jobge:" + job + ":" + k,
            text: k === 1
              ? "There is a criminal " + job + "."
              : "At least " + k + " " + plural + " are criminals."
          });
        }
        add({
          family: "job",
          kind: "jobev",
          job: job,
          mask: mask,
          size: cnt,
          sig: "jobev:" + job,
          text: "There is an even number of criminal " + plural + "."
        });
      }
    }

    // Job-vs-job comparison clues
    for (j = 0; j < activeJobs.length; j++) {
      job = activeJobs[j];
      plural = plurals[job];
      for (j2 = 0; j2 < activeJobs.length; j2++) {
        if (j === j2) continue;
        job2 = activeJobs[j2];
        plural2 = plurals[job2];
        add({
          family: "jobcmp",
          kind: "jgt",
          job: job,
          mask: jobMask[job],
          mask2: jobMask[job2],
          sig: "jgt:" + job + ":" + job2,
          text: "There are more criminal " + plural + " than criminal " + plural2 + "."
        });
        if (j < j2) {
          add({
            family: "jobcmp",
            kind: "jsame",
            job: job,
            mask: jobMask[job],
            mask2: jobMask[job2],
            sig: "jsame:" + job + ":" + job2,
            text: cap(plural) + " and " + plural2 + " have the same number of criminals."
          });
        }
      }
    }

    // Compound job x row / col / neighbor clues (only when >= 2 members match, avoiding blunt single-person reveals)
    for (j = 0; j < activeJobs.length; j++) {
      job = activeJobs[j];
      plural = plurals[job];
      for (r = 0; r < SIDE; r++) {
        mask = ROW_MASK[r] & jobMask[job];
        cnt = countBits(mask);
        if (cnt < 2) continue;
        for (k = 0; k <= cnt; k++) {
          add({
            family: "jobgeo",
            kind: "jrow",
            a: r,
            job: job,
            k: k,
            mask: mask,
            size: cnt,
            sig: "jrow:" + r + ":" + job + ":" + k,
            text: k === cnt
              ? "Every " + job + " in row " + (r + 1) + " is a criminal."
              : k === 0
                ? "Every " + job + " in row " + (r + 1) + " is innocent."
                : "Exactly " + k + " " + (k === 1 ? job : plural) + " in row " + (r + 1) + (k === 1 ? " is a criminal." : " are criminals.")
          });
        }
      }
      for (c = 0; c < SIDE; c++) {
        mask = COL_MASK[c] & jobMask[job];
        cnt = countBits(mask);
        if (cnt < 2) continue;
        for (k = 0; k <= cnt; k++) {
          add({
            family: "jobgeo",
            kind: "jcol",
            a: c,
            job: job,
            k: k,
            mask: mask,
            size: cnt,
            sig: "jcol:" + c + ":" + job + ":" + k,
            text: k === cnt
              ? "Every " + job + " in column " + COLS[c] + " is a criminal."
              : k === 0
                ? "Every " + job + " in column " + COLS[c] + " is innocent."
                : "Exactly " + k + " " + (k === 1 ? job : plural) + " in column " + COLS[c] + (k === 1 ? " is a criminal." : " are criminals.")
          });
        }
      }
      for (i = 0; i < N; i++) {
        mask = NB_MASK[i] & jobMask[job];
        cnt = countBits(mask);
        if (cnt < 2) continue;
        for (k = 0; k <= cnt; k++) {
          add({
            family: "jobgeo",
            kind: "jnb",
            a: i,
            job: job,
            k: k,
            mask: mask,
            size: cnt,
            sig: "jnb:" + i + ":" + job + ":" + k,
            text: k === cnt
              ? "Every " + job + " neighboring " + names[i] + " is a criminal."
              : k === 0
                ? "Every " + job + " neighboring " + names[i] + " is innocent."
                : names[i] + " has exactly " + k + " criminal " + job + " neighbor" + (k === 1 ? "." : "s.")
          });
        }
      }
    }

    // Conditional clues: "If P, then Q." (negation proves P AND not Q!)
    var condQs = [];
    for (r = 0; r < SIDE; r++) {
      condQs.push({
        q: { kind: "rge", a: r, k: 1, sig: "rge:" + r + ":1" },
        scope: ROW_MASK[r],
        phrase: "row " + (r + 1) + " has a criminal."
      });
    }
    for (c = 0; c < SIDE; c++) {
      condQs.push({
        q: { kind: "cge", a: c, k: 1, sig: "cge:" + c + ":1" },
        scope: COL_MASK[c],
        phrase: "column " + COLS[c] + " has a criminal."
      });
    }
    condQs.push({
      q: { kind: "corner", k: 0, sig: "corner:0" },
      scope: CORNER_MASK,
      phrase: "every corner is innocent."
    });
    for (j = 0; j < activeJobs.length; j++) {
      job = activeJobs[j];
      plural = plurals[job];
      mask = jobMask[job];
      cnt = countBits(mask);
      condQs.push({
        q: { kind: "job", job: job, k: 0, mask: mask, size: cnt, sig: "job:" + job + ":0" },
        scope: mask,
        phrase: (cnt === 2 ? "both " + plural + " are innocent." : "every " + job + " is innocent.")
      });
      condQs.push({
        q: { kind: "jobge", job: job, k: 1, mask: mask, size: cnt, sig: "jobge:" + job + ":1" },
        scope: mask,
        phrase: "there is a criminal " + job + "."
      });
    }

    for (a = 0; a < N; a++) {
      for (var negA = 0; negA <= 1; negA++) {
        var prem = "If " + names[a] + (negA ? " is innocent, " : " is a criminal, ");
        for (b = 0; b < N; b++) {
          if (b === a) continue;
          add({
            family: "cond",
            kind: "cond",
            a: a,
            negA: negA,
            q: { kind: "bit", a: b, k: negA ? 0 : 1, sig: "bit:" + b + ":" + (negA ? 0 : 1) },
            sig: "cond:" + a + ":" + negA + ":bit:" + b + ":" + (negA ? 0 : 1),
            text: prem + "so is " + names[b] + "."
          });
          add({
            family: "cond",
            kind: "cond",
            a: a,
            negA: negA,
            q: { kind: "bit", a: b, k: negA ? 1 : 0, sig: "bit:" + b + ":" + (negA ? 1 : 0) },
            sig: "cond:" + a + ":" + negA + ":bit:" + b + ":" + (negA ? 1 : 0),
            text: prem + names[b] + (negA ? " is a criminal." : " is innocent.")
          });
        }
        for (var qi = 0; qi < condQs.length; qi++) {
          if (condQs[qi].scope & (1 << a)) continue;
          add({
            family: "cond",
            kind: "cond",
            a: a,
            negA: negA,
            q: condQs[qi].q,
            sig: "cond:" + a + ":" + negA + ":" + condQs[qi].q.sig,
            text: prem + condQs[qi].phrase
          });
        }
      }
    }

    // Relayed / overheard clues: "<Name> would say <Q>." (true iff Name's alignment matches Q)
    var relayQs = [];
    for (r = 0; r < SIDE; r++) {
      relayQs.push({
        q: { kind: "req", a: r, k: 0, sig: "req:" + r + ":0" },
        phrase: "everyone in row " + (r + 1) + " is innocent."
      });
      relayQs.push({
        q: { kind: "req", a: r, k: 1, sig: "req:" + r + ":1" },
        phrase: "row " + (r + 1) + " has exactly 1 criminal."
      });
      relayQs.push({
        q: { kind: "req", a: r, k: 2, sig: "req:" + r + ":2" },
        phrase: "row " + (r + 1) + " has exactly 2 criminals."
      });
    }
    for (c = 0; c < SIDE; c++) {
      relayQs.push({
        q: { kind: "ceq", a: c, k: 1, sig: "ceq:" + c + ":1" },
        phrase: "column " + COLS[c] + " has exactly 1 criminal."
      });
      relayQs.push({
        q: { kind: "ceq", a: c, k: 2, sig: "ceq:" + c + ":2" },
        phrase: "column " + COLS[c] + " has exactly 2 criminals."
      });
    }
    for (j = 0; j < activeJobs.length; j++) {
      job = activeJobs[j];
      plural = plurals[job];
      mask = jobMask[job];
      cnt = countBits(mask);
      relayQs.push({
        q: { kind: "job", job: job, k: 0, mask: mask, size: cnt, sig: "job:" + job + ":0" },
        phrase: cnt === 2 ? "both " + plural + " are innocent." : "every " + job + " is innocent."
      });
      relayQs.push({
        q: { kind: "job", job: job, k: cnt, mask: mask, size: cnt, sig: "job:" + job + ":" + cnt },
        phrase: cnt === 2 ? "both " + plural + " are criminals." : "every " + job + " is a criminal."
      });
    }
    relayQs.push({
      q: { kind: "center", k: 2, mask: CENTER_MASK, size: 4, sig: "center:2" },
      phrase: "center 4 has exactly 2 criminals."
    });
    relayQs.push({
      q: { kind: "corner", k: 2, sig: "corner:2" },
      phrase: "corners have exactly 2 criminals."
    });

    for (a = 0; a < N; a++) {
      var rPrefix = names[a] + " would say ";
      for (b = 0; b < N; b++) {
        if (b === a) continue;
        add({
          family: "relay",
          kind: "relay",
          a: a,
          q: { kind: "bit", a: b, k: 1, sig: "bit:" + b + ":1" },
          sig: "relay:" + a + ":bit:" + b + ":1",
          text: rPrefix + names[b] + " is a criminal."
        });
        add({
          family: "relay",
          kind: "relay",
          a: a,
          q: { kind: "bit", a: b, k: 0, sig: "bit:" + b + ":0" },
          sig: "relay:" + a + ":bit:" + b + ":0",
          text: rPrefix + names[b] + " is innocent."
        });
      }
      for (var rqi = 0; rqi < relayQs.length; rqi++) {
        add({
          family: "relay",
          kind: "relay",
          a: a,
          q: relayQs[rqi].q,
          sig: "relay:" + a + ":" + relayQs[rqi].q.sig,
          text: rPrefix + relayQs[rqi].phrase
        });
      }
    }

    return list;
  }

  function catalog(cast) {
    if (cast) return buildCatalog(cast);
    if (!CATALOG) CATALOG = buildCatalog(defaultCast());
    return CATALOG;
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

  function clueMatches(clue, m, want) {
    if (holds(clue, m) !== want) return false;
    if (clue.extra && holds(clue.extra, m) !== want) return false;
    return true;
  }

  function applyType(possible, person, type, clue) {
    var bit = type === "criminal" ? 1 : 0;
    var flag = 1 << person;
    var checkClue = !!(clue && !clue.aside);
    var next = [];
    var i, m;
    for (i = 0; i < possible.length; i++) {
      m = possible[i];
      if (bit === 1) {
        if ((m & flag) === 0) continue;
      } else if (m & flag) continue;
      if (checkClue && !clueMatches(clue, m, bit === 0)) continue;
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

  var ASIDES = [
    "No comment.",
    "I was home all night.",
    "Ask somebody else.",
    "The coffee is cold.",
    "I don't know anything.",
    "Leave me out of this.",
    "I already told the officer.",
    "That's not my job.",
    "I have nothing to add.",
    "Talk to my neighbor."
  ];

  var ALL_MASKS = null;
  function allMasks() {
    if (ALL_MASKS) return ALL_MASKS;
    ALL_MASKS = new Array(65536);
    var m;
    for (m = 0; m < 65536; m++) ALL_MASKS[m] = m;
    return ALL_MASKS;
  }

  function makeAside(rng, person) {
    return {
      aside: true,
      family: "aside",
      kind: "aside",
      text: ASIDES[Math.floor(rng() * ASIDES.length)],
      sig: "aside:" + person
    };
  }

  function applyBiconditional(possible, person, clue) {
    var next = [];
    var i, m, innocent;
    for (i = 0; i < possible.length; i++) {
      m = possible[i];
      innocent = ((m >>> person) & 1) === 0;
      if (clueMatches(clue, m, innocent)) next.push(m);
    }
    return next;
  }

  function applyMark(possible, person, type, clue, alreadyVisible) {
    var next = [];
    var bit = type === "criminal" ? 1 : 0;
    var flag = 1 << person;
    var i, m;
    for (i = 0; i < possible.length; i++) {
      m = possible[i];
      if (bit === 1) {
        if ((m & flag) === 0) continue;
      } else if (m & flag) continue;
      next.push(m);
    }
    if (clue && !clue.aside && !alreadyVisible) next = applyBiconditional(next, person, clue);
    return next;
  }

  function openingPossible(puzzle) {
    var possible = allMasks().slice();
    var face = puzzle.faceUp || [];
    var i;
    for (i = 0; i < face.length; i++) {
      possible = applyBiconditional(possible, face[i], puzzle.clues[face[i]]);
    }
    return possible;
  }

  function duePops(puzzle, marks, solved, seen) {
    var pops = puzzle.pops || [];
    var due = [];
    var i, pop;
    for (i = 0; i < pops.length; i++) {
      pop = pops[i];
      if (seen[pop.person]) continue;
      if (marks[pop.person]) continue;
      if (solved < pop.after) continue;
      due.push(pop);
    }
    return due;
  }

  function replay(puzzle, solution, pickFn) {
    var possible = openingPossible(puzzle);
    if (possible.indexOf(solution) < 0) return false;
    var marks = new Array(N);
    var visible = {};
    var seenPop = {};
    var i, solved, guard, options, choice, person, already, clue, t, due, d;
    var face = puzzle.faceUp || [];
    for (i = 0; i < face.length; i++) visible[face[i]] = 1;
    solved = 0;
    guard = 0;
    while (solved < N) {
      if (++guard > 48) return false;
      due = duePops(puzzle, marks, solved, seenPop);
      for (d = 0; d < due.length; d++) {
        seenPop[due[d].person] = 1;
        clue = puzzle.clues[due[d].person];
        if (!clue || clue.aside) continue;
        visible[due[d].person] = 1;
        possible = applyBiconditional(possible, due[d].person, clue);
        if (possible.indexOf(solution) < 0) return false;
      }
      options = [];
      for (i = 0; i < N; i++) {
        if (marks[i]) continue;
        t = forcedType(possible, i);
        if (!t) continue;
        if (((solution >>> i) & 1) !== (t === "criminal" ? 1 : 0)) return false;
        options.push({ i: i, t: t });
      }
      if (!options.length) return false;
      choice = pickFn(options);
      person = choice.i;
      already = !!visible[person];
      marks[person] = choice.t;
      clue = puzzle.clues[person];
      if (clue && !clue.aside) visible[person] = 1;
      possible = applyMark(possible, person, choice.t, clue, already);
      if (possible.indexOf(solution) < 0) return false;
      solved++;
    }
    return possible.length === 1 && possible[0] === solution;
  }

  function canPlay(puzzle, solution) {
    return replay(puzzle, solution, function (options) { return options[0]; });
  }

  function buildBanks(rng, solution, allowDirect, allClues) {
    var all = allClues || catalog();
    var banks = [];
    var p, innocent, groups, g, clue, fam, copy, take, bank, i;
    for (p = 0; p < N; p++) {
      innocent = ((solution >>> p) & 1) === 0;
      groups = {};
      for (g = 0; g < all.length; g++) {
        clue = all[g];
        if ((clue.family === "identity" || clue.family === "ortho") && !allowDirect) continue;
        if ((clue.family === "identity" || clue.family === "cond" || clue.family === "relay") && clue.a === p) continue;
        if (clue.kind === "orth" && ORTHO[clue.a][clue.b] === p) continue;
        if (holds(clue, solution) !== innocent) continue;
        fam = clue.family;
        if (fam === "pair" && (clue.kind === "bothc" || clue.kind === "bothi") && innocent) {
          fam = "pair_direct";
        }
        if (!groups[fam]) groups[fam] = [];
        groups[fam].push(clue);
      }
      bank = [];
      for (fam in groups) {
        if (!Object.prototype.hasOwnProperty.call(groups, fam)) continue;
        copy = groups[fam].slice();
        shuffle(copy, rng);
        take = fam === "pair" ? 5
          : fam === "row" || fam === "col" || fam === "neighbor" || fam === "compare" || fam === "parity" || fam === "connect" || fam === "spatial" || fam === "jobcmp" || fam === "jobgeo" || fam === "cond" || fam === "relay" ? 4
          : fam === "job" || fam === "corner" || fam === "total" ? 3
          : fam === "pair_direct" ? 1
          : 2;
        for (i = 0; i < copy.length && i < take; i++) bank.push(copy[i]);
      }
      shuffle(bank, rng);
      banks.push(bank);
    }
    return banks;
  }

  function masksForKnown(knownMask, solution) {
    var fixed = solution & knownMask;
    var free = [];
    var i, total, k, m, b;
    for (i = 0; i < N; i++) if (!(knownMask & (1 << i))) free.push(i);
    total = 1 << free.length;
    var out = new Array(total);
    for (k = 0; k < total; k++) {
      m = fixed;
      for (b = 0; b < free.length; b++) {
        if (k & (1 << b)) m |= 1 << free[b];
      }
      out[k] = m;
    }
    return out;
  }

  function chosenHas(list, person) {
    var i;
    for (i = 0; i < list.length; i++) if (list[i].person === person) return true;
    return false;
  }

  function findFaceUp(rng, banks, solution, maxKnown, multiOnly) {
    var people = [];
    var i;
    for (i = 0; i < N; i++) people.push(i);
    var all = allMasks();
    var soloCache = {};
    function isSoloForcer(person, clue) {
      var key = person + ":" + clue.sig;
      if (Object.prototype.hasOwnProperty.call(soloCache, key)) return soloCache[key];
      var s = applyBiconditional(all, person, clue);
      var forced = countBits(knownSplit(s).known) > 0;
      soloCache[key] = forced;
      return forced;
    }
    var attempt, strictMulti, step, placed, person, clue, next, pi, ci, tries, knownCount, n, lie, outside, split;
    for (attempt = 0; attempt < 18; attempt++) {
      strictMulti = multiOnly ? attempt < 8 : attempt < 4;
      shuffle(people, rng);
      var possible = all;
      var chosen = [];
      var used = {};
      var touched = 0;
      var success = false;
      for (step = 0; step < 3; step++) {
        placed = false;
        tries = 0;
        for (pi = 0; pi < people.length && tries < 10; pi++) {
          person = people[pi];
          if (chosenHas(chosen, person)) continue;
          if (!banks[person].length) continue;
          tries++;
          var bank = banks[person].slice();
          shuffle(bank, rng);
          for (ci = 0; ci < bank.length && ci < 7; ci++) {
            clue = bank[ci];
            if (used[clue.sig] || used[clue.text]) continue;
            if (strictMulti && (clue.family === "identity" || clue.family === "ortho")) continue;
            var scope = clueTargets(clue) | (1 << person);
            if (strictMulti && step > 0 && (scope & touched) === 0) continue;
            next = applyBiconditional(possible, person, clue);
            if (!next.length) continue;
            if (next.length >= possible.length * 0.92) continue;
            knownCount = countBits(knownSplit(next).known);
            if (knownCount > maxKnown) continue;
            if (strictMulti) {
              if (step === 0 && knownCount > 0) continue;
              if (step === 2 && knownCount < 1) continue;
              if (step > 0 && knownCount > 0 && isSoloForcer(person, clue)) continue;
            } else {
              if (step > 0 && knownCount < 1) continue;
            }
            chosen.push({ person: person, clue: clue });
            used[clue.sig] = 1;
            used[clue.text] = 1;
            touched |= scope;
            possible = next;
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (!placed) break;
        if (step >= 1 && countBits(knownSplit(possible).known) >= 1) {
          success = true;
          if (strictMulti || rng() < 0.65) break;
        }
      }
      if (!success) continue;
      split = knownSplit(possible);
      knownCount = countBits(split.known);
      if (knownCount < 1 || knownCount > maxKnown) continue;
      outside = false;
      for (i = 0; i < N; i++) {
        if ((split.known & (1 << i)) && !chosenHas(chosen, i)) outside = true;
      }
      if (!outside) continue;
      lie = false;
      for (n = 0; n < chosen.length; n++) {
        if (((solution >>> chosen[n].person) & 1) === 1) lie = true;
      }
      if (!lie && attempt < 14) continue;
      return { chosen: chosen, possible: possible, used: used };
    }
    return null;
  }

  function choosePop(rng, banks, possible, solution, solved, visible, used, allowSetup) {
    var people = [];
    var beforeMask = knownSplit(possible).known;
    var before = countBits(beforeMask);
    if (before >= N - 2) return null;
    var marksOnly = before >= 6 ? masksForKnown(beforeMask, solution) : null;
    var i, pi, ci, person, clue, next, nextMask, known, gain, selfForced, soloG, score, best;
    for (i = 0; i < N; i++) {
      if (!solved[i] && !visible[i] && !(beforeMask & (1 << i))) people.push(i);
    }
    if (!people.length) return null;
    shuffle(people, rng);
    best = null;
    for (pi = 0; pi < people.length && pi < 10; pi++) {
      person = people[pi];
      var bank = banks[person].slice();
      shuffle(bank, rng);
      for (ci = 0; ci < bank.length && ci < 8; ci++) {
        clue = bank[ci];
        if (used[clue.sig] || used[clue.text]) continue;
        if (clue.family === "identity" || clue.family === "ortho") continue;
        next = applyBiconditional(possible, person, clue);
        if (!next.length) continue;
        if (next.length >= possible.length * 0.86) continue;
        nextMask = knownSplit(next).known;
        known = countBits(nextMask);
        gain = known - before;
        if (gain > 3) continue;
        if (!allowSetup && gain < 1) continue;
        selfForced = (nextMask & (1 << person)) !== 0;
        // Prefer twist pops: speaker's own role stays unknown & clue doesn't one-shot on its own
        score = 0;
        if (!selfForced) score += 120;
        else if (allowSetup) continue; // for voluntary mid-game pops, never immediately one-shot the speaker
        if (gain === 0) {
          var shrink = possible.length ? 1 - (next.length / possible.length) : 0;
          if (shrink < 0.22) continue;
          score += 85 + shrink * 40;
        } else {
          score += 105 - (gain - 1) * 18;
        }
        if (marksOnly) {
          var soloNext = applyBiconditional(marksOnly, person, clue);
          soloG = countBits(knownSplit(soloNext).known & ~beforeMask & 0xffff);
          if (soloG === 0) score += 85;
          else if (allowSetup) score -= 50;
        }
        if (((solution >>> person) & 1) === 1) score += 18;
        if (clue.family === "connect" || clue.family === "compare" || clue.family === "parity" || clue.family === "corner" || clue.family === "spatial" || clue.family === "jobcmp" || clue.family === "jobgeo" || clue.family === "cond" || clue.family === "relay") score += 16;
        if (!best || score > best.score) {
          best = { person: person, clue: clue, possible: next, gain: gain, selfForced: selfForced, score: score };
        }
      }
    }
    return best;
  }

  function applySolution(possible, person, clue, solution) {
    var type = ((solution >>> person) & 1) === 1 ? "criminal" : "innocent";
    return applyType(possible, person, type, clue);
  }

  function isBluntClue(clue, innocent) {
    if (clue.family === "identity" || clue.family === "ortho") return true;
    if (clue.kind === "cond") return !innocent && clue.q && clue.q.kind === "bit";
    if (!innocent) return false;
    if (clue.kind === "bothc" || clue.kind === "bothi" || clue.kind === "nn" || clue.kind === "na") return true;
    if ((clue.kind === "req" || clue.kind === "ceq" || clue.kind === "corner" || clue.kind === "center" || clue.kind === "diag") && (clue.k === 0 || clue.k === 4)) return true;
    if ((clue.kind === "job" || clue.kind === "betw" || clue.kind === "jrow" || clue.kind === "jcol" || clue.kind === "jnb") && (clue.k === 0 || clue.k === clue.size)) return true;
    return false;
  }

  function pickFrontier(frontier, banks, possible, solution, used, rng, maxNew, multiPref) {
    var before = knownSplit(possible).known;
    var beforeCount = countBits(before);
    var marksOnly = beforeCount >= 6 ? masksForKnown(before, solution) : null;
    var attempt, allowLoose, order, local, chosen, cur, curKnown, failed, pi, person, clue;
    for (attempt = 0; attempt < 18; attempt++) {
      allowLoose = attempt >= 12;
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
        var innocent = ((solution >>> person) & 1) === 0;
        var isLast = pi === order.length - 1;
        var needGainNow = isLast && countBits(curKnown & ~before & 0xffff) === 0 && countBits(curKnown) < N;
        var candidates = [];
        var bi;
        for (bi = 0; bi < banks[person].length; bi++) {
          clue = banks[person][bi];
          if (local[clue.text] || local[clue.sig]) continue;
          candidates.push(clue);
        }
        shuffle(candidates, rng);
        var best = null;
        var limit = Math.min(candidates.length, 12);
        var ci;
        for (ci = 0; ci < limit; ci++) {
          var cand = candidates[ci];
          var next = applySolution(cur, person, cand, solution);
          if (!next.length) continue;
          var nk = knownSplit(next).known;
          var g = countBits(nk & ~curKnown & 0xffff);
          if (g > maxNew && !allowLoose) continue;
          var done = countBits(curKnown) === N;
          if (g === 0) {
            if (needGainNow && !allowLoose) continue;
            if (!done && !allowLoose && next.length > cur.length * 0.82) continue;
          }
          var blunt = isBluntClue(cand, innocent);
          var score = 0;
          if (g === 0) {
            // Setup clue that narrows possibilities for the next speaker to intersect with
            var shrink = cur.length ? 1 - (next.length / cur.length) : 0;
            score = (multiPref && !isLast ? 125 : 70) + shrink * 35;
          } else {
            score = 110 - Math.max(0, g - 2) * 14;
            if (marksOnly) {
              var soloNext = applySolution(marksOnly, person, cand, solution);
              var soloG = countBits(knownSplit(soloNext).known & ~before & 0xffff);
              if (soloG === 0) score += multiPref ? 95 : 55;
              else if (g > soloG) score += 35;
              else if (multiPref) score -= 25;
            }
          }
          if (blunt) score -= multiPref ? 45 : 20;
          if (cand.family === "compare" || cand.family === "parity" || cand.family === "corner" || cand.family === "neighbor" || cand.family === "connect" || cand.family === "spatial" || cand.family === "jobcmp" || cand.family === "jobgeo" || cand.family === "cond" || cand.family === "relay") score += 16;
          else if (cand.kind === "one" || cand.kind === "same" || cand.family === "job") score += 10;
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
      if (countBits(curKnown & ~before & 0xffff) < 1 && beforeCount !== N) continue;
      return { clues: chosen, possible: cur };
    }
    return null;
  }

  function faceUpSolved(faceUp, solved) {
    var i;
    for (i = 0; i < faceUp.length; i++) if (!solved[faceUp[i]]) return false;
    return true;
  }

  function commitPop(pop, clues, used, visible, pops, solvedCount) {
    clues[pop.person] = pop.clue;
    used[pop.clue.text] = 1;
    used[pop.clue.sig] = 1;
    visible[pop.person] = 1;
    pops.push({ after: solvedCount, person: pop.person });
  }

  function tryAttachDouble(rng, person, primary, banks, possible, used, maxKnown) {
    if (!primary || primary.aside || primary.extra) return null;
    if (primary.text.length > 38) return null;
    if (primary.family === "cond" || primary.family === "relay") return null;
    var beforeMask = knownSplit(possible).known;
    if (beforeMask & (1 << person)) return null;
    var bank = banks[person].slice();
    shuffle(bank, rng);
    for (var ci = 0; ci < bank.length && ci < 12; ci++) {
      var cand = bank[ci];
      if (used[cand.sig] || used[cand.text]) continue;
      if (cand.family === primary.family) continue;
      if (cand.family === "identity" || cand.family === "ortho" || cand.family === "cond" || cand.family === "relay") continue;
      if (cand.text.length > 38 || primary.text.length + cand.text.length > 68) continue;
      var combo = {
        aside: false,
        family: primary.family,
        kind: primary.kind,
        a: primary.a,
        b: primary.b,
        k: primary.k,
        job: primary.job,
        mask: primary.mask,
        mask2: primary.mask2,
        size: primary.size,
        sig: primary.sig,
        text: primary.text,
        extra: cand
      };
      var next = applyBiconditional(possible, person, cand);
      if (!next.length) continue;
      if (next.length >= possible.length * 0.78) continue;
      var nextMask = knownSplit(next).known;
      if (nextMask & (1 << person)) continue;
      if (countBits(nextMask) > maxKnown) continue;
      return { clue: combo, extra: cand, possible: next };
    }
    return null;
  }

  function tryOnce(rng, plan, allClues) {
    var solution = 0;
    var idx = [];
    var i;
    for (i = 0; i < N; i++) idx.push(i);
    shuffle(idx, rng);
    for (i = 0; i < plan.liars; i++) solution |= 1 << idx[i];
    if (countBits(solution) !== plan.liars) return null;
    if (countBits(solution) === 0 || countBits(solution) === N) return null;

    var banks = buildBanks(rng, solution, plan.identity, allClues);
    for (i = 0; i < N; i++) if (!banks[i].length) return null;

    var opening = findFaceUp(rng, banks, solution, plan.maxOpen || 4, !!plan.multi);
    if (!opening) return null;

    var clues = new Array(N);
    var faceUp = [];
    var used = opening.used;
    for (i = 0; i < opening.chosen.length; i++) {
      clues[opening.chosen[i].person] = opening.chosen[i].clue;
      faceUp.push(opening.chosen[i].person);
    }

    var possible = opening.possible;
    // Each unverified opener independently gets a small chance of a 2nd coupled statement
    for (i = 0; i < faceUp.length; i++) {
      if (rng() >= 0.16) continue;
      var dbl = tryAttachDouble(rng, faceUp[i], clues[faceUp[i]], banks, possible, used, (plan.maxOpen || 4) + 1);
      if (dbl) {
        clues[faceUp[i]] = dbl.clue;
        used[dbl.extra.sig] = 1;
        used[dbl.extra.text] = 1;
        possible = dbl.possible;
      }
    }

    var solved = {};
    var solvedCount = 0;
    var visible = {};
    for (i = 0; i < faceUp.length; i++) visible[faceUp[i]] = 1;
    var pops = [];
    var popTarget = typeof plan.pops === "number" ? plan.pops : (plan.pop ? 1 : 0);
    var lastPopAt = -99;
    var asideCount = 0;
    var waves = 1;
    var guard = 0;

    while (solvedCount < N) {
      if (++guard > 48) return null;

      var split = knownSplit(possible);
      var knownNow = countBits(split.known);
      var canTwistPop = pops.length < popTarget
        && knownNow < N - 2
        && solvedCount >= (pops.length === 0 ? Math.max(3, faceUp.length) : lastPopAt + 3);

      if (canTwistPop && (pops.length > 0 || faceUpSolved(faceUp, solved) || solvedCount >= 4)) {
        var twist = choosePop(rng, banks, possible, solution, solved, visible, used, true);
        if (twist) {
          commitPop(twist, clues, used, visible, pops, solvedCount);
          lastPopAt = solvedCount;
          possible = twist.possible;
          if (rng() < 0.16) {
            var popDbl = tryAttachDouble(rng, twist.person, clues[twist.person], banks, possible, used, knownNow + 3);
            if (popDbl) {
              clues[twist.person] = popDbl.clue;
              used[popDbl.extra.sig] = 1;
              used[popDbl.extra.text] = 1;
              possible = popDbl.possible;
            }
          }
          waves++;
          continue;
        }
      }

      var frontier = [];
      for (i = 0; i < N; i++) {
        if ((split.known & (1 << i)) && !solved[i]) frontier.push(i);
      }
      if (!frontier.length) {
        if (pops.length < Math.max(1, popTarget)) {
          var rescue = choosePop(rng, banks, possible, solution, solved, visible, used, false);
          if (rescue) {
            commitPop(rescue, clues, used, visible, pops, solvedCount);
            lastPopAt = solvedCount;
            possible = rescue.possible;
            waves++;
            continue;
          }
        }
        return null;
      }

      var unassigned = [];
      for (i = 0; i < frontier.length; i++) if (!clues[frontier[i]]) unassigned.push(frontier[i]);

      if (countBits(split.known) === N || unassigned.length === 0) {
        for (i = 0; i < unassigned.length; i++) {
          clues[unassigned[i]] = makeAside(rng, unassigned[i]);
          asideCount++;
        }
        for (i = 0; i < frontier.length; i++) {
          if (!solved[frontier[i]]) {
            solved[frontier[i]] = 1;
            solvedCount++;
          }
        }
        waves++;
        continue;
      }

      var picked = pickFrontier(unassigned, banks, possible, solution, used, rng, plan.maxNew, !!plan.multi);
      if (!picked) return null;
      var clueMap = picked.clues;
      var baseKnown = countBits(split.known);
      var di, sj, dropped, trial, tk, speakersLeft;
      for (di = unassigned.length - 1; di >= 0; di--) {
        if (asideCount >= plan.asides) break;
        speakersLeft = 0;
        for (sj = 0; sj < unassigned.length; sj++) if (clueMap[unassigned[sj]]) speakersLeft++;
        if (speakersLeft <= 1) break;
        dropped = unassigned[di];
        if (!clueMap[dropped]) continue;
        trial = possible;
        for (sj = 0; sj < unassigned.length; sj++) {
          if (unassigned[sj] === dropped || !clueMap[unassigned[sj]]) continue;
          trial = applySolution(trial, unassigned[sj], clueMap[unassigned[sj]], solution);
        }
        if (!trial.length) continue;
        tk = countBits(knownSplit(trial).known);
        if (tk > baseKnown || tk === N) {
          delete clueMap[dropped];
          clues[dropped] = makeAside(rng, dropped);
          asideCount++;
        }
      }

      var cur = possible;
      for (i = 0; i < unassigned.length; i++) {
        var sp = unassigned[i];
        if (!clueMap[sp]) {
          if (!clues[sp]) {
            clues[sp] = makeAside(rng, sp);
            asideCount++;
          }
          continue;
        }
        clues[sp] = clueMap[sp];
        used[clueMap[sp].text] = 1;
        used[clueMap[sp].sig] = 1;
        cur = applySolution(cur, sp, clueMap[sp], solution);
      }
      if (!cur.length) return null;
      possible = cur;
      for (i = 0; i < frontier.length; i++) {
        if (!solved[frontier[i]]) {
          solved[frontier[i]] = 1;
          solvedCount++;
        }
      }
      waves++;
    }

    for (i = 0; i < N; i++) if (!clues[i]) clues[i] = makeAside(rng, i);
    if (waves < plan.minWaves) return null;
    if (asideCount < 1) return null;

    return {
      solution: solution,
      waves: waves,
      puzzle: { faceUp: faceUp, clues: clues, pops: pops }
    };
  }

  function fallback(seed, liars, allClues) {
    var relax, rng, built;
    for (relax = 0; relax < 10; relax++) {
      rng = mulberry32((seed ^ 0x51f15e ^ (relax * 97)) >>> 0);
      built = tryOnce(rng, {
        liars: liars,
        maxNew: 8,
        minWaves: 2,
        identity: true,
        pops: relax % 2 === 0 ? 1 : 0,
        asides: 3
      }, allClues);
      if (built) {
        built.fallback = true;
        return built;
      }
    }
    return null;
  }

  // Target log-effort bands by weekday (0=Sun .. 6=Sat), right-skewed toward easier days.
  // Liars, mid-game pops, and all clue types (including direct clues) vary freely on every day;
  // generation rolls candidates until a playable grid lands inside today's band.
  var DAY_BANDS = [
    { min: 5.00, max: 6.20 }, // Sun: Diabolical
    { min: 2.35, max: 3.55 }, // Mon: Gentle
    { min: 3.15, max: 3.95 }, // Tue: Gentle / Moderate
    { min: 3.60, max: 4.30 }, // Wed: Moderate
    { min: 3.90, max: 4.55 }, // Thu: Moderate / Tough
    { min: 4.35, max: 5.00 }, // Fri: Tough
    { min: 4.60, max: 5.30 }  // Sat: Tough / Diabolical
  ];

  var TIER_BANDS = {
    gentle: { min: 2.35, max: 3.60, label: "Gentle" },
    moderate: { min: 3.65, max: 4.35, label: "Moderate" },
    tough: { min: 4.35, max: 5.00, label: "Tough" },
    diabolical: { min: 5.00, max: 6.30, label: "Diabolical" }
  };

  function tierForLogD(logD) {
    if (logD >= 5.00) return "Diabolical";
    if (logD >= 4.35) return "Tough";
    if (logD >= 3.65) return "Moderate";
    return "Gentle";
  }

  function planForSeed(seed, opts) {
    if (opts && opts.band) {
      return {
        weekday: null,
        band: { min: opts.band.min, max: opts.band.max }
      };
    }
    var wd = weekdayFromSeed(seed);
    var band = DAY_BANDS[wd];
    return {
      weekday: wd,
      band: { min: band.min, max: band.max }
    };
  }

  function sampleCandidateConfig(rng, band) {
    var mid = (band.min + band.max) * 0.5;
    // Free liar count (2..7) and pop count (0..3) on every day — no rigid weekday caps
    var liars = 2 + Math.floor(rng() * 6);
    var pops = Math.floor(rng() * 4);
    // All clue types (including direct identity/ortho clues) allowed on every day
    var multiProb = mid < 3.85 ? 0.30 : mid > 4.95 ? 0.85 : 0.65;
    var multi = rng() < multiProb;
    var maxNew = mid < 3.85
      ? (3 + Math.floor(rng() * 3))
      : mid > 4.95
        ? (2 + (rng() < 0.45 ? 1 : 0))
        : (2 + Math.floor(rng() * 3));
    var minWaves = mid < 3.85 ? 2 : 3;
    var maxOpen = mid < 3.85 ? 5 : 4;
    return {
      liars: liars,
      maxNew: maxNew,
      maxOpen: maxOpen,
      minWaves: minWaves,
      identity: true,
      multi: multi,
      pops: pops,
      asides: 2 + Math.floor(rng() * 3)
    };
  }

  function bandDistance(logD, band) {
    if (logD < band.min) return band.min - logD;
    if (logD > band.max) return logD - band.max;
    return 0;
  }

  function cloneClue(c) {
    if (!c) return c;
    var out = {
      aside: !!c.aside,
      family: c.family,
      kind: c.kind,
      a: c.a,
      b: c.b,
      k: c.k,
      job: c.job,
      mask: c.mask,
      mask2: c.mask2,
      size: c.size,
      sig: c.sig,
      text: !c.aside && typeof c.text === "string" ? c.text.replace(/\.$/, "") : c.text
    };
    if (c.negA != null) out.negA = c.negA;
    if (c.q) out.q = cloneClue(c.q);
    if (c.extra) out.extra = cloneClue(c.extra);
    return out;
  }

  function packagePuzzle(built, seed, cast, meta, opts, preDiff) {
    var isPractice = !!(opts && opts.practice);
    var puzzle = {
      version: VERSION,
      seed: seed,
      practice: isPractice,
      practiceTier: isPractice ? opts.practice : "",
      ymd: isPractice ? "" : ymdFromSeed(seed),
      label: isPractice ? "Practice" : labelFromSeed(seed),
      weekday: isPractice ? null : weekdayFromSeed(seed),
      names: cast.names.slice(),
      jobs: cast.jobs.slice(),
      people: cast.people.map(function (p) {
        return { name: p.name, job: p.job, row: p.row, col: p.col };
      }),
      faceUp: built.puzzle.faceUp.slice(),
      pops: built.puzzle.pops.map(function (pop) {
        return { after: pop.after, person: pop.person };
      }),
      clues: built.puzzle.clues.map(cloneClue)
    };
    var diff = preDiff || analyzeDifficulty(puzzle, built.solution);
    puzzle.difficulty = { score: diff.score, logD: diff.logD, tier: diff.tier };
    if (opts && opts.debug) {
      puzzle.solution = built.solution;
      puzzle.waves = built.waves;
      puzzle.fallback = !!built.fallback;
      puzzle.meta = meta;
      puzzle.diff = diff;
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
    var plan = planForSeed(seed, opts);
    var band = plan.band;
    var cast = buildCast(seed, !!(opts && opts.practice));
    var allClues = buildCatalog(cast);
    var t0 = Date.now();
    var rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    var attempts = 0;
    var scored = 0;
    var best = null;
    var maxCandidates = (opts && opts.maxCandidates) || 8;
    var maxAttempts = maxCandidates * 4;

    while (attempts < maxAttempts && scored < maxCandidates) {
      attempts++;
      var cfg = sampleCandidateConfig(rng, band);
      var built = tryOnce(rng, cfg, allClues);
      if (!built) continue;
      if (!canPlay(built.puzzle, built.solution)) continue;
      scored++;
      var diff = analyzeDifficulty(built.puzzle, built.solution);
      var dist = bandDistance(diff.logD, band);
      if (dist === 0) {
        return packagePuzzle(built, seed, cast, {
          attempts: attempts,
          candidates: scored,
          inBand: true,
          band: band,
          ms: Date.now() - t0,
          fallback: false
        }, opts, diff);
      }
      if (!best || dist < best.dist) {
        best = { built: built, diff: diff, dist: dist };
      }
    }

    if (best) {
      return packagePuzzle(best.built, seed, cast, {
        attempts: attempts,
        candidates: scored,
        inBand: false,
        band: band,
        ms: Date.now() - t0,
        fallback: false
      }, opts, best.diff);
    }

    var fb = fallback(seed, 3 + (seed % 3), allClues);
    if (!fb || !canPlay(fb.puzzle, fb.solution)) {
      throw new Error("Clues by Kellen failed to build a puzzle");
    }
    var fbDiff = analyzeDifficulty(fb.puzzle, fb.solution);
    return packagePuzzle(fb, seed, cast, {
      attempts: attempts,
      candidates: scored,
      inBand: bandDistance(fbDiff.logD, band) === 0,
      band: band,
      ms: Date.now() - t0,
      fallback: true
    }, opts, fbDiff);
  }

  function generatePractice(tier, seed, opts) {
    var key = String(tier || "moderate").toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(TIER_BANDS, key)) key = "moderate";
    var s = (typeof seed === "number" && isFinite(seed) && seed > 0)
      ? (seed >>> 0)
      : ((Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0);
    return generate(s, {
      band: TIER_BANDS[key],
      practice: key,
      maxCandidates: (opts && opts.maxCandidates) || 12,
      debug: !!(opts && opts.debug)
    });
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

  function clueTargets(clue) {
    if (!clue || clue.aside) return 0;
    var base = 0;
    switch (clue.kind) {
      case "req":
      case "rge":
      case "rev":
      case "rconn":
        base = ROW_MASK[clue.a] || 0;
        break;
      case "ceq":
      case "cge":
      case "cev":
      case "cconn":
        base = COL_MASK[clue.a] || 0;
        break;
      case "rgt":
      case "rsame":
        base = (ROW_MASK[clue.a] || 0) | (ROW_MASK[clue.b] || 0);
        break;
      case "cgt":
      case "csame":
        base = (COL_MASK[clue.a] || 0) | (COL_MASK[clue.b] || 0);
        break;
      case "bit":
      case "neq":
      case "nev":
      case "nn":
      case "na":
      case "orth":
      case "jnb":
        base = 1 << clue.a;
        break;
      case "bothc":
      case "bothi":
      case "one":
      case "same":
        base = (1 << clue.a) | (1 << clue.b);
        break;
      case "job":
      case "jobge":
      case "jobev":
      case "jrow":
      case "jcol":
      case "center":
      case "centev":
      case "diag":
      case "diagev":
      case "betw":
        base = clue.mask != null ? clue.mask : (JOB_MASK[clue.job] || 0);
        break;
      case "jgt":
      case "jsame":
        base = (clue.mask || 0) | (clue.mask2 || 0);
        break;
      case "corner":
        base = CORNER_MASK;
        break;
      case "cond":
      case "relay":
        base = (1 << clue.a) | clueTargets(clue.q);
        break;
      default:
        base = 0;
    }
    if (clue.extra) base |= clueTargets(clue.extra);
    return base;
  }

  // Full bitmask of people whose roles a clue constrains (unlike clueTargets, which only highlights a named person for neighbor/ortho clues).
  function clueScopeMask(clue) {
    if (!clue || clue.aside) return 0;
    var base = 0;
    switch (clue.kind) {
      case "neq":
      case "nev":
      case "nn":
      case "na":
        base = NB_MASK[clue.a] || 0;
        break;
      case "jnb":
        base = clue.mask || 0;
        break;
      case "orth":
        base = ORTHO[clue.a] && ORTHO[clue.a][clue.b] >= 0 ? (1 << ORTHO[clue.a][clue.b]) : 0;
        break;
      case "tot":
        base = 0xffff;
        break;
      case "cond":
      case "relay":
        base = (1 << clue.a) | clueScopeMask(clue.q);
        break;
      default:
        base = clueTargets(clue);
    }
    if (clue.extra) base |= clueScopeMask(clue.extra);
    return base;
  }

  function singleClueWeight(clue, openMask) {
    if (!clue || clue.aside) return 1;
    var unk = countBits(clueScopeMask({ kind: clue.kind, a: clue.a, b: clue.b, job: clue.job, mask: clue.mask, mask2: clue.mask2, q: clue.q }) & openMask);
    // Larger active-unknown scope (e.g. an open column, job, or 8-neighbor ring) takes more mental tracking
    var scope = 1 + 0.14 * Math.log(1 + unk);
    var kindMul = 1.0;
    if (clue.kind === "relay") kindMul = 1.3;
    else if (clue.kind === "cond") kindMul = 1.25;
    else if (clue.kind === "rconn" || clue.kind === "cconn") kindMul = 1.25;
    else if (clue.kind === "rgt" || clue.kind === "rsame" || clue.kind === "cgt" || clue.kind === "csame" || clue.kind === "jgt" || clue.kind === "jsame") kindMul = 1.2;
    else if (clue.kind === "rev" || clue.kind === "cev" || clue.kind === "nev" || clue.kind === "centev" || clue.kind === "diagev" || clue.kind === "jobev") kindMul = 1.15;
    else if (clue.kind === "tot") kindMul = 1.2;
    return scope * kindMul;
  }

  function clueWeight(clue, openMask) {
    if (!clue || clue.aside) return 1;
    var w = singleClueWeight(clue, openMask);
    if (clue.extra) w += 0.45 * singleClueWeight(clue.extra, openMask);
    return w;
  }

  function analyzeDifficulty(puzzle, solution) {
    var possible = openingPossible(puzzle);
    var marks = new Array(N);
    var visible = {};
    var seenPop = {};
    var face = puzzle.faceUp || [];
    var i, j, m, t;
    for (i = 0; i < face.length; i++) visible[face[i]] = 1;

    var solved = 0;
    var guard = 0;
    var sumExcess = 0;
    var maxE = 0;
    var peak = { k: 1, u: 0, lies: 0, avail: 0, eff: 1 };
    var sumK = 0;
    var multiSteps = 0;
    var unverifiedSteps = 0;

    while (solved < N && ++guard <= 48) {
      var due = duePops(puzzle, marks, solved, seenPop);
      for (i = 0; i < due.length; i++) {
        var pop = due[i];
        seenPop[pop.person] = 1;
        var pClue = puzzle.clues[pop.person];
        if (!pClue || pClue.aside) continue;
        visible[pop.person] = 1;
        possible = applyBiconditional(possible, pop.person, pClue);
      }

      var openMask = 0;
      var knownMask = 0;
      var solMask = 0;
      for (m = 0; m < N; m++) {
        if (!marks[m]) {
          openMask |= (1 << m);
        } else {
          knownMask |= (1 << m);
          if (marks[m] === "criminal") solMask |= (1 << m);
        }
      }
      // Count only still-live clues (skip asides, fully-settled scopes, and logically exhausted statements)
      var openCount = countBits(openMask);
      var marksOnly = openCount <= 10 ? masksForKnown(knownMask, solMask) : null;
      var avail = 0;
      for (m = 0; m < N; m++) {
        if (!marks[m] && !visible[m]) continue;
        var oc = puzzle.clues[m];
        if (!oc || oc.aside) continue;
        if (marks[m]) {
          if ((clueScopeMask(oc) & openMask) === 0) continue;
          if (marksOnly && applyType(marksOnly, m, marks[m], oc).length === marksOnly.length) continue;
        }
        avail++;
      }

      var best = null;
      for (i = 0; i < N; i++) {
        if (marks[i]) continue;
        t = forcedType(possible, i);
        if (!t) continue;
        var sub = hintClues(puzzle, marks, visible, i);
        var k = Math.max(1, sub.length);
        var u = 0;
        var lies = 0;
        var wSum = 0;
        for (j = 0; j < sub.length; j++) {
          var sp = sub[j];
          if (!marks[sp]) u++;
          else if (marks[sp] === "criminal") lies++;
          wSum += clueWeight(puzzle.clues[sp], openMask);
        }
        var avgW = sub.length ? wSum / sub.length : 1;
        var search = 1 + 0.12 * Math.max(0, avail - k) * (k === 1 ? 0.35 : 1.0);
        var eff = Math.pow(k, 1.45) * Math.pow(1.8, u) * Math.pow(1.08, lies) * avgW * search;
        if (!best || eff < best.eff) {
          best = { i: i, t: t, k: k, u: u, lies: lies, avail: avail, eff: eff };
        }
      }
      if (!best) break;

      sumExcess += Math.max(0, best.eff - 1);
      sumK += best.k;
      if (best.k >= 2) multiSteps++;
      if (best.u > 0) unverifiedSteps++;
      if (best.eff > maxE) {
        maxE = best.eff;
        peak = best;
      }

      var already = !!visible[best.i];
      var cl = puzzle.clues[best.i];
      marks[best.i] = best.t;
      if (cl && !cl.aside) visible[best.i] = 1;
      possible = applyMark(possible, best.i, best.t, cl, already);
      solved++;
    }

    var logD = Math.log(1 + sumExcess + 2 * maxE);
    // Map logD (~2.4..6.2) onto a clean 0..100 display score alongside the raw logD
    var score = Math.round(Math.max(0, Math.min(100, ((logD - 2.3) / 3.9) * 100)));
    var tier = tierForLogD(logD);
    var liars = typeof solution === "number" ? countBits(solution) : 0;
    return {
      score: score,
      logD: Math.round(logD * 100) / 100,
      tier: tier,
      liars: liars,
      pops: (puzzle.pops || []).length,
      maxE: Math.round(maxE * 10) / 10,
      peakK: peak.k,
      peakU: peak.u,
      peakLies: peak.lies,
      avgK: solved ? Math.round((sumK / solved) * 100) / 100 : 0,
      multiSteps: multiSteps,
      unverifiedSteps: unverifiedSteps
    };
  }

  function hintClues(puzzle, marks, visible, target) {
    var open = [];
    var knownMask = 0;
    var solMask = 0;
    var i, a, b, c, m;
    for (i = 0; i < N; i++) {
      if (marks[i]) {
        knownMask |= 1 << i;
        if (marks[i] === "criminal") solMask |= 1 << i;
      }
      if ((marks[i] || (visible && visible[i])) && puzzle.clues[i] && !puzzle.clues[i].aside) {
        open.push(i);
      }
    }
    var base = masksForKnown(knownMask, solMask);
    var singles = new Array(open.length);
    // 1. Check single open clues
    for (i = 0; i < open.length; i++) {
      a = open[i];
      singles[i] = applyBiconditional(base, a, puzzle.clues[a]);
      if (forcedType(singles[i], target)) return [a];
    }
    // 2. Check pairs of open clues
    for (i = 0; i < open.length; i++) {
      for (var j = i + 1; j < open.length; j++) {
        b = open[j];
        m = applyBiconditional(singles[i], b, puzzle.clues[b]);
        if (forcedType(m, target)) return [open[i], b];
      }
    }
    // 3. Check triples of open clues (bounded for speed)
    if (open.length <= 10) {
      for (i = 0; i < open.length; i++) {
        for (var j2 = i + 1; j2 < open.length; j2++) {
          var pairM = applyBiconditional(singles[i], open[j2], puzzle.clues[open[j2]]);
          for (var k = j2 + 1; k < open.length; k++) {
            c = open[k];
            m = applyBiconditional(pairM, c, puzzle.clues[c]);
            if (forcedType(m, target)) return [open[i], open[j2], c];
          }
        }
      }
    }
    // 4. Fallback: greedy minimization over all open clues
    var active = open.slice();
    for (i = active.length - 1; i >= 0; i--) {
      var cur = base;
      for (var r = 0; r < active.length; r++) {
        if (r === i) continue;
        cur = applyBiconditional(cur, active[r], puzzle.clues[active[r]]);
      }
      if (forcedType(cur, target)) active.splice(i, 1);
    }
    return active;
  }

  function playRandom(puzzle, solution, rng) {
    return replay(puzzle, solution, function (options) {
      return options[Math.floor(rng() * options.length)];
    });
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
    clueTargets: clueTargets,
    analyzeDifficulty: analyzeDifficulty,
    hintClues: hintClues,
    TIER_BANDS: TIER_BANDS,
    generate: generate,
    generatePractice: generatePractice,
    openingPossible: openingPossible,
    applyBiconditional: applyBiconditional,
    applyMark: applyMark,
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
