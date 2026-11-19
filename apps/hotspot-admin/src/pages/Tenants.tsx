import { createSignal, For, onSettled, Show } from "solid-js";

import { api, clearSession } from "../api";

export const Tenants = (props: {
  onNew: () => void;
  /** session died mid-session (401) — hand control back to the login page */
  onUnauthenticated: () => void;
}) => {
  const [outcome, setOutcome] = createSignal<Awaited<
    ReturnType<typeof api.listTenants>
  > | null>(null); // null = loading
  const load = () => {
    setOutcome(null);
    void api.listTenants().then((result) => {
      if (result.status === 401) {
        clearSession();
        props.onUnauthenticated();
        return;
      }
      setOutcome(result);
    });
  };
  onSettled(load);

  const tenants = () =>
    outcome()?.status === 200 ? (outcome()?.tenants ?? []) : [];
  const failed = () => outcome() !== null && outcome()?.status !== 200;

  return (
    <div>
      <div class="row" style={{ "justify-content": "space-between" }}>
        <h2 style={{ margin: 0 }}>Warung</h2>
        <button onClick={props.onNew}>+ Warung baru</button>
      </div>
      <Show fallback={<p class="hint">Memuat…</p>} when={outcome() !== null}>
        <Show
          fallback={
            <div>
              <p class="error">
                Gagal memuat daftar warung
                {(outcome()?.error ?? "").length > 0
                  ? `: ${outcome()?.error}`
                  : "."}
              </p>
              <button class="secondary" onClick={load} type="button">
                Coba lagi
              </button>
            </div>
          }
          when={!failed()}
        >
          <Show
            fallback={
              <p class="hint">
                Belum ada warung. Klik "Warung baru" untuk onboarding pertama.
              </p>
            }
            when={tenants().length > 0}
          >
            <For each={tenants()}>
              {(tenant) => (
                <div class="card">
                  <h3>{tenant.name}</h3>
                  <div class="meta">
                    /{tenant.slug} · template {tenant.templateId} ·{" "}
                    {tenant.status}
                  </div>
                  <div class="row">
                    <a href={`#/t/${tenant.slug}`}>
                      <button class="secondary">Atur onboarding</button>
                    </a>
                  </div>
                </div>
              )}
            </For>
          </Show>
        </Show>
      </Show>
    </div>
  );
};
