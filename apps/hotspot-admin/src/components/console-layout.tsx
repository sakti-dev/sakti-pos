import { useNavigate } from "@solidjs/router";
import { Match, onSettled, Show, Switch } from "solid-js";

import { api, clearSession, getUser } from "../api";
import { authed, setAuthed } from "../auth";

function LogoutButton() {
  const navigate = useNavigate();
  return (
    <button
      class="link"
      onClick={() => {
        clearSession();
        setAuthed(false);
        navigate("/console/login");
      }}
    >
      keluar
    </button>
  );
}

const RedirectToLogin = (props: { navigate: (path: string) => void }) => {
  onSettled(() => props.navigate("/console/login"));
  return <p class="hint">Mengarahkan ke halaman login…</p>;
};

/**
 * Official guard pattern (docs → Protected routes): the console layout route
 * shows its children only when the session is verified. It never wraps
 * /login, so there is no redirect loop.
 */
export const ConsoleLayout = (props: { children?: import("@solidjs/web").JSX.Element }) => {
  const navigate = useNavigate();
  return (
    <Switch>
      <Match when={authed() === null}>
        <p class="hint">Memuat…</p>
      </Match>
      <Match when={authed() === false}>
        <RedirectToLogin navigate={navigate} />
      </Match>
      <Match when={authed() === true}>
        <div class="topbar">
          <h1>UMKM Hotspot</h1>
          <div class="who">
            {getUser()?.name ?? getUser()?.email}
            <LogoutButton />
          </div>
        </div>
        {props.children}
      </Match>
    </Switch>
  );
};
