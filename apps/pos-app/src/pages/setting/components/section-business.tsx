import { createResource, createSignal, Show } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import { getMerchantProfile, saveMerchantProfile } from "~/db/merchants";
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
} from "./primitives";

const log = createLogger({
  domain: "SETTINGS",
  module: "business",
});

/**
 * Profil Bisnis — the active merchant's synced identity (name, phone,
 * email). Saving writes the merchant row; the sync outbox carries it to
 * every device. Address lives on outlets (per cabang), not here.
 */
export function SectionBusiness() {
  const [profile, { refetch }] = createResource(() => getMerchantProfile());
  const [saving, setSaving] = createSignal(false);

  const name = () => profile.latest?.name ?? "";
  const phone = () => profile.latest?.phone ?? "";
  const email = () => profile.latest?.email ?? "";

  const [nameDraft, setNameDraft] = createSignal<string>();
  const [phoneDraft, setPhoneDraft] = createSignal<string>();
  const [emailDraft, setEmailDraft] = createSignal<string>();

  const save = async () => {
    if (!profile.latest) {
      return;
    }
    const trimmedName = (nameDraft() ?? name()).trim();
    if (trimmedName.length === 0) {
      toast.error("Nama bisnis tidak boleh kosong");
      return;
    }
    setSaving(true);
    try {
      await saveMerchantProfile({
        name: trimmedName,
        phone: (phoneDraft() ?? phone()).trim() || null,
        email: (emailDraft() ?? email()).trim() || null,
      });
      log.info("business_profile_saved", { name: trimmedName });
      toast.success("Profil bisnis tersimpan");
      await refetch();
      setNameDraft(undefined);
      setPhoneDraft(undefined);
      setEmailDraft(undefined);
    } catch (error) {
      log.warn("business_profile_save_failed", { error: String(error) });
      toast.error("Gagal menyimpan profil bisnis");
    } finally {
      setSaving(false);
    }
  };

  const revert = () => {
    setNameDraft(undefined);
    setPhoneDraft(undefined);
    setEmailDraft(undefined);
  };

  return (
    <SectionCard>
      <div>
        <CardTitle>Profil Bisnis</CardTitle>
        <CardDesc>
          Identitas bisnis yang berlaku di semua cabang dan ikut tersinkron.
        </CardDesc>
      </div>
      <Show
        fallback={<p class="text-muted-foreground text-sm">Memuat…</p>}
        when={!profile.loading}
      >
        <Show
          fallback={
            <p class="text-muted-foreground text-sm">
              Tidak ada bisnis aktif — selesaikan onboarding dulu.
            </p>
          }
          when={profile.latest}
        >
          <FormGrid>
            <FormGroup>
              <FormLabel>Nama Bisnis</FormLabel>
              <FormInput
                onInput={(e) => setNameDraft(e.currentTarget.value)}
                placeholder="Nama bisnis"
                value={nameDraft() ?? name()}
              />
            </FormGroup>
            <FormGroup>
              <FormLabel>Nomor Telepon</FormLabel>
              <FormInput
                onInput={(e) => setPhoneDraft(e.currentTarget.value)}
                placeholder="Nomor telepon"
                type="tel"
                value={phoneDraft() ?? phone() ?? ""}
              />
            </FormGroup>
            <FormGroup>
              <FormLabel>Email</FormLabel>
              <FormInput
                onInput={(e) => setEmailDraft(e.currentTarget.value)}
                placeholder="Email bisnis"
                type="email"
                value={emailDraft() ?? email()}
              />
            </FormGroup>
          </FormGrid>
          <BtnRow>
            <Button
              disabled={saving()}
              look="outline"
              onClick={() => revert()}
              tone="neutral"
              type="button"
            >
              Batal
            </Button>
            <Button
              disabled={saving()}
              onClick={() => void save()}
              type="button"
            >
              {saving() ? "Menyimpan…" : "Simpan Perubahan"}
            </Button>
          </BtnRow>
        </Show>
      </Show>
    </SectionCard>
  );
}
