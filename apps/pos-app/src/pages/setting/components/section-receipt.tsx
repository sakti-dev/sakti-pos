import { createResource, createSignal, For } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import { getOutletReceiptHeader, saveOutletDetails } from "~/db/outlets";
import { formatReceiptText } from "~/lib/hardware/receipt-print";
import {
  getReceiptSettings,
  type ReceiptSettings,
  saveReceiptSettings,
} from "~/lib/hardware/receipt-settings";
import type { CompletedOrder } from "~/lib/sales/types";
import { createLogger } from "~/lib/utils";
import {
  BtnRow,
  CardDesc,
  CardTitle,
  FormGroup,
  FormInput,
  FormLabel,
  FormTextarea,
  SectionCard,
  ToggleRow,
} from "./primitives";

const log = createLogger({ domain: "PRINTER", module: "receipt-settings" });

/** Fixed sample order so the preview shows a realistic struk. */
const SAMPLE_ORDER: CompletedOrder = {
  change: 2000,
  createdAt: Date.now(),
  id: "TX-20261125-001",
  lines: [
    {
      category: "",
      imageAssetId: null,
      lineId: "sample-1",
      modifiers: [],
      name: "Kopi Susu Gula Aren",
      price: 18_000,
      productId: "sample-product",
      qty: 1,
    },
    {
      category: "",
      imageAssetId: null,
      lineId: "sample-2",
      modifiers: [],
      name: "Roti Bakar Cokelat",
      price: 12_000,
      productId: "sample-product-2",
      qty: 1,
    },
  ],
  paid: 30_000,
  payment: { method: "cash" },
  serviceCharge: 0,
  serviceChargeRate: 0,
  subtotal: 30_000,
  tax: 0,
  taxRate: 0,
  total: 30_000,
};

/** One ESC/POS-markup line → styled text (center/bold aware). */
function PreviewLine(props: { readonly line: string }) {
  const centered = () => props.line.startsWith("[C]");
  const bold = () => props.line.includes("<b>");
  const text = () =>
    (centered() ? props.line.slice(3) : props.line).replaceAll(/<\/?b>/g, "");
  return (
    <div
      classList={{
        "text-center": centered(),
        "font-bold": bold(),
      }}
    >
      {text() || "\u00A0"}
    </div>
  );
}

/**
 * Pengaturan Struk — header/footer text + print toggles persisted on this
 * device (localStorage), plus the struk identity of the ACTIVE cabang
 * (nama/alamat di struk — synced outlet fields, prefilled with
 * "Nama Bisnis - Cabang", e.g. "Warmindo Titik Temu - Pusat"). A live
 * 58 mm paper preview renders the same text the thermal formatter emits.
 */
export function SectionReceipt() {
  const [settings, setSettings] = createSignal(getReceiptSettings());
  const [header, { refetch: refetchHeader }] = createResource(() =>
    getOutletReceiptHeader()
  );
  const [saving, setSaving] = createSignal(false);

  const update = (patch: Partial<ReceiptSettings>): void => {
    const next = { ...settings(), ...patch };
    setSettings(next);
    saveReceiptSettings(next);
  };

  const [receiptNameDraft, setReceiptNameDraft] = createSignal<string>();
  const [receiptAddressDraft, setReceiptAddressDraft] = createSignal<string>();

  /** The exact text the printer would receive, rebuilt on every draft
      change (drafts win over the saved outlet fields). */
  const previewText = () =>
    formatReceiptText(SAMPLE_ORDER, settings(), {
      address: receiptAddressDraft() ?? header()?.address ?? "",
      name: receiptNameDraft() ?? header()?.name ?? "",
    }).split("\n");

  const save = async () => {
    setSaving(true);
    try {
      saveReceiptSettings(settings());
      // Struk identity — per ACTIVE cabang (synced outlet fields). Only
      // written when the user actually changed them from the derived default.
      const headerData = header();
      if (headerData?.outletName) {
        const nameDraft = receiptNameDraft();
        const addressDraft = receiptAddressDraft();
        const nameChanged =
          nameDraft !== undefined &&
          nameDraft.trim() !== headerData.name.trim();
        const addressChanged =
          addressDraft !== undefined &&
          addressDraft.trim() !== (headerData.address ?? "").trim();
        if (nameChanged || addressChanged) {
          await saveOutletDetails({
            address: headerData.outletAddress ?? "",
            id: headerData.outletId,
            name: headerData.outletName,
            receiptAddress:
              addressChanged && addressDraft
                ? addressDraft.trim()
                : headerData.receiptAddress,
            receiptName:
              nameChanged && nameDraft
                ? nameDraft.trim()
                : headerData.receiptName,
          });
          log.info("receipt_identity_saved", {
            outlet_id: headerData.outletId,
          });
        }
      }
      log.info("receipt_settings_saved");
      toast.success("Pengaturan struk tersimpan");
      await refetchHeader();
    } catch (error) {
      log.warn("receipt_settings_save_failed", { error: String(error) });
      toast.error("Gagal menyimpan pengaturan struk");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard>
      <div>
        <CardTitle>Pengaturan Struk</CardTitle>
        <CardDesc>
          Kustomisasi struk yang dicetak otomatis setelah pembayaran.
        </CardDesc>
      </div>
      <div class="grid items-start gap-6 lg:grid-cols-[auto_420px] lg:justify-start">
        {/* Thermal paper preview — always white/black, like real 58 mm paper. */}
        <div class="flex flex-col items-center gap-1.5">
          <p class="font-medium text-caption-sm text-muted-foreground uppercase">
            Preview
          </p>
          <div
            class="w-[256px] rounded-sm bg-white px-3 py-4 font-mono text-[11px] text-black leading-[1.5] shadow-lg"
            data-testid="receipt-preview"
          >
            <For each={previewText()}>
              {(line) => <PreviewLine line={line} />}
            </For>
          </div>
          <p class="text-caption text-muted-foreground">58 mm · contoh struk</p>
        </div>
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-4">
            <FormGroup>
              <FormLabel>Nama di Struk</FormLabel>
              <FormInput
                onInput={(e) => setReceiptNameDraft(e.currentTarget.value)}
                placeholder={
                  header()
                    ? `${header()?.merchantName} - ${header()?.outletName}`
                    : "Nama Bisnis - Cabang"
                }
                value={receiptNameDraft() ?? header()?.name ?? ""}
              />
            </FormGroup>
            <FormGroup>
              <FormLabel>Alamat di Struk</FormLabel>
              <FormTextarea
                onInput={(e) => setReceiptAddressDraft(e.currentTarget.value)}
                placeholder="Alamat cabang"
                rows={2}
                value={receiptAddressDraft() ?? header()?.address ?? ""}
              />
            </FormGroup>
            <FormGroup>
              <FormLabel>Teks Header Struk</FormLabel>
              <FormTextarea
                onInput={(e) => update({ headerText: e.currentTarget.value })}
                placeholder="Teks di atas struk"
                rows={2}
                value={settings().headerText}
              />
            </FormGroup>
            <FormGroup>
              <FormLabel>Teks Footer Struk</FormLabel>
              <FormTextarea
                onInput={(e) => update({ footerText: e.currentTarget.value })}
                placeholder="Terima kasih!"
                rows={3}
                value={settings().footerText}
              />
            </FormGroup>
          </div>
          <ToggleRow
            checked={settings().autoPrint}
            desc="Cetak struk secara otomatis setelah pembayaran disetujui."
            onChange={(checked) => update({ autoPrint: checked })}
            title="Cetak Otomatis"
          />
          <ToggleRow
            checked={settings().showTax}
            desc="Tampilkan rincian pajak pada struk."
            last
            onChange={(checked) => update({ showTax: checked })}
            title="Tampilkan Pajak"
          />
        </div>
      </div>
      <BtnRow>
        <Button
          disabled={saving()}
          look="outline"
          onClick={() => {
            setReceiptNameDraft(undefined);
            setReceiptAddressDraft(undefined);
            update(getReceiptSettings());
          }}
          tone="neutral"
          type="button"
        >
          Batal
        </Button>
        <Button disabled={saving()} onClick={() => void save()} type="button">
          {saving() ? "Menyimpan…" : "Simpan Perubahan"}
        </Button>
      </BtnRow>
    </SectionCard>
  );
}
