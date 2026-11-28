// Produces an Argon2id hash for bootstrap/accounts.json so the plaintext never has to be written to disk.
import { hashPassword, passwordPolicyError } from "../src/lib/password.js";

function readHidden(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    return new Promise((resolve) => {
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (chunk) => (data += chunk));
      stdin.on("end", () => resolve(data.replace(/\r?\n$/, "")));
    });
  }
  return new Promise((resolve) => {
    let buf = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(buf);
          return;
        }
        if (ch === "\u0003") process.exit(130);
        if (ch === "\u007f" || ch === "\b") buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const username = process.argv[2] ?? "";
const password = await readHidden("Password: ");
const policy = passwordPolicyError(password, username);
if (policy) {
  process.stderr.write(`${policy}\n`);
  process.exit(1);
}
if (process.stdin.isTTY) {
  const again = await readHidden("Repeat:   ");
  if (again !== password) {
    process.stderr.write("Passwords do not match.\n");
    process.exit(1);
  }
}
process.stdout.write(`${await hashPassword(password)}\n`);
