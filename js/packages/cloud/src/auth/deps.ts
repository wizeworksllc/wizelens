import type { StripeDeps } from "../billing/stripe-plugin.js";
import type { SignupMode } from "../config.js";
import type { Db } from "../db/db.js";
import type { Mailer } from "../mail/mailer.js";
import type { AuthSecret } from "./secret.js";

/** What the Better Auth setup needs from the cloud. */
export interface AuthDeps {
  db: Db;
  /** The cloud's own origin, for links and passkeys, for example https://lens.example.com. */
  publicUrl: string;
  /** Another origin agents use for MCP only (`--mcp-url`), for example https://mcp.wizelens.com. */
  mcpUrl?: string;
  /** Origins allowed to send changes: the public one (and its 127.0.0.1 twin for a local default). */
  trustedOrigins: string[];
  /** Identity provider origins the cloud may fetch OIDC settings from (`--sso-origins`). */
  ssoOrigins: string[];
  secrets: AuthSecret[];
  signup: SignupMode;
  mailer: Mailer;
  /** The first account's one-time token: null once an account exists. */
  setup: { token(): string | null; done(): void };
  checkPwned: boolean;
  retentionDays: number;
  /** Billing is on (a Stripe key): plans limit features and retention. Off: everything is unlimited. */
  billingOn: boolean;
  /** The Stripe plugin's client, secret, prices, and plan sync, when billing is on. */
  stripe?: StripeDeps;
  /** For tests: fetches a client's metadata document (CIMD). Default: the public-address-only fetch. */
  fetchClientMetadata?: (input: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>;
}

/** A link into the dashboard. Tokens go in the hash, so they never reach a server log. */
export const appLink = (deps: Pick<AuthDeps, "publicUrl">, route: string, token: string): string =>
  `${deps.publicUrl}/_wizelens/#/${route}?token=${encodeURIComponent(token)}`;
