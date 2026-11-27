// Fresh database with demo data, plus the fake external services, before the run.
import { execFileSync } from "child_process";
import { startFakeServices } from "../backend/tests/fakeServices.js";
import { E2E_DB } from "./playwright.config.js";

export default async function globalSetup() {
  const env = { ...process.env, DATABASE_URL: E2E_DB };
  for (const cmd of ["setup", "reset"]) {
    execFileSync(process.execPath, ["scripts/db.js", cmd], { cwd: "../backend", env, stdio: "inherit" });
  }
  const fake = await startFakeServices();
  return () => new Promise(resolve => fake.close(resolve));
}
