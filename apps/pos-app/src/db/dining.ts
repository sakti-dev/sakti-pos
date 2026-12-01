import dayjs from "dayjs";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import { currentMerchantId, currentOutletId } from "~/lib/auth/session";
import { db, TABLE } from "./index";

type DiningZoneRow = typeof TABLE.diningZones.$inferSelect;
type DiningTableRow = typeof TABLE.diningTables.$inferSelect;
type OrderRow = typeof TABLE.orders.$inferSelect;
/** The tx handle handed to the sync write transaction (same object the
    db's transaction callback receives). */
type DiningTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const liveZonesWhere = (merchantId: string) =>
  and(
    eq(TABLE.diningZones.merchantId, merchantId),
    isNull(TABLE.diningZones.deletedAt)
  );

const liveTablesWhere = (merchantId: string) =>
  and(
    eq(TABLE.diningTables.merchantId, merchantId),
    isNull(TABLE.diningTables.deletedAt)
  );

/** Live zones, display order. */
export async function listDiningZones(): Promise<DiningZoneRow[]> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    return [];
  }
  return await db
    .select()
    .from(TABLE.diningZones)
    .where(liveZonesWhere(merchantId))
    .orderBy(asc(TABLE.diningZones.sortOrder), asc(TABLE.diningZones.id));
}

/** Live tables, display order. */
export async function listDiningTables(): Promise<DiningTableRow[]> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    return [];
  }
  return await db
    .select()
    .from(TABLE.diningTables)
    .where(liveTablesWhere(merchantId))
    .orderBy(asc(TABLE.diningTables.sortOrder), asc(TABLE.diningTables.id));
}

/** Staged editor state for one save. Absent id = insert. `key` is the
    editor's staged identity; tables reference their zone by that key and
    the save resolves it to the real id (existing or newly inserted). */
export interface DiningZoneSave {
  readonly id?: string;
  readonly key: string;
  readonly name: string;
  readonly sortOrder: number;
}

export interface DiningTableSave {
  readonly id?: string;
  readonly key: string;
  /** Staged zone key — resolved to dining_zones.id by this save. */
  readonly zoneKey: string | null;
  readonly label: string;
  readonly shape: "circle" | "rect" | "rect_portrait";
  readonly sortOrder: number;
  readonly x: number;
  readonly y: number;
}

async function softDeleteRemoved(
  tx: DiningTx,
  table: typeof TABLE.diningZones | typeof TABLE.diningTables,
  removed: readonly { id: string }[],
  now: string
): Promise<void> {
  for (const row of removed) {
    await tx
      .update(table)
      .set({ deletedAt: now, updatedAt: now, isSynced: false })
      .where(eq(table.id, row.id));
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table,
    });
  }
}

/** Commit the editor's staged layout in one transaction: removed rows
    soft-delete, new rows insert, changed rows update, and every table's
    staged zone key resolves to the real zone id. */
export async function saveDiningLayout(
  zones: readonly DiningZoneSave[],
  tables: readonly DiningTableSave[]
): Promise<void> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    throw new Error("saveDiningLayout: no active merchant");
  }
  const now = dayjs().toISOString();

  await getSyncClient().writeTransaction(db, async (tx) => {
    const existingZones = await tx
      .select()
      .from(TABLE.diningZones)
      .where(liveZonesWhere(merchantId));
    const existingTables = await tx
      .select()
      .from(TABLE.diningTables)
      .where(liveTablesWhere(merchantId));

    // key → id for zones that already exist
    const zoneIdByKey = new Map<string, string>();
    for (const draft of zones) {
      if (draft.id) {
        zoneIdByKey.set(draft.key, draft.id);
      }
    }

    const wantedZoneIds = new Set(zones.flatMap((z) => (z.id ? [z.id] : [])));
    await softDeleteRemoved(
      tx,
      TABLE.diningZones,
      existingZones.filter((row) => !wantedZoneIds.has(row.id)),
      now
    );

    for (const draft of zones) {
      const current = draft.id
        ? existingZones.find((r) => r.id === draft.id)
        : undefined;
      const unchanged =
        current != null &&
        current.name === draft.name &&
        current.sortOrder === draft.sortOrder;
      if (unchanged) {
        continue;
      }
      if (draft.id) {
        await tx
          .update(TABLE.diningZones)
          .set({
            name: draft.name,
            sortOrder: draft.sortOrder,
            updatedAt: now,
            isSynced: false,
          })
          .where(eq(TABLE.diningZones.id, draft.id));
        await getSyncClient().enqueueChange(tx, {
          operation: "update",
          rowId: draft.id,
          table: TABLE.diningZones,
        });
      } else {
        const [row] = await tx
          .insert(TABLE.diningZones)
          .values({
            merchantId,
            name: draft.name,
            sortOrder: draft.sortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        zoneIdByKey.set(draft.key, row.id);
        await getSyncClient().enqueueChange(tx, {
          operation: "insert",
          rowId: row.id,
          table: TABLE.diningZones,
        });
      }
    }

    const wantedTableIds = new Set(
      tables.flatMap((t) => (t.id ? [t.id] : []))
    );
    await softDeleteRemoved(
      tx,
      TABLE.diningTables,
      existingTables.filter((row) => !wantedTableIds.has(row.id)),
      now
    );

    for (const draft of tables) {
      const zoneId = draft.zoneKey
        ? (zoneIdByKey.get(draft.zoneKey) ?? null)
        : null;
      const current = draft.id
        ? existingTables.find((r) => r.id === draft.id)
        : undefined;
      const unchanged =
        current != null &&
        current.zoneId === zoneId &&
        current.label === draft.label &&
        current.shape === draft.shape &&
        current.x === draft.x &&
        current.y === draft.y &&
        current.sortOrder === draft.sortOrder;
      if (unchanged) {
        continue;
      }
      if (draft.id) {
        await tx
          .update(TABLE.diningTables)
          .set({
            zoneId,
            label: draft.label,
            shape: draft.shape,
            x: draft.x,
            y: draft.y,
            sortOrder: draft.sortOrder,
            updatedAt: now,
            isSynced: false,
          })
          .where(eq(TABLE.diningTables.id, draft.id));
        await getSyncClient().enqueueChange(tx, {
          operation: "update",
          rowId: draft.id,
          table: TABLE.diningTables,
        });
      } else {
        const [row] = await tx
          .insert(TABLE.diningTables)
          .values({
            merchantId,
            zoneId,
            label: draft.label,
            shape: draft.shape,
            x: draft.x,
            y: draft.y,
            sortOrder: draft.sortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await getSyncClient().enqueueChange(tx, {
          operation: "insert",
          rowId: row.id,
          table: TABLE.diningTables,
        });
      }
    }
  });
}

/** One held tab on the board. */
export interface DiningTab {
  readonly billRequested: boolean;
  /** customerName, else note, else order number — whatever identifies the tab. */
  readonly label: string;
  readonly orderId: string;
  readonly totalMinorUnits: number;
}

/** Live board state for one table. */
export interface DiningTableBoard {
  readonly billRequested: boolean;
  readonly tabCount: number;
  readonly tabs: readonly DiningTab[];
  readonly totalMinorUnits: number;
}

const tabLabel = (row: OrderRow): string =>
  row.customerName?.trim() || row.note?.trim() || row.orderNumber;

/** The board is DERIVED from live drafts — no table status column. One
    table may carry several tabs (friends sit together, pay apart); paid
    and cancelled tabs leave the board automatically. */
export async function getTableBoardState(): Promise<
  Map<string, DiningTableBoard>
> {
  const outletId = currentOutletId();
  if (!outletId) {
    return new Map();
  }
  const rows: OrderRow[] = await db
    .select()
    .from(TABLE.orders)
    .where(
      and(
        eq(TABLE.orders.outletId, outletId),
        eq(TABLE.orders.status, "draft"),
        isNull(TABLE.orders.deletedAt)
      )
    );

  const board = new Map<string, DiningTableBoard>();
  for (const row of rows) {
    if (!row.tableId) {
      continue;
    }
    const prev = board.get(row.tableId);
    const tab: DiningTab = {
      billRequested: row.billRequestedAt != null,
      label: tabLabel(row),
      orderId: row.id,
      totalMinorUnits: row.totalMinorUnits,
    };
    board.set(row.tableId, {
      billRequested: (prev?.billRequested ?? false) || tab.billRequested,
      tabCount: (prev?.tabCount ?? 0) + 1,
      tabs: [...(prev?.tabs ?? []), tab],
      totalMinorUnits: (prev?.totalMinorUnits ?? 0) + row.totalMinorUnits,
    });
  }
  return board;
}

/** "Minta bill" flag: stamps bill_requested_at on a held tab (clears
    when the cashier retracts). The tab stays a draft — paying clears the
    seat naturally when the draft becomes preparing. */
export async function setBillRequested(
  orderId: string,
  requested: boolean
): Promise<void> {
  const now = dayjs().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    await tx
      .update(TABLE.orders)
      .set({
        billRequestedAt: requested ? now : null,
        isSynced: false,
        updatedAt: now,
      })
      .where(eq(TABLE.orders.id, orderId));
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: orderId,
      table: TABLE.orders,
    });
  });
}

/** Draft tabs sitting on one table — the board's tap-through list. */
export async function getTabsForTable(
  tableId: string
): Promise<readonly DiningTab[]> {
  const board = await getTableBoardState();
  return board.get(tableId)?.tabs ?? [];
}
