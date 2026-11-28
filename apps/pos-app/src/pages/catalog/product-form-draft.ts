/**
 * Cross-navigation state for the product form's variant round-trip.
 *
 * Navigating to the variant form unmounts the product form page, so its
 * whole state is snapshotted here; on return (a pending attach exists)
 * the snapshot is restored and the newly created group is attached.
 * Kept in module scope on purpose: it survives route changes but dies
 * with the session — never persisted.
 */
export interface ProductFormDraft {
  attachedGroups: Record<string, boolean>;
  categoryId: string;
  initialQty: string;
  name: string;
  photo: unknown;
  price: string;
  recipeRows: unknown[];
  stockMode: "unlimited" | "limited";
  threshold: string;
}

let draft: ProductFormDraft | null = null;
let pendingAttach: string | null = null;

export function saveProductFormDraft(snapshot: ProductFormDraft): void {
  draft = snapshot;
}

export function peekProductFormDraft(): ProductFormDraft | null {
  return draft;
}

export function takeProductFormDraft(): ProductFormDraft | null {
  const taken = draft;
  draft = null;
  return taken;
}

export function setPendingAttach(groupId: string): void {
  pendingAttach = groupId;
}

export function takePendingAttach(): string | null {
  const taken = pendingAttach;
  pendingAttach = null;
  return taken;
}
