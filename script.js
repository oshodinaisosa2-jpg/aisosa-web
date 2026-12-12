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
