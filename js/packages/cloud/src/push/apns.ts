// Apple Push Notification service: HTTP/2 with a token signed by the team's .p8 key. No SDK: it is one request.
import { createPrivateKey, type KeyObject, sign } from "node:crypto";
import { type ClientHttp2Session, connect } from "node:http2";
import type { PushDevice } from "../repo/push.js";

export interface ApnsOptions {
  /** The .p8 key's text. */
  key: string;
  keyId: string;
  teamId: string;
  /** The app's bundle id. */
  topic: string;
  /** Tests point it at a local server. Default: Apple's, by the device's build. */
  url?: string;
}

export interface PushNote {
  payload: Record<string, unknown>;
  /** Notes with the same id replace each other on the device. At most 64 bytes. */
  collapseId?: string;
  /** Apple drops the note when the device stays off this long. */
  expiresMs: number;
}

/** "gone": the app was removed, so forget the device. */
export type PushOutcome = "sent" | "gone" | "failed";

/** Apple refuses a token older than an hour, and a new one more often than every 20 minutes. */
const TOKEN_MS = 40 * 60_000;
const TIMEOUT_MS = 10_000;
const GONE = new Set(["BadDeviceToken", "Unregistered", "ExpiredToken"]);
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** An environment variable often holds the key on one line, with "\n" typed out. */
export function apnsKeyOf(text: string): KeyObject {
  try {
    const key = createPrivateKey(text.replaceAll("\\n", "\n"));
    if (key.asymmetricKeyType === "ec") return key;
  } catch {
    // Said below, without the key's text.
  }
  throw new Error("WIZELENS_CLOUD_APNS_KEY must be the text of an APNs .p8 key from the Apple Developer site.");
}

function post(session: ClientHttp2Session, headers: Record<string, string>, body: string): Promise<{ status: number; reason: string }> {
  return new Promise((resolve, reject) => {
    const req = session.request(headers);
    let [status, text] = [0, ""];
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error("Apple did not answer in time.")));
    req.on("response", (h) => (status = Number(h[":status"])));
    req.setEncoding("utf8").on("data", (c: string) => (text += c));
    req.on("error", reject);
    req.on("end", () => {
      const reason = /"reason"\s*:\s*"(\w+)"/.exec(text)?.[1] ?? "";
      resolve({ status, reason });
    });
    req.end(body);
  });
}

export class Apns {
  readonly #key: KeyObject;
  #token: { text: string; atMs: number } | undefined;
  readonly #sessions = new Map<string, ClientHttp2Session>();

  constructor(private readonly o: ApnsOptions) {
    this.#key = apnsKeyOf(o.key);
  }

  #bearer(now: number): string {
    if (this.#token && now - this.#token.atMs < TOKEN_MS) return this.#token.text;
    const head = `${b64({ alg: "ES256", kid: this.o.keyId })}.${b64({ iss: this.o.teamId, iat: Math.floor(now / 1000) })}`;
    const text = `${head}.${sign("sha256", Buffer.from(head), { key: this.#key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
    this.#token = { text, atMs: now };
    return text;
  }

  /** One kept connection per host; Apple asks for that. It never holds the process open. */
  #session(host: string): ClientHttp2Session {
    const open = this.#sessions.get(host);
    if (open && !open.closed && !open.destroyed) return open;
    const session = connect(host);
    const drop = () => void (this.#sessions.get(host) === session && this.#sessions.delete(host));
    session.on("error", drop).on("close", drop).on("goaway", drop);
    session.unref();
    this.#sessions.set(host, session);
    return session;
  }

  async send(d: PushDevice, n: PushNote): Promise<PushOutcome> {
    const now = Date.now();
    const host = this.o.url ?? (d.sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
    const headers = {
      ":method": "POST",
      ":path": `/3/device/${d.token}`,
      authorization: `bearer ${this.#bearer(now)}`,
      "apns-topic": this.o.topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor((now + n.expiresMs) / 1000)),
      ...(n.collapseId ? { "apns-collapse-id": n.collapseId } : {}),
    };
    try {
      const { status, reason } = await post(this.#session(host), headers, JSON.stringify(n.payload));
      if (status === 200) return "sent";
      if (status === 410 || GONE.has(reason)) return "gone";
      console.error(`[wizelens-cloud] Apple refused a notice: ${status} ${reason}`);
    } catch (err) {
      console.error("[wizelens-cloud] could not reach Apple for a notice:", err instanceof Error ? err.message : err);
    }
    return "failed";
  }

  close(): void {
    for (const s of this.#sessions.values()) s.destroy();
    this.#sessions.clear();
  }
}
