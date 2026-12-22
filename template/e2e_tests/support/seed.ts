import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createInterface, type Interface } from "node:readline";
import { fileURLToPath } from "node:url";
import { test } from "@playwright/test";
import { databaseUrl } from "./config";

/** Specs here run in parallel with others, so they must not change the database. */
export const READ_ONLY_PROJECT = "read-only";

const command = ["run", "python", "manage.py", "e2e_seed"];
const options = {
  cwd: fileURLToPath(new URL("../../backend", import.meta.url)),
  env: { ...process.env, DATABASE_URL: databaseUrl },
};

function refuseSharedState() {
  if (process.env.E2E_BASE_URL)
    throw new Error("Never seed or flush an external deployment.");
  if (test.info().project.name === READ_ONLY_PROJECT)
    throw new Error(
      "Remove this spec from readOnlySpecs before it seeds data.",
    );
}

export function seed(plan: {
  flush?: boolean;
  create: {
    factory: "Entry";
    kwargs?: Record<string, unknown>;
    count?: number;
  }[];
}) {
  refuseSharedState();
  const output = execFileSync("uv", command, {
    ...options,
    input: JSON.stringify(plan),
    encoding: "utf-8",
    timeout: 300_000,
  });
  return JSON.parse(output.trim().split("\n").at(-1) || "{}");
}

// One process answers every reset of a worker, so tests do not each pay for a Django start.
let resetter:
  { process: ChildProcess; lines: Interface; stderr: string } | undefined;

function startResetter() {
  const child = spawn("uv", command, { ...options, stdio: "pipe" });
  const started = {
    process: child,
    lines: createInterface(child.stdout),
    stderr: "",
  };
  child.stderr.on("data", (chunk) => (started.stderr += chunk));
  child.on("close", () => {
    if (resetter === started) resetter = undefined;
  });
  // Writing to a process that just died is reported through `close` instead.
  child.stdin.on("error", () => undefined);
  return started;
}

/** Empties every table. */
export async function resetDatabase(): Promise<void> {
  refuseSharedState();
  const current = (resetter ??= startResetter());
  await new Promise<void>((resolve, reject) => {
    const succeed = () => {
      current.process.off("close", fail);
      resolve();
    };
    const fail = () => {
      current.lines.off("line", succeed);
      reject(new Error(`e2e_seed failed:\n${current.stderr}`));
    };
    current.lines.once("line", succeed);
    current.process.once("close", fail);
    current.process.stdin!.write(
      `${JSON.stringify({ flush: true, create: [] })}\n`,
    );
  });
}

/** Ends the reset process with the worker that started it. */
export function stopResetter(): void {
  resetter?.process.stdin!.end();
}
