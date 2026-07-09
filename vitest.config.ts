import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    test: {
      setupFiles: ['./tests/apply-migrations.ts'],
      poolOptions: {
        workers: {
          singleWorker: true,
          wrangler: { configPath: './wrangler.toml' },
          miniflare: {
            bindings: {
              TEST_MIGRATIONS: migrations,
              ADMIN_PASSWORD: 'test-password',
              DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/test',
            },
          },
        },
      },
      workspace: [
        {
          extends: 'vitest.config.ts',
          test: {
            name: 'workers',
            include: ['tests/**/*.test.ts', '!tests/extract-jsonld.test.ts'],
          },
        },
        {
          test: {
            name: 'node',
            include: ['tests/extract-jsonld.test.ts'],
            environment: 'node',
          },
        },
      ],
    },
  };
});
