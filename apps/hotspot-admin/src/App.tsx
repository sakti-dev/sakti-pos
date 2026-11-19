import { createSignal, onSettled, Show } from "solid-js";

import { api, clearSession, getUser } from "./api";
import "./App.css";
import { Login } from "./pages/Login";
import { Tenants } from "./pages/Tenants";
import { Wizard } from "./pages/Wizard";

type View = { page: "tenants" } | { page: "wizard"; slug?: string };

const App = () => {
  const [authed, setAuthed] = createSignal<boolean | null>(null);
  const [view, setView] = createSignal<View>({ page: "tenants" });

  onSettled(() => {
    void api.me().then(setAuthed);
  });

  const route = () => {
    const hash = location.hash;
    if (hash.startsWith("#/wizard")) {
      return { page: "wizard" } as View;
    }
    const match = /^#\/t\/([a-z0-9-]+)$/u.exec(hash);
    if (match) {
      return { page: "wizard", slug: match[1] } as View;
    }
    return { page: "tenants" } as View;
  };

  window.addEventListener("hashchange", () => setView(route()));

  const logout = () => {
    clearSession();
    setAuthed(false);
    setView({ page: "tenants" });
  };

  return (
    <Show
      fallback={<Login onDone={() => setAuthed(true)} />}
      when={authed !== null && authed}
    >
      <Show fallback={<p style={{ padding: "40px" }}>Memuat…</p>} when={authed}>
        <div class="shell">
          <div class="topbar">
            <h1>UMKM Hotspot</h1>
            <div class="who">
              {getUser()?.name ?? getUser()?.email}
              <button class="link" onClick={logout}>
                keluar
              </button>
            </div>
          </div>
          <Show
            fallback={
              <Wizard
                onDone={() => setView({ page: "tenants" })}
                view={view()}
              />
            }
            when={view().page === "tenants"}
          >
            <Tenants
              onNew={() => setView({ page: "wizard" })}
              onUnauthenticated={() => setAuthed(false)}
            />
          </Show>
        </div>
      </Show>
    </Show>
  );
};

export default App;
