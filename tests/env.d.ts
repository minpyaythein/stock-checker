/// <reference types="vite/client" />

declare module 'cloudflare:test' {
  interface ProvidedEnv {
    DB: D1Database;
    ADMIN_PASSWORD: string;
    DISCORD_WEBHOOK_URL: string;
    TEST_MIGRATIONS: D1Migration[];
  }
}

declare module '*.html' {
  const content: string;
  export default content;
}
