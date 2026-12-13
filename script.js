const filterGroup = document.querySelector(".project-filters");
const filterStatus = document.querySelector(".project-filter-status");
const filterButtons = document.querySelectorAll(".project-filter");
const projectCards = document.querySelectorAll(".project-card[data-category]");
const projectGrid = document.querySelector("#project-grid");

function showProjects(category) {
  let visibleCount = 0;

  projectCards.forEach((card) => {
    const isVisible = category === "all" || card.dataset.category === category;
    card.hidden = !isVisible;
    if (isVisible) visibleCount += 1;
  });

  projectGrid.classList.toggle("is-filtered", category !== "all");
  projectGrid.classList.toggle("is-single-filter", visibleCount === 1);
  filterStatus.textContent = `Showing ${visibleCount} ${visibleCount === 1 ? "project" : "projects"}`;
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const category = button.dataset.filter;

    filterButtons.forEach((filterButton) => {
      const isActive = filterButton === button;
      filterButton.classList.toggle("is-active", isActive);
      filterButton.setAttribute("aria-pressed", String(isActive));
    });

    showProjects(category);
  });
});

showProjects("all");
filterGroup.hidden = false;
filterStatus.hidden = false;

const fxRateList = document.querySelector("#fx-rates");
const fxUpdated = document.querySelector("#fx-updated");
const fxCountdown = document.querySelector("#fx-countdown");
const fxCurrencies = [
  { code: "USD", name: "US dollar" },
  { code: "GBP", name: "British pound" },
  { code: "EUR", name: "Euro" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "JPY", name: "Japanese yen" }
];
const nairaRate = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const fxUpdatedFormat = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Lagos"
});
let nextFxUpdate = 0;
let loadingFxRates = false;

function displayFxRates(data) {
  if (
    data.result !== "success" ||
    data.base_code !== "NGN" ||
    !data.rates ||
    !Number.isFinite(Number(data.time_last_update_unix)) ||
    !Number.isFinite(Number(data.time_next_update_unix))
  ) {
    throw new Error("The exchange-rate response was incomplete.");
  }

  const cards = fxCurrencies.map(({ code, name }) => {
    const nairaPerUnit = Number(data.rates[code]);
    const card = document.createElement("li");
    card.className = "fx-card";

    const currency = document.createElement("div");
    currency.className = "fx-currency";
    const symbol = document.createElement("span");
    symbol.className = "fx-flag";
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = code.slice(0, 1);
    const label = document.createElement("span");
    label.className = "fx-name";
    const codeLabel = document.createElement("strong");
    codeLabel.textContent = code;
    const nameLabel = document.createElement("small");
    nameLabel.textContent = name;
    label.append(codeLabel, nameLabel);
    currency.append(symbol, label);

    if (!Number.isFinite(nairaPerUnit) || nairaPerUnit <= 0) {
      card.classList.add("fx-unavailable");
      const unavailable = document.createElement("span");
      unavailable.className = "fx-value";
      unavailable.textContent = "Unavailable";
      card.append(currency, unavailable);
      const projectRate = document.querySelector(`#project-rate-${code}`);
      if (projectRate) projectRate.textContent = "Unavailable";
      return card;
    }

    const formattedRate = nairaRate.format(1 / nairaPerUnit);
    const projectRate = document.querySelector(`#project-rate-${code}`);
    if (projectRate) projectRate.textContent = formattedRate;

    const rate = document.createElement("strong");
    rate.className = "fx-value";
    rate.textContent = formattedRate;
    const unit = document.createElement("span");
    unit.className = "fx-unit";
    unit.textContent = `for 1 ${code}`;
    card.append(currency, rate, unit);
    return card;
  });

  fxRateList.replaceChildren(...cards);
  const lastUpdated = new Date(Number(data.time_last_update_unix) * 1000);
  fxUpdated.textContent = `Provider rates last updated ${fxUpdatedFormat.format(lastUpdated)} (Lagos time).`;
  nextFxUpdate = Number(data.time_next_update_unix) * 1000;
  updateFxCountdown();
}

function updateFxCountdown() {
  if (!nextFxUpdate) return;
  const remaining = Math.max(0, nextFxUpdate - Date.now());
  if (remaining === 0) {
    fxCountdown.textContent = "New rates expected soon";
    return;
  }
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  fxCountdown.textContent = hours > 0
    ? `${hours}h ${String(minutes).padStart(2, "0")}m`
    : `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function showFxError() {
  const message = document.createElement("li");
  message.className = "fx-error";
  message.textContent = "Live currency rates are temporarily unavailable. Please check back shortly.";
  fxRateList.replaceChildren(message);
  ["USD", "GBP", "EUR"].forEach((code) => {
    const projectRate = document.querySelector(`#project-rate-${code}`);
    if (projectRate) projectRate.textContent = "Unavailable";
  });
  fxUpdated.textContent = "Could not retrieve the latest provider rate time.";
  fxCountdown.textContent = "Rates unavailable";
  nextFxUpdate = 0;
}

async function loadFxRates() {
  if (loadingFxRates) return;
  loadingFxRates = true;
  try {
    const response = await fetch("https://open.er-api.com/v6/latest/NGN", {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`Exchange-rate service returned ${response.status}.`);
    displayFxRates(await response.json());
  } catch {
    showFxError();
  } finally {
    loadingFxRates = false;
  }
}

void loadFxRates();
window.setInterval(updateFxCountdown, 1000);
window.setInterval(loadFxRates, 60 * 60 * 1000);
