
document.addEventListener("DOMContentLoaded", () => {
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const listings = Array.from(document.querySelectorAll(".listing"));
  const categoryButtons = document.querySelectorAll(".category");
  const noResults = document.getElementById("noResults");
  const menuBtn = document.getElementById("menuBtn");
  const nav = document.querySelector(".header nav");
  const year = document.getElementById("year");

  let selectedCategory = "all";

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  function filterListings() {
    const searchTerm = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    let visibleCount = 0;

    listings.forEach((listing) => {
      const category = (
        listing.dataset.category || ""
      ).toLowerCase();

      const content = listing.textContent.toLowerCase();

      const matchesCategory =
        selectedCategory === "all" ||
        category === selectedCategory.toLowerCase();

      const matchesSearch =
        !searchTerm || content.includes(searchTerm);

      const show = matchesCategory && matchesSearch;

      listing.hidden = !show;

      if (show) visibleCount++;
    });

    if (noResults) {
      noResults.hidden = visibleCount !== 0;
    }
  }

  categoryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category || "all";

      categoryButtons.forEach((item) => {
        item.classList.remove("active");
      });

      button.classList.add("active");

      filterListings();

      document.getElementById("listingGrid")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  });

  if (searchForm) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      filterListings();

      document.getElementById("listingGrid")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", filterListings);
  }

  if (menuBtn && nav) {
    menuBtn.addEventListener("click", () => {
      nav.classList.toggle("open");

      menuBtn.setAttribute(
        "aria-expanded",
        nav.classList.contains("open") ? "true" : "false"
      );
    });

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  filterListings();
});
