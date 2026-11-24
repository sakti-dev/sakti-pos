import { createSignal } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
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
  SectionCard,
  ToggleRow,
} from "./primitives";

const log = createLogger({ domain: "PRINTER", module: "receipt-settings" });

/**
 * Pengaturan Struk — REAL settings persisted on this device
 * (localStorage `umkm:receipt-settings`) and read by the thermal-print
 * formatters. Header/footer shape the printed struk; Cetak Otomatis
 * gates the auto-print after a payment is approved.
 */
export function SectionReceipt() {
  const [settings, setSettings] = createSignal(getReceiptSettings());
  const [saving, setSaving] = createSignal(false);

  const update = (patch: Partial<ReceiptSettings>): void => {
    const next = { ...settings(), ...patch };
    setSettings(next);
    saveReceiptSettings(next);
  };

  const save = () => {
    setSaving(true);
    try {
      saveReceiptSettings(settings());
      log.info("receipt_settings_saved");
      toast.success("Pengaturan struk tersimpan");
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
          onClick={() => update(getReceiptSettings())}
          tone="neutral"
          type="button"
        >
          Batal
        </Button>
        <Button disabled={saving()} onClick={() => save()} type="button">
          Simpan Perubahan
        </Button>
      </BtnRow>
    </SectionCard>
  );
}
