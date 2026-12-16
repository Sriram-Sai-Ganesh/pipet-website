// Animated demos of the two synthetic tasks in the "State tracking and recall" section.
// Both draw examples of the task. No model runs in the page.
const range = (n) => [...Array(n).keys()];
const clamp = (v) => Math.max(0, Math.min(1, v));
const shuffled = (items) => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const checked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

// Fills `el` with a play button and a slider. Time T is counted in steps: T = 2.5 is halfway through
// step 3. draw(T) must draw the whole figure for that time. Playback moves at `speed` steps per second,
// rests on the last frame, calls onRestart (if given), then starts again.
function makePlayer(el, speed, draw, onRestart) {
  el.innerHTML =
    '<button type="button" class="toggle">' +
    '<svg class="pause" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 1h4v12H2zM8 1h4v12H8z"/></svg>' +
    '<svg class="play" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1l10 6-10 6z"/></svg></button>' +
    '<div class="scrub"><input type="range" min="0" step="0.01" aria-label="Animation position"></div>' +
    '<div class="readout" aria-hidden="true"></div>';
  const [toggle, scrub, readout] = el.children;
  const slider = scrub.firstChild;
  const REST = 1.5 * speed; // the rest on the last frame, in steps
  let T = 0, steps = 1, last = null, running = false, onScreen = false;
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  function show() {
    const shown = Math.min(T, steps);
    slider.value = shown;
    slider.style.setProperty("--p", `${(shown / steps) * 100}%`);
    readout.textContent = `${Math.ceil(shown)} / ${steps}`;
    slider.setAttribute("aria-valuetext", `Step ${Math.ceil(shown)} of ${steps}`);
    draw(shown);
  }
  function frame(now) {
    if (!playing || !onScreen) {
      running = false;
      last = null;
      return;
    }
    if (last !== null) {
      T += Math.min((now - last) / 1000, 0.1) * speed;
      if (T >= steps + REST) {
        T = 0;
        onRestart?.();
      }
      show();
    }
    last = now;
    requestAnimationFrame(frame);
  }
  function kick() {
    if (running || !playing || !onScreen) return;
    running = true;
    requestAnimationFrame(frame);
  }
  function setPlaying(on) {
    playing = on;
    toggle.classList.toggle("paused", !on);
    toggle.setAttribute("aria-label", on ? "Pause animation" : "Play animation");
    kick();
  }

  toggle.addEventListener("click", () => setPlaying(!playing));
  slider.addEventListener("pointerdown", () => setPlaying(false));
  slider.addEventListener("input", () => {
    setPlaying(false);
    T = +slider.value;
    show();
  });
  // Arrow keys move one whole step.
  slider.addEventListener("keydown", (e) => {
    const forward = e.key === "ArrowRight" || e.key === "ArrowUp";
    if (!forward && e.key !== "ArrowLeft" && e.key !== "ArrowDown") return;
    e.preventDefault();
    setPlaying(false);
    const at = Math.min(T, steps);
    T = forward ? Math.min(steps, Math.floor(at + 1e-3) + 1) : Math.max(0, Math.ceil(at - 1e-3) - 1);
    show();
  });
  // Don't spend frames while scrolled out of view.
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    kick();
  }).observe(el);
  setPlaying(playing);

  return {
    // Start again from time 0 with a new number of steps.
    reset(stepCount) {
      steps = stepCount;
      T = 0;
      slider.max = steps;
      scrub.querySelectorAll(".tick").forEach((tick) => tick.remove());
      for (let i = 0; i <= steps; i++) {
        const tick = document.createElement("div");
        tick.className = "tick";
        tick.style.left = `calc(8px + (100% - 16px) * ${i / steps})`; // 8px = half the thumb
        scrub.insertBefore(tick, slider);
      }
      show();
    },
    redraw: show,
  };
}

// Picks the other option of a two-option choice. Each pass of an animation shows one model; the next pass
// shows the other.
function switchChoice(name) {
  const other = document.querySelector(`input[name="${name}"]:not(:checked)`);
  other.checked = true;
  const ring = (size, alpha) => ({ boxShadow: `0 0 0 ${size}px rgba(37, 99, 235, ${alpha})` });
  other.closest(".choice").animate([ring(0, 0), ring(6, 0.45), ring(0, 0)], 1200); // draw the eye to the switch
}

// Permutation composition
{
  const COLORS = ["#2563eb", "#b4532a", "#0f766e", "#7c3aed", "#be185d"]; // each dark enough for a white letter
  const LETTERS = "ABCDE";
  const STEPS = 12, COL = 54, PAD = 28, ROW = 30;
  const LABELS = 125; // extra room on the left for the labels of the output rows
  // How often each model named the right order after each of the first 12 tokens: the share of 1000 test
  // sequences, for the best of 5 training runs at each position. These are the numbers behind the paper's
  // state-tracking figures (which also average over neighbouring positions). The RNN's and PipeT's best
  // runs are right every time at all 12 positions, for 3 and for 5 balls.
  const ALWAYS = Array(STEPS).fill(1);
  const ACCURACY = {
    transformer: {
      3: [1, 0.864, 0.989, 0.998, 1, 1, 0.996, 0.99, 0.99, 0.99, 0.991, 0.983],
      5: [1, 0.998, 1, 1, 1, 1, 0.999, 0.996, 0.012, 0.017, 0.017, 0.018],
    },
    recurrent: { 3: ALWAYS, 5: ALWAYS },
  };
  const note = document.getElementById("perm-note");
  const GAP = 8; // distance between slots inside the small token and output cards
  const svg = document.getElementById("perm-svg");
  const readout = document.getElementById("perm-readout");
  const player = makePlayer(document.getElementById("perm-player"), 0.9, draw);
  let k; // number of balls
  let perms; // perms[i][slot] = the slot that token i+1 sends a ball to
  let wrong; // wrong[i] = an order that is not the right one after token i+1, shown when the model is wrong
  let shownReadout;
  // One row of answers per model, drawn in this order.
  const MODELS = [
    { mode: "transformer", label: "Transformer" },
    { mode: "recurrent", label: "RNN / PipeT" },
  ];

  // The first fraction u of an S-shaped wire from (x0, y0) to (x1, y1), and the point where it stops.
  function wire(x0, y0, x1, y1, u) {
    const mid = (x0 + x1) / 2;
    const mix = (a, b) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    const p = [[x0, y0], [mid, y0], [mid, y1], [x1, y1]];
    const q = [mix(p[0], p[1]), mix(p[1], p[2]), mix(p[2], p[3])];
    const r = [mix(q[0], q[1]), mix(q[1], q[2])];
    const tip = mix(r[0], r[1]);
    return { d: `M${p[0]} C${q[0]} ${r[0]} ${tip}`, tip };
  }
  const arrow = (x, from, to) => `<path d="M${x},${from} V${to} m-4,-5 l4,5 l4,-5"/>`;
  const ball = (b, cx, cy, r) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy}" dy="0.36em">${LETTERS[b]}</text>`;

  // Turns slot[ball] = where that ball is into the list of balls from the top slot down.
  function orderOf(slot) {
    const order = [];
    slot.forEach((s, b) => (order[s] = b));
    return order;
  }

  function newSequence() {
    k = +checked("perm-k");
    perms = range(STEPS).map(() => shuffled(range(k)));
    let slot = range(k);
    wrong = perms.map((perm) => {
      slot = slot.map((s) => perm[s]);
      const target = orderOf(slot).join();
      let other;
      do other = shuffled(range(k));
      while (other.join() === target);
      return other;
    });
    note.innerHTML =
      "<p>A Transformer has no state that it updates from token to token: it must compute each running composition from all the tokens so far, in a fixed number of layers. " +
      (k === 5
        ? "For S<sub>5</sub>, computing the running composition is believed to be beyond a Transformer with limited numerical precision. " +
        "In the paper's experiment with 5 balls, its best run keeps up for 8 tokens and then drops to guessing.</p>"
        : "In the paper's experiment with 3 balls, its best run is still mostly right over these 12 tokens; it loses track after a few dozen.</p>") +
      '<p>An RNN or <span class="small-caps">PipeT</span> can keep the running composition as its state and update the state with each token, composing the state with the token\'s permutation, as a finite automaton does. In the paper\'s experiment, the best run of each is right at every one of these positions.</p>';
    player.reset(STEPS);
  }

  function draw(T) {
    const cardH = (k - 1) * GAP + 16;
    const CARD = 20; // top of the token cards
    const TOP = CARD + cardH + 28; // top slot of the wires
    const OUT = TOP + (k - 1) * ROW + 28; // top of the output cards
    const width = 2 * PAD + LABELS + STEPS * COL;
    const WORD = OUT + cardH + 15; // text line of the target output
    const ANS = WORD + 48; // text line of the first model's answers
    const ANS_GAP = 62; // from one model's answer line to the next
    const height = ANS + (MODELS.length - 1) * ANS_GAP + 38;
    const x = (c) => PAD + LABELS + c * COL;
    const y = (s) => TOP + s * ROW;
    const done = Math.floor(T); // tokens fully applied
    const cur = Math.ceil(T) - 1; // token being read, or the last one read
    const p = T - done; // how far into the next token
    const u = clamp((p - 0.25) / 0.75); // the balls set off once the token has arrived
    const travel = u * u * (3 - 2 * u);

    let out =
      `<text class="label" x="${PAD}" y="11">Input: one permutation per token</text>` +
      `<text class="label" x="${PAD}" y="${WORD - 14}">Target:</text>` +
      `<text class="label" x="${PAD}" y="${WORD}">running composition</text>` +
      // Each model's row is outlined together with its label, so the label cannot be read as belonging to the next row.
      MODELS.map(
        (m, r) =>
          `<rect class="row-box" x="${PAD - 12}" y="${ANS + r * ANS_GAP - 20}" width="${width - PAD + 10}" height="52" rx="8"/>` +
          `<text class="label" x="${PAD}" y="${ANS + r * ANS_GAP + 11}">${m.label}</text>`,
      ).join("");

    // Token cards: the lines in a card are the same lines the balls will follow below it.
    perms.forEach((perm, i) => {
      const cx = x(i) + COL / 2;
      const status = i < cur ? "" : i === cur ? "reading" : "unread";
      out +=
        `<g class="token ${status}">` +
        `<rect x="${cx - 20}" y="${CARD}" width="40" height="${cardH}" rx="6"/>` +
        perm.map((to, from) => `<path d="M${cx - 11},${CARD + 8 + from * GAP} L${cx + 11},${CARD + 8 + to * GAP}"/>`).join("") +
        (i <= cur ? arrow(cx, CARD + cardH + 4, TOP - 16) : "") +
        `</g>`;
    });

    for (let c = 0; c <= STEPS; c++)
      for (let s = 0; s < k; s++) out += `<circle class="slot" cx="${x(c)}" cy="${y(s)}" r="2.5"/>`;
    if (p > 0)
      out += perms[done]
        .map((to, from) => `<path class="wiring" opacity="${clamp(p / 0.25)}" d="${wire(x(done), y(from), x(done + 1), y(to), 1).d}"/>`)
        .join("");

    let slot = range(k); // slot[ball] = where that ball is now
    // Each ball's wires and its lettered circles are collected apart, so the wires can be drawn first.
    const wires = range(k).map(() => "");
    const balls = range(k).map(() => "");
    for (let c = 0; c <= done; c++) {
      if (c > 0) {
        slot = slot.map((from, b) => {
          const to = perms[c - 1][from];
          wires[b] += `<path d="${wire(x(c - 1), y(from), x(c), y(to), 1).d}"/>`;
          return to;
        });
        out +=
          `<g class="output">${arrow(x(c), y(k - 1) + 14, OUT - 4)}<rect x="${x(c) - 11}" y="${OUT}" width="22" height="${cardH}" rx="6"/></g>` +
          slot.map((s, b) => `<circle fill="${COLORS[b]}" cx="${x(c)}" cy="${OUT + 8 + s * GAP}" r="3.2"/>`).join("") +
          `<text class="word" x="${x(c)}" y="${WORD}">${orderOf(slot).map((b) => LETTERS[b]).join("")}</text>`;
        // Each model's answer: the more common outcome at this point, and a bar for how often it is right.
        MODELS.forEach(({ mode }, r) => {
          const a = ANS + r * ANS_GAP;
          const accuracy = ACCURACY[mode][k][c - 1];
          const tone = accuracy >= 0.5 ? "right" : "wrong";
          const said = tone === "right" ? orderOf(slot) : wrong[c - 1];
          out +=
            `<text class="word ${tone}" x="${x(c)}" y="${a}">${said.map((b) => LETTERS[b]).join("")}</text>` +
            `<rect class="track" x="${x(c) - 22}" y="${a + 6}" width="44" height="5" rx="2.5"/>` +
            `<rect class="${tone}" x="${x(c) - 22}" y="${a + 6}" width="${44 * accuracy}" height="5" rx="2.5"/>` +
            `<text class="mark ${tone}" x="${x(c)}" y="${a + 25}">${tone === "right" ? "&#10003;" : "&#10007;"} ${accuracy === 1 ? 100 : Math.min(99, Math.round(accuracy * 100))}%</text>`;
        });
      }
      slot.forEach((s, b) => {
        balls[b] += ball(b, x(c), y(s), c === done && !travel ? 10 : 8);
      });
    }
    console.assert(new Set(slot).size === k, "two balls ended in the same slot");
    if (travel)
      slot.forEach((from, b) => {
        const part = wire(x(done), y(from), x(done + 1), y(perms[done][from]), travel);
        wires[b] += `<path d="${part.d}"/>`;
        balls[b] += ball(b, part.tip[0], part.tip[1], 10);
      });

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    // A wire starts at the centre of a circle, so it would cover that circle's letter if drawn after it.
    svg.innerHTML = out + wires.map((w, b) => `<g class="strand" style="color:${COLORS[b]}">${w}${balls[b]}</g>`).join("");

    const text =
      `${done ? `Running composition after ${done} ${done === 1 ? "token" : "tokens"}, as the order of the balls from top to bottom` : "Starting order of the balls, top to bottom"}: ` +
      orderOf(slot).map((b) => `<span class="ball" style="background:${COLORS[b]}">${LETTERS[b]}</span>`).join("") +
      (done ? `. The model must pick this permutation out of the ${k === 3 ? 6 : 120} in S<sub>${k}</sub>.` : ".");
    if (text !== shownReadout) readout.innerHTML = shownReadout = text;
  }

  document.getElementById("perm-new").addEventListener("click", newSequence);
  document.querySelectorAll('input[name="perm-k"]').forEach((radio) => radio.addEventListener("change", newSequence));
  newSequence();
}

// Multi-query associative recall
{
  // Test sequences from the dataset used in the paper (256 tokens, 128 possible keys and 128 possible values),
  // the first five for 4 pairs and for 8 pairs, relabelled so they are easy to read. The dataset's tokens
  // are arbitrary symbols. Here the stored keys are named A, B, C, ... in the order they are stored;
  // `values` is each key's value, as its number (0-127) among the 128 value tokens; `queries` is the keys in
  // the order the sequence asks for them again. Filler tokens are left out.
  const EXAMPLES = {
    4: [
      { values: [77, 76, 38, 116], queries: "DBAC" },
      { values: [93, 120, 111, 40], queries: "BDAC" },
      { values: [9, 67, 77, 75], queries: "CDBA" },
      { values: [29, 25, 4, 115], queries: "DACB" },
      { values: [95, 86, 97, 84], queries: "DACB" },
    ],
    8: [
      { values: [67, 7, 56, 101, 47, 15, 65, 99], queries: "FGBCAHED" },
      { values: [51, 81, 67, 99, 111, 65, 44, 11], queries: "ACEGHBFD" },
      { values: [102, 95, 82, 112, 81, 98, 0, 124], queries: "GEACHFBD" },
      { values: [39, 97, 54, 85, 32, 75, 112, 90], queries: "ECFHGBAD" },
      { values: [27, 10, 55, 25, 102, 50, 75, 127], queries: "DFBACGHE" },
    ],
  };
  const W = 664, PAD = 28;
  const CELL = 30, H = 28; // one token cell; a pair is two cells side by side
  const TOP = 24; // top of the stored pairs
  const BOX_Y = 92, BOX_H = 40, BOX_W = 266; // the RNN's state, wide enough for 4 pairs side by side
  const QY = 166; // top of the queries
  const RNN_STATE =
    "An RNN must compress the stored pairs into one fixed-size state. Any recurrent model needs a state that grows with the input length to solve MQAR in general.";
  const svg = document.getElementById("recall-svg");
  const note = document.getElementById("recall-note");
  const player = makePlayer(document.getElementById("recall-player"), 1.1, draw, () => switchChoice("recall-mode"));
  let turn = 0; // which of the examples is shown
  let D; // number of stored pairs
  let keys, values; // the stored pairs, in the order they are read
  let asked; // asked[j] = which stored pair query j asks for
  let shownNote;
  let guesses; // guesses[j] = the stored pair whose value the RNN gives when it is guessing

  const pair = (x, y, key, value, cls = "") =>
    `<g class="pair ${cls}" transform="translate(${x},${y})">` +
    `<rect class="key" width="${CELL}" height="${H}" rx="4"/><rect class="val" x="${CELL}" width="${CELL}" height="${H}" rx="4"/>` +
    `<text x="${CELL / 2}" y="19">${key}</text><text x="${CELL * 1.5}" y="19">${value}</text></g>`;
  // Draws the first fraction `shown` of a line.
  const line = (cls, shown, d, opacity = 1) =>
    `<path class="${cls}" opacity="${opacity}" pathLength="1" stroke-dasharray="${shown} 1" d="${d}"/>`;

  function newExample() {
    D = +checked("recall-d");
    const example = EXAMPLES[D][turn % EXAMPLES[D].length];
    keys = [..."ABCDEFGH"].slice(0, D);
    values = example.values;
    asked = [...example.queries].map((key) => keys.indexOf(key));
    guesses = asked.map(() => Math.floor(Math.random() * D));
    player.reset(2 * D); // one step per stored pair, then one per query
  }

  function draw(T) {
    const attention = checked("recall-mode") === "attention";
    // In the paper, the RNN answers correctly with 4 pairs and is at chance (1 in D) with 8 or more.
    const sure = attention || D <= 4;
    const colW = (W - 2 * PAD) / D;
    const left = (i) => PAD + i * colW + colW / 2 - CELL;
    const mid = (i) => left(i) + CELL;
    const cur = Math.ceil(T) - 1; // step being read, or the last one read
    const status = (step) => (step < cur ? "" : step === cur ? "reading" : "unread");

    let out =
      `<text class="label" x="${PAD}" y="11">Stored associations: ${D} key&ndash;value pairs</text>` +
      `<text class="label" x="${PAD}" y="${QY + H + 44}">Queries: each key again; the model predicts its value</text>`;

    if (!attention) {
      // Every pair has to fit into the same box. Past 4 pairs they are squeezed on top of each other.
      const boxX = (W - BOX_W) / 2;
      const spacing = Math.min(62, 186 / Math.max(Math.min(T, D) - 1, 1));
      out +=
        `<rect class="state" x="${boxX}" y="${BOX_Y}" width="${BOX_W}" height="${BOX_H}" rx="10"/>` +
        `<text class="small side" x="${boxX - 12}" y="${BOX_Y + 17}">fixed-size</text>` +
        `<text class="small side" x="${boxX - 12}" y="${BOX_Y + 31}">state</text>`;
      for (let i = 0; i < D && i < T; i++) {
        const arrived = clamp(T - i);
        const cx = boxX + 10 + i * spacing;
        out +=
          line(`write ${status(i)}`, arrived, `M${mid(i)},${TOP + H} L${cx + CELL},${BOX_Y}`) +
          `<g opacity="${arrived * (0.55 + 0.45 * clamp((spacing - 30) / 32))}">${pair(cx, BOX_Y + 6, keys[i], values[i])}</g>`;
      }
    }

    const looking = cur >= D ? clamp((T - cur - 0.3) / 0.5) : 0; // progress of the current query's lookup
    keys.forEach((key, i) => {
      out += pair(left(i), TOP, key, values[i], attention && looking && asked[cur - D] === i ? "hit" : status(i));
    });

    asked.forEach((target, j) => {
      const step = D + j;
      const p = clamp(T - step);
      const lookup = clamp((p - 0.3) / 0.5); // the lookup line grows after the key is read
      const answered = clamp((p - 0.8) / 0.2); // then the answer appears
      const guess = sure ? target : guesses[j];
      const tone = guess === target ? "right" : "wrong";
      if (lookup)
        out += attention
          ? line("attend", lookup, `M${mid(j)},${QY} C${mid(j)},${QY - 50} ${mid(target)},${TOP + H + 50} ${mid(target)},${TOP + H}`, step === cur ? 1 : 0.2)
          : line("read", lookup, `M${W / 2},${BOX_Y + BOX_H} L${mid(j)},${QY}`, step === cur ? 1 : 0.2);
      out += pair(left(j), QY, keys[target], answered ? values[guess] : "?", `${status(step)} ${answered ? "" : "ask"}`);
      if (answered)
        out +=
          `<rect class="track" x="${left(j)}" y="${QY + H + 6}" width="${2 * CELL}" height="5" rx="2.5"/>` +
          `<rect class="${tone}" x="${left(j)}" y="${QY + H + 6}" width="${2 * CELL * (sure ? 1 : 1 / D) * answered}" height="5" rx="2.5"/>` +
          `<text class="mark ${tone}" x="${mid(j)}" y="${QY + H + 25}">${tone === "right" ? "&#10003;" : "&#10007;"}${sure ? "" : ` 1 in ${D}`}</text>`;
    });

    svg.setAttribute("viewBox", `0 0 ${W} ${QY + H + 50}`);
    svg.innerHTML = out;
    const text = attention
      ? 'A Transformer or <span class="small-caps">PipeT</span> can attend to every earlier token. At each query, the model attends to the stored pair with the same key and copies that pair\'s value, so its recall does not depend on compressing the pairs into a fixed-size state.'
      : sure
        ? `${RNN_STATE} In the paper's experiment, ${D} pairs fit in the RNN's state, and the RNN answers correctly.`
        : `${RNN_STATE} In the paper's experiment, ${D} pairs do not fit, and the RNN's per-query accuracy is at chance: no better than picking one of the ${D} stored values at random.`;
    if (text !== shownNote) note.innerHTML = shownNote = text;
  }

  document.getElementById("recall-new").addEventListener("click", () => {
    turn++;
    newExample();
  });
  document.querySelectorAll('input[name="recall-d"]').forEach((radio) => radio.addEventListener("change", newExample));
  document.querySelectorAll('input[name="recall-mode"]').forEach((radio) => radio.addEventListener("change", player.redraw));
  newExample();
}
