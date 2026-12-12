const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const { connectDB } = require("../config/db");
const { Bed } = require("../models/Bed");

const DEPARTMENT_SPECS = [
  {
    department: "Emergency",
    prefix: "EM",
    startNum: 101,
    count: 36,
    wards: ["ER Bay A", "ER Bay B", "ER Trauma Unit"],
    bedTypes: ["Emergency", "Emergency", "Isolation"],
  },
  {
    department: "ICU",
    prefix: "ICU",
    startNum: 201,
    count: 36,
    wards: ["Medical ICU", "Surgical ICU", "Neuro ICU"],
    bedTypes: ["ICU", "ICU", "Isolation"],
  },
  {
    department: "General Medicine",
    prefix: "GM",
    startNum: 301,
    count: 54,
    wards: [
      "Ward A - North Wing",
      "Ward B - South Wing",
      "Ward C - East Wing",
    ],
    bedTypes: ["General Ward", "General Ward", "Isolation"],
  },
  {
    department: "Surgery",
    prefix: "SUR",
    startNum: 401,
    count: 36,
    wards: ["Post-Op Ward 1", "Post-Op Ward 2", "Surgical Recovery"],
    bedTypes: ["General Ward", "ICU", "Isolation"],
  },
  {
    department: "Pediatrics",
    prefix: "PED",
    startNum: 501,
    count: 28,
    wards: ["Pediatric General", "Pediatric Isolation", "PICU"],
    bedTypes: ["General Ward", "Isolation", "ICU"],
  },
  {
    department: "Cardiology",
    prefix: "CAR",
    startNum: 601,
    count: 30,
    wards: ["Cardiac Ward", "Coronary Care Unit", "Telemetry Wing"],
    bedTypes: ["General Ward", "ICU", "Isolation"],
  },
];

const MAINTENANCE_NOTES = [
  "Scheduled oxygen line inspection",
  "Deep sanitization in progress",
  "Monitor calibration pending",
  "Bed rail mechanical check",
];

function pickInitialStatus(index) {
  const mod = index % 10;
  if (mod <= 4) return "Available"; // 50% Available
  if (mod <= 7) return "Occupied"; // 30% Occupied
  if (mod === 8) return "Reserved"; // 10% Reserved
  return "Maintenance"; // 10% Maintenance
}

/**
 * Generate 220 structured hospital beds across all 6 departments.
 */
function buildInitialBedCatalog() {
  const beds = [];
  let globalIndex = 0;

  for (const spec of DEPARTMENT_SPECS) {
    for (let i = 0; i < spec.count; i += 1) {
      const wardIndex = i % spec.wards.length;
      const status = pickInitialStatus(globalIndex);
      const bedNumber = `${spec.prefix}-${spec.startNum + i}`;
      const bedType =
        i % 9 === 8 ? "Isolation" : spec.bedTypes[wardIndex] || "General Ward";

      beds.push({
        bedNumber,
        department: spec.department,
        ward: spec.wards[wardIndex],
        bedType,
        status,
        maintenanceStatus: status === "Maintenance",
        maintenanceNote:
          status === "Maintenance"
            ? MAINTENANCE_NOTES[globalIndex % MAINTENANCE_NOTES.length]
            : "",
      });

      globalIndex += 1;
    }
  }

  return beds;
}

/**
 * Seed initial beds only if the collection is empty (idempotent).
 */
async function ensureInitialBedsSeeded() {
  const existingCount = await Bed.countDocuments();
  if (existingCount >= 200) {
    return { inserted: 0, total: existingCount };
  }

  const catalog = buildInitialBedCatalog();
  const operations = catalog.map((bed) => ({
    updateOne: {
      filter: { bedNumber: bed.bedNumber },
      update: { $setOnInsert: bed },
      upsert: true,
    },
  }));

  const result = await Bed.bulkWrite(operations, { ordered: false });
  const total = await Bed.countDocuments();
  return {
    inserted: result.upsertedCount || 0,
    total,
  };
}

if (require.main === module) {
  dotenv.config({ path: path.join(__dirname, "..", ".env") });
  connectDB()
    .then(async () => {
      const outcome = await ensureInitialBedsSeeded();
      console.log(
        `Bed catalog ready: ${outcome.inserted} inserted, ${outcome.total} total beds in MongoDB.`
      );
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Failed to seed beds:", err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = {
  buildInitialBedCatalog,
  ensureInitialBedsSeeded,
};
