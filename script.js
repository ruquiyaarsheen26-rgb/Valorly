
// ======================================================
// VALORLY - PERSONAL FINANCE TRACKER
// Original dashboard + Supabase authentication + cloud sync
// ======================================================

// ---------- Setup ----------
const CATS = {
  expense: {
    Food: "🍽️", Transport: "🚌", Rent: "🏠",
    Shopping: "🛍️", Bills: "💡", Health: "🏥",
    Entertainment: "🎬", Miscellaneous: "🧾"
  },
  income: {
    Salary: "💼", Freelance: "💻", Other: "💰"
  },
};

const ICON = { ...CATS.expense, ...CATS.income };
const COLORS = [
  "#A58D66", "#5FA3B2", "#C0D5D6", "#407E8C",
  "#D4BE94", "#2B6678", "#8FB8C0", "#7A6A4A"
];
const FIXED = ["Rent", "Bills"];

const $ = (id) => document.getElementById(id);

let transactions = JSON.parse(localStorage.getItem("transactions") || "[]");
let goal = JSON.parse(localStorage.getItem("goal") || "null");
let jars = JSON.parse(localStorage.getItem("jars") || "[]");

let currentType = "expense";
let pie, bars;

const AUTH = window.valorlySupabase || null;
const GUEST_BACKUP_KEY = "valorly_guest_backup";
const ACTIVE_USER_KEY = "valorly_active_uid";
const WINS_KEY = "winsEarned";
const JARS_KEY = "jars";

let currentUser = null;
let syncTimer = null;
let syncing = false;
let authMode = "login";
let toastTimer;

// ---------- Safe element helper ----------
function h(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  kids.forEach((k) => e.append(k));
  return e;
}

const money = (paise) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(paise / 100);

const today = () => new Date().toLocaleDateString("en-CA");

// ---------- Local storage ----------
function save() {
  localStorage.setItem("transactions", JSON.stringify(transactions));
  scheduleCloudSync();
}

function saveJars() {
  localStorage.setItem(JARS_KEY, JSON.stringify(jars));
  scheduleCloudSync();
}

function saveGoal() {
  localStorage.setItem("goal", JSON.stringify(goal));
  scheduleCloudSync();
}

// ---------- UUID helper ----------
function makeUUID() {
  if (crypto.randomUUID) return crypto.randomUUID();

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 3 | 8)).toString(16);
  });
}

function isUUID(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function normalizeIds() {
  transactions.forEach((t) => {
    if (!isUUID(t.id)) t.id = makeUUID();
  });

  jars.forEach((j) => {
    if (!isUUID(j.id)) j.id = makeUUID();
  });

  // Save locally without triggering another sync.
  localStorage.setItem("transactions", JSON.stringify(transactions));
  localStorage.setItem(JARS_KEY, JSON.stringify(jars));
}

// ---------- Form ----------
function fillCategories() {
  const sel = $("category");
  sel.innerHTML = "";

  Object.keys(CATS[currentType]).forEach((c) => {
    sel.append(new Option(`${ICON[c]} ${c}`, c));
  });
}

document.querySelectorAll("#type-toggle button").forEach((b) =>
  b.addEventListener("click", () => {
    currentType = b.dataset.type;

    document.querySelectorAll("#type-toggle button").forEach((x) =>
      x.classList.toggle("on", x === b)
    );

    fillCategories();
  })
);

$("form").addEventListener("submit", (e) => {
  e.preventDefault();

  const amount = Number($("amount").value);

  if (!Number.isFinite(amount) || amount <= 0) {
    toast("Please enter a valid amount.");
    return;
  }

  transactions.push({
    id: makeUUID(),
    type: currentType,
    amount: Math.round(amount * 100),
    category: $("category").value,
    date: $("date").value,
    note: $("note").value.trim(),
  });

  save();
  e.target.reset();
  $("date").value = today();
  render();
  go("home");
});

function removeTx(id) {
  transactions = transactions.filter((t) => String(t.id) !== String(id));
  save();
  render();

  // Delete only the selected transaction from the signed-in user's cloud data.
  if (currentUser && AUTH && isUUID(id)) {
    AUTH.from("transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id)
      .then(({ error }) => {
        if (error) {
          console.error("Could not delete cloud transaction:", error);
          toast("Deleted locally. Cloud deletion needs attention.");
        }
      });
  }
}

// ---------- Data helpers ----------
function filtered() {
  const m = $("filter-month").value;
  return m ? transactions.filter((t) => t.date.startsWith(m)) : transactions;
}

function breakdown(list) {
  const map = {};

  list.filter((t) => t.type === "expense").forEach((t) => {
    map[t.category] = map[t.category] || {
      cat: t.category,
      total: 0,
      count: 0
    };

    map[t.category].total += t.amount;
    map[t.category].count++;
  });

  return Object.values(map).sort((a, b) => b.total - a.total);
}

const sum = (list, type) =>
  list.filter((t) => t.type === type)
    .reduce((s, t) => s + t.amount, 0);

// ---------- Renderers ----------
function renderSummary(list) {
  const inc = sum(list, "income");
  const exp = sum(list, "expense");

  $("income").textContent = money(inc);
  $("expenses").textContent = money(exp);
  $("balance").textContent = money(inc - exp);

  $("rate").textContent = inc
    ? Math.round(((inc - exp) / inc) * 100) + "%"
    : "0%";
}

function renderCharts(list) {
  const b = breakdown(list);

  Chart.defaults.font.family = "Inter, sans-serif";
  Chart.defaults.color = "#E5E1DD";

  const tip = {
    callbacks: {
      label: (c) =>
        ` ${c.label || c.dataset.label}: ₹${Number(c.raw).toLocaleString("en-IN")}`
    }
  };

  if (pie) pie.destroy();

  pie = new Chart($("pie"), {
    type: "doughnut",
    data: {
      labels: b.map((x) => x.cat),
      datasets: [{
        data: b.map((x) => x.total / 100),
        backgroundColor: COLORS,
        borderColor: "#0A4560",
        borderWidth: 3
      }]
    },
    options: {
      maintainAspectRatio: false,
      cutout: "62%",
      plugins: {
        legend: {
          position: "bottom",
          labels: { usePointStyle: true }
        },
        tooltip: tip
      }
    },
  });

  // Last 6 months.
  const months = [];
  const d = new Date();

  for (let i = 5; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);

    months.push(
      x.getFullYear() + "-" +
      String(x.getMonth() + 1).padStart(2, "0")
    );
  }

  const pick = (m, type) =>
    sum(transactions.filter((t) => t.date.startsWith(m)), type) / 100;

  if (bars) bars.destroy();

  bars = new Chart($("bars"), {
    type: "bar",
    data: {
      labels: months.map((m) =>
        new Date(m + "-01").toLocaleDateString("en-IN", { month: "short" })
      ),
      datasets: [
        {
          label: "Income",
          data: months.map((m) => pick(m, "income")),
          backgroundColor: "#5FA3B2",
          borderRadius: 3
        },
        {
          label: "Expenses",
          data: months.map((m) => pick(m, "expense")),
          backgroundColor: "#A58D66",
          borderRadius: 3
        },
      ],
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { usePointStyle: true }
        },
        tooltip: tip
      },
      scales: {
        y: {
          grid: { color: "rgba(192,213,214,.15)" },
          ticks: {
            callback: (v) => "₹" + v.toLocaleString("en-IN")
          }
        },
        x: { grid: { display: false } }
      },
    },
  });
}

function renderInsights(list) {
  const box = $("insights");
  box.innerHTML = "";

  const b = breakdown(list);

  if (!b.length) {
    box.append(h("p", "empty",
      "Add an expense or load demo data to see where your money goes."
    ));
    return;
  }

  const total = b.reduce((s, x) => s + x.total, 0);
  const pct = (v) => Math.round((v / total) * 100);

  const top = b[0];
  const freq = [...b].sort((a, c) => c.count - a.count)[0];
  const miscIdx = b.findIndex((x) => x.cat === "Miscellaneous");
  const misc = b[miscIdx];

  const stats = h("div", "stats");

  const stat = (cls, label, big, sub) =>
    h("div", "stat " + cls,
      h("small", "", label),
      h("strong", "", big),
      h("span", "", sub)
    );

  stats.append(
    stat("", "Most money spent on",
      `${ICON[top.cat] || "📌"} ${top.cat}`,
      `${money(top.total)} (${pct(top.total)}% of spending)`
    ),

    stat("", "Used most often",
      `${ICON[freq.cat] || "📌"} ${freq.cat}`,
      `${freq.count} transactions`
    ),

    misc
      ? stat("misc", "Miscellaneous",
          `${money(misc.total)} (${pct(misc.total)}%)`,
          `Ranks #${miscIdx + 1} of ${b.length}.` +
          (pct(misc.total) >= 10
            ? " That's high. Try giving these purchases proper categories."
            : " Looks under control.")
        )
      : stat("misc", "Miscellaneous", "₹0", "Nothing uncategorised. Nice.")
  );

  box.append(stats);

  b.forEach((x, i) => {
    const row = h("div",
      "rank" + (i === 0 ? " top" : "") +
      (x.cat === "Miscellaneous" ? " misc" : "")
    );

    const bar = h("div", "bar", h("span"));
    bar.firstChild.style.width = pct(x.total) + "%";

    row.append(
      h("span", "", `${ICON[x.cat] || "📌"} ${x.cat}`),
      bar,
      h("span", "amt", `${money(x.total)} · ${pct(x.total)}%`)
    );

    box.append(row);
  });
}

function renderTable(list) {
  const body = $("table-body");
  const foot = $("table-foot");

  body.innerHTML = "";
  foot.innerHTML = "";

  const b = breakdown(list);

  if (!b.length) {
    const td = h("td", "empty", "No spending to show yet.");
    td.colSpan = 5;
    body.append(h("tr", "", td));
    return;
  }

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

  foot.append(h("tr", "",
    h("td", "", "Total"),
    h("td", "num", String(count)),
    h("td", "num", money(total)),
    h("td", "num", "100%"),
    h("td", "num", money(total / count))
  ));
}

function renderList(list) {
  const ul = $("list");
  ul.innerHTML = "";

  if (!list.length) {
    ul.append(h("li", "empty", "No transactions yet. Add one above."));
    return;
  }

  [...list].sort((a, b) => b.date.localeCompare(a.date)).forEach((t) => {
    const del = h("button", "delete", "✕");
    del.title = "Delete";

    del.addEventListener("click", () => removeTx(t.id));

    ul.append(h("li", "",
      h("span", "ico", ICON[t.category] || "📌"),
      h("div", "info",
        h("strong", "", t.category),
        h("small", "", t.date + (t.note ? " · " + t.note : ""))
      ),
      h("span", t.type + "-amt",
        (t.type === "income" ? "+" : "−") + money(t.amount)
      ),
      del
    ));
  });
}

// ---------- Big purchase planner ----------
$("goal-form").addEventListener("submit", (e) => {
  e.preventDefault();

  const cost = Number($("goal-cost").value);

  if (!Number.isFinite(cost) || cost <= 0) {
    toast("Please enter a valid purchase cost.");
    return;
  }

  goal = {
    name: $("goal-name").value.trim(),
    cost: Math.round(cost * 100),
    date: $("goal-date").value
  };

  saveGoal();
  renderPlan();
});

function renderPlan() {
  const box = $("plan");
  box.innerHTML = "";

  if (!goal) return;

  $("goal-name").value = goal.name;
  $("goal-cost").value = goal.cost / 100;
  $("goal-date").value = goal.date;

  const days = Math.ceil(
    (new Date(goal.date) - new Date(today())) / 86400000
  );

  if (days <= 0) {
    box.append(h("div", "verdict bad",
      h("h3", "", "Pick a future date"),
      h("p", "", "The target date has already passed.")
    ));
    return;
  }

  const monthsLeft = Math.max(days / 30.44, 1);
  const needed = goal.cost / monthsLeft;

  const activeMonths =
    new Set(transactions.map((t) => t.date.slice(0, 7))).size || 1;

  const avgNet =
    (sum(transactions, "income") - sum(transactions, "expense")) /
    activeMonths;

  const saving = Math.max(avgNet, 0);
  const gap = needed - saving;

  let cls, title;

  if (!transactions.length) {
    cls = "warn";
    title = "Not enough data yet";
  } else if (gap <= 0) {
    cls = "good";
    title = `You're on track for the ${goal.name}`;
  } else if (gap < needed * 0.5) {
    cls = "warn";
    title = `The ${goal.name} is possible with small changes`;
  } else {
    cls = "bad";
    title = `The ${goal.name} is a stretch by this date`;
  }

  const v = h("div", "verdict " + cls, h("h3", "", title));

  v.append(h("p", "",
    `You need ${money(needed)} per month for ${monthsLeft.toFixed(1)} months. Your average monthly savings are ${money(avgNet)}.`
  ));

  if (transactions.length && gap > 0) {
    const ul = h("ul");
    const months = Math.max(activeMonths, 1);

    const cuts = breakdown(transactions)
      .filter((x) => !FIXED.includes(x.cat))
      .slice(0, 3)
      .map((x) => ({
        cat: x.cat,
        save: (x.total / months) * 0.2
      }));

    const cutTotal = cuts.reduce((s, c) => s + c.save, 0);

    cuts.forEach((c) =>
      ul.append(h("li", "",
        `Trim ${c.cat} by 20% to free up about ${money(c.save)} a month.`
      ))
    );

    ul.append(h("li", "",
      cutTotal >= gap
        ? "Together, these cuts cover your monthly gap."
        : `These cuts cover ${money(cutTotal)} of the ${money(gap)} gap. You'd also need a later date or more income.`
    ));

    if (saving > 0) {
      const wait = new Date();
      wait.setMonth(wait.getMonth() + Math.ceil(goal.cost / saving));

      ul.append(h("li", "",
        `At your current savings pace, you could buy it around ${wait.toLocaleDateString("en-IN", { month: "long", year: "numeric" })} with no changes.`
      ));
    }

    v.append(ul);
  } else if (transactions.length) {
    v.append(h("p", "",
      "Set this amount aside each month and you'll reach your goal on time."
    ));
  } else {
    v.append(h("p", "",
      "Add your income and expenses (or load demo data) so we can give real suggestions."
    ));
  }

  box.append(v);
}

// ---------- Demo data ----------
$("demo").addEventListener("click", () => {
  const rows = [
    ["income", "Salary", 65000, 1, "Monthly salary"],
    ["income", "Freelance", 8000, 12, "Side project"],
    ["expense", "Rent", 18000, 2, "Rent"],
    ["expense", "Bills", 3200, 5, "Electricity & internet"],
    ["expense", "Food", 2400, 6, "Groceries"],
    ["expense", "Food", 1800, 14, "Dining out"],
    ["expense", "Food", 2100, 22, "Groceries"],
    ["expense", "Transport", 1500, 8, "Metro & fuel"],
    ["expense", "Shopping", 5200, 16, "Clothes"],
    ["expense", "Entertainment", 1200, 18, "Movies"],
    ["expense", "Health", 1400, 20, "Pharmacy"],
    ["expense", "Miscellaneous", 4800, 10, "Gifts & random"],
    ["expense", "Miscellaneous", 3100, 24, "Misc purchases"],
  ];

  const now = new Date();

  for (let m = 0; m < 3; m++) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);

    rows.forEach(([type, category, amt, day, note]) => {
      const jitter = 1 + ((m * 7 + day) % 5 - 2) / 20;

      transactions.push({
        id: makeUUID(),
        type,
        category,
        note,
        amount: Math.round(amt * jitter) * 100,
        date:
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      });
    });
  }

  save();
  render();
});

// ---------- Little Wins & Goal Jars ----------
function dayStr(d) {
  return d.toLocaleDateString("en-CA");
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}

// No-spend streak.
function streaks() {
  const first = transactions.map((t) => t.date).sort()[0];

  if (!first) return { current: 0, best: 0 };

  const spent = new Set(
    transactions.filter((t) => t.type === "expense").map((t) => t.date)
  );

  const end = new Date();
  end.setHours(0, 0, 0, 0);

  let run = 0;
  let best = 0;

  for (
    const d = new Date(first + "T00:00:00");
    d <= end;
    d.setDate(d.getDate() + 1)
  ) {
    if (spent.has(dayStr(d))) {
      run = 0;
    } else {
      run++;
      best = Math.max(best, run);
    }
  }

  return { current: run, best };
}

// Best monthly savings rate.
function bestSaveRate() {
  const m = {};

  transactions.forEach((t) => {
    const k = t.date.slice(0, 7);
    m[k] = m[k] || { inc: 0, out: 0 };

    if (t.type === "income") m[k].inc += t.amount;
    else m[k].out += t.amount;
  });

  return Math.max(
    0,
    ...Object.values(m)
      .filter((x) => x.inc > 0)
      .map((x) => ((x.inc - x.out) / x.inc) * 100)
  );
}

function renderWins() {
  const { current, best } = streaks();

  $("streak-num").textContent = current;
  $("streak-msg").textContent = !transactions.length
    ? "Add your first entry to start your streak."
    : current === 0
      ? "Fresh start 🌱 Today is a new day."
      : `Nice! Your best so far is ${best} days.`;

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
    box.append(h("div", "badge" + (b.done ? " earned" : ""),
      h("b", "", b.icon),
      h("span", "", b.name),
      h("small", "", b.hint)
    ))
  );

  if (!$("s-wins").hidden) {
    const seen = JSON.parse(localStorage.getItem(WINS_KEY) || "[]");
    const fresh = BADGES.filter((b) => b.done && !seen.includes(b.id));

    if (fresh.length) {
      toast("🎉 New win: " + fresh.map((b) => b.name).join(", "));
      localStorage.setItem(
        WINS_KEY,
        JSON.stringify([...seen, ...fresh.map((b) => b.id)])
      );
    }
  }
}

function renderJars() {
  const box = $("jars");
  box.innerHTML = "";

  if (!jars.length) {
    box.append(h("p", "empty",
      "No jars yet. Create one for something you're saving towards."
    ));
    return;
  }

  jars.forEach((j) => {
    const pct = Math.min(100, Math.round((j.saved / j.target) * 100));

    const fill = h("div", "fill");
    fill.style.height = pct + "%";

    const glass = h("div", "glass",
      fill,
      h("span", "pct", pct + "%")
    );

    const amt = h("input");
    amt.type = "number";
    amt.min = "0.01";
    amt.step = "0.01";
    amt.placeholder = "₹ add";
    amt.setAttribute("aria-label", "Amount to add to " + j.name);

    const add = h("button", "", "Add");
    add.type = "button";

    add.addEventListener("click", () => {
      const value = Number(amt.value);
      const v = Math.round(value * 100);

      if (!Number.isFinite(value) || !v || v <= 0) return;

      j.saved += v;
      saveJars();
      renderJars();
      renderWins();
    });

    const del = h("button", "delete", "✕");
    del.type = "button";
    del.setAttribute("aria-label", "Delete " + j.name);

    del.addEventListener("click", () => {
      if (!confirm(`Delete the "${j.name}" jar?`)) return;

      const deletedId = j.id;
      jars = jars.filter((x) => x.id !== deletedId);

      saveJars();
      render();

      if (currentUser && AUTH && isUUID(deletedId)) {
        AUTH.from("savings_jars")
          .delete()
          .eq("id", deletedId)
          .eq("user_id", currentUser.id)
          .then(({ error }) => {
            if (error) console.error("Cloud jar deletion failed:", error);
          });
      }
    });

    box.append(h("div", "jar-card",
      glass,
      h("div", "jar-info",
        h("strong", "", j.name),
        h("small", "",
          `${money(j.saved)} of ${money(j.target)}` +
          (pct >= 100 ? " · Full! 🎉" : "")
        ),
        h("div", "jar-add", amt, add)
      ),
      del
    ));
  });
}

$("jar-form").addEventListener("submit", (e) => {
  e.preventDefault();

  const target = Number($("jar-target").value);

  if (!Number.isFinite(target) || target <= 0) {
    toast("Please enter a valid jar target.");
    return;
  }

  jars.push({
    id: makeUUID(),
    name: $("jar-name").value.trim(),
    target: Math.round(target * 100),
    saved: 0,
  });

  saveJars();
  e.target.reset();
  render();
});

// ---------- Run / Render ----------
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
  document.querySelectorAll(".screen").forEach((s) => {
    s.hidden = s.id !== "s-" + name;
  });

  document.querySelectorAll(".nav button").forEach((b) => {
    b.classList.toggle("on", b.dataset.go === name);
  });

  window.scrollTo(0, 0);
  render();
}

document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", () => go(b.dataset.go))
);

const hour = new Date().getHours();

$("greet").textContent =
  (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") +
  " 👋";

const TIPS = [
  "Small savings add up. Even ₹100 a day is ₹36,500 a year.",
  "Track it, don't judge it. Knowing where money goes is the first win.",
  "Pay yourself first: move your savings out the day your income arrives.",
  "Wait 24 hours before any unplanned big purchase.",
];

$("tip").textContent = TIPS[new Date().getDate() % TIPS.length];

// ---------- Tree pattern lock ----------
const NODES = [
  [150, 305], [150, 235], [88, 175], [212, 175],
  [150, 120], [48, 108], [252, 108], [100, 48], [200, 48]
];

const BRANCHES = [
  [0, 1], [1, 2], [1, 3], [1, 4],
  [2, 5], [3, 6], [2, 7], [3, 8]
];

const LOCK_KEY = "valorlyPattern";
const lockEl = $("lock");
const tree = $("tree");
const NS = "http://www.w3.org/2000/svg";

const svgEl = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
};

BRANCHES.forEach(([a, b]) =>
  tree.append(svgEl("line", {
    class: "branch",
    x1: NODES[a][0],
    y1: NODES[a][1],
    x2: NODES[b][0],
    y2: NODES[b][1]
  }))
);

const trace = svgEl("polyline", { id: "trace", points: "" });
tree.append(trace);

const dots = NODES.map(([x, y]) => {
  const g = svgEl("g", { class: "node" });

  g.append(
    svgEl("circle", { class: "ring", cx: x, cy: y, r: 17 }),
    svgEl("circle", { class: "dot", cx: x, cy: y, r: 6 })
  );

  tree.append(g);
  return g;
});

let drawing = false;
let seq = [];
let pending = null;
let mode = "unlock";
let busy = false;

async function hashSeq(s) {
  try {
    const b = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("valorly:" + s)
    );

    return [...new Uint8Array(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return "v" + btoa("valorly:" + s);
  }
}

function point(e) {
  const r = tree.getBoundingClientRect();

  return [
    ((e.clientX - r.left) * 300) / r.width,
    ((e.clientY - r.top) * 340) / r.height
  ];
}

function clearTree() {
  seq = [];
  trace.setAttribute("points", "");
  dots.forEach((d) => d.classList.remove("on", "ok"));
}

function say(text) {
  $("lock-msg").textContent = text;
}

function fail(text) {
  busy = true;
  say(text);
  tree.classList.add("shake");

  setTimeout(() => {
    tree.classList.remove("shake");
    clearTree();
    busy = false;
  }, 700);
}

function unlockApp() {
  dots.forEach((d) => d.classList.add("ok"));

  setTimeout(() => {
    lockEl.classList.add("open");

    setTimeout(() => {
      lockEl.hidden = true;
      $("main-app").hidden = false;
      go("home");
    }, 500);
  }, 450);
}

function openLock() {
  const saved = localStorage.getItem(LOCK_KEY);

  mode = saved ? "unlock" : "set";
  pending = null;
  clearTree();

  $("lock-title").textContent = saved
    ? "Welcome back"
    : "Plant your secret";

  say(saved
    ? "Grow your branch to unlock Valorly."
    : "Connect at least 4 points to grow your branch path."
  );

  $("skip").hidden = !!saved;
  $("reset-lock").hidden = !saved;

  $("main-app").hidden = true;
  lockEl.hidden = false;

  requestAnimationFrame(() => lockEl.classList.remove("open"));
}

function move(e) {
  if (!drawing) return;

  const [x, y] = point(e);

  NODES.forEach(([nx, ny], i) => {
    if (!seq.includes(i) && Math.hypot(nx - x, ny - y) < 26) {
      seq.push(i);
      dots[i].classList.add("on");
    }
  });

  trace.setAttribute(
    "points",
    [...seq.map((i) => NODES[i].join(",")), x + "," + y].join(" ")
  );
}

async function endDraw() {
  if (!drawing) return;

  drawing = false;
  trace.setAttribute(
    "points",
    seq.map((i) => NODES[i].join(",")).join(" ")
  );

  if (seq.length < 4) return fail("Connect at least 4 points.");

  const hash = await hashSeq(seq.join("-"));

  if (mode === "set") {
    if (!pending) {
      pending = hash;
      busy = true;
      say("Nice. Draw it once more to confirm.");

      setTimeout(() => {
        clearTree();
        busy = false;
      }, 700);
    } else if (pending === hash) {
      localStorage.setItem(LOCK_KEY, hash);
      say("Pattern saved. 🌳");
      unlockApp();
    } else {
      pending = null;
      fail("Those didn't match. Start again.");
    }
  } else if (hash === localStorage.getItem(LOCK_KEY)) {
    say("Unlocked. 🌳");
    unlockApp();
  } else {
    fail("Not quite. Try again.");
  }
}

tree.addEventListener("pointerdown", (e) => {
  if (busy) return;

  drawing = true;
  clearTree();
  tree.setPointerCapture(e.pointerId);
  move(e);
});

tree.addEventListener("pointermove", move);
tree.addEventListener("pointerup", endDraw);
tree.addEventListener("pointercancel", endDraw);

$("skip").addEventListener("click", unlockApp);
$("relock").addEventListener("click", openLock);

// Reset ONLY the pattern. Financial records are not removed.
$("reset-lock").addEventListener("click", () => {
  if (confirm("This resets your pattern lock. Your financial data and account will remain safe. Continue?")) {
    localStorage.removeItem(LOCK_KEY);
    location.reload();
  }
});

// ======================================================
// SUPABASE AUTHENTICATION + CLOUD STORAGE
// ======================================================

// ---------- Authentication screen ----------
function setAuthMessage(message, isError = false) {
  const el = $("auth-message");
  if (!el) return;

  el.textContent = message;
  el.style.color = isError ? "#ffb4a9" : "#C0D5D6";
}

function setAuthMode(modeName) {
  authMode = modeName;

  $("show-login").classList.toggle("active", authMode === "login");
  $("show-signup").classList.toggle("active", authMode === "signup");

  $("auth-submit").textContent =
    authMode === "login" ? "Log in" : "Create account";

  $("auth-password").autocomplete =
    authMode === "login" ? "current-password" : "new-password";

  setAuthMessage("");
}

function showAuthScreen() {
  $("auth-screen").hidden = false;
  $("main-app").hidden = true;
  $("lock").hidden = true;
}

function showGuestApp() {
  currentUser = null;
  localStorage.removeItem(ACTIVE_USER_KEY);

  $("auth-screen").hidden = true;
  $("account-status").textContent = "Guest mode";
  $("account-login").hidden = false;
  $("account-logout").hidden = true;

  $("app-footer").textContent =
    "Your data stays in this browser on this device. 💛";

  openLock();
}

// ---------- Guest backup ----------
function saveGuestBackup() {
  const backup = {
    transactions: JSON.parse(localStorage.getItem("transactions") || "[]"),
    goal: JSON.parse(localStorage.getItem("goal") || "null"),
    jars: JSON.parse(localStorage.getItem(JARS_KEY) || "[]"),
    winsEarned: JSON.parse(localStorage.getItem(WINS_KEY) || "[]")
  };

  localStorage.setItem(GUEST_BACKUP_KEY, JSON.stringify(backup));
}

function restoreGuestBackup() {
  const raw = localStorage.getItem(GUEST_BACKUP_KEY);

  if (raw) {
    try {
      const backup = JSON.parse(raw);

      transactions = Array.isArray(backup.transactions)
        ? backup.transactions : [];

      jars = Array.isArray(backup.jars) ? backup.jars : [];
      goal = backup.goal || null;

      localStorage.setItem("transactions", JSON.stringify(transactions));
      localStorage.setItem(JARS_KEY, JSON.stringify(jars));
      localStorage.setItem("goal", JSON.stringify(goal));

      localStorage.setItem(
        WINS_KEY,
        JSON.stringify(backup.winsEarned || [])
      );
    } catch (error) {
      console.error("Could not restore guest backup:", error);
      toast("Guest backup could not be read.");
    }
  } else {
    // Do not leave the previous account's data visible.
    transactions = [];
    jars = [];
    goal = null;

    localStorage.setItem("transactions", "[]");
    localStorage.setItem(JARS_KEY, "[]");
    localStorage.setItem("goal", "null");
    localStorage.setItem(WINS_KEY, "[]");
  }

  localStorage.removeItem(ACTIVE_USER_KEY);
  render();
}

// ---------- Cloud sync ----------
function scheduleCloudSync() {
  if (!currentUser || !AUTH) return;

  clearTimeout(syncTimer);

  syncTimer = setTimeout(() => {
    syncCloudData().catch((error) => {
      console.error("Valorly cloud sync failed:", error);
      toast("Cloud sync failed. Your device copy is still saved.");
    });
  }, 1000);
}

async function syncCloudData() {
  if (!currentUser || !AUTH || syncing) return;

  syncing = true;

  try {
    normalizeIds();

    const uid = currentUser.id;

    const txRows = transactions.map((t) => ({
      id: t.id,
      user_id: uid,
      type: t.type,
      amount_paise: Math.round(Number(t.amount)),
      category: t.category,
      transaction_date: t.date,
      note: t.note || ""
    }));

    const jarRows = jars.map((j) => ({
      id: j.id,
      user_id: uid,
      name: j.name,
      target_paise: Math.round(Number(j.target)),
      saved_paise: Math.round(Number(j.saved))
    }));

    // Upsert existing IDs instead of deleting all cloud records.
    if (txRows.length) {
      const { error } = await AUTH
        .from("transactions")
        .upsert(txRows, { onConflict: "id" });

      if (error) throw error;
    }

    if (jarRows.length) {
      const { error } = await AUTH
        .from("savings_jars")
        .upsert(jarRows, { onConflict: "id" });

      if (error) throw error;
    }

    // The database permits one purchase plan per user.
    if (goal) {
      const { error } = await AUTH
        .from("purchase_plans")
        .upsert({
          user_id: uid,
          name: goal.name,
          cost_paise: Math.round(Number(goal.cost)),
          target_date: goal.date
        }, { onConflict: "user_id" });

      if (error) throw error;
    }

    console.log("Valorly: Cloud sync successful.");
  } finally {
    syncing = false;
  }
}

// ---------- Load account data ----------
async function loadCloudData(user) {
  const uid = user.id;

  const [txResult, jarResult, goalResult] = await Promise.all([
    AUTH.from("transactions")
      .select("*")
      .eq("user_id", uid)
      .order("transaction_date", { ascending: false }),

    AUTH.from("savings_jars")
      .select("*")
      .eq("user_id", uid),

    AUTH.from("purchase_plans")
      .select("*")
      .eq("user_id", uid)
      .maybeSingle()
  ]);

  if (txResult.error) throw txResult.error;
  if (jarResult.error) throw jarResult.error;
  if (goalResult.error) throw goalResult.error;

  const cloudTransactions = txResult.data || [];
  const cloudJars = jarResult.data || [];
  const cloudGoal = goalResult.data || null;

  const cloudHasData =
    cloudTransactions.length > 0 ||
    cloudJars.length > 0 ||
    !!cloudGoal;

  const guestRaw = localStorage.getItem(GUEST_BACKUP_KEY);
  let guest = null;

  if (guestRaw) {
    try {
      guest = JSON.parse(guestRaw);
    } catch {
      guest = null;
    }
  }

  const guestHasData = !!guest && (
    (guest.transactions || []).length > 0 ||
    (guest.jars || []).length > 0 ||
    !!guest.goal
  );

  if (cloudHasData) {
    transactions = cloudTransactions.map((t) => ({
      id: t.id,
      type: t.type,
      amount: Number(t.amount_paise),
      category: t.category,
      date: t.transaction_date,
      note: t.note || ""
    }));

    jars = cloudJars.map((j) => ({
      id: j.id,
      name: j.name,
      target: Number(j.target_paise),
      saved: Number(j.saved_paise)
    }));

    goal = cloudGoal ? {
      name: cloudGoal.name,
      cost: Number(cloudGoal.cost_paise),
      date: cloudGoal.target_date
    } : null;

    // Offer to merge guest data without overwriting existing account records.
    if (guestHasData && confirm(
      "You have data saved in Guest Mode. Would you like to merge your guest transactions and savings jars into this account? Your existing account records will be kept."
    )) {
      const existingTxIds = new Set(transactions.map((t) => t.id));
      const existingJarIds = new Set(jars.map((j) => j.id));

      (guest.transactions || []).forEach((t) => {
        if (!isUUID(t.id)) t.id = makeUUID();
        if (!existingTxIds.has(t.id)) transactions.push(t);
      });

      (guest.jars || []).forEach((j) => {
        if (!isUUID(j.id)) j.id = makeUUID();
        if (!existingJarIds.has(j.id)) jars.push(j);
      });

      // Keep the account's existing purchase plan if it already has one.
      if (!goal && guest.goal) goal = guest.goal;

      await syncCloudData();
    }
  } else if (guestHasData) {
    // The account is empty: migrate the guest data into it.
    transactions = guest.transactions || [];
    jars = guest.jars || [];
    goal = guest.goal || null;

    normalizeIds();
    await syncCloudData();
  } else {
    transactions = [];
    jars = [];
    goal = null;
  }

  localStorage.setItem("transactions", JSON.stringify(transactions));
  localStorage.setItem(JARS_KEY, JSON.stringify(jars));
  localStorage.setItem("goal", JSON.stringify(goal));

  localStorage.setItem(ACTIVE_USER_KEY, uid);

  render();
}

// ---------- Activate account ----------
async function activateAccount(user) {
  if (!AUTH || !user) return;

  const previousUid = localStorage.getItem(ACTIVE_USER_KEY);

  // Preserve guest data before the first account login.
  if (!previousUid && !localStorage.getItem(GUEST_BACKUP_KEY)) {
    saveGuestBackup();
  }

  currentUser = user;

  try {
    await loadCloudData(user);

    $("auth-screen").hidden = true;
    $("account-status").textContent = user.email || "Signed in";
    $("account-login").hidden = true;
    $("account-logout").hidden = false;

    $("app-footer").textContent =
      "Your account data syncs with Valorly cloud storage. 💛";

    openLock();
  } catch (error) {
    console.error("Valorly account loading failed:", error);

    currentUser = null;
    setAuthMessage(
      "Could not load your account data. Please check your connection and try again.",
      true
    );

    showAuthScreen();
  }
}

// ---------- Login and signup buttons ----------
$("show-login").addEventListener("click", () => setAuthMode("login"));
$("show-signup").addEventListener("click", () => setAuthMode("signup"));

$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!AUTH) {
    setAuthMessage(
      "Supabase is not configured. You can still continue as a guest.",
      true
    );
    return;
  }

  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;

  $("auth-submit").disabled = true;
  setAuthMessage("Please wait...");

  try {
    if (authMode === "signup") {
      const { data, error } = await AUTH.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo:
            window.location.origin + window.location.pathname
        }
      });

      if (error) throw error;

      if (data.session && data.user) {
        await activateAccount(data.user);
      } else {
        setAuthMessage(
          "Your account has been created. Please check your email and confirm your address before logging in."
        );
      }
    } else {
      const { data, error } = await AUTH.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      await activateAccount(data.user);
    }
  } catch (error) {
    console.error("Valorly authentication error:", error);
    setAuthMessage(
      error.message || "Something went wrong. Please try again.",
      true
    );
  } finally {
    $("auth-submit").disabled = false;
  }
});

// ---------- Guest mode ----------
$("guest-mode").addEventListener("click", () => {
  if (currentUser) return;

  showGuestApp();
});

// ---------- Account panel ----------
$("account-button").addEventListener("click", () => {
  $("account-panel").hidden = !$("account-panel").hidden;
});

$("account-login").addEventListener("click", () => {
  $("account-panel").hidden = true;
  setAuthMode("login");
  showAuthScreen();
});

$("account-logout").addEventListener("click", async () => {
  if (!AUTH || !currentUser) return;

  if (!confirm("Log out of your Valorly account?")) return;

  try {
    // Wait for pending writes before logging out.
    clearTimeout(syncTimer);
    await syncCloudData();

    const { error } = await AUTH.auth.signOut();
    if (error) throw error;

    currentUser = null;

    restoreGuestBackup();

    $("account-panel").hidden = true;
    setAuthMessage("You have logged out successfully.");
    showAuthScreen();
  } catch (error) {
    console.error("Valorly logout error:", error);
    toast("Could not log out. Please try again.");
  }
});

// ---------- Initialize authentication ----------
async function initializeValorlyAuth() {
  if (!AUTH) {
    console.error("Valorly: Supabase client is missing.");
    showAuthScreen();
    setAuthMessage(
      "Supabase is not configured. Guest mode is available.",
      true
    );
    return;
  }

  try {
    const { data, error } = await AUTH.auth.getSession();

    if (error) throw error;

    if (data.session) {
      await activateAccount(data.session.user);
    } else {
      showAuthScreen();
    }

    // Handle a session being ended in another tab.
    AUTH.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        currentUser = null;
        showAuthScreen();
      }
    });
  } catch (error) {
    console.error("Valorly session initialization failed:", error);
    showAuthScreen();
    setAuthMessage(
      "Unable to check your login session. Please refresh and try again.",
      true
    );
  }
}

// Start the app's authentication flow.
initializeValorlyAuth();
