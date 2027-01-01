
require("dotenv").config();

const express = require("express");
const path = require("path");
const helmet = require("helmet");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Private server environment variables
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();

function adminConfigReady() {
  return Boolean(
    SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_SERVICE_ROLE_KEY &&
    ADMIN_EMAIL
  );
}

// Verify the signed-in user with Supabase Auth.
// Only the configured administrator email is allowed.
async function authenticateAdmin(req, res, next) {
  if (!adminConfigReady()) {
    return res.status(503).json({
      success: false,
      message: "Admin service is not configured. Check Render environment variables."
    });
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Please sign in to continue."
    });
  }

  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again."
      });
    }

    const user = await response.json();
    const confirmed = Boolean(
      user.email_confirmed_at || user.confirmed_at
    );

    if (
      !confirmed ||
      !user.email ||
      user.email.toLowerCase() !== ADMIN_EMAIL
    ) {
      return res.status(403).json({
        success: false,
        message: "This account is not authorized to access the administrator dashboard."
      });
    }

    req.adminEmail = ADMIN_EMAIL;
    next();
  } catch (error) {
    console.error("Admin authentication error:", error.message);

    return res.status(502).json({
      success: false,
      message: "Could not verify your administrator session."
    });
  }
}

// Make secure requests to Supabase using the server-only service key.
async function supabaseAdminRequest(resource, options = {}) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${resource}`,
    {
      method: options.method || "GET",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        ...(options.prefer ? { Prefer: options.prefer } : {})
      },
      ...(options.body
        ? { body: JSON.stringify(options.body) }
        : {})
    }
  );

  const raw = await response.text();
  let data = null;

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === "object" && data.message
        ? data.message
        : "Supabase database request failed.";

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "JickMarket is running"
  });
});

// Load pending listings and administrator notifications.
app.get("/api/admin/dashboard", authenticateAdmin, async (req, res) => {
  try {
    const email = encodeURIComponent(req.adminEmail);

    const [listings, notifications] = await Promise.all([
      supabaseAdminRequest(
        "listings?select=id,title,category,description,price,price_type,location,contact_phone,image_urls,status,created_at,seller_id&status=eq.pending&order=created_at.desc"
      ),
      supabaseAdminRequest(
        `notifications?select=id,title,message,notification_type,listing_id,is_read,created_at&recipient_email=eq.${email}&order=created_at.desc&limit=50`
      )
    ]);

    res.json({
      success: true,
      listings,
      notifications
    });
  } catch (error) {
    console.error("Admin dashboard error:", error.message);

    res.status(502).json({
      success: false,
      message: "Could not load dashboard data. Check your Supabase setup."
    });
  }
});

// Mark a notification as read.
app.patch(
  "/api/admin/notifications/:id/read",
  authenticateAdmin,
  async (req, res) => {
    if (!validUuid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID."
      });
    }

    try {
      const email = encodeURIComponent(req.adminEmail);

      const rows = await supabaseAdminRequest(
        `notifications?id=eq.${req.params.id}&recipient_email=eq.${email}`,
        {
          method: "PATCH",
          body: { is_read: true },
          prefer: "return=representation"
        }
      );

      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Notification not found."
        });
      }

      res.json({
        success: true,
        notification: rows[0]
      });
    } catch (error) {
      console.error("Notification update error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update this notification."
      });
    }
  }
);

// Approve or reject a pending listing.
app.patch(
  "/api/admin/listings/:id",
  authenticateAdmin,
  async (req, res) => {
    const status = req.body && req.body.status;

    if (!validUuid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid listing ID."
      });
    }

    if (!["active", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or rejected."
      });
    }

    try {
      const rows = await supabaseAdminRequest(
        `listings?id=eq.${req.params.id}&status=eq.pending`,
        {
          method: "PATCH",
          body: {
            status,
            updated_at: new Date().toISOString()
          },
          prefer: "return=representation"
        }
      );

      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Pending listing not found. It may already have been reviewed."
        });
      }

      res.json({
        success: true,
        listing: rows[0]
      });
    } catch (error) {
      console.error("Listing review error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update this listing."
      });
    }
  }
);

// Serve website files after API routes.
app.use(express.static(path.join(__dirname, "public")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`JickMarket running on port ${PORT}`);
});
