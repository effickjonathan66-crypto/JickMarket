
"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const SUPABASE_URL = "https://svxghfkgmeynlhdltaxo.supabase.co";
  const SUPABASE_KEY = "sb_publishable_J6KKenxJ5ixY753K1uwthg_yEF53sbV";

  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const listingGrid = document.getElementById("listingGrid");
  const categoryButtons = document.querySelectorAll(".category-card");
  const noResults = document.getElementById("noResults");
  const menuBtn = document.getElementById("menuBtn");
  const nav = document.getElementById("mainNav");
  const year = document.getElementById("year");

  let allListings = [];
  let sellerRatings = {};
  let verifiedSellers = new Set();
  let selectedCategory = "all";

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function formatPrice(price, priceType) {
    if (price === null || price === undefined || price === "") {
      return "Contact seller for price";
    }

    const amount = Number(price);

    if (!Number.isFinite(amount)) {
      return "Contact seller for price";
    }

    const formatted = "GH₵ " + amount.toLocaleString("en-GH");

    return priceType === "negotiable"
      ? formatted + " · Negotiable"
      : formatted;
  }

  function categoryClass(category) {
    const value = String(category || "").toLowerCase();

    if (value.includes("gold")) return "gold-visual";
    if (value.includes("estate")) return "property-visual";
    if (value.includes("vehicle")) return "vehicle-visual";
    if (value.includes("professional")) return "service-visual";

    return "property-visual";
  }

  function getVerifiedBadge(sellerId) {
    if (!sellerId || !verifiedSellers.has(sellerId)) {
      return "";
    }

    return `
      <span style="
        display:inline-flex;
        align-items:center;
        gap:5px;
        margin:5px 0 10px;
        padding:5px 10px;
        border-radius:20px;
        background:#e8f2ff;
        color:#0866d6;
        border:1px solid #b7d5ff;
        font-size:12px;
        font-weight:700;
      ">
        <span style="
          display:inline-grid;
          place-items:center;
          width:16px;
          height:16px;
          border-radius:50%;
          background:#0866d6;
          color:white;
          font-size:11px;
        ">✓</span>
        Verified Seller
      </span>
    `;
  }

  function getSellerRating(sellerId) {
    const rating = sellerRatings[sellerId];

    if (!rating || rating.count === 0) {
      return `
        <p class="seller-card-rating">
          ⭐ No reviews yet
        </p>
      `;
    }

    const average = rating.total / rating.count;
    const rounded = Math.round(average);
    const stars = "★".repeat(rounded) + "☆".repeat(5 - rounded);

    return `
      <p class="seller-card-rating"
         style="margin:10px 0;color:#b8860b;font-weight:bold;">
        ${stars}
        ${average.toFixed(1)} / 5
        <span style="color:#666;font-weight:normal;">
          (${rating.count} ${rating.count === 1 ? "review" : "reviews"})
        </span>
      </p>
    `;
  }

  function renderListings() {
    if (!listingGrid) return;

    const searchTerm = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    const filtered = allListings.filter(listing => {
      const category = String(listing.category || "").toLowerCase();

      const searchableText = [
        listing.title,
        listing.category,
        listing.description,
        listing.location
      ].join(" ").toLowerCase();

      const matchesCategory =
        selectedCategory === "all" ||
        category === selectedCategory.toLowerCase();

      const matchesSearch =
        !searchTerm || searchableText.includes(searchTerm);

      return matchesCategory && matchesSearch;
    });

    listingGrid.innerHTML = filtered.map(listing => {
      const title = escapeHTML(listing.title);
      const category = escapeHTML(listing.category);
      const description = escapeHTML(listing.description);
      const location = escapeHTML(listing.location);
      const price = escapeHTML(
        formatPrice(listing.price, listing.price_type)
      );

      const detailsURL =
        "listing-details.html?id=" +
        encodeURIComponent(listing.id);

      const images = Array.isArray(listing.image_urls)
        ? listing.image_urls
        : [];

      const image = images.find(url =>
        typeof url === "string" &&
        /^https:\/\//i.test(url)
      );

      const visual = image
        ? `<img src="${escapeHTML(image)}"
             alt="${title}"
             loading="lazy"
             style="width:100%;height:100%;min-height:175px;object-fit:cover;">`
        : `<span class="visual-symbol">✦</span>`;

      const sellerRating = getSellerRating(listing.seller_id);
      const verifiedBadge = getVerifiedBadge(listing.seller_id);

      return `
        <article class="listing-card"
                 data-category="${category}">

          <div class="listing-visual ${categoryClass(listing.category)}">
            <span class="visual-label">${category}</span>
            ${visual}
          </div>

          <div class="listing-info">
            <span class="listing-type">${category}</span>

            <h3>${title}</h3>

            ${verifiedBadge}

            ${sellerRating}

            <p>${description}</p>

            <p><strong>${price}</strong></p>

            <p>📍 ${location}</p>

            <a
              href="${detailsURL}"
              class="listing-details-link"
              style="
                display:inline-block;
                margin-top:12px;
                padding:11px 18px;
                background:#14243a;
                color:#ffffff;
                border-radius:6px;
                text-decoration:none;
                font-weight:bold;
              "
            >
              View Details →
            </a>
          </div>

        </article>
      `;
    }).join("");

    if (noResults) {
      noResults.hidden = filtered.length > 0;
      noResults.textContent = allListings.length === 0
        ? "No approved listings are available yet. Please check again later."
        : "No matching listings found. Try another search.";
    }
  }

  async function loadSellerRatings() {
    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/reviews?select=seller_id,rating`,
        {
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`
          },
          cache: "no-store"
        }
      );

      if (!response.ok) {
        throw new Error("Could not load seller ratings.");
      }

      const reviews = await response.json();

      sellerRatings = {};

      reviews.forEach(review => {
        if (!review.seller_id) return;

        const rating = Number(review.rating);

        if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
          return;
        }

        if (!sellerRatings[review.seller_id]) {
          sellerRatings[review.seller_id] = {
            total: 0,
            count: 0
          };
        }

        sellerRatings[review.seller_id].total += rating;
        sellerRatings[review.seller_id].count += 1;
      });

    } catch (error) {
      console.error("JickMarket seller ratings error:", error);
    }
  }

  async function loadVerifiedSellers() {
    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/seller_verifications?select=seller_id&verified=eq.true`,
        {
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`
          },
          cache: "no-store"
        }
      );

      if (!response.ok) {
        throw new Error(
          "Could not load verified sellers: " + response.status
        );
      }

      const sellers = await response.json();

      verifiedSellers = new Set(
        sellers
          .filter(seller => seller.seller_id)
          .map(seller => seller.seller_id)
      );

    } catch (error) {
      console.error("JickMarket verification loading error:", error);
      verifiedSellers = new Set();
    }
  }

  async function loadListings() {
    if (!listingGrid) return;

    listingGrid.innerHTML =
      "<p>Loading marketplace listings...</p>";

    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/listings` +
        "?select=id,seller_id,title,category,description,price,price_type,location,image_urls,created_at" +
        "&status=eq.active" +
        "&order=created_at.desc" +
        "&limit=60",
        {
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`
          },
          cache: "no-store"
        }
      );

      if (!response.ok) {
        throw new Error("Could not retrieve marketplace listings.");
      }

      allListings = await response.json();

      await Promise.all([
        loadSellerRatings(),
        loadVerifiedSellers()
      ]);

      renderListings();

    } catch (error) {
      console.error("JickMarket listing error:", error);

      listingGrid.innerHTML =
        "<p>Marketplace listings could not load. Please refresh the page.</p>";
    }
  }

  categoryButtons.forEach(button => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category || "all";

      categoryButtons.forEach(item => {
        const active = item === button;

        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });

      renderListings();

      document.getElementById("featured")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  });

  if (searchForm) {
    searchForm.addEventListener("submit", event => {
      event.preventDefault();
      renderListings();

      document.getElementById("featured")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", renderListings);
  }

  document.querySelectorAll("[data-search]").forEach(link => {
    link.addEventListener("click", () => {
      if (searchInput) {
        searchInput.value = link.dataset.search || "";
        selectedCategory = "all";

        categoryButtons.forEach(button => {
          const active = button.dataset.category === "all";
          button.classList.toggle("active", active);
          button.setAttribute("aria-pressed", String(active));
        });

        renderListings();
      }
    });
  });

  if (menuBtn && nav) {
    menuBtn.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("open");

      menuBtn.setAttribute("aria-expanded", String(isOpen));
      menuBtn.setAttribute(
        "aria-label",
        isOpen ? "Close navigation" : "Open navigation"
      );

      menuBtn.textContent = isOpen ? "✕" : "☰";
    });

    nav.querySelectorAll("a").forEach(link => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.setAttribute("aria-label", "Open navigation");
        menuBtn.textContent = "☰";
      });
    });
  }

  categoryButtons.forEach(button => {
    button.setAttribute(
      "aria-pressed",
      button.dataset.category === "all" ? "true" : "false"
    );
  });

  loadListings();
});
