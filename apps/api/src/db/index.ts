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

export const db = drizzle({
  connection: {
    url: businessDbUrl,
    authToken: env.BUSINESS_TURSO_AUTH_TOKEN || undefined,
  },
  schema,
});
