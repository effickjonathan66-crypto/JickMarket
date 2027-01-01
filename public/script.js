
"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const SUPABASE_URL = "https://svxghfkgmeynlhdltaxo.supabase.co";
  const SUPABASE_KEY = "sb_publishable_J6KKenxJ5ixY753K1uwthg_yEF53sbV";

  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const searchResults = document.getElementById("searchResults");
  const searchGrid = document.getElementById("searchGrid");
  const searchResultText = document.getElementById("searchResultText");
  const emptyMessage = document.getElementById("emptyMessage");
  const categoryTabs = document.querySelectorAll("[data-category]");
  const year = document.getElementById("year");

  let allListings = [];
  let sellerRatings = {};
  let verifiedSellers = new Set();
  let selectedCategory = "all";

  if (year) year.textContent = new Date().getFullYear();

  const rows = {
    latest: document.getElementById("latestRow"),
    gold: document.getElementById("goldRow"),
    property: document.getElementById("propertyRow"),
    vehicle: document.getElementById("vehicleRow"),
    electronics: document.getElementById("electronicsRow"),
    services: document.getElementById("servicesRow")
  };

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
      return "Contact seller";
    }

    const amount = Number(price);

    if (!Number.isFinite(amount)) return "Contact seller";

    const formatted = "GH₵ " + amount.toLocaleString("en-GH");

    return priceType === "negotiable"
      ? formatted + " · Negotiable"
      : formatted;
  }

  function getCategory(listing) {
    return String(listing.category || "").trim().toLowerCase();
  }

  function categoryMatches(listing, category) {
    return getCategory(listing) === String(category).trim().toLowerCase();
  }

  function getSellerRating(sellerId) {
    const rating = sellerRatings[sellerId];

    if (!rating || !rating.count) return "";

    const average = rating.total / rating.count;
    const stars = "★".repeat(Math.round(average)) +
      "☆".repeat(5 - Math.round(average));

    return `
      <p class="listing-rating">
        ${stars} ${average.toFixed(1)} (${rating.count})
      </p>
    `;
  }

  function getVerifiedBadge(sellerId) {
    if (!sellerId || !verifiedSellers.has(sellerId)) return "";

    return `<p class="verified-mini">✓ Verified Seller</p>`;
  }

  function getListingImage(listing) {
    const images = Array.isArray(listing.image_urls)
      ? listing.image_urls
      : [];

    const validImage = images.find(url =>
      typeof url === "string" && /^https:\/\//i.test(url)
    );

    if (validImage) return validImage;

    if (listing.image_url &&
        /^https:\/\//i.test(listing.image_url)) {
      return listing.image_url;
    }

    return "";
  }

  function getPlaceholder(category) {
    const value = String(category || "").toLowerCase();

    if (value.includes("gold")) return "◇";
    if (value.includes("estate")) return "⌂";
    if (value.includes("vehicle")) return "▰";
    if (value.includes("electronic")) return "▣";
    if (value.includes("fashion")) return "◇";
    if (value.includes("agriculture")) return "♧";
    if (value.includes("professional")) return "⚒";
    if (value.includes("business")) return "▤";

    return "✦";
  }

  function createCard(listing) {
    const title = escapeHTML(listing.title || "Marketplace listing");
    const category = escapeHTML(listing.category || "Other");
    const location = escapeHTML(listing.location || "Ghana");
    const price = escapeHTML(
      formatPrice(listing.price, listing.price_type)
    );
    const image = getListingImage(listing);
    const detailsURL =
      "listing-details.html?id=" + encodeURIComponent(listing.id);

    const imageContent = image
      ? `<img src="${escapeHTML(image)}"
              alt="${title}"
              loading="lazy"
              onerror="this.style.display='none';this.nextElementSibling.style.display='grid';">
         <div class="image-placeholder" style="display:none">
           ${getPlaceholder(category)}
         </div>`
      : `<div class="image-placeholder">${getPlaceholder(category)}</div>`;

    return `
      <article class="listing-card">
        <a href="${detailsURL}" aria-label="View ${title}">
          <div class="listing-image">
            ${imageContent}
            <span class="listing-tag">${category}</span>
          </div>
        </a>

        <div class="listing-info">
          <h3>${title}</h3>
          <p class="listing-price">${price}</p>
          <p class="listing-location">📍 ${location}</p>
          ${getVerifiedBadge(listing.seller_id)}
          ${getSellerRating(listing.seller_id)}
          <a class="view-link" href="${detailsURL}">View Details →</a>
        </div>
      </article>
    `;
  }

  function fillRow(element, listings, emptyText) {
    if (!element) return;

    if (!listings.length) {
      element.innerHTML =
        `<p class="no-row-items">${escapeHTML(emptyText)}</p>`;
      return;
    }

    element.innerHTML = listings.map(createCard).join("");
  }

  function updateFeaturedBanner() {
    const banner = document.getElementById("featuredBanner");
    const title = document.getElementById("bannerTitle");
    const description = document.getElementById("bannerDescription");
    const label = document.getElementById("bannerLabel");
    const button = document.getElementById("bannerButton");

    if (!banner || !title || !description) return;

    const featured = allListings.find(listing => getListingImage(listing));

    if (!featured) {
      banner.classList.remove("has-image");
      banner.style.backgroundImage = "";
      title.textContent = "Discover something great in Ghana.";
      description.textContent =
        "Explore products, properties, vehicles and services from sellers across Ghana.";
      label.textContent = "JICKMARKET FEATURED";
      button.textContent = "Explore marketplace →";
      button.href = "#latest";
      return;
    }

    const image = getListingImage(featured);

    banner.classList.add("has-image");
    banner.style.backgroundImage =
      `url("${image.replace(/["\\]/g, "")}")`;

    title.textContent = featured.title || "Featured on JickMarket";
    description.textContent =
      `${featured.category || "Marketplace"} · ${featured.location || "Ghana"} · ${formatPrice(featured.price, featured.price_type)}`;

    label.textContent = "FEATURED LISTING";
    button.textContent = "View listing →";
    button.href =
      "listing-details.html?id=" + encodeURIComponent(featured.id);
  }

  function renderHomeRows() {
    fillRow(rows.latest, allListings.slice(0, 20), "No listings available yet.");

    fillRow(
      rows.gold,
      allListings.filter(item => categoryMatches(item, "Gold & Jewellery")),
      "No Gold & Jewellery listings yet."
    );

    fillRow(
      rows.property,
      allListings.filter(item => categoryMatches(item, "Real Estate")),
      "No property listings yet."
    );

    fillRow(
      rows.vehicle,
      allListings.filter(item => categoryMatches(item, "Vehicles")),
      "No vehicle listings yet."
    );

    fillRow(
      rows.electronics,
      allListings.filter(item =>
        categoryMatches(item, "Electronics") ||
        categoryMatches(item, "Fashion")
      ),
      "No electronics or fashion listings yet."
    );

    fillRow(
      rows.services,
      allListings.filter(item =>
        ["Business", "Professionals", "Events", "Other Services", "Agriculture"]
          .some(category => categoryMatches(item, category))
      ),
      "No business or service listings yet."
    );
  }

  function runSearch() {
    const term = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    const filtered = allListings.filter(listing => {
      const searchable = [
        listing.title,
        listing.category,
        listing.description,
        listing.location
      ].join(" ").toLowerCase();

      const matchesTerm = !term || searchable.includes(term);
      const matchesCategory =
        selectedCategory === "all" ||
        categoryMatches(listing, selectedCategory);

      return matchesTerm && matchesCategory;
    });

    searchResults.classList.add("show");

    searchGrid.innerHTML = filtered.map(createCard).join("");

    searchResultText.textContent =
      `${filtered.length} listing${filtered.length === 1 ? "" : "s"} found`;

    emptyMessage.style.display = filtered.length ? "none" : "block";

    searchResults.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function showHome() {
    selectedCategory = "all";

    categoryTabs.forEach(tab => {
      tab.classList.toggle(
        "active",
        tab.dataset.category === "all"
      );
    });

    searchResults.classList.remove("show");

    if (searchInput) searchInput.value = "";

    document.getElementById("latest").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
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

      if (!response.ok) throw new Error("Could not load seller ratings.");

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
      console.error("JickMarket ratings error:", error);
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
        throw new Error("Could not load seller verification status.");
      }

      const sellers = await response.json();

      verifiedSellers = new Set(
        sellers
          .filter(seller => seller.seller_id)
          .map(seller => seller.seller_id)
      );

    } catch (error) {
      console.error("JickMarket verification error:", error);
      verifiedSellers = new Set();
    }
  }

  async function loadListings() {
    if (rows.latest) {
      rows.latest.innerHTML =
        '<p class="no-row-items">Loading marketplace listings...</p>';
    }

    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/listings` +
        "?select=id,seller_id,title,category,description,price,price_type,location,image_urls,created_at" +
        "&status=eq.active" +
        "&order=created_at.desc" +
        "&limit=100",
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

      updateFeaturedBanner();
      renderHomeRows();

    } catch (error) {
      console.error("JickMarket listing error:", error);

      Object.values(rows).forEach(row => {
        if (row) {
          row.innerHTML =
            '<p class="no-row-items">Listings could not load. Please refresh.</p>';
        }
      });
    }
  }

  if (searchForm) {
    searchForm.addEventListener("submit", event => {
      event.preventDefault();
      runSearch();
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      if (searchInput.value.trim()) {
        runSearchWithoutScrolling();
      } else {
        searchResults.classList.remove("show");
      }
    });
  }

  function runSearchWithoutScrolling() {
    const term = searchInput.value.trim().toLowerCase();

    const filtered = allListings.filter(listing => {
      const searchable = [
        listing.title,
        listing.category,
        listing.description,
        listing.location
      ].join(" ").toLowerCase();

      return searchable.includes(term) &&
        (selectedCategory === "all" ||
         categoryMatches(listing, selectedCategory));
    });

    searchResults.classList.add("show");
    searchGrid.innerHTML = filtered.map(createCard).join("");
    searchResultText.textContent =
      `${filtered.length} matching listing${filtered.length === 1 ? "" : "s"}`;
    emptyMessage.style.display = filtered.length ? "none" : "block";
  }

  categoryTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      selectedCategory = tab.dataset.category || "all";

      categoryTabs.forEach(item => {
        item.classList.toggle("active", item === tab);
      });

      if (selectedCategory === "all" && !searchInput.value.trim()) {
        searchResults.classList.remove("show");
        document.getElementById("latest").scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      } else {
        runSearch();
      }
    });
  });

  document.querySelectorAll("[data-shortcut]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      selectedCategory = link.dataset.shortcut;

      categoryTabs.forEach(tab => {
        tab.classList.toggle(
          "active",
          tab.dataset.category === selectedCategory
        );
      });

      if (searchInput) searchInput.value = "";

      runSearch();
    });
  });

  document.querySelectorAll("[data-filter-link]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();

      selectedCategory = link.dataset.filterLink;

      categoryTabs.forEach(tab => {
        tab.classList.toggle(
          "active",
          tab.dataset.category === selectedCategory
        );
      });

      if (searchInput) searchInput.value = "";

      runSearch();
    });
  });

  document.querySelectorAll("[data-show-all]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      showHome();
    });
  });

  const clearSearch = document.getElementById("clearSearch");

  if (clearSearch) {
    clearSearch.addEventListener("click", event => {
      event.preventDefault();
      showHome();
    });
  }

  loadListings();
});
