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
const { Patient } = require("../models/Patient");
const { clearRevokedTokens } = require("../utils/token");

let server;
let baseUrl;
let nurseToken;
let adminToken;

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
    process.env.MONGO_PATIENT_TEST_URI ||
    "mongodb://127.0.0.1:27017/bedwise_ai_patient_test";

  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = "test_only_bedwise_ai_jwt_secret_key_32chars";
  }

  await connectDB(testUri);
  await Promise.all([User.deleteMany({}), Patient.deleteMany({})]);
  clearRevokedTokens();

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Patient Nurse",
      email: "nurse.patients@hospital.org",
      role: "Nurse",
      password: "Password123",
    },
  });
  await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Patient Admin",
      email: "admin.patients@hospital.org",
      role: "Admin",
      password: "Password123",
    },
  });

  const nurseLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "nurse.patients@hospital.org", password: "Password123" },
  });
  const adminLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "admin.patients@hospital.org", password: "Password123" },
  });

  nurseToken = nurseLogin.body.token;
  adminToken = adminLogin.body.token;
});

test.after(async () => {
  await Promise.all([User.deleteMany({}), Patient.deleteMany({})]);
  clearRevokedTokens();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test("GET /api/patients requires JWT and returns empty list initially", async () => {
  const unauth = await request("/api/patients");
  assert.equal(unauth.status, 401);

  const list = await request("/api/patients", { token: nurseToken });
  assert.equal(list.status, 200);
  assert.equal(list.body.count, 0);
  assert.deepEqual(list.body.patients, []);
});

test("POST /api/patients validates input, registers patient, and rejects duplicate patientId", async () => {
  const badAge = await request("/api/patients", {
    method: "POST",
    token: nurseToken,
    body: {
      patientId: "PAT-1001",
      fullName: "Rohan Das",
      age: -5,
      gender: "Male",
      contactInfo: "9876543210",
    },
  });
  assert.equal(badAge.status, 400);

  const created = await request("/api/patients", {
    method: "POST",
    token: nurseToken,
    body: {
      patientId: "pat-1001",
      fullName: "Rohan Das",
      age: 42,
      gender: "Male",
      contactInfo: "9876543210",
      medicalInfo: "Hypertension",
      observations: "Mild chest discomfort",
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.patient.patientId, "PAT-1001");
  assert.equal(created.body.patient.age, 42);

  const duplicate = await request("/api/patients", {
    method: "POST",
    token: nurseToken,
    body: {
      patientId: "PAT-1001",
      fullName: "Another Patient",
      age: 30,
      gender: "Female",
      contactInfo: "9876500000",
    },
  });
  assert.equal(duplicate.status, 409);
});

test("GET /api/patients/:id, PUT /api/patients/:id, search, and Admin DELETE work correctly", async () => {
  const second = await request("/api/patients", {
    method: "POST",
    token: nurseToken,
    body: {
      patientId: "PAT-1002",
      fullName: "Priya Sen",
      age: 29,
      gender: "Female",
      contactInfo: "9123456789",
    },
  });
  assert.equal(second.status, 201);

  const searchRes = await request("/api/patients?search=Priya&gender=Female", {
    token: nurseToken,
  });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.count, 1);
  assert.equal(searchRes.body.patients[0].patientId, "PAT-1002");

  const getByCode = await request("/api/patients/PAT-1001", {
    token: nurseToken,
  });
  assert.equal(getByCode.status, 200);
  assert.equal(getByCode.body.patient.fullName, "Rohan Das");

  const updated = await request(`/api/patients/${second.body.patient._id}`, {
    method: "PUT",
    token: nurseToken,
    body: {
      observations: "Vitals stable; SpO2 98%",
    },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.patient.observations, "Vitals stable; SpO2 98%");

  const nurseDelete = await request(
    `/api/patients/${second.body.patient._id}`,
    {
      method: "DELETE",
      token: nurseToken,
    }
  );
  assert.equal(nurseDelete.status, 403);

  const adminDelete = await request(
    `/api/patients/${second.body.patient._id}`,
    {
      method: "DELETE",
      token: adminToken,
    }
  );
  assert.equal(adminDelete.status, 200);

  const afterDelete = await request(
    `/api/patients/${second.body.patient._id}`,
    {
      token: adminToken,
    }
  );
  assert.equal(afterDelete.status, 404);
});
