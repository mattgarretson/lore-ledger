import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './browser',
  workers: 2,
  // Every test has a server of its own, so tests from one file can be shared out too.
  fullyParallel: true,
  reporter: 'list',
  use: {
    // Every test is recorded in case it fails, and pictures of the page made that a fifth slower.
    // For those, run the one that failed again with --trace on.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false },
    screenshot: 'only-on-failure',
    // Exercise LAN read-only semantics without binding to the network.
    launchOptions: { args: ['--host-resolver-rules=MAP reader.test 127.0.0.1', '--no-proxy-server'] },
  },
});
