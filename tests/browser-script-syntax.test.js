const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("inline terminal script parses without syntax errors", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((script) => script.trim());
  assert.ok(scripts.length > 0, "Expected an inline browser script");
  scripts.forEach((script, index) => {
    try {
      new vm.Script(script, { filename: "index.inline." + index + ".js" });
    } catch (error) {
      throw new Error("Inline script " + index + " failed:\n" + error.stack);
    }
  });
});
