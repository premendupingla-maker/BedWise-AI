const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const { connectDB } = require("../config/db");
const { createApp } = require("../app");
const { User } = require("../models/User");
const { clearRevokedTokens } = require("../utils/token");

let server;
let baseUrl;

async function request(endpoint, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body: payload };
}

test.before(async () => {
  const testUri =
    process.env.MONGO_TEST_URI ||
    "mongodb://127.0.0.1:27017/bedwise_ai_auth_test";

  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = "test_only_bedwise_ai_jwt_secret_key_32chars";
  }

  await connectDB(testUri);
  await User.deleteMany({});
  clearRevokedTokens();

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await User.deleteMany({});
  clearRevokedTokens();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test("GET /api/health returns service status", async () => {
  const res = await request("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.status, "ok");
});

test("POST /api/auth/register rejects invalid inputs", async () => {
  const shortName = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "A",
      email: "valid@hospital.org",
      role: "Doctor",
      password: "Password1",
    },
  });
  assert.equal(shortName.status, 400);

  const badEmail = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Dr. Meera Nair",
      email: "not-an-email",
      role: "Doctor",
      password: "Password1",
    },
  });
  assert.equal(badEmail.status, 400);

  const badRole = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Dr. Meera Nair",
      email: "meera@hospital.org",
      role: "SuperAdmin",
      password: "Password1",
    },
  });
  assert.equal(badRole.status, 400);

  const weakPassword = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Dr. Meera Nair",
      email: "meera@hospital.org",
      role: "Doctor",
      password: "onlyletters",
    },
  });
  assert.equal(weakPassword.status, 400);
});

test("POST /api/auth/register creates staff with hashed password and blocks duplicates", async () => {
  const created = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Dr. Meera Nair",
      email: "Meera.Nair@Hospital.org",
      role: "Doctor",
      password: "Password123",
    },
  });

  assert.equal(created.status, 201);
  assert.equal(created.body.success, true);
  assert.equal(created.body.user.email, "meera.nair@hospital.org");
  assert.equal(created.body.user.role, "Doctor");
  assert.equal(created.body.user.passwordHash, undefined);

  const stored = await User.findOne({ email: "meera.nair@hospital.org" }).select(
    "+passwordHash"
  );
  assert.ok(stored);
  assert.notEqual(stored.passwordHash, "Password123");
  assert.ok(stored.passwordHash.startsWith("$2"));

  const duplicate = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Duplicate Doctor",
      email: "meera.nair@hospital.org",
      role: "Doctor",
      password: "Password123",
    },
  });
  assert.equal(duplicate.status, 409);
});

test("POST /api/auth/login validates credentials, account status, and returns JWT", async () => {
  const wrongPassword = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "meera.nair@hospital.org",
      password: "WrongPassword1",
    },
  });
  assert.equal(wrongPassword.status, 401);

  const unknownUser = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "nobody@hospital.org",
      password: "Password123",
    },
  });
  assert.equal(unknownUser.status, 401);

  const loginOk = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "meera.nair@hospital.org",
      password: "Password123",
    },
  });
  assert.equal(loginOk.status, 200);
  assert.equal(loginOk.body.success, true);
  assert.ok(loginOk.body.token);
  assert.equal(loginOk.body.user.role, "Doctor");
  assert.ok(loginOk.body.user.lastLoginAt);

  // Suspended user cannot sign in
  await User.create({
    fullName: "Suspended Nurse",
    email: "suspended@hospital.org",
    passwordHash: await require("bcrypt").hash("Password123", 10),
    role: "Nurse",
    accountStatus: "Suspended",
  });

  const suspendedLogin = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "suspended@hospital.org",
      password: "Password123",
    },
  });
  assert.equal(suspendedLogin.status, 403);
});

test("JWT authentication protects profile, enforces roles, and revokes on logout", async () => {
  const noToken = await request("/api/auth/profile");
  assert.equal(noToken.status, 401);

  const badFormat = await request("/api/auth/profile", {
    headers: { Authorization: "Basic abc123" },
  });
  assert.equal(badFormat.status, 401);

  const tamperedToken = await request("/api/auth/profile", {
    headers: { Authorization: "Bearer invalid.jwt.token" },
  });
  assert.equal(tamperedToken.status, 401);

  // Expired token check
  const expiredToken = jwt.sign(
    { sub: "000000000000000000000001", role: "Doctor" },
    process.env.JWT_SECRET,
    { algorithm: "HS256", issuer: "bedwise-ai", expiresIn: -10 }
  );
  const expiredRes = await request("/api/auth/profile", {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);

  // Register an Admin and test both Doctor and Admin tokens
  await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Admin User",
      email: "admin@hospital.org",
      role: "Admin",
      password: "Password123",
    },
  });

  const doctorLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "meera.nair@hospital.org", password: "Password123" },
  });
  const adminLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "admin@hospital.org", password: "Password123" },
  });

  const doctorProfile = await request("/api/auth/profile", {
    headers: { Authorization: `Bearer ${doctorLogin.body.token}` },
  });
  assert.equal(doctorProfile.status, 200);
  assert.equal(doctorProfile.body.user.email, "meera.nair@hospital.org");

  const doctorAdminRoute = await request("/api/auth/admin-check", {
    headers: { Authorization: `Bearer ${doctorLogin.body.token}` },
  });
  assert.equal(doctorAdminRoute.status, 403);

  const adminRoute = await request("/api/auth/admin-check", {
    headers: { Authorization: `Bearer ${adminLogin.body.token}` },
  });
  assert.equal(adminRoute.status, 200);

  // Logout revokes the token immediately
  const logoutRes = await request("/api/auth/logout", {
    method: "POST",
    headers: { Authorization: `Bearer ${doctorLogin.body.token}` },
  });
  assert.equal(logoutRes.status, 200);

  const reusedToken = await request("/api/auth/profile", {
    headers: { Authorization: `Bearer ${doctorLogin.body.token}` },
  });
  assert.equal(reusedToken.status, 401);
});

test("CORS allows configured frontend origin and blocks unknown origins", async () => {
  const allowed = await request("/api/health", {
    headers: { Origin: "http://localhost:3000" },
  });
  assert.equal(allowed.status, 200);
  assert.equal(
    allowed.headers.get("access-control-allow-origin"),
    "http://localhost:3000"
  );

  const blocked = await request("/api/health", {
    headers: { Origin: "https://untrusted-site.example.com" },
  });
  assert.equal(blocked.status, 403);
});
