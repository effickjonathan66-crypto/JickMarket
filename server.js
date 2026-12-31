
require("dotenv").config();

const express = require("express");
const path = require("path");
const helmet = require("helmet");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Serve the JickMarket frontend
app.use(express.static(path.join(__dirname, "public")));

// API health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "JickMarket is running"
  });
});

// Homepage fallback
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`JickMarket running on port ${PORT}`);
});
