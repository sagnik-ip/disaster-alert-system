// test-vertex.js
require("dotenv").config();
const { PredictionServiceClient } = require("@google-cloud/aiplatform");

async function testConnection() {
  const client = new PredictionServiceClient({
    apiEndpoint: "us-central1-aiplatform.googleapis.com",
    keyFilename: "./vertex-service-account.json"
  });

  const endpointPath = client.endpointPath(
    "disasterhack",
    "us-central1",
    "4137909756553592832"
  );

  console.log("Testing endpoint:", endpointPath);

  try {
    const [response] = await client.predict({
      endpoint: endpointPath,
      instances: [{
        hours_awake: 24,
        stress_level: 7,
        last_break_mins_ago: 224,
        event_type: "critical"
      }]
    });

    console.log("✅ SUCCESS!");
    console.log("Response:", JSON.stringify(response, null, 2));
  } catch (err) {
    console.error("❌ FAILED:", err.message);
    console.error("Details:", err);
  }
}

testConnection();