const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const auth = fs.readFileSync(path.join(root, "lib/auth.js"), "utf8");
const login = fs.readFileSync(path.join(root, "api/auth/login.js"), "utf8");
const register = fs.readFileSync(path.join(root, "api/auth/register.js"), "utf8");
const page = fs.readFileSync(path.join(root, "login.html"), "utf8");
const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));

test("root route sends visitors to login first", () => {
  assert.equal(config.redirects[0].destination, "/login.html");
});
test("session tokens are hashed before database storage", () => {
  assert.match(auth, /token_hash = \$1/);
  assert.match(login, /createHash\("sha256"\)/);
});
test("session cookie is HttpOnly and Secure in production", () => {
  assert.match(auth, /HttpOnly/);
  assert.match(auth, /SameSite=Lax/);
  assert.match(auth, /parts\.push\("Secure"\)/);
});
test("registration hashes passwords and never grants admin role", () => {
  assert.match(register, /bcrypt\.hash/);
  assert.match(register, /'client', 'pending'/);
});
test("login screen never stores credentials in browser storage", () => {
  assert.doesNotMatch(page, /localStorage|sessionStorage/);
  assert.ok(page.includes('"/api/auth/"'));
});

test("paid market endpoints require an active subscription", () => {
  for (const file of ["api/market-history.js", "api/market-quote.js", "api/news.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /requireActiveSubscription/);
  }
  const stream = fs.readFileSync(path.join(root, "api/market-stream.js"), "utf8");
  assert.match(stream, /getAuthContext/);
  assert.match(stream, /customer\.subscription_active/);
});
