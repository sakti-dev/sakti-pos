import { createSignal, For, onSettled, Show } from "solid-js";

import { api } from "../api";

export const Tenants = (props: { onNew: () => void }) => {
  const [tenants, setTenants] = createSignal<
    Awaited<ReturnType<typeof api.listTenants>>
  >(null, { equals: false });
  const load = () => {
    void api.listTenants().then(setTenants);
  };
  onSettled(load);

  return (
    <div>
      <div class="row" style={{ "justify-content": "space-between" }}>
        <h2 style={{ margin: 0 }}>Warung</h2>
        <button onClick={props.onNew}>+ Warung baru</button>
      </div>
      <Show fallback={<p class="hint">Memuat…</p>} when={tenants() !== null}>
        <Show
          fallback={
            <p class="hint">
              Belum ada warung. Klik "Warung baru" untuk onboarding pertama.
            </p>
          }
          when={(tenants() ?? []).length > 0}
        >
          <For each={tenants() ?? []}>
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
    </div>
  );
};
