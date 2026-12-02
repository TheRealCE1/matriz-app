import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Cada usuario de prueba hashea con argon2; en equipos lentos (o en OneDrive) 5 s no alcanzan.
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
