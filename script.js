
// ======================================================
// VALORLY - PERSONAL FINANCE TRACKER
// Dashboard + Supabase Authentication + Cloud Sync
// ======================================================

// ---------- SETUP ----------
const CATS = {
  expense: {
    Food: "🍽️",
    Transport: "🚌",
    Rent: "🏠",
    Shopping: "🛍️",
    Bills: "💡",
    Health: "🏥",
    Entertainment: "🎬",
    Miscellaneous: "🧾"
  },
  income: {
    Salary: "💼",
    Freelance: "💻",
    Other: "💰"
  }
};

const ICON = { ...CATS.expense, ...CATS.income };

const COLORS = [
  "#A58D66", "#5FA3B2", "#C0D5D6", "#407E8C",
  "#D4BE94", "#2B6678", "#8FB8C0", "#7A6A4A"
];

const FIXED = ["Rent", "Bills"];

const $ = (id) => document.getElementById(id);

// Safe event listener: prevents null addEventListener errors.
function on(id, event, handler) {
  const element = $(id);

  if (element) {
    element.addEventListener(event, handler);
  } else {
    console.warn(`Valorly: Missing HTML element #${id}`);
  }
}

const AUTH = window.valorlySupabase || null;

const LOCK_KEY = "valorlyPattern";
const WINS_KEY = "winsEarned";
const JARS_KEY = "jars";
const GUEST_BACKUP_KEY = "valorly_guest_backup";
const ACTIVE_USER_KEY = "valorly_active_uid";

let transactions = readJSON("transactions", []);
let goal = readJSON("goal", null);
let jars = readJSON(JARS_KEY, []);

let currentType = "expense";
let currentUser = null;
let pie = null;
let bars = null;
let syncTimer = null;
let syncing = false;
let authMode = "login";
let toastTimer = null;
let syncAgain = false;

// ---------- STORAGE HELPERS ----------
function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value === null ? fallback : value;
  } catch (error) {
    console.warn(`Valorly: Could not read ${key}`, error);
    return fallback;
  }
}

function h(tag, cls, ...kids) {
  const element = document.createElement(tag);

  if (cls) element.className = cls;

  kids.forEach((kid) => {
    if (kid !== null && kid !== undefined) {
      element.append(kid);
    }
  });

  return element;
}

// ---------- CURRENCY (symbol and format only, no conversion) ----------
const CURRENCIES = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "en-AE",
  AUD: "en-AU",
  CAD: "en-CA",
  SGD: "en-SG"
};

let cur = localStorage.getItem("currency") || "INR";
if (!CURRENCIES[cur]) cur = "INR";

function locale() {
  return CURRENCIES[cur];
}

function sym() {
  return new Intl.NumberFormat(locale(), { style: "currency", currency: cur })
    .formatToParts(0)
    .find((p) => p.type === "currency").value;
}

function money(paise) {
  return new Intl.NumberFormat(locale(), {
    style: "currency",
    currency: cur,
    maximumFractionDigits: 0
  }).format((Number(paise) || 0) / 100);
}

function applyCurrency() {
  if ($("amount")) $("amount").placeholder = `Amount (${sym()})`;
  if ($("goal-cost")) $("goal-cost").placeholder = `Cost (${sym()})`;
  if ($("jar-target")) $("jar-target").placeholder = `Target (${sym()})`;
}

function today() {
  const d = new Date();

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function dayStr(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function toast(message) {
  const element = $("toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    element.classList.remove("show");
  }, 3500);
}

// ---------- UUID HELPERS ----------
function makeUUID() {
  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (c) => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    }
  );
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

  localStorage.setItem("transactions", JSON.stringify(transactions));
  localStorage.setItem(JARS_KEY, JSON.stringify(jars));
}

// ---------- SAVE HELPERS ----------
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

// ======================================================
// TRANSACTIONS
// ======================================================

function fillCategories() {
  const select = $("category");
  if (!select) return;

  select.innerHTML = "";

  Object.keys(CATS[currentType]).forEach((category) => {
    select.append(
      new Option(`${ICON[category]} ${category}`, category)
    );
  });
}

document.querySelectorAll("#type-toggle button").forEach((button) => {
  button.addEventListener("click", () => {
    currentType = button.dataset.type;

    document.querySelectorAll("#type-toggle button").forEach((b) => {
      b.classList.toggle("on", b === button);
    });

    fillCategories();
  });
});

on("form", "submit", (event) => {
  event.preventDefault();

  const amount = Number($("amount")?.value);
  const category = $("category")?.value;
  const date = $("date")?.value;

  if (!Number.isFinite(amount) || amount <= 0) {
    toast("Please enter a valid amount.");
    return;
  }

  if (!date || !category) {
    toast("Please complete all required fields.");
    return;
  }

  transactions.push({
    id: makeUUID(),
    type: currentType,
    amount: Math.round(amount * 100),
    category,
    date,
    note: $("note")?.value.trim() || ""
  });

  save();

  event.target.reset();

  if ($("date")) $("date").value = today();

  render();
  go("home");

  toast("Transaction added successfully.");
});

async function deleteCloudTransaction(id) {
  if (!currentUser || !AUTH || !isUUID(id)) return;

  const { error } = await AUTH
    .from("transactions")
    .delete()
    .eq("id", id)
    .eq("user_id", currentUser.id);

  if (error) {
    console.error("Cloud transaction deletion failed:", error);
    toast("Deleted locally. Cloud deletion needs attention.");
  }
}

function removeTx(id) {
  transactions = transactions.filter(
    (t) => String(t.id) !== String(id)
  );

  save();
  render();

  deleteCloudTransaction(id);
}

// ---------- TRANSACTION DATA ----------
function filtered() {
  const month = $("filter-month")?.value || "";

  return month
    ? transactions.filter((t) => t.date.startsWith(month))
    : transactions;
}

function breakdown(list) {
  const map = {};

  list
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      if (!map[t.category]) {
        map[t.category] = {
          cat: t.category,
          total: 0,
          count: 0
        };
      }

      map[t.category].total += Number(t.amount) || 0;
      map[t.category].count++;
    });

  return Object.values(map).sort((a, b) => b.total - a.total);
}

function sum(list, type) {
  return list
    .filter((t) => t.type === type)
    .reduce((total, t) => total + (Number(t.amount) || 0), 0);
}

// ======================================================
// DASHBOARD
// ======================================================

function renderSummary(list) {
  const income = sum(list, "income");
  const expenses = sum(list, "expense");

  if ($("income")) $("income").textContent = money(income);
  if ($("expenses")) $("expenses").textContent = money(expenses);
  if ($("balance")) $("balance").textContent = money(income - expenses);

  if ($("rate")) {
    $("rate").textContent = income
      ? Math.round(((income - expenses) / income) * 100) + "%"
      : "0%";
  }
}

function renderCharts(list) {
  if (typeof Chart === "undefined") {
    console.warn("Valorly: Chart.js is not loaded.");
    return;
  }

  const pieCanvas = $("pie");
  const barCanvas = $("bars");

  if (!pieCanvas && !barCanvas) return;

  Chart.defaults.font.family = "Inter, sans-serif";
  Chart.defaults.color = "#E5E1DD";

  const tooltip = {
    callbacks: {
      label: (context) =>
        ` ${context.label || context.dataset.label}: ${sym()}${Number(context.raw).toLocaleString(locale())}`
    }
  };

  if (pieCanvas) {
    const categories = breakdown(list);

    if (pie) pie.destroy();

    pie = new Chart(pieCanvas, {
      type: "doughnut",
      data: {
        labels: categories.map((x) => x.cat),
        datasets: [{
          data: categories.map((x) => x.total / 100),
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
          tooltip
        }
      }
    });
  }

  if (barCanvas) {
    const months = [];
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);

      months.push(
        d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, "0")
      );
    }

    const pick = (month, type) =>
      sum(
        transactions.filter((t) => t.date.startsWith(month)),
        type
      ) / 100;

    if (bars) bars.destroy();

    bars = new Chart(barCanvas, {
      type: "bar",
      data: {
        labels: months.map((month) =>
          new Date(month + "-01").toLocaleDateString(
            "en-IN",
            { month: "short" }
          )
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
          }
        ]
      },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: { usePointStyle: true }
          },
          tooltip
        },
        scales: {
          y: {
            grid: { color: "rgba(192,213,214,.15)" },
            ticks: {
              callback: (v) => sym() + v.toLocaleString(locale())
            }
          },
          x: {
            grid: { display: false }
          }
        }
      }
    });
  }
}

function renderInsights(list) {
  const box = $("insights");
  if (!box) return;

  box.innerHTML = "";

  const categories = breakdown(list);

  if (!categories.length) {
    box.append(
      h("p", "empty",
        "Add an expense or load demo data to see where your money goes.")
    );
    return;
  }

  const total = categories.reduce((s, x) => s + x.total, 0);
  const pct = (v) => Math.round((v / total) * 100);

  const top = categories[0];

  const freq = [...categories].sort(
    (a, b) => b.count - a.count
  )[0];

  const miscIndex = categories.findIndex(
    (x) => x.cat === "Miscellaneous"
  );

  const misc = categories[miscIndex];

  const stats = h("div", "stats");

  const stat = (cls, label, big, sub) =>
    h(
      "div",
      "stat " + cls,
      h("small", "", label),
      h("strong", "", big),
      h("span", "", sub)
    );

  stats.append(
    stat(
      "",
      "Most money spent on",
      `${ICON[top.cat] || "📌"} ${top.cat}`,
      `${money(top.total)} (${pct(top.total)}% of spending)`
    ),
    stat(
      "",
      "Used most often",
      `${ICON[freq.cat] || "📌"} ${freq.cat}`,
      `${freq.count} transactions`
    ),
    misc
      ? stat(
          "misc",
          "Miscellaneous",
          `${money(misc.total)} (${pct(misc.total)}%)`,
          `Ranks #${miscIndex + 1} of ${categories.length}.` +
          (pct(misc.total) >= 10
            ? " Try giving these purchases proper categories."
            : " Looks under control.")
        )
      : stat(
          "misc",
          "Miscellaneous",
                    money(0),
          "Nothing uncategorised. Nice."
        )
  );

  box.append(stats);

  categories.forEach((x, index) => {
    const row = h(
      "div",
      "rank" +
      (index === 0 ? " top" : "") +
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

  if (!body || !foot) return;

  body.innerHTML = "";
  foot.innerHTML = "";

  const categories = breakdown(list);

  if (!categories.length) {
    const td = h("td", "empty", "No spending to show yet.");
    td.colSpan = 5;
    body.append(h("tr", "", td));
    return;
  }

  const total = categories.reduce((s, x) => s + x.total, 0);
  const count = categories.reduce((s, x) => s + x.count, 0);

  categories.forEach((x) => {
    body.append(
      h(
        "tr",
        "",
        h("td", "", `${ICON[x.cat] || "📌"} ${x.cat}`),
        h("td", "num", String(x.count)),
        h("td", "num", money(x.total)),
        h("td", "num", Math.round((x.total / total) * 100) + "%"),
        h("td", "num", money(x.total / x.count))
      )
    );
  });

  foot.append(
    h(
      "tr",
      "",
      h("td", "", "Total"),
      h("td", "num", String(count)),
      h("td", "num", money(total)),
      h("td", "num", "100%"),
      h("td", "num", money(total / count))
    )
  );
}

function renderList(list) {
  const ul = $("list");
  if (!ul) return;

  ul.innerHTML = "";

  if (!list.length) {
    ul.append(h("li", "empty", "No transactions yet. Add one above."));
    return;
  }

  [...list]
    .sort((a, b) => b.date.localeCompare(a.date))
    .forEach((t) => {
      const del = h("button", "delete", "✕");
      del.type = "button";
      del.title = "Delete";

      del.addEventListener("click", () => removeTx(t.id));

      ul.append(
        h(
          "li",
          "",
          h("span", "ico", ICON[t.category] || "📌"),
          h(
            "div",
            "info",
            h("strong", "", t.category),
            h("small", "", t.date + (t.note ? " · " + t.note : ""))
          ),
          h(
            "span",
            t.type + "-amt",
            (t.type === "income" ? "+" : "−") + money(t.amount)
          ),
          del
        )
      );
    });
}

// ======================================================
// PURCHASE PLANNER
// ======================================================

on("goal-form", "submit", (event) => {
  event.preventDefault();

  const cost = Number($("goal-cost")?.value);
  const name = $("goal-name")?.value.trim();
  const date = $("goal-date")?.value;

  if (!Number.isFinite(cost) || cost <= 0) {
    toast("Please enter a valid purchase cost.");
    return;
  }

  if (!name || !date) {
    toast("Please complete all purchase plan fields.");
    return;
  }

  goal = {
    name,
    cost: Math.round(cost * 100),
    date
  };

  saveGoal();
  renderPlan();

  toast("Purchase plan saved.");
});

function renderPlan() {
  const box = $("plan");
  if (!box) return;

  box.innerHTML = "";

  if (!goal) return;

  if ($("goal-name")) $("goal-name").value = goal.name;
  if ($("goal-cost")) $("goal-cost").value = goal.cost / 100;
  if ($("goal-date")) $("goal-date").value = goal.date;

  const days = Math.ceil(
    (new Date(goal.date + "T00:00:00") -
      new Date(today() + "T00:00:00")) / 86400000
  );

  if (days <= 0) {
    box.append(
      h(
        "div",
        "verdict bad",
        h("h3", "", "Pick a future date"),
        h("p", "", "The target date has already passed.")
      )
    );
    return;
  }

  const monthsLeft = Math.max(days / 30.44, 1);
  const needed = goal.cost / monthsLeft;

  const activeMonths =
    new Set(transactions.map((t) => t.date.slice(0, 7))).size || 1;

  const avgNet =
    (sum(transactions, "income") -
      sum(transactions, "expense")) / activeMonths;

  const saving = Math.max(avgNet, 0);
  const gap = needed - saving;

  let cls;
  let title;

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

  const verdict = h(
    "div",
    "verdict " + cls,
    h("h3", "", title)
  );

  verdict.append(
    h(
      "p",
      "",
      `You need ${money(needed)} per month for ${monthsLeft.toFixed(1)} months. Your average monthly savings are ${money(avgNet)}.`
    )
  );

  if (transactions.length && gap > 0) {
    const ul = h("ul");

    const cuts = breakdown(transactions)
      .filter((x) => !FIXED.includes(x.cat))
      .slice(0, 3)
      .map((x) => ({
        cat: x.cat,
        save: (x.total / activeMonths) * 0.2
      }));

    const cutTotal = cuts.reduce((s, c) => s + c.save, 0);

    cuts.forEach((c) => {
      ul.append(
        h(
          "li",
          "",
          `Trim ${c.cat} by 20% to free up about ${money(c.save)} a month.`
        )
      );
    });

    ul.append(
      h(
        "li",
        "",
        cutTotal >= gap
          ? "Together, these cuts cover your monthly gap."
          : `These cuts cover ${money(cutTotal)} of the ${money(gap)} gap. You may need a later date or more income.`
      )
    );

    if (saving > 0) {
      const wait = new Date();
      wait.setMonth(wait.getMonth() + Math.ceil(goal.cost / saving));

      ul.append(
        h(
          "li",
          "",
          `At your current savings pace, you could buy it around ${wait.toLocaleDateString("en-IN", {
            month: "long",
            year: "numeric"
          })}.`
        )
      );
    }

    verdict.append(ul);
  } else if (transactions.length) {
    verdict.append(
      h("p", "", "Set this amount aside each month and you'll reach your goal on time.")
    );
  } else {
    verdict.append(
      h("p", "", "Add income and expenses to receive useful suggestions.")
    );
  }

  box.append(verdict);
}

// ======================================================
// DEMO DATA
// ======================================================

on("demo", "click", () => {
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
    ["expense", "Miscellaneous", 3100, 24, "Misc purchases"]
  ];

  const now = new Date();

  for (let m = 0; m < 3; m++) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);

    rows.forEach(([type, category, amt, day, note]) => {
      const jitter = 1 + (((m * 7 + day) % 5 - 2) / 20);

      transactions.push({
        id: makeUUID(),
        type,
        category,
        note,
        amount: Math.round(amt * jitter) * 100,
        date:
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      });
    });
  }

  save();
  render();

  toast("Demo transactions added.");
});

// ======================================================
// SAVINGS JARS
// ======================================================

function renderJars() {
  const box = $("jars");
  if (!box) return;

  box.innerHTML = "";

  if (!jars.length) {
    box.append(
      h("p", "empty",
        "No jars yet. Create one for something you're saving towards.")
    );
    return;
  }

  jars.forEach((jar) => {
    const target = Number(jar.target) || 0;
    const saved = Number(jar.saved) || 0;

    const pct = target > 0
      ? Math.min(100, Math.round((saved / target) * 100))
      : 0;

    const fill = h("div", "fill");
    fill.style.height = pct + "%";

    const glass = h(
      "div",
      "glass",
      fill,
      h("span", "pct", pct + "%")
    );

    const amount = h("input");
    amount.type = "number";
    amount.min = "0.01";
    amount.step = "0.01";
    amount.placeholder = sym() + " add";
    amount.setAttribute("aria-label", "Amount to add to " + jar.name);

    const add = h("button", "", "Add");
    add.type = "button";

    add.addEventListener("click", () => {
      const value = Number(amount.value);
      const paise = Math.round(value * 100);

      if (!Number.isFinite(value) || paise <= 0) {
        toast("Enter a valid amount.");
        return;
      }

      jar.saved = (Number(jar.saved) || 0) + paise;

      saveJars();
      renderJars();
      renderWins();

      toast("Savings updated.");
    });

    const del = h("button", "delete", "✕");
    del.type = "button";
    del.setAttribute("aria-label", "Delete " + jar.name);

    del.addEventListener("click", async () => {
      if (!confirm(`Delete the "${jar.name}" jar?`)) return;

      const deletedId = jar.id;

      jars = jars.filter((x) => x.id !== deletedId);

      saveJars();
      render();

      if (currentUser && AUTH && isUUID(deletedId)) {
        const { error } = await AUTH
          .from("savings_jars")
          .delete()
          .eq("id", deletedId)
          .eq("user_id", currentUser.id);

        if (error) {
          console.error("Cloud jar deletion failed:", error);
          toast("Jar deleted locally. Cloud deletion needs attention.");
        }
      }
    });

    box.append(
      h(
        "div",
        "jar-card",
        glass,
        h(
          "div",
          "jar-info",
          h("strong", "", jar.name),
          h(
            "small",
            "",
            `${money(saved)} of ${money(target)}` +
            (pct >= 100 ? " · Full! 🎉" : "")
          ),
          h("div", "jar-add", amount, add)
        ),
        del
      )
    );
  });
}

on("jar-form", "submit", (event) => {
  event.preventDefault();

  const target = Number($("jar-target")?.value);
  const name = $("jar-name")?.value.trim();

  if (!Number.isFinite(target) || target <= 0 || !name) {
    toast("Please enter a valid jar name and target.");
    return;
  }

  jars.push({
    id: makeUUID(),
    name,
    target: Math.round(target * 100),
    saved: 0
  });

  saveJars();
  event.target.reset();
  render();

  toast("Savings jar created.");
});

// ======================================================
// LITTLE WINS
// ======================================================

function streaks() {
  const first = transactions
    .map((t) => t.date)
    .sort()[0];

  if (!first) return { current: 0, best: 0 };

  const spent = new Set(
    transactions
      .filter((t) => t.type === "expense")
      .map((t) => t.date)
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

function bestSaveRate() {
  const months = {};

  transactions.forEach((t) => {
    const key = t.date.slice(0, 7);

    months[key] = months[key] || { inc: 0, out: 0 };

    if (t.type === "income") {
      months[key].inc += Number(t.amount) || 0;
    } else {
      months[key].out += Number(t.amount) || 0;
    }
  });

  return Math.max(
    0,
    ...Object.values(months)
      .filter((x) => x.inc > 0)
      .map((x) => ((x.inc - x.out) / x.inc) * 100)
  );
}

function renderWins() {
  const { current, best } = streaks();

  if ($("streak-num")) $("streak-num").textContent = current;

  if ($("streak-msg")) {
    $("streak-msg").textContent =
      !transactions.length
        ? "Add your first entry to start your streak."
        : current === 0
          ? "Fresh start 🌱 Today is a new day."
          : `Nice! Your best so far is ${best} days.`;
  }

  const loggedDays = new Set(transactions.map((t) => t.date)).size;
  const rate = bestSaveRate();

  const BADGES = [
    {
      id: "first",
      icon: "🌱",
      name: "First entry",
      hint: "Log any transaction",
      done: transactions.length >= 1
    },
    {
      id: "log7",
      icon: "📅",
      name: "7 days logged",
      hint: "Track 7 different days",
      done: loggedDays >= 7
    },
    {
      id: "ns3",
      icon: "🧘",
      name: "Calm 3 days",
      hint: "3 no-spend days in a row",
      done: best >= 3
    },
    {
      id: "ns7",
      icon: "🔥",
      name: "One-week calm",
      hint: "7 no-spend days in a row",
      done: best >= 7
    },
    {
      id: "sv20",
      icon: "💰",
      name: "Saver",
      hint: "Save 20% in a month",
      done: rate >= 20
    },
    {
      id: "sv50",
      icon: "🏅",
      name: "Super saver",
      hint: "Save 50% in a month",
      done: rate >= 50
    },
    {
      id: "jar1",
      icon: "🫙",
      name: "Jar started",
      hint: "Create a goal jar",
      done: jars.length >= 1
    },
    {
      id: "jarf",
      icon: "🎉",
      name: "Jar filled",
      hint: "Fill a jar to its target",
      done: jars.some((j) => j.saved >= j.target)
    }
  ];

  const box = $("badges");
  if (!box) return;

  box.innerHTML = "";

  BADGES.forEach((badge) => {
    box.append(
      h(
        "div",
        "badge" + (badge.done ? " earned" : ""),
        h("b", "", badge.icon),
        h("span", "", badge.name),
        h("small", "", badge.hint)
      )
    );
  });

  if ($("s-wins") && !$("s-wins").hidden) {
    const seen = readJSON(WINS_KEY, []);

    const fresh = BADGES.filter(
      (b) => b.done && !seen.includes(b.id)
    );

    if (fresh.length) {
      toast("🎉 New win: " + fresh.map((b) => b.name).join(", "));

      localStorage.setItem(
        WINS_KEY,
        JSON.stringify([...seen, ...fresh.map((b) => b.id)])
      );
    }
  }
}

// ======================================================
// NAVIGATION AND RENDERING
// ======================================================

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

function go(name) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.hidden = screen.id !== "s-" + name;
  });

  document.querySelectorAll(".nav button").forEach((button) => {
    button.classList.toggle("on", button.dataset.go === name);
  });

  window.scrollTo(0, 0);
  render();
}

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => go(button.dataset.go));
});

on("filter-month", "change", render);

// Greeting and tip
const hour = new Date().getHours();

if ($("greet")) {
  $("greet").textContent =
    (hour < 12
      ? "Good morning"
      : hour < 17
        ? "Good afternoon"
        : "Good evening") + " 👋";
}

const TIPS = [
  "Small savings add up. A little every day becomes a lot over a year.",
  "Track it, don't judge it. Knowing where money goes is the first win.",
  "Pay yourself first: move your savings out the day your income arrives.",
  "Wait 24 hours before any unplanned big purchase."
];

if ($("tip")) {
  $("tip").textContent = TIPS[new Date().getDate() % TIPS.length];
}

fillCategories();

if ($("date")) $("date").value = today();

// ======================================================
// PATTERN LOCK
// ======================================================

const NODES = [
  [150, 305],
  [150, 235],
  [88, 175],
  [212, 175],
  [150, 120],
  [48, 108],
  [252, 108],
  [100, 48],
  [200, 48]
];

const BRANCHES = [
  [0, 1], [1, 2], [1, 3], [1, 4],
  [2, 5], [3, 6], [2, 7], [3, 8]
];

const lockEl = $("lock");
const tree = $("tree");
const NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs) {
  const element = document.createElementNS(NS, tag);

  Object.entries(attrs).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });

  return element;
}

let trace = null;
let dots = [];

if (tree) {
  BRANCHES.forEach(([a, b]) => {
    tree.append(
      svgEl("line", {
        class: "branch",
        x1: NODES[a][0],
        y1: NODES[a][1],
        x2: NODES[b][0],
        y2: NODES[b][1]
      })
    );
  });

  trace = svgEl("polyline", {
    id: "trace",
    points: ""
  });

  tree.append(trace);

  dots = NODES.map(([x, y]) => {
    const group = svgEl("g", { class: "node" });

    group.append(
      svgEl("circle", {
        class: "ring",
        cx: x,
        cy: y,
        r: 17
      }),
      svgEl("circle", {
        class: "dot",
        cx: x,
        cy: y,
        r: 6
      })
    );

    tree.append(group);
    return group;
  });
}

let drawing = false;
let seq = [];
let pending = null;
let mode = "unlock";
let busy = false;

async function hashSeq(sequence) {
  try {
    if (!crypto.subtle) throw new Error("Secure hashing unavailable");

    const buffer = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("valorly:" + sequence)
    );

    return [...new Uint8Array(buffer)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return "v" + btoa("valorly:" + sequence);
  }
}

function point(event) {
  if (!tree) return [0, 0];

  const rect = tree.getBoundingClientRect();

  return [
    ((event.clientX - rect.left) * 300) / rect.width,
    ((event.clientY - rect.top) * 340) / rect.height
  ];
}

function clearTree() {
  seq = [];

  if (trace) trace.setAttribute("points", "");

  dots.forEach((dot) => dot.classList.remove("on", "ok"));
}

function say(message) {
  if ($("lock-msg")) $("lock-msg").textContent = message;
}

function fail(message) {
  busy = true;
  say(message);

  if (tree) tree.classList.add("shake");

  setTimeout(() => {
    if (tree) tree.classList.remove("shake");
    clearTree();
    busy = false;
  }, 700);
}

function unlockApp() {
  dots.forEach((dot) => dot.classList.add("ok"));

  setTimeout(() => {
    if (!lockEl || !$("main-app")) return;

    lockEl.classList.add("open");

    setTimeout(() => {
      lockEl.hidden = true;
      $("main-app").hidden = false;
      go("home");
    }, 500);
  }, 450);
}

function openLock() {
  if (!lockEl || !$("main-app")) {
    showAuthScreen();
    return;
  }

  const saved = localStorage.getItem(LOCK_KEY);

  mode = saved ? "unlock" : "set";
  pending = null;

  clearTree();

  if ($("lock-title")) {
    $("lock-title").textContent =
      saved ? "Welcome back" : "Plant your secret";
  }

  say(
    saved
      ? "Grow your branch to unlock Valorly."
      : "Connect at least 4 points to grow your branch path."
  );

  if ($("skip")) $("skip").hidden = !!saved;
  if ($("reset-lock")) $("reset-lock").hidden = !saved;

  $("main-app").hidden = true;
  lockEl.hidden = false;

  requestAnimationFrame(() => {
    lockEl.classList.remove("open");
  });
}

function move(event) {
  if (!drawing || !tree || !trace) return;

  const [x, y] = point(event);

  NODES.forEach(([nx, ny], index) => {
    if (!seq.includes(index) && Math.hypot(nx - x, ny - y) < 26) {
      seq.push(index);
      dots[index]?.classList.add("on");
    }
  });

  trace.setAttribute(
    "points",
    [
      ...seq.map((index) => NODES[index].join(",")),
      x + "," + y
    ].join(" ")
  );
}

async function endDraw() {
  if (!drawing) return;

  drawing = false;

  if (trace) {
    trace.setAttribute(
      "points",
      seq.map((index) => NODES[index].join(",")).join(" ")
    );
  }

  if (seq.length < 4) {
    fail("Connect at least 4 points.");
    return;
  }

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

if (tree) {
  tree.addEventListener("pointerdown", (event) => {
    if (busy) return;

    drawing = true;
    clearTree();

    tree.setPointerCapture(event.pointerId);
    move(event);
  });

  tree.addEventListener("pointermove", move);
  tree.addEventListener("pointerup", endDraw);
  tree.addEventListener("pointercancel", endDraw);
}

on("skip", "click", unlockApp);
on("relock", "click", openLock);

on("reset-lock", "click", () => {
  if (
    confirm(
      "This resets your pattern lock. Your financial data and account will remain safe. Continue?"
    )
  ) {
    localStorage.removeItem(LOCK_KEY);
    location.reload();
  }
});

// ======================================================
// AUTHENTICATION UI
// ======================================================

function setAuthMessage(message, isError = false) {
  const element = $("auth-message");
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#ffb4a9" : "#C0D5D6";
}

function setAuthMode(modeName) {
  authMode = modeName;

  if ($("auth-toggle")) {
    $("auth-toggle").textContent =
      authMode === "login"
        ? "Create an account"
        : "Already have an account? Log in";
  }

  if ($("auth-submit")) {
    $("auth-submit").textContent =
      authMode === "login" ? "Log in" : "Create account";
  }

  if ($("auth-password")) {
    $("auth-password").autocomplete =
      authMode === "login" ? "current-password" : "new-password";
  }

  setAuthMessage("");
}

function showAuthScreen() {
  if ($("auth-screen")) $("auth-screen").hidden = false;
  if ($("main-app")) $("main-app").hidden = true;
  if ($("lock")) $("lock").hidden = true;
}

function showGuestApp() {
  currentUser = null;
  localStorage.removeItem(ACTIVE_USER_KEY);

  if ($("auth-screen")) $("auth-screen").hidden = true;
  if ($("account-status")) $("account-status").textContent = "Guest mode";

  openLock();
}

// ======================================================
// GUEST BACKUP
// ======================================================

function saveGuestBackup() {
  const backup = {
    transactions: readJSON("transactions", []),
    goal: readJSON("goal", null),
    jars: readJSON(JARS_KEY, []),
    winsEarned: readJSON(WINS_KEY, [])
  };

  localStorage.setItem(GUEST_BACKUP_KEY, JSON.stringify(backup));
}

function restoreGuestBackup() {
  const backup = readJSON(GUEST_BACKUP_KEY, null);

  if (backup) {
    transactions = Array.isArray(backup.transactions)
      ? backup.transactions
      : [];

    jars = Array.isArray(backup.jars) ? backup.jars : [];
    goal = backup.goal || null;

    localStorage.setItem("transactions", JSON.stringify(transactions));
    localStorage.setItem(JARS_KEY, JSON.stringify(jars));
    localStorage.setItem("goal", JSON.stringify(goal));
    localStorage.setItem(
      WINS_KEY,
      JSON.stringify(backup.winsEarned || [])
    );
  } else {
    transactions = [];
    jars = [];
    goal = null;

    localStorage.setItem("transactions", "[]");
    localStorage.setItem(JARS_KEY, "[]");
    localStorage.setItem("goal", "null");
    localStorage.setItem(WINS_KEY, "[]");
  }

  localStorage.removeItem(ACTIVE_USER_KEY);
  normalizeIds();
  render();
}

// ======================================================
// CLOUD SYNCHRONIZATION
// ======================================================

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
  if (!currentUser || !AUTH) return;

  if (syncing) {
    syncAgain = true;
    return;
  }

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

    if (goal) {
      const { error } = await AUTH
        .from("purchase_plans")
        .upsert(
          {
            user_id: uid,
            name: goal.name,
            cost_paise: Math.round(Number(goal.cost)),
            target_date: goal.date
          },
          { onConflict: "user_id" }
        );

      if (error) throw error;
    } else {
      const { error } = await AUTH
        .from("purchase_plans")
        .delete()
        .eq("user_id", uid);

      if (error) throw error;
    }

    console.log("Valorly: Cloud sync successful.");
  } finally {
    syncing = false;

    if (syncAgain) {
      syncAgain = false;
      scheduleCloudSync();
    }
  }
}

// ======================================================
// LOAD CLOUD DATA
// ======================================================

async function loadCloudData(user) {
  const uid = user.id;

  const [txResult, jarResult, goalResult] = await Promise.all([
    AUTH
      .from("transactions")
      .select("*")
      .eq("user_id", uid)
      .order("transaction_date", { ascending: false }),

    AUTH
      .from("savings_jars")
      .select("*")
      .eq("user_id", uid),

    AUTH
      .from("purchase_plans")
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

  const guest = readJSON(GUEST_BACKUP_KEY, null);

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

    goal = cloudGoal
      ? {
          name: cloudGoal.name,
          cost: Number(cloudGoal.cost_paise),
          date: cloudGoal.target_date
        }
      : null;

    if (
      guestHasData &&
      confirm(
        "You have data saved in Guest Mode. Would you like to merge your guest transactions and savings jars into this account? Your existing account records will be kept."
      )
    ) {
      const existingTxIds = new Set(transactions.map((t) => t.id));
      const existingJarIds = new Set(jars.map((j) => j.id));

      (guest.transactions || []).forEach((t) => {
        if (!isUUID(t.id)) t.id = makeUUID();

        if (!existingTxIds.has(t.id)) {
          transactions.push(t);
          existingTxIds.add(t.id);
        }
      });

      (guest.jars || []).forEach((j) => {
        if (!isUUID(j.id)) j.id = makeUUID();

        if (!existingJarIds.has(j.id)) {
          jars.push(j);
          existingJarIds.add(j.id);
        }
      });

      if (!goal && guest.goal) goal = guest.goal;

      await syncCloudData();
    }
  } else if (guestHasData) {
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

// ======================================================
// ACTIVATE ACCOUNT
// ======================================================

async function activateAccount(user, fromLogin = false) {
  if (!AUTH || !user) return;

  // Save current guest data before switching to an account.
  if (fromLogin && !currentUser) {
    saveGuestBackup();
  }

  currentUser = user;

  try {
    await loadCloudData(user);

    if ($("auth-screen")) $("auth-screen").hidden = true;

    if ($("account-status")) {
      $("account-status").textContent = user.email || "Signed in";
    }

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

// ======================================================
// LOGIN / SIGNUP
// ======================================================

setAuthMode("login");

on("auth-toggle", "click", () => {
  setAuthMode(authMode === "login" ? "signup" : "login");
});

on("auth-form", "submit", async (event) => {
  event.preventDefault();

  if (!AUTH) {
    setAuthMessage(
      "Supabase is not configured. You can still continue as a guest.",
      true
    );
    return;
  }

  const email = $("auth-email")?.value.trim();
  const password = $("auth-password")?.value;

  if (!email || !password) {
    setAuthMessage("Please enter your email and password.", true);
    return;
  }

  if ($("auth-submit")) $("auth-submit").disabled = true;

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
        await activateAccount(data.user, true);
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

      await activateAccount(data.user, true);
    }
  } catch (error) {
    console.error("Valorly authentication error:", error);

    setAuthMessage(
      error.message || "Something went wrong. Please try again.",
      true
    );
  } finally {
    if ($("auth-submit")) $("auth-submit").disabled = false;
  }
});

// ======================================================
// GUEST MODE
// ======================================================

on("guest-mode", "click", () => {
  if (currentUser) return;
  showGuestApp();
});

// ======================================================
// SIGN OUT
// ======================================================

on("auth-signout", "click", async () => {
  if (!AUTH || !currentUser) return;

  if (!confirm("Log out of your Valorly account?")) return;

  try {
    clearTimeout(syncTimer);

    await syncCloudData();

    const { error } = await AUTH.auth.signOut();
    if (error) throw error;

    currentUser = null;

    restoreGuestBackup();
    showAuthScreen();

    setAuthMessage("You have logged out successfully.");
  } catch (error) {
    console.error("Valorly logout error:", error);
    toast("Could not log out. Please try again.");
  }
});

// ======================================================
// AUTH INITIALIZATION
// ======================================================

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
      await activateAccount(data.session.user, false);
    } else {
      showAuthScreen();
    }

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

// ======================================================
// START VALORLY
// ======================================================

if ($("main-app")) $("main-app").hidden = true;
if ($("lock")) $("lock").hidden = true;
if ($("auth-screen")) $("auth-screen").hidden = false;
// ---------- CURRENCY INIT ----------
if ($("currency")) {
  $("currency").value = cur;

  $("currency").addEventListener("change", (event) => {
    cur = event.target.value;
    localStorage.setItem("currency", cur);
    applyCurrency();
    render();
    toast("Currency symbol changed. Amounts are not converted.");
  });
}

applyCurrency();
initializeValorlyAuth();
