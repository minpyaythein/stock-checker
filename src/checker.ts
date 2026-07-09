import { decideAlerts } from './alerts';
import { countConsecutiveFailures, getLatestOkSnapshot, insertSnapshot, listActiveProducts } from './db';
import { sendDiscordAlerts } from './discord';
import { extract } from './extract';
import { fetchPage } from './fetcher';
import type { Env, NewSnapshot, Product, Snapshot } from './types';

export async function checkProduct(env: Env, product: Product): Promise<Snapshot> {
  const fetched = await fetchPage(product.url);
  let next: NewSnapshot;
  if (!fetched.ok) {
    next = {
      product_id: product.id,
      price: null,
      currency: null,
      in_stock: null,
      status: 'fetch_error',
      extraction_method: null,
      error_message: fetched.error,
    };
  } else {
    const ex = extract(fetched.html, product.url);
    const hasData = ex.price !== undefined || ex.inStock !== undefined;
    next = {
      product_id: product.id,
      price: ex.price ?? null,
      currency: ex.currency ?? null,
      in_stock: ex.inStock === undefined ? null : ex.inStock ? 1 : 0,
      status: hasData ? 'ok' : 'no_data',
      extraction_method: ex.methods.length > 0 ? ex.methods.join(',') : null,
      error_message: null,
    };
  }

  // Read the comparison baseline BEFORE inserting the new snapshot.
  const prevOk = await getLatestOkSnapshot(env.DB, product.id);
  const inserted = await insertSnapshot(env.DB, next);
  const failures = await countConsecutiveFailures(env.DB, product.id);
  const alerts = decideAlerts(prevOk, inserted, failures);
  if (env.DISCORD_WEBHOOK_URL) {
    await sendDiscordAlerts(env.DISCORD_WEBHOOK_URL, product, alerts);
  }
  return inserted;
}

/** Sequential on purpose: one outbound request at a time is the polite stagger from the spec. */
export async function runAllChecks(env: Env): Promise<void> {
  const products = await listActiveProducts(env.DB);
  for (const product of products) {
    try {
      await checkProduct(env, product);
    } catch (err) {
      console.error(`check failed for product ${product.id} (${product.url}):`, err);
    }
  }
}
