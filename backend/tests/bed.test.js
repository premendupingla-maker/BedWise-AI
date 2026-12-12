const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const http = require("node:http");
const mongoose = require("mongoose");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const { connectDB } = require("../config/db");
const { createApp } = require("../app");
const { User } = require("../models/User");
const { Bed } = require("../models/Bed");
const { ensureInitialBedsSeeded } = require("../utils/seedBeds");
const { clearRevokedTokens } = require("../utils/token");

let server;
let baseUrl;
let nurseToken;
let receptionistToken;

async function request(endpoint, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  return { status: res.status, body: payload };
}

test.before(async () => {
  const testUri =
    process.env.MONGO_BED_TEST_URI ||
    "mongodb://127.0.0.1:27017/bedwise_ai_bed_test";

  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = "test_only_bedwise_ai_jwt_secret_key_32chars";
  }

  await connectDB(testUri);
  await Promise.all([User.deleteMany({}), Bed.deleteMany({})]);
  clearRevokedTokens();

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Test Nurse",
      email: "nurse.beds@hospital.org",
      role: "Nurse",
      password: "Password123",
    },
  });
  await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Test Receptionist",
      email: "reception.beds@hospital.org",
      role: "Receptionist",
      password: "Password123",
    },
  });

  const nurseLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "nurse.beds@hospital.org", password: "Password123" },
  });
  const recLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "reception.beds@hospital.org", password: "Password123" },
  });

  nurseToken = nurseLogin.body.token;
  receptionistToken = recLogin.body.token;
});

test.after(async () => {
  await Promise.all([User.deleteMany({}), Bed.deleteMany({})]);
  clearRevokedTokens();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test("Seed utility creates at least 200 beds and is idempotent", async () => {
  const firstRun = await ensureInitialBedsSeeded();
  assert.ok(firstRun.total >= 200, `Expected >= 200 beds, got ${firstRun.total}`);
  assert.equal(firstRun.inserted, firstRun.total);

  const secondRun = await ensureInitialBedsSeeded();
  assert.equal(secondRun.inserted, 0);
  assert.equal(secondRun.total, firstRun.total);
});

test("GET /api/beds requires JWT and returns 220 seeded beds with filters", async () => {
  const unauth = await request("/api/beds");
  assert.equal(unauth.status, 401);

  const allRes = await request("/api/beds", { token: receptionistToken });
  assert.equal(allRes.status, 200);
  assert.ok(allRes.body.count >= 200);
  assert.equal(allRes.body.summary.total, allRes.body.count);

  const icuAvail = await request(
    "/api/beds?department=ICU&status=Available",
    { token: nurseToken }
  );
  assert.equal(icuAvail.status, 200);
  assert.ok(icuAvail.body.count > 0);
  assert.ok(
    icuAvail.body.beds.every(
      (b) => b.department === "ICU" && b.status === "Available"
    )
  );

  const availEndpoint = await request("/api/beds/available", {
    token: nurseToken,
  });
  assert.equal(availEndpoint.status, 200);
  assert.ok(availEndpoint.body.beds.every((b) => b.status === "Available"));
});

test("GET /api/beds/:id retrieves by bedNumber or ObjectId and handles 404", async () => {
  const byNumber = await request("/api/beds/ICU-201", { token: nurseToken });
  assert.equal(byNumber.status, 200);
  assert.equal(byNumber.body.bed.bedNumber, "ICU-201");

  const byId = await request(`/api/beds/${byNumber.body.bed._id}`, {
    token: nurseToken,
  });
  assert.equal(byId.status, 200);
  assert.equal(byId.body.bed.bedNumber, "ICU-201");

  const missing = await request("/api/beds/NOPE-999", { token: nurseToken });
  assert.equal(missing.status, 404);
});

test("POST /api/beds and PUT /api/beds/:id enforce validation, duplicates, and roles", async () => {
  const recBlocked = await request("/api/beds", {
    method: "POST",
    token: receptionistToken,
    body: {
      bedNumber: "B-901",
      department: "General Medicine",
      ward: "Ward Z",
      bedType: "General Ward",
      status: "Available",
    },
  });
  assert.equal(recBlocked.status, 403);

  const created = await request("/api/beds", {
    method: "POST",
    token: nurseToken,
    body: {
      bedNumber: "b-901",
      department: "General Medicine",
      ward: "Ward Z - West Wing",
      bedType: "General Ward",
      status: "Maintenance",
      maintenanceNote: "Bed sensor replacement",
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.bed.bedNumber, "B-901");
  assert.equal(created.body.bed.maintenanceStatus, true);

  const duplicate = await request("/api/beds", {
    method: "POST",
    token: nurseToken,
    body: {
      bedNumber: "B-901",
      department: "General Medicine",
      ward: "Ward Z",
      bedType: "General Ward",
      status: "Available",
    },
  });
  assert.equal(duplicate.status, 409);

  const updated = await request(`/api/beds/${created.body.bed._id}`, {
    method: "PUT",
    token: nurseToken,
    body: {
      status: "Available",
      maintenanceNote: "",
    },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.bed.status, "Available");
  assert.equal(updated.body.bed.maintenanceStatus, false);

  // Simulate active admission lock and verify protection against setting Available
  await Bed.findByIdAndUpdate(created.body.bed._id, {
    status: "Occupied",
    currentAdmissionId: new mongoose.Types.ObjectId(),
  });

  const releaseLocked = await request(`/api/beds/${created.body.bed._id}`, {
    method: "PUT",
    token: nurseToken,
    body: { status: "Available" },
  });
  assert.equal(releaseLocked.status, 409);
});
