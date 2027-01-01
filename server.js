
require("dotenv").config();

const express = require("express");
const path = require("path");
const helmet = require("helmet");
const cors = require("cors");
const webpush = require("web-push");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Supabase configuration
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();

// Web Push configuration
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "";
const PUSH_WEBHOOK_SECRET = process.env.PUSH_WEBHOOK_SECRET || "";

const pushConfigReady = Boolean(
  VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
);

if (pushConfigReady) {
  webpush.setVapidDetails(
    VAPID_SUBJECT,
    VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY
  );
}

function adminConfigReady() {
  return Boolean(
    SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_SERVICE_ROLE_KEY &&
    ADMIN_EMAIL
  );
}

// Verify administrator identity with Supabase Auth.
async function authenticateAdmin(req, res, next) {
  if (!adminConfigReady()) {
    return res.status(503).json({
      success: false,
      message: "Admin service is not configured."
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
        message: "This account is not authorized."
      });
    }

    req.adminEmail = ADMIN_EMAIL;
    next();
  } catch (error) {
    console.error("Admin authentication error:", error.message);

    return res.status(502).json({
      success: false,
      message: "Could not verify administrator session."
    });
  }
}

// Server-side Supabase database requests.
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
    const error = new Error(
      data && data.message
        ? data.message
        : "Supabase database request failed."
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

// Supabase Auth administrator request.
async function supabaseAuthAdminRequest(resource, options = {}) {
  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/admin/${resource}`,
    {
      method: options.method || "GET",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json"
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
    const error = new Error(
      data && data.message
        ? data.message
        : "Supabase Auth administrator request failed."
    );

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

// Administrator dashboard data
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
      message: "Could not load dashboard data."
    });
  }
});

// Get seller accounts and their verification status.
app.get(
  "/api/admin/sellers",
  authenticateAdmin,
  async (req, res) => {
    try {
      const [profiles, verifications] = await Promise.all([
        supabaseAdminRequest(
          "profiles?select=id,full_name,phone,account_type&account_type=eq.seller&order=created_at.desc&limit=500"
        ),
        supabaseAdminRequest(
          "seller_verifications?select=seller_id,verified,verified_at"
        )
      ]);

      const verificationMap = {};

      for (const item of verifications) {
        verificationMap[item.seller_id] = {
          verified: item.verified,
          verified_at: item.verified_at
        };
      }

      const sellers = profiles.map(seller => ({
        id: seller.id,
        full_name: seller.full_name,
        phone: seller.phone,
        verified: Boolean(
          verificationMap[seller.id] &&
          verificationMap[seller.id].verified
        ),
        verified_at:
          verificationMap[seller.id]?.verified_at || null
      }));

      res.json({
        success: true,
        sellers
      });
    } catch (error) {
      console.error("Admin sellers error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not load seller accounts."
      });
    }
  }
);

// Verify or remove verification from a seller.
app.patch(
  "/api/admin/sellers/:id/verification",
  authenticateAdmin,
  async (req, res) => {
    const sellerId = req.params.id;
    const verified = req.body && req.body.verified;

    if (!validUuid(sellerId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid seller ID."
      });
    }

    if (typeof verified !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Verification status must be true or false."
      });
    }

    try {
      const profiles = await supabaseAdminRequest(
        `profiles?id=eq.${encodeURIComponent(sellerId)}&account_type=eq.seller&select=id`
      );

      if (!Array.isArray(profiles) || profiles.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Seller account not found."
        });
      }

      const rows = await supabaseAdminRequest(
        "seller_verifications?on_conflict=seller_id",
        {
          method: "POST",
          body: {
            seller_id: sellerId,
            verified,
            verified_at: verified
              ? new Date().toISOString()
              : null,
            updated_at: new Date().toISOString()
          },
          prefer: "resolution=merge-duplicates,return=representation"
        }
      );

      res.json({
        success: true,
        message: verified
          ? "Seller verified successfully."
          : "Seller verification removed successfully.",
        verification: Array.isArray(rows) ? rows[0] : null
      });
    } catch (error) {
      console.error("Seller verification error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update seller verification."
      });
    }
  }
);

// ACCOUNT MANAGEMENT

// Get customer and seller accounts.
app.get(
  "/api/admin/accounts",
  authenticateAdmin,
  async (req, res) => {
    try {
      const profiles = await supabaseAdminRequest(
        "profiles?select=id,full_name,phone,account_type,created_at&account_type=in.(customer,seller)&order=created_at.desc&limit=500"
      );

      const authUsers = [];
      let page = 1;

      // Retrieve Auth users in pages.
      while (page <= 10) {
        const result = await supabaseAuthAdminRequest(
          `users?page=${page}&per_page=100`
        );

        const users = result.users || [];
        authUsers.push(...users);

        if (users.length < 100) {
          break;
        }

        page++;
      }

      const authMap = new Map(
        authUsers.map(user => [user.id, user])
      );

      const accounts = profiles.map(profile => {
        const authUser = authMap.get(profile.id);
        const bannedUntil = authUser?.banned_until || null;

        const suspended = Boolean(
          bannedUntil &&
          new Date(bannedUntil).getTime() > Date.now()
        );

        return {
          id: profile.id,
          full_name: profile.full_name,
          phone: profile.phone,
          email: authUser?.email || "",
          account_type: profile.account_type,
          created_at: profile.created_at,
          suspended,
          banned_until: bannedUntil
        };
      });

      res.json({
        success: true,
        accounts
      });
    } catch (error) {
      console.error("Admin accounts error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not load customer and seller accounts."
      });
    }
  }
);

// Suspend or reactivate a customer or seller account.
app.patch(
  "/api/admin/accounts/:id/status",
  authenticateAdmin,
  async (req, res) => {
    const userId = req.params.id;
    const suspended = req.body && req.body.suspended;

    if (!validUuid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid account ID."
      });
    }

    if (typeof suspended !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Suspended status must be true or false."
      });
    }

    try {
      // Confirm that this account belongs to a customer or seller.
      const profiles = await supabaseAdminRequest(
        `profiles?id=eq.${encodeURIComponent(userId)}&select=id,account_type`
      );

      if (!Array.isArray(profiles) || profiles.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Account not found."
        });
      }

      const accountType = profiles[0].account_type;

      if (!["customer", "seller"].includes(accountType)) {
        return res.status(403).json({
          success: false,
          message: "This account type cannot be managed here."
        });
      }

      // Prevent suspension of the administrator account.
      const authUser = await supabaseAuthAdminRequest(
        `users/${encodeURIComponent(userId)}`
      );

      if (
        authUser.email &&
        authUser.email.toLowerCase() === ADMIN_EMAIL
      ) {
        return res.status(403).json({
          success: false,
          message: "The administrator account cannot be suspended."
        });
      }

      // Apply or remove the Supabase Auth ban.
      const updatedUser = await supabaseAuthAdminRequest(
        `users/${encodeURIComponent(userId)}`,
        {
          method: "PUT",
          body: {
            ban_duration: suspended ? "876000h" : "none"
          }
        }
      );

      res.json({
        success: true,
        message: suspended
          ? "Account suspended successfully."
          : "Account reactivated successfully.",
        account: {
          id: updatedUser.id,
          email: updatedUser.email || "",
          suspended: Boolean(
            updatedUser.banned_until &&
            new Date(updatedUser.banned_until).getTime() > Date.now()
          ),
          banned_until: updatedUser.banned_until || null
        }
      });
    } catch (error) {
      console.error("Account status error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update account status."
      });
    }
  }
);

// Mark notification as read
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

      res.json({ success: true, notification: rows[0] });
    } catch (error) {
      console.error("Notification update error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update notification."
      });
    }
  }
);

// Approve or reject a listing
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
        message: "Invalid listing status."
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
          message: "Pending listing not found."
        });
      }

      res.json({ success: true, listing: rows[0] });
    } catch (error) {
      console.error("Listing review error:", error.message);

      res.status(502).json({
        success: false,
        message: "Could not update listing."
      });
    }
  }
);

// Return public VAPID key to the browser.
app.get("/api/push/public-key", (req, res) => {
  if (!pushConfigReady) {
    return res.status(503).json({
      success: false,
      message: "Push notifications are not configured."
    });
  }

  res.json({
    success: true,
    publicKey: VAPID_PUBLIC_KEY
  });
});

// Register an administrator's browser or phone.
app.post("/api/push/subscribe", authenticateAdmin, async (req, res) => {
  if (!pushConfigReady) {
    return res.status(503).json({
      success: false,
      message: "Push notifications are not configured."
    });
  }

  const subscription = req.body && req.body.subscription;

  if (
    !subscription ||
    typeof subscription.endpoint !== "string" ||
    !subscription.endpoint.startsWith("https://") ||
    !subscription.keys ||
    !subscription.keys.p256dh ||
    !subscription.keys.auth
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid browser push subscription."
    });
  }

  try {
    await supabaseAdminRequest(
      "push_subscriptions?on_conflict=endpoint",
      {
        method: "POST",
        body: {
          admin_email: req.adminEmail,
          endpoint: subscription.endpoint,
          subscription
        },
        prefer: "resolution=merge-duplicates,return=minimal"
      }
    );

    res.json({
      success: true,
      message: "Phone registered successfully."
    });
  } catch (error) {
    console.error("Push subscription error:", error.message);

    res.status(502).json({
      success: false,
      message: "Could not register this phone."
    });
  }
});

// Send a test notification to registered devices.
app.post("/api/push/test", authenticateAdmin, async (req, res) => {
  if (!pushConfigReady) {
    return res.status(503).json({
      success: false,
      message: "Push notifications are not configured."
    });
  }

  try {
    const rows = await supabaseAdminRequest(
      "push_subscriptions?select=id,subscription&admin_email=eq." +
      encodeURIComponent(req.adminEmail)
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No registered phone found."
      });
    }

    const payload = JSON.stringify({
      title: "JickMarket test notification",
      body: "Great! Your phone can receive JickMarket alerts.",
      url: "/admin.html"
    });

    let delivered = 0;

    for (const row of rows) {
      try {
        await webpush.sendNotification(row.subscription, payload);
        delivered++;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await supabaseAdminRequest(
            "push_subscriptions?id=eq." + encodeURIComponent(row.id),
            { method: "DELETE" }
          );
        } else {
          console.error("Test push error:", error.message);
        }
      }
    }

    if (delivered === 0) {
      return res.status(502).json({
        success: false,
        message: "Test alert could not be delivered."
      });
    }

    res.json({
      success: true,
      message: "Test notification sent."
    });
  } catch (error) {
    console.error("Push test error:", error.message);

    res.status(502).json({
      success: false,
      message: "Could not send test notification."
    });
  }
});

// Receive new notification events from Supabase.
app.post("/api/push/webhook", async (req, res) => {
  if (
    !PUSH_WEBHOOK_SECRET ||
    req.get("x-push-secret") !== PUSH_WEBHOOK_SECRET
  ) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized webhook."
    });
  }

  if (!pushConfigReady) {
    return res.status(503).json({
      success: false,
      message: "Push notifications are not configured."
    });
  }

  const event = req.body || {};
  const record = event.record || event.new || {};

  if (
    event.type !== "INSERT" ||
    event.table !== "notifications" ||
    event.schema !== "public" ||
    !record.id ||
    String(record.recipient_email || "").toLowerCase() !== ADMIN_EMAIL
  ) {
    return res.json({ success: true, skipped: true });
  }

  if (record.push_sent_at) {
    return res.json({ success: true, skipped: true });
  }

  try {
    const rows = await supabaseAdminRequest(
      "push_subscriptions?select=id,subscription&admin_email=eq." +
      encodeURIComponent(ADMIN_EMAIL)
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.json({
        success: true,
        message: "No registered devices."
      });
    }

    const payload = JSON.stringify({
      title: record.title || "JickMarket notification",
      body: record.message || "You have a new JickMarket notification.",
      url: "/admin.html"
    });

    let delivered = 0;

    for (const row of rows) {
      try {
        await webpush.sendNotification(row.subscription, payload);
        delivered++;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await supabaseAdminRequest(
            "push_subscriptions?id=eq." + encodeURIComponent(row.id),
            { method: "DELETE" }
          );
        } else {
          console.error("Push delivery error:", error.message);
        }
      }
    }

    if (delivered > 0) {
      await supabaseAdminRequest(
        "notifications?id=eq." + encodeURIComponent(record.id),
        {
          method: "PATCH",
          body: { push_sent_at: new Date().toISOString() },
          prefer: "return=minimal"
        }
      );
    }

    res.json({ success: true, delivered });
  } catch (error) {
    console.error("Push webhook error:", error.message);

    res.status(502).json({
      success: false,
      message: "Push delivery failed."
    });
  }
});

// Serve website files.
app.use(express.static(path.join(__dirname, "public")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`JickMarket running on port ${PORT}`);
});
