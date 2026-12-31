
document.addEventListener("DOMContentLoaded", () => {
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const listingGrid = document.getElementById("listingGrid");
  const listings = Array.from(
    document.querySelectorAll(".listing-card")
  );

  const categoryButtons = document.querySelectorAll(".category-card");
  const noResults = document.getElementById("noResults");
  const menuBtn = document.getElementById("menuBtn");
  const nav = document.getElementById("mainNav");
  const year = document.getElementById("year");

  let selectedCategory = "all";

  // Automatically update copyright year.
  if (year) {
    year.textContent = new Date().getFullYear();
  }

  // Filter marketplace listings.
  function filterListings() {
    const searchTerm = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    let visibleCount = 0;

    listings.forEach((listing) => {
      const category = (
        listing.dataset.category || ""
      ).toLowerCase();

      const listingText = listing.textContent.toLowerCase();

      const matchesCategory =
        selectedCategory === "all" ||
        category === selectedCategory.toLowerCase();

      const matchesSearch =
        searchTerm === "" ||
        listingText.includes(searchTerm);

      const shouldShow = matchesCategory && matchesSearch;

      listing.hidden = !shouldShow;

      if (shouldShow) {
        visibleCount++;
      }
    });

    if (noResults) {
      noResults.hidden = visibleCount > 0;
    }

    if (listingGrid) {
      listingGrid.setAttribute(
        "aria-live",
        "polite"
      );
    }
  }

  // Category selection.
  categoryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category || "all";

      categoryButtons.forEach((categoryButton) => {
        categoryButton.classList.remove("active");
        categoryButton.setAttribute("aria-pressed", "false");
      });

      button.classList.add("active");
      button.setAttribute("aria-pressed", "true");

      filterListings();

      document.getElementById("featured")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  });

  // Search form.
  if (searchForm) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();

      filterListings();

      document.getElementById("featured")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }

  // Live search.
  if (searchInput) {
    searchInput.addEventListener("input", filterListings);
  }

  // Popular search shortcuts.
  document.querySelectorAll("[data-search]").forEach((link) => {
    link.addEventListener("click", () => {
      if (searchInput) {
        searchInput.value = link.dataset.search || "";
        selectedCategory = "all";

        categoryButtons.forEach((button) => {
          const active = button.dataset.category === "all";
          button.classList.toggle("active", active);
          button.setAttribute("aria-pressed", String(active));
        });

        filterListings();
      }
    });
  });

  // Mobile navigation.
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("open");

      menuBtn.setAttribute(
        "aria-expanded",
        String(isOpen)
      );

      menuBtn.setAttribute(
        "aria-label",
        isOpen ? "Close navigation" : "Open navigation"
      );

      menuBtn.textContent = isOpen ? "✕" : "☰";
    });

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.setAttribute("aria-label", "Open navigation");
        menuBtn.textContent = "☰";
      });
    });
  }

  // Initial page setup.
  categoryButtons.forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      button.dataset.category === "all" ? "true" : "false"
    );
  });

  filterListings();
});
