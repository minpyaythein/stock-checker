/// <reference types="vite/client" />

declare module 'cloudflare:test' {
  // Keep in sync with Env in src/types.ts (plus the migrations blob the
  // setup file applies).
  interface ProvidedEnv {
    DB: D1Database;
    ADMIN_USERNAME: string;
    ADMIN_PASSWORD: string;
    DISCORD_WEBHOOK_STOCK?: string;
    DISCORD_WEBHOOK_PRICE?: string;
    DISCORD_WEBHOOK_ERROR?: string;
    TEST_MIGRATIONS: D1Migration[];
  }
}

declare module '*.html' {
  const content: string;
  export default content;
}
