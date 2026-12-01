import { useNavigate, useSearchParams } from "@solidjs/router";
import { invoke } from "@tauri-apps/api/core";
import { createSyncClient } from "baresync/tauri";
import { createMemo, createSignal, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { toast } from "solid-sonner";
import { SafeAreaShell } from "~/components/layout/safe-area-shell";
import { Numpad, PinDots, SuccessOverlay } from "~/components/pin";
import { setSyncClient, syncNow } from "~/lib/api/sync";
import {
  ApiError,
  createMerchant,
  createOutlet,
  getCurrentCloudStaff,
} from "~/lib/auth/cloud";
import { ensureOwnerStaff } from "~/lib/auth/owner-staff";
import {
  login as loginWithPin,
  setOutletContext,
  setScope,
} from "~/lib/auth/session";
import { markStartupComplete } from "~/lib/auth/startup";
import { AuthStorage } from "~/lib/auth/storage";
import type { Region } from "~/lib/data/regions";
import { fleetTelemetryHeaders } from "~/lib/fleet";
import { createLogger } from "~/lib/utils";
import { StepMerchant } from "./components/step-merchant";
import {
  isPhoneValid,
  normalizePhone,
  StepOutlet,
} from "./components/step-outlet";
import { StepPreferences } from "./components/step-preferences";
import { WizardShell } from "./components/wizard-shell";
import { INITIAL_ONBOARDING_FORM, type OnboardingForm } from "./types";

const onboardingLogger = createLogger({
  domain: "AUTH",
  module: "onboarding",
});

const TOTAL_STEPS = 4;

const STEP_META = [
  {
    title: "Profil Bisnis",
    subtitle: "Beri tahu kami nama dan jenis usaha Anda untuk memulai.",
  },
  {
    title: "Setelan Cabang & Lokasi",
    subtitle: "Atur cabang utama dan lokasi usaha Anda.",
  },
  {
    title: "Setelan Kasir Cepat",
    subtitle: "Sedikit preferensi sebelum Anda mulai berjualan.",
  },
  { title: "Buat PIN", subtitle: "Buat PIN 6 digit untuk keamanan akun Anda." },
] as const;

const PREFS_STORAGE_KEY = "sakti-pos:onboarding-prefs";

async function persistChargeConfig(
  form: OnboardingForm,
  logger: ReturnType<typeof createLogger>,
  hasOutlet: boolean
) {
  if (!hasOutlet) {
    return;
  }
  try {
    const { saveChargeConfig } = await import("~/db/outlets");
    await saveChargeConfig({
      useTax: form.use_tax,
      taxPercentage: form.tax_percentage ?? 0,
      useServiceCharge: false,
      serviceChargePercentage: 0,
    });
  } catch (err) {
    logger.warn("charge_config_save_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function savePreferences(form: OnboardingForm) {
  localStorage.setItem(
    PREFS_STORAGE_KEY,
    JSON.stringify({
      business_type: form.business_type,
      initial_cash: form.initial_cash,
      tax_percentage: form.tax_percentage,
      use_tax: form.use_tax,
    })
  );
}

function resolveInitialStep(
  merchantId: string | null,
  outletId: string | null
): number {
  if (merchantId && outletId) {
    return 4;
  }
  if (merchantId) {
    return 2;
  }
  return 1;
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const merchantIdFromQuery =
    typeof searchParams.merchantId === "string"
      ? searchParams.merchantId
      : null;
  const outletIdFromQuery =
    typeof searchParams.outletId === "string" ? searchParams.outletId : null;

  const [form, setForm] = createStore<OnboardingForm>({
    ...INITIAL_ONBOARDING_FORM,
  });
  const [step, setStep] = createSignal(
    resolveInitialStep(merchantIdFromQuery, outletIdFromQuery)
  );
  const [nameInvalid, setNameInvalid] = createSignal(false);
  const [phoneInvalid, setPhoneInvalid] = createSignal(false);
  const [regionInvalid, setRegionInvalid] = createSignal(false);
  const [selectedRegionName, setSelectedRegionName] = createSignal<
    string | undefined
  >();
  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal("");
  const [createdMerchantId, setCreatedMerchantId] = createSignal<string | null>(
    merchantIdFromQuery
  );
  const [createdOutletId, setCreatedOutletId] = createSignal<string | null>(
    outletIdFromQuery
  );
  const [pin, setPin] = createSignal("");
  const [pinConfirm, setPinConfirm] = createSignal("");
  const [showSuccess, setShowSuccess] = createSignal(false);
  const [pinError, setPinError] = createSignal("");
  const [pinStep, setPinStep] = createSignal<"first" | "confirm">("first");

  const stepIndex = () => step() - 1;
  const meta = () => STEP_META[stepIndex()];
  const isNameValid = () => form.merchant_name.trim().length >= 3;
  const isRegionValid = () => form.subdistrict_id.length > 0;
  const pinComplete = () =>
    pinStep() === "confirm" && pinConfirm().length === 6;
  const pinLabel = () =>
    pinStep() === "first" ? "Masukkan PIN" : "Konfirmasi PIN";

  const canProceed = createMemo(() => {
    switch (step()) {
      case 1:
        return isNameValid();
      case 2:
        return (
          form.outlet_name.trim().length > 0 &&
          isPhoneValid(form.outlet_phone) &&
          isRegionValid()
        );
      case 3:
        return true;
      case 4:
        return pinComplete();
      default:
        return false;
    }
  });

  function back() {
    if (submitting()) {
      return;
    }
    setError("");
    setNameInvalid(false);
    setPhoneInvalid(false);
    setRegionInvalid(false);
    setPinError("");
    if (step() === 4 && pinStep() === "confirm") {
      setPinStep("first");
      setPinConfirm("");
      return;
    }
    if (step() > 1) {
      setStep((s) => s - 1);
    } else {
      navigate("/auth/register");
    }
  }

  function handleRegionSelect(region: Region) {
    setForm("subdistrict_id", region.id);
    setForm("timezone", region.timezone);
    setSelectedRegionName(region.name);
    setRegionInvalid(false);
  }

  // ── Step 1: Create merchant ───────────────────────────────────────
  async function handleCreateMerchant() {
    if (submitting()) {
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const merchant = await createMerchant(form.merchant_name.trim());
      setCreatedMerchantId(merchant.id);
      onboardingLogger.info("merchant_created", { merchantId: merchant.id });
      setStep(2);
    } catch (err) {
      onboardingLogger.error("create_merchant_failed", err, {
        name: form.merchant_name.trim(),
      });
      setError(err instanceof ApiError ? err.message : "Gagal membuat bisnis");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Step 2: Create outlet ─────────────────────────────────────────
  async function handleCreateOutlet() {
    const merchantId = createdMerchantId();
    if (!merchantId || submitting()) {
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const result = await createOutlet(
        merchantId,
        form.outlet_name.trim(),
        form.raw_street_address.trim() || undefined
      );
      setOutletContext(
        result.id,
        result.merchantId,
        result.register?.id,
        result.timezone
      );
      setCreatedOutletId(result.id);
      onboardingLogger.info("outlet_created", {
        outletId: result.id,
        merchantId,
      });

      // Check if owner staff already exists
      const { getOwnerStaff } = await import("~/db/staff");
      const existingOwner = await getOwnerStaff(merchantId);
      if (existingOwner) {
        onboardingLogger.info("owner_staff_exists", { merchantId });
        // Skip PIN setup, go to preferences then finish
        setStep(3);
        return;
      }

      setStep(3);
    } catch (err) {
      onboardingLogger.error("create_outlet_failed", err, { merchantId });
      setError(err instanceof ApiError ? err.message : "Gagal membuat outlet");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Step 4: PIN setup ────────────────────────────────────────────
  function handlePinDigit(digit: string) {
    if (submitting()) {
      return;
    }
    const current = pinStep() === "first" ? pin() : pinConfirm();
    if (current.length >= 6) {
      return;
    }

    if (pinStep() === "first") {
      setPin(current + digit);
      if (current.length + 1 === 6) {
        // Auto-advance to confirm
        setTimeout(() => {
          setPinStep("confirm");
        }, 200);
      }
    } else {
      setPinConfirm(current + digit);
    }
  }

  function handlePinBackspace() {
    if (pinStep() === "first") {
      setPin(pin().slice(0, -1));
    } else {
      if (pinConfirm().length === 0) {
        setPinStep("first");
        return;
      }
      setPinConfirm(pinConfirm().slice(0, -1));
    }
  }

  /** Ensure the owner staff row exists — idempotent across onboarding retries (a failed sync used to duplicate it). */
  async function createOwnerStaffRow(merchantId: string): Promise<boolean> {
    if (pin().length !== 6 || pin() !== pinConfirm()) {
      return true; // no PIN step — nothing to create here
    }
    const session = await (await import("~/lib/auth/cloud")).getSession();
    const ownerName = session.user?.name || "Owner";
    try {
      const result = await ensureOwnerStaff({
        merchantId,
        outletId: createdOutletId() ?? undefined,
        ownerName,
        pin: pin(),
      });
      if (result.created) {
        onboardingLogger.info("owner_staff_created", {
          merchantId,
          staffId: result.staffId,
        });
      } else {
        onboardingLogger.info("owner_staff_exists", {
          merchantId,
          staffId: result.staffId,
        });
      }
      return true;
    } catch (err) {
      onboardingLogger.error("owner_staff_create_failed", err, { merchantId });
      setError(
        err instanceof Error ? err.message : "Gagal membuat staff owner"
      );
      setSubmitting(false);
      return false;
    }
  }

  /** Log in with the PIN still in memory after the sync pulled the staff row. */
  async function loginOwnerAfterSync(merchantId: string): Promise<void> {
    if (pin().length !== 6 || pin() !== pinConfirm()) {
      return;
    }
    const cloudStaff = await getCurrentCloudStaff(merchantId);
    if (cloudStaff.staff) {
      await loginWithPin(cloudStaff.staff.id, pin());
    }
  }

  // ── Final submit (after Step 4) ───────────────────────────────────
  async function submit() {
    if (submitting()) {
      return;
    }
    const merchantId = createdMerchantId();
    if (!merchantId) {
      setError("Data bisnis tidak ditemukan");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      // Save preferences to localStorage (pending future DB schema)
      savePreferences({ ...form });

      // Set scope early so SyncClientProvider initializes the sync client
      setScope(merchantId);

      // Initialize sync client imperatively (createEffect is async, we need it now)
      const syncClient = createSyncClient({ scopeId: merchantId, invoke });
      setSyncClient(syncClient);
      // Telemetry headers ALWAYS — a token-less device must stay visible
      // in the fleet view (F6), it just can't authenticate yet.
      const telemetry = await fleetTelemetryHeaders();
      const sessionToken = await AuthStorage.getToken();
      await syncClient.setHeaders({
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
        ...telemetry,
      });

      // If PIN was set, create staff. The owner typed this PIN themselves —
      // it is their final PIN, and the flow logs in with the in-memory PIN
      // below so the PIN gate never appears.
      const ownerStaffCreated = await createOwnerStaffRow(merchantId);
      if (!ownerStaffCreated) {
        return;
      }

      await syncNow();

      // The outlet's server-side invariants (default wallets) were just
      // pulled down with this sync — mark its startup handshake complete so
      // the router gate goes straight to the dashboard instead of flashing
      // the preparing screen after "Mulai Berjualan".
      const completedOutletId = createdOutletId() ?? outletIdFromQuery;
      if (completedOutletId) {
        markStartupComplete(completedOutletId);
      }

      // Log in with the PIN still in memory: the sync has pulled the staff
      // row, so the local verify succeeds and the router gate passes.
      await loginOwnerAfterSync(merchantId);

      // Persist the tax preference to the outlet row now that the first
      // sync has pulled the outlet row into the local DB.
      await persistChargeConfig(
        { ...form },
        onboardingLogger,
        Boolean(createdOutletId() ?? outletIdFromQuery)
      );

      onboardingLogger.info("onboarding_complete", {
        merchantId,
        outletId: createdOutletId(),
      });

      toast.success("Onboarding selesai. Selamat berjualan! 🚀");
      // Same transition language as the PIN login success screen.
      setShowSuccess(true);
      setTimeout(() => navigate("/", { replace: true }), 1200);
    } catch (err) {
      onboardingLogger.error("onboarding_failed", err, { merchantId });
      setSubmitting(false);
      setError(
        err instanceof ApiError ? err.message : "Gagal menyelesaikan onboarding"
      );
      toast.error("Gagal menyimpan. Coba lagi.");
    }
  }

  async function handlePrimary() {
    if (step() === 1) {
      await handleCreateMerchant();
      return;
    }
    if (step() === 2) {
      await handleCreateOutlet();
      return;
    }
    if (step() === 3) {
      setStep(4);
      return;
    }
    if (step() === 4) {
      // Validate PIN match
      if (pin() !== pinConfirm()) {
        setPinError("PIN tidak cocok");
        setPinConfirm("");
        setPinStep("first");
        setPin("");
        return;
      }
      await submit();
    }
  }

  return (
    <SafeAreaShell class="bg-background" data-ssgoi-transition="/onboarding">
      <WizardShell
        canProceed={canProceed()}
        onBack={back}
        onNext={handlePrimary}
        step={step()}
        submitLabel={step() === TOTAL_STEPS ? "Mulai Berjualan 🚀" : undefined}
        submitting={submitting()}
        subtitle={meta().subtitle}
        title={meta().title}
        total={TOTAL_STEPS}
      >
        <Show when={error()}>
          <div class="mx-auto mb-4 max-w-md rounded-lg bg-destructive/10 px-3 py-2 text-center text-destructive text-sm">
            {error()}
          </div>
        </Show>

        <Show when={step() === 1}>
          <StepMerchant
            businessType={form.business_type}
            name={form.merchant_name}
            nameInvalid={nameInvalid()}
            onBusinessTypeChange={(v) => setForm("business_type", v)}
            onNameChange={(v) => {
              setForm("merchant_name", v);
              if (nameInvalid() && v.trim().length >= 3) {
                setNameInvalid(false);
              }
            }}
          />
        </Show>

        <Show when={step() === 2}>
          <StepOutlet
            onOutletNameChange={(v) => setForm("outlet_name", v)}
            onOutletPhoneChange={(v) => {
              setForm("outlet_phone", normalizePhone(v));
              if (phoneInvalid() && isPhoneValid(normalizePhone(v))) {
                setPhoneInvalid(false);
              }
            }}
            onRegionSelect={handleRegionSelect}
            onStreetAddressChange={(v) => setForm("raw_street_address", v)}
            outletName={form.outlet_name}
            outletPhone={form.outlet_phone}
            phoneInvalid={phoneInvalid()}
            rawStreetAddress={form.raw_street_address}
            regionInvalid={regionInvalid()}
            selectedLabel={selectedRegionName()}
            subdistrictId={form.subdistrict_id}
          />
        </Show>

        <Show when={step() === 3}>
          <StepPreferences
            initialCash={form.initial_cash}
            onInitialCashChange={(v) => setForm("initial_cash", v)}
            onTaxPercentageChange={(v) =>
              setForm("tax_percentage", Math.min(100, Math.max(0, v)))
            }
            onUseTaxChange={(v) => setForm("use_tax", v)}
            taxPercentage={form.tax_percentage}
            useTax={form.use_tax}
          />
        </Show>

        <Show when={step() === 4}>
          <div class="flex flex-col items-center gap-5">
            <div class="text-center text-muted-foreground text-sm">
              {pinLabel()}
            </div>
            <PinDots
              hasError={!!pinError()}
              length={(pinStep() === "first" ? pin() : pinConfirm()).length}
            />
            <Show when={pinError()}>
              <div class="text-center text-danger text-sm">{pinError()}</div>
            </Show>
            <Numpad
              disabled={submitting()}
              onBackspace={handlePinBackspace}
              onDigit={handlePinDigit}
            />
          </div>
        </Show>
      </WizardShell>
      <SuccessOverlay
        show={showSuccess()}
        subtitle="Mengalihkan ke dashboard..."
        title="Siap berjualan!"
      />
    </SafeAreaShell>
  );
}
