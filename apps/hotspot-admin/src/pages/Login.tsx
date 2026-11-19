import { createSignal, onSettled, Show } from "solid-js";

import { api } from "../api";

/** Google Identity Services callback shape (minimal). */
interface GoogleIdApi {
  accounts: {
    id: {
      initialize(params: {
        callback: (response: { credential: string }) => void;
        client_id: string;
      }): void;
      renderButton(parent: HTMLElement, options: Record<string, string>): void;
    };
  };
}

export const Login = (props: { onDone: () => void }) => {
  const [mode, setMode] = createSignal<"login" | "register">("login");
  const [email, setEmail] = createSignal("");
  const [name, setName] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let googleHost: HTMLDivElement | undefined;

  const submit = async (event: Event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const fail =
      mode() === "login"
        ? await api.login(email(), password())
        : await api.register(email(), name(), password());
    setBusy(false);
    if (fail) {
      setError(fail);
      return;
    }
    props.onDone();
  };

  onSettled(() => {
    // GIS script may not be in the served HTML — inject if absent
    const ensureGoogle = async (): Promise<GoogleIdApi | null> => {
      if ((window as unknown as { google?: GoogleIdApi }).google) {
        return (window as unknown as { google?: GoogleIdApi }).google ?? null;
      }
      if (!document.querySelector('script[src*="accounts.google.com/gsi"]')) {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        document.head.appendChild(script);
      }
      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const google = (window as unknown as { google?: GoogleIdApi }).google;
        if (google) {
          return google;
        }
      }
      return null;
    };
    void api.publicConfig().then(async (clientId) => {
      const google = await ensureGoogle();
      if (!(clientId && google)) {
        return;
      }
      google.accounts.id.initialize({
        callback: async (response) => {
          setError((await api.google(response.credential)) ?? "");
          if (!error()) {
            props.onDone();
          }
        },
        client_id: clientId,
      });
      if (googleHost) {
        google.accounts.id.renderButton(googleHost, {
          size: "large",
          text: "signin_with",
          width: "280",
        });
      }
    });
  });

  return (
    <div class="shell">
      <h1 style={{ "font-size": "26px" }}>UMKM Hotspot</h1>
      <p class="hint">Dasbor platform voucher WiFi untuk warung.</p>
      <div class="card">
        <h3>{mode() === "login" ? "Masuk" : "Daftar"}</h3>
        <form onSubmit={submit}>
          <Show when={mode() === "register"}>
            <label for="name">Nama</label>
            <input
              id="name"
              onInput={(e) => setName(e.currentTarget.value)}
              value={name()}
            />
          </Show>
          <label for="email">Email</label>
          <input
            autocomplete="email"
            id="email"
            onInput={(e) => setEmail(e.currentTarget.value)}
            required
            type="email"
            value={email()}
          />
          <label for="password">Password</label>
          <input
            autocomplete={
              mode() === "login" ? "current-password" : "new-password"
            }
            id="password"
            minlength={8}
            onInput={(e) => setPassword(e.currentTarget.value)}
            required
            type="password"
            value={password()}
          />
          <Show when={error()}>
            <p class="error">{error()}</p>
          </Show>
          <div class="row">
            <button disabled={busy()} type="submit">
              {busy() ? "…" : mode() === "login" ? "Masuk" : "Daftar"}
            </button>
            <button
              class="secondary"
              onClick={() => setMode(mode() === "login" ? "register" : "login")}
              type="button"
            >
              {mode() === "login" ? "Buat akun baru" : "Sudah punya akun"}
            </button>
          </div>
        </form>
        <div class="divider">atau</div>
        <div ref={googleHost} />
        <p class="hint">Login Google pakai akun yang sama dengan Sakti POS.</p>
      </div>
    </div>
  );
};
