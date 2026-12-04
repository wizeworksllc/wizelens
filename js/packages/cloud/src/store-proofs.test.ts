import { afterEach, expect, it } from "vitest";
import { optionsFromArgs } from "./cli-args.js";
import type { Cloud } from "./server.js";
import { startCloud } from "./test/cloud.js";

let cloud: Cloud | undefined;
afterEach(async () => void (await cloud?.close()));

it("serves each store's proof file exactly, with no redirect", async () => {
  let url: string;
  ({ cloud, url } = await startCloud({ storeProofs: { "openai-apps-challenge": "tok_123", "glama.json": '{"claim":"glama_claim_1"}' } }));
  const openai = await fetch(`${url}/.well-known/openai-apps-challenge`, { redirect: "manual" });
  expect(openai.status).toBe(200);
  expect(openai.headers.get("content-type")).toContain("text/plain");
  expect(await openai.text()).toBe("tok_123");
  const glama = await fetch(`${url}/.well-known/glama.json`);
  expect(glama.headers.get("content-type")).toContain("application/json");
  expect(await glama.json()).toEqual({ claim: "glama_claim_1" });
  expect((await fetch(`${url}/.well-known/google-connected-apps`)).status).toBe(404);
});

it("reads the proofs from the environment, and refuses a name it does not know", () => {
  const env = { WIZELENS_CLOUD_STORE_PROOFS: '{"google-connected-apps":{"token":"g"}}' };
  expect(optionsFromArgs([], env)).toMatchObject({ storeProofs: { "google-connected-apps": '{"token":"g"}' } });
  expect(() => optionsFromArgs([], { WIZELENS_CLOUD_STORE_PROOFS: '{"passwd":"x"}' })).toThrow(/not one of/);
  expect(() => optionsFromArgs([], { WIZELENS_CLOUD_STORE_PROOFS: "nope" })).toThrow(/JSON object/);
});
