/**************************************************
 * GuardianFlow Backend – FIXED VERSION
 **************************************************/

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { PredictionServiceClient } = require("@google-cloud/aiplatform");

const app = express();

/* ---------- MIDDLEWARE ---------- */
app.use(cors());
app.use(express.json());

/* ---------- ENV ---------- */
const PORT = process.env.PORT || 3000;
const PROJECT_ID = process.env.PROJECT_ID;
const LOCATION = process.env.LOCATION;
const ENDPOINT_ID = process.env.ENDPOINT_ID;

// Validate environment variables
if (!PROJECT_ID || !LOCATION || !ENDPOINT_ID) {
  console.error("❌ Missing required environment variables!");
  console.error(`PROJECT_ID: ${PROJECT_ID}`);
  console.error(`LOCATION: ${LOCATION}`);
  console.error(`ENDPOINT_ID: ${ENDPOINT_ID}`);
  process.exit(1);
}

/* ---------- VERTEX CLIENT ---------- */
const predictionClient = new PredictionServiceClient({
  apiEndpoint: `${LOCATION}-aiplatform.googleapis.com`,
  // Explicitly set credentials
  keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS || "./vertex-service-account.json"
});

// Manually construct endpoint path (PredictionServiceClient doesn't have endpointPath helper)
const endpointPath = `projects/${PROJECT_ID}/locations/${LOCATION}/endpoints/${ENDPOINT_ID}`;

console.log(`\n📍 Endpoint Path: ${endpointPath}\n`);

/* ---------- HEALTH ---------- */
app.get("/health", (req, res) => {
  res.json({ 
    status: "OK",
    endpoint: endpointPath,
    project: PROJECT_ID,
    location: LOCATION
  });
});

/* =================================================
   🔒 API ROUTE (MUST COME BEFORE STATIC)
   ================================================= */
app.post("/api/predict-fatigue", async (req, res) => {
  try {
    const {
      hours_awake,
      stress_level,
      last_break_mins_ago,
      event_type
    } = req.body;

    console.log("📥 Received request:", req.body);

    if (
      hours_awake == null ||
      stress_level == null ||
      last_break_mins_ago == null ||
      !event_type
    ) {
      return res.status(400).json({ error: "Invalid payload" });
    }

    // Convert to proper format for Vertex AI
    const instance = {
      hours_awake: Number(hours_awake),
      stress_level: Number(stress_level),
      last_break_mins_ago: Number(last_break_mins_ago),
      event_type: String(event_type)
    };

    console.log("🔄 Sending to Vertex AI:", instance);

    // Make prediction request
    const request = {
      endpoint: endpointPath,
      instances: [instance]
    };

    const [response] = await predictionClient.predict(request);

    console.log("✅ Vertex AI Response:", JSON.stringify(response, null, 2));

    // Parse prediction response
    let pred = response.predictions[0];
    let score = 0.3;
    let risk = "LOW_RISK";

    // Handle different response formats
    if (typeof pred === 'string') {
      risk = pred;
      score = risk === "HIGH_RISK" ? 0.9 : 0.2;
    } else if (pred.numberValue !== undefined) {
      score = pred.numberValue;
      risk = score > 0.6 ? "HIGH_RISK" : "LOW_RISK";
    } else if (pred.stringValue) {
      risk = pred.stringValue;
      score = risk === "HIGH_RISK" ? 0.9 : 0.2;
    } else if (typeof pred === 'number') {
      score = pred;
      risk = score > 0.6 ? "HIGH_RISK" : "LOW_RISK";
    }

    console.log(`📊 Final prediction: ${risk} (${score})`);

    res.json({
      prediction: risk,
      score,
      source: "Vertex AI"
    });

  } catch (err) {
    console.error("⚠️ Vertex AI Error:", err.message);
    console.error("Full error:", err);

    // Return fallback response
    res.json({
      prediction: "HIGH_RISK",
      score: 0.8,
      source: "Fallback",
      error: err.message
    });
  }
});

/* ---------- STATIC FRONTEND (LAST) ---------- */
app.use(express.static("public"));

/* ---------- START ---------- */
app.listen(PORT, () => {
  console.log(`
🚀 GuardianFlow Server Running
--------------------------------
http://localhost:${PORT}
POST /api/predict-fatigue
--------------------------------
Project: ${PROJECT_ID}
Location: ${LOCATION}
Endpoint: ${ENDPOINT_ID}
Path: ${endpointPath}
--------------------------------
`);
});