import { defineConfig } from "vitest/config";

// PGlite runs in-process, and on a busy Windows runner a parity test takes up to 30 s, so 60 s still only catches a hang.
export default defineConfig({ test: { testTimeout: 60_000, hookTimeout: 60_000 } });
