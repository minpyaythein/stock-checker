import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    test: {
      deps: { optimizer: { ssr: { enabled: true, include: ['node-html-parser'] } } },
      setupFiles: ['./tests/apply-migrations.ts'],
      poolOptions: {
        workers: {
          singleWorker: true,
          wrangler: { configPath: './wrangler.toml' },
          miniflare: {
            modulesRules: [{ type: 'Text' as const, include: ['**/*.html'] }],
            bindings: {
              TEST_MIGRATIONS: migrations,
              ADMIN_USERNAME: 'test-user',
              ADMIN_PASSWORD: 'test-password',
              DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/test',
            },
          },
        },
      },
    },
  };
});
