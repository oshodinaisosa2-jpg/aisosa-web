const form = document.querySelector("#budget-form");
const descriptionInput = document.querySelector("#description");
const amountInput = document.querySelector("#amount");
const typeInput = document.querySelector("#type");
const categoryInput = document.querySelector("#category");
const entryList = document.querySelector("#entry-list");
const incomeTotal = document.querySelector("#income-total");
const expenseTotal = document.querySelector("#expense-total");
const balanceTotal = document.querySelector("#balance-total");
const savingsTotal = document.querySelector("#savings-total");
const monthLabel = document.querySelector("#month-label");
const storageNote = document.querySelector(".storage-note");
const searchInput = document.querySelector("#entry-search");
const typeFilter = document.querySelector("#type-filter");
const categoryFilter = document.querySelector("#category-filter");
const filterStatus = document.querySelector("#filter-status");
const budgetGoalForm = document.querySelector("#budget-goal-form");
const budgetGoalInput = document.querySelector("#budget-goal");
const budgetStatus = document.querySelector("#budget-status");
const budgetMeter = document.querySelector("#budget-meter");
const budgetMeterFill = document.querySelector("#budget-meter-fill");
const exportButton = document.querySelector("#export-entries");
const storageKey = "aisosa-budget-tracker-v1";
const budgetStorageKey = "aisosa-budget-limits-v1";
const categories = {
  income: ["Salary", "Freelance", "Business", "Benefits", "Other"],
  expense: ["Housing", "Food", "Transport", "Utilities", "Health", "Personal", "Entertainment", "Other"]
};
const naira = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0
});
const monthFormatter = new Intl.DateTimeFormat("en-NG", {
  month: "long",
  year: "numeric"
});

function localMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function loadSavedEntries() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).map(([month, items]) => [
      month,
      Array.isArray(items) ? items.filter((item) =>
        item && typeof item.id === "string" &&
        typeof item.description === "string" &&
        Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 &&
        (item.type === "income" || item.type === "expense")
      ).map((item) => ({
        id: item.id,
        description: item.description,
        amount: Number(item.amount),
        type: item.type,
        category: categories[item.type].includes(item.category) ? item.category : "Other"
      })) : []
    ]));
  } catch {
    return {};
  }
}

function loadSavedBudgets() {
  try {
    const stored = JSON.parse(localStorage.getItem(budgetStorageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([month, amount]) =>
      /^\d{4}-\d{2}$/.test(month) && Number.isFinite(Number(amount)) && Number(amount) > 0
    ).map(([month, amount]) => [month, Number(amount)]));
  } catch {
    return {};
  }
}

const savedEntries = loadSavedEntries();
const savedBudgets = loadSavedBudgets();
let selectedMonth = localMonthKey();

function entriesForMonth() {
  return savedEntries[selectedMonth] || [];
}

function saveEntries() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(savedEntries));
    storageNote.innerHTML = '<span aria-hidden="true">✓</span> Saved on this device';
    return true;
  } catch {
    storageNote.textContent = "Could not save in this browser. Check your browser storage settings.";
    return false;
  }
}

function updateTotals() {
  const entries = entriesForMonth();
  const income = entries
    .filter((entry) => entry.type === "income")
    .reduce((total, entry) => total + Number(entry.amount), 0);
  const expenses = entries
    .filter((entry) => entry.type === "expense")
    .reduce((total, entry) => total + Number(entry.amount), 0);

  incomeTotal.textContent = naira.format(income);
  expenseTotal.textContent = naira.format(expenses);
  balanceTotal.textContent = naira.format(income - expenses);
  savingsTotal.textContent = naira.format(Math.max(0, income - expenses));
  updateBudgetPlan(expenses);
}

function updateBudgetPlan(expenses) {
  const limit = savedBudgets[selectedMonth] || 0;
  budgetGoalInput.value = limit ? String(limit) : "";

  if (!limit) {
    budgetMeter.hidden = true;
    budgetStatus.classList.remove("over-budget");
    budgetStatus.textContent = "Set a limit to track your spending this month.";
    return;
  }

  const usedPercent = expenses / limit * 100;
  const remaining = limit - expenses;
  const overBudget = remaining < 0;
  budgetMeter.hidden = false;
  budgetMeter.setAttribute("aria-valuenow", String(Math.min(100, Math.round(usedPercent))));
  budgetMeter.setAttribute("aria-valuetext", `${naira.format(expenses)} spent of ${naira.format(limit)}`);
  budgetMeter.classList.toggle("over-budget", overBudget);
  budgetMeterFill.style.width = `${Math.min(100, Math.max(0, usedPercent))}%`;
  budgetStatus.classList.toggle("over-budget", overBudget);
  budgetStatus.textContent = overBudget
    ? `You’re ${naira.format(Math.abs(remaining))} over your ${naira.format(limit)} limit.`
    : `${naira.format(remaining)} left from your ${naira.format(limit)} limit.`;
}

function updateCategoryFilter(entries) {
  const selectedCategory = categoryFilter.value;
  const usedCategories = [...new Set(entries.map((entry) => entry.category))].sort();
  categoryFilter.replaceChildren(new Option("All categories", "all"));
  usedCategories.forEach((category) => categoryFilter.add(new Option(category, category)));
  categoryFilter.value = usedCategories.includes(selectedCategory) ? selectedCategory : "all";
}

function showEntries() {
  const entries = entriesForMonth();
  updateCategoryFilter(entries);
  const query = searchInput.value.trim().toLocaleLowerCase();
  const visibleEntries = entries.filter((entry) => {
    const matchesText = !query || `${entry.description} ${entry.category}`.toLocaleLowerCase().includes(query);
    const matchesType = typeFilter.value === "all" || entry.type === typeFilter.value;
    const matchesCategory = categoryFilter.value === "all" || entry.category === categoryFilter.value;
    return matchesText && matchesType && matchesCategory;
  });
  entryList.replaceChildren();

  if (entries.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "empty-message";
    emptyMessage.textContent = "Your income and expenses will appear here.";
    entryList.append(emptyMessage);
    filterStatus.textContent = "";
    return;
  }

  filterStatus.textContent = `Showing ${visibleEntries.length} of ${entries.length} items`;
  if (visibleEntries.length === 0) {
    const emptyMessage = document.createElement("li");
    emptyMessage.className = "empty-message";
    emptyMessage.textContent = "No items match your search or filters.";
    entryList.append(emptyMessage);
    return;
  }

  [...visibleEntries].reverse().forEach((entry) => {
    const item = document.createElement("li");
    const description = document.createElement("span");
    const meta = document.createElement("span");
    const actions = document.createElement("span");
    const amount = document.createElement("strong");
    const deleteButton = document.createElement("button");

    description.className = "entry-description";
    description.textContent = entry.description;
    meta.className = "entry-meta";
    meta.textContent = `${entry.type} · ${entry.category}`;
    description.append(meta);

    actions.className = "entry-actions";
    amount.textContent = `${entry.type === "income" ? "+" : "−"}${naira.format(Number(entry.amount))}`;
    amount.className = entry.type === "income" ? "income-amount" : "expense-amount";
    deleteButton.className = "delete-button";
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.setAttribute("aria-label", `Delete ${entry.description}`);
    deleteButton.addEventListener("click", () => {
      savedEntries[selectedMonth] = entriesForMonth().filter((saved) => saved.id !== entry.id);
      saveEntries();
      renderMonth();
    });

    actions.append(amount, deleteButton);
    item.append(description, actions);
    entryList.append(item);
  });
}

function renderMonth() {
  const [year, month] = selectedMonth.split("-").map(Number);
  monthLabel.textContent = monthFormatter.format(new Date(year, month - 1, 1));
  showEntries();
  updateTotals();
}

function moveMonth(offset) {
  const [year, month] = selectedMonth.split("-").map(Number);
  const nextDate = new Date(year, month - 1 + offset, 1);
  selectedMonth = localMonthKey(nextDate);
  renderMonth();
}

function updateTransactionCategories() {
  categoryInput.replaceChildren(...categories[typeInput.value].map((category) => new Option(category, category)));
}

function saveBudgetLimit(event) {
  event.preventDefault();
  const rawLimit = budgetGoalInput.value.trim();
  const limit = rawLimit ? Number(rawLimit) : 0;
  if (!Number.isSafeInteger(limit) || limit < 0) {
    budgetStatus.classList.add("over-budget");
    budgetStatus.textContent = "Enter a whole number of naira for your monthly limit.";
    return;
  }

  const previousLimit = savedBudgets[selectedMonth];
  if (limit === 0) delete savedBudgets[selectedMonth];
  else savedBudgets[selectedMonth] = limit;

  try {
    localStorage.setItem(budgetStorageKey, JSON.stringify(savedBudgets));
  } catch {
    if (previousLimit === undefined) delete savedBudgets[selectedMonth];
    else savedBudgets[selectedMonth] = previousLimit;
    budgetStatus.classList.add("over-budget");
    budgetStatus.textContent = "Could not save this limit. Check your browser storage settings.";
    return;
  }

  budgetStatus.classList.remove("over-budget");
  renderMonth();
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportMonth() {
  const entries = entriesForMonth();
  if (entries.length === 0) {
    filterStatus.textContent = "There are no items to export for this month.";
    return;
  }

  const rows = [["Month", "Description", "Type", "Category", "Amount in NGN"]];
  entries.forEach((entry) => rows.push([
    selectedMonth,
    entry.description,
    entry.type,
    entry.category,
    entry.amount
  ]));
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `budget-${selectedMonth}.csv`;
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelector("#previous-month").addEventListener("click", () => moveMonth(-1));
document.querySelector("#next-month").addEventListener("click", () => moveMonth(1));
typeInput.addEventListener("change", updateTransactionCategories);
searchInput.addEventListener("input", showEntries);
typeFilter.addEventListener("change", showEntries);
categoryFilter.addEventListener("change", showEntries);
budgetGoalForm.addEventListener("submit", saveBudgetLimit);
exportButton.addEventListener("click", exportMonth);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const description = descriptionInput.value.trim();
  const amount = Number(amountInput.value);
  const type = typeInput.value;
  const category = categoryInput.value;

  if (!description || !Number.isSafeInteger(amount) || amount <= 0 || !categories[type]?.includes(category)) return;

  if (!savedEntries[selectedMonth]) savedEntries[selectedMonth] = [];
  savedEntries[selectedMonth].push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    description,
    amount,
    type,
    category
  });

  saveEntries();
  form.reset();
  updateTransactionCategories();
  renderMonth();
  descriptionInput.focus();
});

updateTransactionCategories();
renderMonth();
