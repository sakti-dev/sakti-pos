import {
  createEffect,
  createResource,
  createSignal,
  For,
  Show,
} from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import {
  listOutletDetails,
  type OutletDetails,
  saveOutletDetails,
} from "~/db/outlets";
import { currentOutletId, currentUserRole } from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";
import { CardDesc, CardTitle, SectionCard } from "./primitives";

const log = createLogger({ domain: "SETTINGS", module: "branches" });

interface BranchDraft {
  address: string;
  name: string;
  receiptAddress: string;
  receiptName: string;
}

/** Per-branch editor with local drafts — Simpan enables only when dirty. */
function BranchEditor(props: {
  readonly branch: OutletDetails;
  readonly isActive: boolean;
  readonly onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = createSignal<BranchDraft>({
    address: props.branch.address ?? "",
    name: props.branch.name,
    receiptAddress: props.branch.receiptAddress ?? "",
    receiptName: props.branch.receiptName ?? "",
  });
  const [saving, setSaving] = createSignal(false);
  const [open, setOpen] = createSignal(false);

  const dirty = (): boolean =>
    draft().name.trim() !== props.branch.name ||
    draft().address.trim() !== (props.branch.address ?? "") ||
    draft().receiptName.trim() !== (props.branch.receiptName ?? "") ||
    draft().receiptAddress.trim() !== (props.branch.receiptAddress ?? "");

  const set = (patch: Partial<BranchDraft>): void => {
    setDraft({ ...draft(), ...patch });
  };

  const save = async (): Promise<void> => {
    if (!dirty() || saving()) {
      return;
    }
    setSaving(true);
    try {
      await saveOutletDetails({
        address: draft().address.trim(),
        id: props.branch.id,
        name: draft().name.trim(),
        receiptAddress: draft().receiptAddress.trim() || null,
        receiptName: draft().receiptName.trim() || null,
      });
      log.info("branch_saved", { outlet_id: props.branch.id });
      toast.success(`${props.branch.name} tersimpan`);
      await props.onSaved();
    } catch (error) {
      log.warn("branch_save_failed", {
        error: String(error),
        outlet_id: props.branch.id,
      });
      toast.error("Gagal menyimpan cabang");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      class="rounded-xl border border-border bg-muted"
      data-testid={`branch-${props.branch.id}`}
    >
      {/* Accordion header */}
      <button
        aria-expanded={open()}
        class="flex w-full select-none items-center gap-3 p-4 text-left"
        data-testid={`branch-header-${props.branch.id}`}
        onClick={() => setOpen(!open())}
        type="button"
      >
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="truncate font-semibold text-body-sm text-foreground">
              {props.branch.name}
            </span>
            <Show when={props.isActive}>
              <span
                class="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 font-medium text-caption-sm text-primary dark:bg-accent dark:text-primary"
                data-testid={`branch-active-${props.branch.id}`}
              >
                Aktif
              </span>
            </Show>
          </div>
          <Show when={props.branch.address}>
            <div class="mt-0.5 truncate text-caption text-muted-foreground">
              {props.branch.address}
            </div>
          </Show>
        </div>
        <svg
          aria-hidden="true"
          class={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
            open() ? "rotate-180" : ""
          }`}
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          viewBox="0 0 24 24"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {/* Expanded form */}
      <Show when={open()}>
        <div class="flex flex-col gap-3 border-border border-t px-4 py-3">
          <label class="flex flex-col gap-1">
            <span class="font-medium text-caption-sm text-muted-foreground">
              Nama Cabang
            </span>
            <input
              class="h-[42px] rounded-xl border border-border bg-card px-3.5 font-[inherit] text-body-sm text-foreground outline-none transition-shadow duration-200 focus:border-primary/30 focus:ring-2 focus:ring-primary/10"
              data-testid={`branch-name-${props.branch.id}`}
              onInput={(e) => set({ name: e.currentTarget.value })}
              value={draft().name}
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="font-medium text-caption-sm text-muted-foreground">
              Alamat
            </span>
            <textarea
              class="rounded-xl border border-border bg-card px-3.5 py-2 font-[inherit] text-body-sm text-foreground outline-none transition-shadow duration-200 focus:border-primary/30 focus:ring-2 focus:ring-primary/10"
              data-testid={`branch-address-${props.branch.id}`}
              onInput={(e) => set({ address: e.currentTarget.value })}
              rows={2}
              value={draft().address}
            />
          </label>
          <p class="font-semibold text-caption-sm text-muted-foreground uppercase">
            Struk
          </p>
          <label class="flex flex-col gap-1">
            <span class="text-caption text-muted-foreground">
              Nama di struk (kosong = nama cabang)
            </span>
            <input
              class="h-[42px] rounded-xl border border-border bg-card px-3.5 font-[inherit] text-body-sm text-foreground outline-none transition-shadow duration-200 focus:border-primary/30 focus:ring-2 focus:ring-primary/10"
              data-testid={`branch-receipt-name-${props.branch.id}`}
              onInput={(e) => set({ receiptName: e.currentTarget.value })}
              placeholder="mis. Bu Tanti — Sukajadi"
              value={draft().receiptName}
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-caption text-muted-foreground">
              Alamat di struk (kosong = alamat cabang)
            </span>
            <textarea
              class="rounded-xl border border-border bg-card px-3.5 py-2 font-[inherit] text-body-sm text-foreground outline-none transition-shadow duration-200 focus:border-primary/30 focus:ring-2 focus:ring-primary/10"
              data-testid={`branch-receipt-address-${props.branch.id}`}
              onInput={(e) => set({ receiptAddress: e.currentTarget.value })}
              rows={2}
              value={draft().receiptAddress}
            />
          </label>
          <Button
            data-testid={`branch-save-${props.branch.id}`}
            disabled={!dirty() || saving()}
            onClick={() => void save()}
            type="button"
          >
            {saving() ? "Menyimpan…" : "Simpan Perubahan"}
          </Button>
        </div>
      </Show>
    </div>
  );
}

/** Cabang — owner-only per-outlet editing (name, address, struk fields).
    Lives below Profil Bisnis on the business settings view. */
export function SectionBranches() {
  const role = currentUserRole() ?? "cashier";
  const [branches, { refetch }] = createResource(() => listOutletDetails());
  const activeOutletId = currentOutletId();

  // Query failure lands here — without logging it, the section silently
  // renders the empty state and looks like a data problem.
  createEffect(() => {
    const error = branches.error;
    if (error) {
      log.warn("list_failed", { error: String(error) });
    }
  });

  if (role !== "owner") {
    return null;
  }

  return (
    <SectionCard>
      <div>
        <CardTitle>Cabang</CardTitle>
        <CardDesc>
          Nama, alamat, dan tampilan struk per cabang — tersinkron ke semua
          perangkat.
        </CardDesc>
      </div>
      <div class="flex flex-col gap-2" data-testid="branch-list">
        <Show
          fallback={<p class="text-muted-foreground text-sm">Memuat cabang…</p>}
          when={branches()}
        >
          {(list) => (
            <Show
              fallback={
                <p class="text-muted-foreground text-sm">
                  Belum ada cabang aktif.
                </p>
              }
              when={list().length > 0}
            >
              <For each={list()}>
                {(branch) => (
                  <BranchEditor
                    branch={branch}
                    isActive={branch.id === activeOutletId}
                    onSaved={async () => {
                      await refetch();
                    }}
                  />
                )}
              </For>
            </Show>
          )}
        </Show>
      </div>
    </SectionCard>
  );
}
