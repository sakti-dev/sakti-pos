import { createResource, createSignal } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import { getOutletReceiptHeader, saveOutletDetails } from "~/db/outlets";
import {
  getReceiptSettings,
  type ReceiptSettings,
  saveReceiptSettings,
} from "~/lib/hardware/receipt-settings";
import { createLogger } from "~/lib/utils";
import {
  BtnRow,
  CardDesc,
  CardTitle,
  FormGrid,
  FormGroup,
  FormInput,
  FormLabel,
  FormTextarea,
  SectionCard,
  ToggleRow,
} from "./primitives";

const log = createLogger({ domain: "PRINTER", module: "receipt-settings" });

/**
 * Pengaturan Struk — header/footer text + print toggles persisted on this
 * device (localStorage), plus the struk identity of the ACTIVE cabang
 * (nama/alamat di struk — synced outlet fields, prefilled with
 * "Nama Bisnis - Cabang", e.g. "Warmindo Titik Temu - Pusat").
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
      <FormGrid>
        <FormGroup fullWidth>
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
        <FormGroup fullWidth>
          <FormLabel>Alamat di Struk</FormLabel>
          <FormTextarea
            onInput={(e) => setReceiptAddressDraft(e.currentTarget.value)}
            placeholder="Alamat cabang"
            rows={2}
            value={receiptAddressDraft() ?? header()?.address ?? ""}
          />
        </FormGroup>
        <FormGroup fullWidth>
          <FormLabel>Teks Header Struk</FormLabel>
          <FormInput
            onInput={(e) => update({ headerText: e.currentTarget.value })}
            placeholder="Teks di atas struk"
            value={settings().headerText}
          />
        </FormGroup>
        <FormGroup fullWidth>
          <FormLabel>Teks Footer Struk</FormLabel>
          <FormInput
            onInput={(e) => update({ footerText: e.currentTarget.value })}
            placeholder="Terima kasih!"
            value={settings().footerText}
          />
        </FormGroup>
      </FormGrid>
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
