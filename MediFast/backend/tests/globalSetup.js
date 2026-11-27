// Runs once before all tests: migrates the test database and starts the fake external services.
import { execFileSync } from "child_process";
import { startFakeServices } from "./fakeServices.js";

export default async function setup() {
  const env = {
    ...process.env,
    DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://postgres:password@localhost:5432/medifast_test",
    NODE_ENV: "test"
  };
  // "reset" = drop everything, migrate, seed. The test database is disposable.
  execFileSync(process.execPath, ["scripts/db.js", "setup"], { env, stdio: "inherit" });
  execFileSync(process.execPath, ["scripts/db.js", "reset"], { env, stdio: "inherit" });

  const fake = await startFakeServices();
  return () => new Promise(resolve => fake.close(resolve));
}
