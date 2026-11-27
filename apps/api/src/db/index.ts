import { env } from "cloudflare:workers";
import {
  assets,
  categories,
  devices,
  merchants,
  orderItems,
  orders,
  outletProducts,
  outlets,
  products,
  registers,
  staff,
  syncBatchRequests,
  userMerchants,
  userSessions,
  users,
} from "@sync-contract/api-schema";
import { drizzle } from "drizzle-orm/libsql";

const schema = {
  assets,
  categories,
  devices,
  merchants,
  orderItems,
  orders,
  outletProducts,
  outlets,
  products,
  registers,
  staff,
  syncBatchRequests,
  userMerchants,
  userSessions,
  users,
};

// Force the pure-HTTP libsql variant: a `libsql://` URL makes the client
// open a persistent WebSocket in module scope, and that socket binds to the
// first request's I/O context — when that request is canceled (device
// timeout, rapid re-poll), every later DB call hangs with zero pending
// events and workerd cancels with 1101 "code had hung".
const businessDbUrl = (env.BUSINESS_TURSO_DATABASE_URL ?? "http://127.0.0.1:8080").replace(
  /^libsql:\/\//,
  "https://"
);

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

function makeDb(): DrizzleDb {
  return drizzle({
    connection: {
      url: businessDbUrl,
      authToken: env.BUSINESS_TURSO_AUTH_TOKEN || undefined,
    },
    schema,
  }) as DrizzleDb;
}

/**
 * The live drizzle instance. A workerd request context that dies mid-DB-call
 * (1102 CPU preemption, client disconnect) can leave the shared libsql
 * client's internal promise state permanently unsettled — every later
 * request on this isolate then hangs instantly with 1101 "code had hung"
 * until a redeploy. `resetDb()` swaps in a fresh client instead; the `db`
 * proxy below keeps every existing import and closure valid across the swap.
 */
let current: DrizzleDb = makeDb();

export function resetDb(): void {
  current = makeDb();
}

export const db = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const value = Reflect.get(current as object, prop);
    return typeof value === "function" ? value.bind(current) : value;
  },
});
