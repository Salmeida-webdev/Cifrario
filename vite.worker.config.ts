import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CIFRARIO_D1_DATABASE_ID;

if (!accountId || !databaseId) {
  throw new Error("Defina CLOUDFLARE_ACCOUNT_ID e CIFRARIO_D1_DATABASE_ID antes do build da API.");
}

export default defineConfig({
  plugins: [
    cloudflare({
      config: {
        name: "cifrario-api",
        main: "./worker/index.ts",
        compatibility_date: "2026-11-28",
        compatibility_flags: ["nodejs_compat"],
        account_id: accountId,
        d1_databases: [
          {
            binding: "DB",
            database_name: "cifrario-db",
            database_id: databaseId,
          },
        ],
      },
    }),
  ],
  build: { outDir: "dist/worker", emptyOutDir: true },
});
