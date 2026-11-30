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

/** Staged editor state for one save. Absent id = insert. */
export interface DiningZoneDraft {
  readonly height: number;
  readonly id?: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface DiningTableDraft {
  readonly id?: string;
  readonly label: string;
  readonly seats: number;
  readonly shape: "circle" | "rect";
  readonly sortOrder: number;
  readonly x: number;
  readonly y: number;
  readonly zoneId?: string | null;
}

/** Commit the editor's staged layout in one transaction: removed rows
    soft-delete, new rows insert, changed rows update. */
export async function saveDiningLayout(
  zones: readonly DiningZoneDraft[],
  tables: readonly DiningTableDraft[]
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

    await applyZoneDrafts(tx, merchantId, now, existingZones, zones);
    await applyTableDrafts(tx, merchantId, now, existingTables, tables);
  });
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

async function applyZoneDrafts(
  tx: DiningTx,
  merchantId: string,
  now: string,
  existing: DiningZoneRow[],
  drafts: readonly DiningZoneDraft[]
): Promise<void> {
  const wanted = new Set(drafts.flatMap((d) => (d.id ? [d.id] : [])));
  await softDeleteRemoved(
    tx,
    TABLE.diningZones,
    existing.filter((row) => !wanted.has(row.id)),
    now
  );

  for (const draft of drafts) {
    const current = draft.id
      ? existing.find((r) => r.id === draft.id)
      : undefined;
    const unchanged =
      current != null &&
      current.name === draft.name &&
      current.sortOrder === draft.sortOrder &&
      current.x === draft.x &&
      current.y === draft.y &&
      current.width === draft.width &&
      current.height === draft.height;
    if (unchanged) {
      continue;
    }
    if (draft.id) {
      await tx
        .update(TABLE.diningZones)
        .set({
          name: draft.name,
          sortOrder: draft.sortOrder,
          x: draft.x,
          y: draft.y,
          width: draft.width,
          height: draft.height,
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
          x: draft.x,
          y: draft.y,
          width: draft.width,
          height: draft.height,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      await getSyncClient().enqueueChange(tx, {
        operation: "insert",
        rowId: row.id,
        table: TABLE.diningZones,
      });
    }
  }
}

async function applyTableDrafts(
  tx: DiningTx,
  merchantId: string,
  now: string,
  existing: DiningTableRow[],
  drafts: readonly DiningTableDraft[]
): Promise<void> {
  const wanted = new Set(drafts.flatMap((d) => (d.id ? [d.id] : [])));
  await softDeleteRemoved(
    tx,
    TABLE.diningTables,
    existing.filter((row) => !wanted.has(row.id)),
    now
  );

  for (const draft of drafts) {
    const current = draft.id
      ? existing.find((r) => r.id === draft.id)
      : undefined;
    const unchanged =
      current != null &&
      current.zoneId === (draft.zoneId ?? null) &&
      current.label === draft.label &&
      current.shape === draft.shape &&
      current.seats === draft.seats &&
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
          zoneId: draft.zoneId ?? null,
          label: draft.label,
          shape: draft.shape,
          seats: draft.seats,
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
          zoneId: draft.zoneId ?? null,
          label: draft.label,
          shape: draft.shape,
          seats: draft.seats,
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
