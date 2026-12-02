const { spawn } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const frontendDirectory = path.resolve(__dirname, "..");
const backendDirectory = path.resolve(frontendDirectory, "..", "pharmacy-nest-backend");
const apiBaseUrl =
  process.env.API_BASE_URL ||
  readApiBaseUrl(path.join(frontendDirectory, ".env.local")) ||
  "http://localhost:3000";
const apiHealthUrl = new URL("/variants?page=1&limit=1", apiBaseUrl);
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
let backendProcess;
let frontendProcess;
let backendStartError;
let stopping = false;

function readApiBaseUrl(filePath) {
  try {
    const contents = readFileSync(filePath, "utf8");
    const match = contents.match(/^\s*API_BASE_URL\s*=\s*(.+)\s*$/m);
    return match?.[1].trim().replace(/^["']|["']$/g, "");
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function runNpm(script, cwd) {
  return spawn(npmCommand, ["run", script], {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

async function apiIsReady() {
  try {
    const response = await fetch(apiHealthUrl, {
      signal: AbortSignal.timeout(2500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForApi() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await apiIsReady()) return;
    if (backendStartError) {
      throw new Error(`Could not start the pharmacy API: ${backendStartError.message}`);
    }
    if (backendProcess.exitCode !== null) {
      throw new Error("The pharmacy API stopped before it became ready.");
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("The pharmacy API did not become ready within 2 minutes.");
}

function stopChildren(signal = "SIGINT") {
  if (stopping) return;
  stopping = true;
  frontendProcess?.kill(signal);
  backendProcess?.kill(signal);
}

process.on("SIGINT", () => stopChildren("SIGINT"));
process.on("SIGTERM", () => stopChildren("SIGTERM"));

(async () => {
  if (!(await apiIsReady())) {
    console.log(`Starting pharmacy API at ${apiBaseUrl}...`);
    backendProcess = runNpm("start:dev", backendDirectory);
    backendProcess.on("error", (error) => {
      backendStartError = error;
    });
    backendProcess.on("exit", (code) => {
      if (stopping) return;
      console.error(`Pharmacy API exited unexpectedly (code ${code ?? "unknown"}).`);
      stopChildren();
      process.exitCode = code ?? 1;
    });
    await waitForApi();
  } else {
    console.log(`Pharmacy API is already available at ${apiBaseUrl}.`);
  }

  console.log("Starting pharmacy web portal on port 3001...");
  frontendProcess = runNpm("dev:web", frontendDirectory);
  frontendProcess.on("error", (error) => {
    console.error("Could not start the pharmacy web portal:", error.message);
    stopChildren();
    process.exitCode = 1;
  });
  frontendProcess.on("exit", (code) => {
    stopChildren();
    process.exitCode = code ?? 0;
  });
})().catch((error) => {
  console.error(error.message);
  stopChildren();
  process.exitCode = 1;
});
