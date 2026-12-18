import assert from "node:assert/strict";
import test from "node:test";
import { getJwtSecret } from "../middleware/auth.js";

test("getJwtSecret returns dev fallback outside production and throws in production when unset", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  try {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = "development";
    assert.equal(getJwtSecret(), "development-only-secret");

    process.env.NODE_ENV = "production";
    assert.throws(() => getJwtSecret(), /JWT_SECRET/);

    process.env.JWT_SECRET = "super-secret-value";
    assert.equal(getJwtSecret(), "super-secret-value");
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});
