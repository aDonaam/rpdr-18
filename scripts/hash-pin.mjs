import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { pinHash } from "../lib/server/pin.mjs";

// Refuse redirected output to keep the verifier out of files and pipelines.
if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length !== 2) {
  console.error("Run node scripts/hash-pin.mjs from an interactive terminal without arguments or redirection.");
  process.exit(1);
}

const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
const input = createInterface({ input: process.stdin, output: muted, terminal: true, historySize: 0 });
input.on("SIGINT", () => {
  input.close();
  process.stderr.write("\nCancelled.\n");
  process.exit(130);
});

async function readPin(label) {
  process.stderr.write(label);
  try {
    return (await input.question("")).trim();
  } finally {
    process.stderr.write("\n");
  }
}

try {
  const pin = await readPin("New PIN (hidden): ");
  const confirmation = await readPin("Confirm PIN (hidden): ");
  if (!pin || pin !== confirmation) {
    console.error("Enter matching, nonempty PINs.");
    process.exitCode = 1;
  } else {
    console.log(await pinHash(pin));
  }
} catch {
  console.error("Unable to generate a PIN verifier.");
  process.exitCode = 1;
} finally {
  input.close();
}
