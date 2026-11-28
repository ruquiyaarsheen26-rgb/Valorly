// ---------- Setup ----------
const CATS = {
  expense: { Food: "🍽️", Transport: "🚌", Rent: "🏠", Shopping: "🛍️", Bills: "💡", Health: "🏥", Entertainment: "🎬", Miscellaneous: "🧾" },
  income: { Salary: "💼", Freelance: "💻", Other: "💰" },
};
const ICON = { ...CATS.expense, ...CATS.income };
const COLORS = ["#A58D66", "#5FA3B2", "#C0D5D6", "#407E8C", "#D4BE94", "#2B6678", "#8FB8C0", "#7A6A4A"];
const FIXED = ["Rent", "Bills"]; // costs we don't suggest cutting

const $ = (id) => document.getElementById(id);
let transactions = JSON.parse(localStorage.getItem("transactions")) || [];
let goal = JSON.parse(localStorage.getItem("goal") || "null");
let currentType = "expense";
let pie, bars;

// Small helper to build elements safely (text is never treated as HTML)
function h(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  kids.forEach((k) => e.append(k));
  return e;
}
const money = (paise) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const today = () => new Date().toLocaleDateString("en-CA");
const save = () => localStorage.setItem("transactions", JSON.stringify(transactions));

// ---------- Form ----------
function fillCategories() {
  const sel = $("category");
  sel.innerHTML = "";
  Object.keys(CATS[currentType]).forEach((c) => sel.append(new Option(`${ICON[c]} ${c}`, c)));
}
document.querySelectorAll("#type-toggle button").forEach((b) =>
  b.addEventListener("click", () => {
    currentType = b.dataset.type;
    document.querySelectorAll("#type-toggle button").forEach((x) => x.classList.toggle("on", x === b));
    fillCategories();
  })
);

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  transactions.push({
    id: Date.now() + Math.random(),
    type: currentType,
    amount: Math.round(parseFloat($("amount").value) * 100),
    category: $("category").value,
    date: $("date").value,
    note: $("note").value.trim(),
  });
  save();
  e.target.reset();
  $("date").value = today();
  render();
});

function removeTx(id) {
  transactions = transactions.filter((t) => t.id !== id);
  save();
  render();
}

// ---------- Data helpers ----------
function filtered() {
  const m = $("filter-month").value;
  return m ? transactions.filter((t) => t.date.startsWith(m)) : transactions;
}
function breakdown(list) {
  const map = {};
  list.filter((t) => t.type === "expense").forEach((t) => {
    map[t.category] = map[t.category] || { cat: t.category, total: 0, count: 0 };
    map[t.category].total += t.amount;
    map[t.category].count++;
  });
  return Object.values(map).sort((a, b) => b.total - a.total);
}
const sum = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);

// ---------- Renderers ----------
function renderSummary(list) {
  const inc = sum(list, "income"), exp = sum(list, "expense");
  $("income").textContent = money(inc);
  $("expenses").textContent = money(exp);
  $("balance").textContent = money(inc - exp);
  $("rate").textContent = inc ? Math.round(((inc - exp) / inc) * 100) + "%" : "0%";
}

function renderCharts(list) {
  const b = breakdown(list);
  Chart.defaults.font.family = "Inter, sans-serif";
  Chart.defaults.color = "#E5E1DD";
  const tip = { callbacks: { label: (c) => ` ${c.label || c.dataset.label}: ₹${Number(c.raw).toLocaleString("en-IN")}` } };

  if (pie) pie.destroy();
  pie = new Chart($("pie"), {
    type: "doughnut",
    data: { labels: b.map((x) => x.cat), datasets: [{ data: b.map((x) => x.total / 100), backgroundColor: COLORS, borderColor: "#0A4560", borderWidth: 3 }] },
    options: { maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom", labels: { usePointStyle: true } }, tooltip: tip } },
  });

  // last 6 months, all data
  const months = [];
  const d = new Date();
  for (let i = 5; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    months.push(x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0"));
  }
  const pick = (m, type) => sum(transactions.filter((t) => t.date.startsWith(m)), type) / 100;
  if (bars) bars.destroy();
  bars = new Chart($("bars"), {
    type: "bar",
    data: {
      labels: months.map((m) => new Date(m + "-01").toLocaleDateString("en-IN", { month: "short" })),
      datasets: [
        { label: "Income", data: months.map((m) => pick(m, "income")), backgroundColor: "#5FA3B2", borderRadius: 3 },
        { label: "Expenses", data: months.map((m) => pick(m, "expense")), backgroundColor: "#A58D66", borderRadius: 3 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { usePointStyle: true } }, tooltip: tip },
      scales: { y: { grid: { color: "rgba(192,213,214,.15)" }, ticks: { callback: (v) => "₹" + v.toLocaleString("en-IN") } }, x: { grid: { display: false } } },
    },
  });
}

function renderInsights(list) {
  const box = $("insights");
  box.innerHTML = "";
  const b = breakdown(list);
  if (!b.length) { box.append(h("p", "empty", "Add an expense or load demo data to see where your money goes.")); return; }

  const total = b.reduce((s, x) => s + x.total, 0);
  const pct = (v) => Math.round((v / total) * 100);
  const top = b[0];
  const freq = [...b].sort((a, c) => c.count - a.count)[0];
  const miscIdx = b.findIndex((x) => x.cat === "Miscellaneous");
  const misc = b[miscIdx];

  const stats = h("div", "stats");
  const stat = (cls, label, big, sub) => h("div", "stat " + cls, h("small", "", label), h("strong", "", big), h("span", "", sub));
  stats.append(
    stat("", "Most money spent on", `${ICON[top.cat] || "📌"} ${top.cat}`, `${money(top.total)} (${pct(top.total)}% of spending)`),
    stat("", "Used most often", `${ICON[freq.cat] || "📌"} ${freq.cat}`, `${freq.count} transactions`),
    misc
      ? stat("misc", "Miscellaneous", `${money(misc.total)} (${pct(misc.total)}%)`,
          `Ranks #${miscIdx + 1} of ${b.length}.` + (pct(misc.total) >= 10 ? " That's high. Try giving these purchases proper categories." : " Looks under control."))
      : stat("misc", "Miscellaneous", "₹0", "Nothing uncategorised. Nice.")
  );
  box.append(stats);

  b.forEach((x, i) => {
    const row = h("div", "rank" + (i === 0 ? " top" : "") + (x.cat === "Miscellaneous" ? " misc" : ""));
    const bar = h("div", "bar", h("span"));
    bar.firstChild.style.width = pct(x.total) + "%";
    row.append(h("span", "", `${ICON[x.cat] || "📌"} ${x.cat}`), bar, h("span", "amt", `${money(x.total)} · ${pct(x.total)}%`));
    box.append(row);
  });
}

function renderTable(list) {
  const body = $("table-body"), foot = $("table-foot");
  body.innerHTML = ""; foot.innerHTML = "";
  const b = breakdown(list);
  if (!b.length) { const td = h("td", "empty", "No spending to show yet."); td.colSpan = 5; body.append(h("tr", "", td)); return; }
  const total = b.reduce((s, x) => s + x.total, 0);
  const count = b.reduce((s, x) => s + x.count, 0);
  b.forEach((x) =>
    body.append(h("tr", "",
      h("td", "", `${ICON[x.cat] || "📌"} ${x.cat}`),
      h("td", "num", String(x.count)),
      h("td", "num", money(x.total)),
      h("td", "num", Math.round((x.total / total) * 100) + "%"),
      h("td", "num", money(x.total / x.count))
    ))
  );
  foot.append(h("tr", "", h("td", "", "Total"), h("td", "num", String(count)), h("td", "num", money(total)), h("td", "num", "100%"), h("td", "num", money(total / count))));
}

function renderList(list) {
  const ul = $("list");
  ul.innerHTML = "";
  if (!list.length) { ul.append(h("li", "empty", "No transactions yet. Add one above.")); return; }
  [...list].sort((a, b) => b.date.localeCompare(a.date)).forEach((t) => {
    const del = h("button", "delete", "✕");
    del.title = "Delete";
    del.addEventListener("click", () => removeTx(t.id));
    ul.append(h("li", "",
      h("span", "ico", ICON[t.category] || "📌"),
      h("div", "info", h("strong", "", t.category), h("small", "", t.date + (t.note ? " · " + t.note : ""))),
      h("span", t.type + "-amt", (t.type === "income" ? "+" : "−") + money(t.amount)),
      del
    ));
  });
}

// ---------- Big purchase planner ----------
$("goal-form").addEventListener("submit", (e) => {
  e.preventDefault();
  goal = { name: $("goal-name").value.trim(), cost: Math.round(parseFloat($("goal-cost").value) * 100), date: $("goal-date").value };
  localStorage.setItem("goal", JSON.stringify(goal));
  renderPlan();
});

function renderPlan() {
  const box = $("plan");
  box.innerHTML = "";
  if (!goal) return;
  $("goal-name").value = goal.name; $("goal-cost").value = goal.cost / 100; $("goal-date").value = goal.date;

  const days = Math.ceil((new Date(goal.date) - new Date(today())) / 86400000);
  if (days <= 0) { box.append(h("div", "verdict bad", h("h3", "", "Pick a future date"), h("p", "", "The target date has already passed."))); return; }

  const monthsLeft = Math.max(days / 30.44, 1);
  const needed = goal.cost / monthsLeft;
  const activeMonths = new Set(transactions.map((t) => t.date.slice(0, 7))).size || 1;
  const avgNet = (sum(transactions, "income") - sum(transactions, "expense")) / activeMonths;
  const saving = Math.max(avgNet, 0);
  const gap = needed - saving;

  let cls, title;
  if (!transactions.length) { cls = "warn"; title = "Not enough data yet"; }
  else if (gap <= 0) { cls = "good"; title = `You're on track for the ${goal.name}`; }
  else if (gap < needed * 0.5) { cls = "warn"; title = `The ${goal.name} is possible with small changes`; }
  else { cls = "bad"; title = `The ${goal.name} is a stretch by this date`; }

  const v = h("div", "verdict " + cls, h("h3", "", title));
  v.append(h("p", "", `You need ${money(needed)} per month for ${monthsLeft.toFixed(1)} months. Your average monthly savings are ${money(avgNet)}.`));

  if (transactions.length && gap > 0) {
    const ul = h("ul");
    const months = Math.max(activeMonths, 1);
    const cuts = breakdown(transactions).filter((x) => !FIXED.includes(x.cat)).slice(0, 3)
      .map((x) => ({ cat: x.cat, save: (x.total / months) * 0.2 }));
    const cutTotal = cuts.reduce((s, c) => s + c.save, 0);
    cuts.forEach((c) => ul.append(h("li", "", `Trim ${c.cat} by 20% to free up about ${money(c.save)} a month.`)));
    ul.append(h("li", "", cutTotal >= gap
      ? "Together, these cuts cover your monthly gap."
      : `These cuts cover ${money(cutTotal)} of the ${money(gap)} gap. You'd also need a later date or more income.`));
    if (saving > 0) {
      const wait = new Date(); wait.setMonth(wait.getMonth() + Math.ceil(goal.cost / saving));
      ul.append(h("li", "", `At your current savings pace, you could buy it around ${wait.toLocaleDateString("en-IN", { month: "long", year: "numeric" })} with no changes.`));
    }
    v.append(ul);
  } else if (transactions.length) {
    v.append(h("p", "", "Set this amount aside each month and you'll reach your goal on time."));
  } else {
    v.append(h("p", "", "Add your income and expenses (or load demo data) so we can give real suggestions."));
  }
  box.append(v);
}

// ---------- Demo data ----------
$("demo").addEventListener("click", () => {
  const rows = [
    ["income", "Salary", 65000, 1, "Monthly salary"], ["income", "Freelance", 8000, 12, "Side project"],
    ["expense", "Rent", 18000, 2, "Rent"], ["expense", "Bills", 3200, 5, "Electricity & internet"],
    ["expense", "Food", 2400, 6, "Groceries"], ["expense", "Food", 1800, 14, "Dining out"], ["expense", "Food", 2100, 22, "Groceries"],
    ["expense", "Transport", 1500, 8, "Metro & fuel"], ["expense", "Shopping", 5200, 16, "Clothes"],
    ["expense", "Entertainment", 1200, 18, "Movies"], ["expense", "Health", 1400, 20, "Pharmacy"],
    ["expense", "Miscellaneous", 4800, 10, "Gifts & random"], ["expense", "Miscellaneous", 3100, 24, "Misc purchases"],
  ];
  const now = new Date();
  for (let m = 0; m < 3; m++) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    rows.forEach(([type, category, amt, day, note]) => {
      const jitter = 1 + ((m * 7 + day) % 5 - 2) / 20;
      transactions.push({
        id: Date.now() + Math.random(), type, category, note,
        amount: Math.round(amt * jitter) * 100,
        date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      });
    });
  }
  save();
  render();
});

// ---------- Little Wins & Goal Jars ----------
const WINS_KEY = "winsEarned", JARS_KEY = "jars";
let jars = JSON.parse(localStorage.getItem(JARS_KEY) || "[]");
const saveJars = () => localStorage.setItem(JARS_KEY, JSON.stringify(jars));
const dayStr = (d) => d.toLocaleDateString("en-CA");

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}

// current and best run of days with no expense (counted from your first entry)
function streaks() {
  const first = transactions.map((t) => t.date).sort()[0];
  if (!first) return { current: 0, best: 0 };
  const spent = new Set(transactions.filter((t) => t.type === "expense").map((t) => t.date));
  const end = new Date(); end.setHours(0, 0, 0, 0);
  let run = 0, best = 0;
  for (const d = new Date(first + "T00:00:00"); d <= end; d.setDate(d.getDate() + 1)) {
    if (spent.has(dayStr(d))) run = 0;
    else { run++; best = Math.max(best, run); }
  }
  return { current: run, best };
}

// best savings rate (%) across any month
function bestSaveRate() {
  const m = {};
  transactions.forEach((t) => {
    const k = t.date.slice(0, 7);
    m[k] = m[k] || { inc: 0, out: 0 };
    if (t.type === "income") m[k].inc += t.amount; else m[k].out += t.amount;
  });
  return Math.max(0, ...Object.values(m).filter((x) => x.inc > 0).map((x) => ((x.inc - x.out) / x.inc) * 100));
}

function renderWins() {
  const { current, best } = streaks();
  $("streak-num").textContent = current;
  $("streak-msg").textContent = !transactions.length
    ? "Add your first entry to start your streak."
    : current === 0 ? "Fresh start 🌱 Today is a new day." : `Nice! Your best so far is ${best} days.`;

  const loggedDays = new Set(transactions.map((t) => t.date)).size;
  const rate = bestSaveRate();
  const BADGES = [
    { id: "first", icon: "🌱", name: "First entry", hint: "Log any transaction", done: transactions.length >= 1 },
    { id: "log7", icon: "📅", name: "7 days logged", hint: "Track 7 different days", done: loggedDays >= 7 },
    { id: "ns3", icon: "🧘", name: "Calm 3 days", hint: "3 no-spend days in a row", done: best >= 3 },
    { id: "ns7", icon: "🔥", name: "One-week calm", hint: "7 no-spend days in a row", done: best >= 7 },
    { id: "sv20", icon: "💰", name: "Saver", hint: "Save 20% in a month", done: rate >= 20 },
    { id: "sv50", icon: "🏅", name: "Super saver", hint: "Save 50% in a month", done: rate >= 50 },
    { id: "jar1", icon: "🫙", name: "Jar started", hint: "Create a goal jar", done: jars.length >= 1 },
    { id: "jarf", icon: "🎉", name: "Jar filled", hint: "Fill a jar to its target", done: jars.some((j) => j.saved >= j.target) },
  ];

  const box = $("badges");
  box.innerHTML = "";
  BADGES.forEach((b) =>
    box.append(h("div", "badge" + (b.done ? " earned" : ""), h("b", "", b.icon), h("span", "", b.name), h("small", "", b.hint)))
  );

  // celebrate newly earned badges, only while the Wins screen is open
  if (!$("s-wins").hidden) {
    const seen = JSON.parse(localStorage.getItem(WINS_KEY) || "[]");
    const fresh = BADGES.filter((b) => b.done && !seen.includes(b.id));
    if (fresh.length) {
      toast("🎉 New win: " + fresh.map((b) => b.name).join(", "));
      localStorage.setItem(WINS_KEY, JSON.stringify([...seen, ...fresh.map((b) => b.id)]));
    }
  }
}

function renderJars() {
  const box = $("jars");
  box.innerHTML = "";
  if (!jars.length) { box.append(h("p", "empty", "No jars yet. Create one for something you're saving towards.")); return; }
  jars.forEach((j) => {
    const pct = Math.min(100, Math.round((j.saved / j.target) * 100));
    const fill = h("div", "fill");
    fill.style.height = pct + "%";
    const glass = h("div", "glass", fill, h("span", "pct", pct + "%"));

    const amt = h("input");
    amt.type = "number"; amt.min = "1"; amt.placeholder = "₹ add";
    amt.setAttribute("aria-label", "Amount to add to " + j.name);
    const add = h("button", "", "Add");
    add.type = "button";
    add.addEventListener("click", () => {
      const v = Math.round(parseFloat(amt.value) * 100);
      if (!v || v <= 0) return;
      j.saved += v; saveJars(); renderJars(); renderWins();
    });
    const del = h("button", "delete", "✕");
    del.type = "button"; del.setAttribute("aria-label", "Delete " + j.name);
    del.addEventListener("click", () => {
      if (confirm(`Delete the "${j.name}" jar?`)) { jars = jars.filter((x) => x.id !== j.id); saveJars(); render(); }
    });

    box.append(h("div", "jar-card", glass,
      h("div", "jar-info", h("strong", "", j.name),
        h("small", "", `${money(j.saved)} of ${money(j.target)}` + (pct >= 100 ? " · Full! 🎉" : "")),
        h("div", "jar-add", amt, add)),
      del));
  });
}

$("jar-form").addEventListener("submit", (e) => {
  e.preventDefault();
  jars.push({
    id: Date.now() + Math.random(),
    name: $("jar-name").value.trim(),
    target: Math.round(parseFloat($("jar-target").value) * 100),
    saved: 0,
  });
  saveJars(); e.target.reset(); render();
});

// ---------- Run ----------
$("filter-month").addEventListener("change", render);
function render() {
  const list = filtered();
  renderSummary(list);
  renderCharts(list);
  renderInsights(list);
  renderTable(list);
  renderList(list);
  renderPlan();
  renderWins();
  renderJars();
}
fillCategories();
$("date").value = today();
render();

// ---------- Screens, greeting & tips ----------
function go(name) {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== "s-" + name));
  document.querySelectorAll(".nav button").forEach((b) => b.classList.toggle("on", b.dataset.go === name));
  window.scrollTo(0, 0);
  render();
}
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
$("form").addEventListener("submit", () => go("home"));

const hour = new Date().getHours();
$("greet").textContent = (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") + " 👋";
const TIPS = [
  "Small savings add up. Even ₹100 a day is ₹36,500 a year.",
  "Track it, don't judge it. Knowing where money goes is the first win.",
  "Pay yourself first: move your savings out the day your income arrives.",
  "Wait 24 hours before any unplanned big purchase.",
];
$("tip").textContent = TIPS[new Date().getDate() % TIPS.length];
go("home");

// ---------- Tree pattern lock ----------
// Nodes of the tree (x, y inside a 300 x 340 drawing)
const NODES = [[150, 305], [150, 235], [88, 175], [212, 175], [150, 120], [48, 108], [252, 108], [100, 48], [200, 48]];
const BRANCHES = [[0, 1], [1, 2], [1, 3], [1, 4], [2, 5], [3, 6], [2, 7], [3, 8]];
const LOCK_KEY = "valorlyPattern";
const lockEl = $("lock"), tree = $("tree");
const NS = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };

BRANCHES.forEach(([a, b]) => tree.append(svgEl("line", { class: "branch", x1: NODES[a][0], y1: NODES[a][1], x2: NODES[b][0], y2: NODES[b][1] })));
const trace = svgEl("polyline", { id: "trace", points: "" });
tree.append(trace);
const dots = NODES.map(([x, y]) => {
  const g = svgEl("g", { class: "node" });
  g.append(svgEl("circle", { class: "ring", cx: x, cy: y, r: 17 }), svgEl("circle", { class: "dot", cx: x, cy: y, r: 6 }));
  tree.append(g);
  return g;
});

let drawing = false, seq = [], pending = null, mode = "unlock", busy = false;

async function hashSeq(s) {
  try {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("valorly:" + s));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch { return "v" + btoa("valorly:" + s); }
}
function point(e) {
  const r = tree.getBoundingClientRect();
  return [((e.clientX - r.left) * 300) / r.width, ((e.clientY - r.top) * 340) / r.height];
}
function clearTree() {
  seq = []; trace.setAttribute("points", "");
  dots.forEach((d) => d.classList.remove("on", "ok"));
}
function say(text) { $("lock-msg").textContent = text; }
function fail(text) {
  busy = true; say(text); tree.classList.add("shake");
  setTimeout(() => { tree.classList.remove("shake"); clearTree(); busy = false; }, 700);
}
function unlockApp() {
  dots.forEach((d) => d.classList.add("ok"));
  setTimeout(() => { lockEl.classList.add("open"); setTimeout(() => (lockEl.hidden = true), 500); go("home"); }, 450);
}
function openLock() {
  const saved = localStorage.getItem(LOCK_KEY);
  mode = saved ? "unlock" : "set"; pending = null; clearTree();
  $("lock-title").textContent = saved ? "Welcome back" : "Plant your secret";
  say(saved ? "Grow your branch to unlock Valorly." : "Connect at least 4 points to grow your branch path.");
  $("skip").hidden = !!saved; $("reset-lock").hidden = !saved;
  lockEl.hidden = false; requestAnimationFrame(() => lockEl.classList.remove("open"));
}

function move(e) {
  if (!drawing) return;
  const [x, y] = point(e);
  NODES.forEach(([nx, ny], i) => {
    if (!seq.includes(i) && Math.hypot(nx - x, ny - y) < 26) { seq.push(i); dots[i].classList.add("on"); }
  });
  trace.setAttribute("points", [...seq.map((i) => NODES[i].join(",")), x + "," + y].join(" "));
}
async function endDraw() {
  if (!drawing) return;
  drawing = false;
  trace.setAttribute("points", seq.map((i) => NODES[i].join(",")).join(" "));
  if (seq.length < 4) return fail("Connect at least 4 points.");
  const h = await hashSeq(seq.join("-"));
  if (mode === "set") {
    if (!pending) {
      pending = h; busy = true; say("Nice. Draw it once more to confirm.");
      setTimeout(() => { clearTree(); busy = false; }, 700);
    } else if (pending === h) { localStorage.setItem(LOCK_KEY, h); say("Pattern saved. 🌳"); unlockApp(); }
    else { pending = null; fail("Those didn't match. Start again."); }
  } else if (h === localStorage.getItem(LOCK_KEY)) { say("Unlocked. 🌳"); unlockApp(); }
  else fail("Not quite. Try again.");
}
tree.addEventListener("pointerdown", (e) => {
  if (busy) return;
  drawing = true; clearTree(); tree.setPointerCapture(e.pointerId); move(e);
});
tree.addEventListener("pointermove", move);
tree.addEventListener("pointerup", endDraw);
tree.addEventListener("pointercancel", endDraw);

$("skip").addEventListener("click", unlockApp);
$("relock").addEventListener("click", openLock);
$("reset-lock").addEventListener("click", () => {
  if (confirm("This erases your pattern AND all Valorly data on this device. Continue?")) { localStorage.clear(); location.reload(); }
});
openLock();
