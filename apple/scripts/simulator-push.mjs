// Stands in for Apple: takes the cloud's notices over HTTP/2 and hands them to a simulator. No key from Apple needed.
import { execFile } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http2";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Options for createCloud. `device` is a simulator's id, or "booted". */
export async function simulatorPush(device) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const file = join(tmpdir(), `wizelens-push-${process.pid}.json`);
      writeFileSync(file, body);
      execFile("xcrun", ["simctl", "push", device, String(req.headers["apns-topic"]), file], (e) => console.log(e ? `simulator: ${e.message}` : `simulator got: ${body}`));
      res.writeHead(200).end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { apnsKey: privateKey.export({ type: "pkcs8", format: "pem" }), apnsKeyId: "DEMO", apnsTeamId: "DEMO", apnsUrl: `http://127.0.0.1:${server.address().port}` };
}
