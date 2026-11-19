import {
  createRouter,
  useNavigate,
  type RouteSectionProps,
} from "@solidjs/router";
import { Match, onSettled, Show, Switch } from "solid-js";

import "./App.css";

import { api, clearSession, getUser } from "./api";
import { authed, checkSession, setAuthed } from "./auth";
import { Login } from "./pages/Login";
import { Tenants } from "./pages/Tenants";
import { Wizard } from "./pages/Wizard";

if (
  typeof document !== "undefined" &&
  !document.querySelector('link[rel="icon"]')
) {
  const icon = document.createElement("link");
  icon.rel = "icon";
  icon.href = "/console/favicon.svg";
  document.head.appendChild(icon);
}

function LogoutButton() {
  const navigate = useNavigate();
  return (
    <button
      class="link"
      onClick={() => {
        clearSession();
        setAuthed(false);
        navigate("/login");
      }}
    >
      keluar
    </button>
  );
}

/**
 * Official guard pattern (docs → Protected routes): a LAYOUT route that
 * shows its children only when the session is verified. It wraps ONLY the
 * protected routes — /login is never guarded, so no redirect loop.
 */
const RequireAuth = (props: RouteSectionProps) => {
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

const RedirectToLogin = (props: { navigate: (path: string) => void }) => {
  onSettled(() => props.navigate("/login"));
  return <p class="hint">Mengarahkan ke halaman login…</p>;
};

const NotFound = () => (
  <div>
    <h2>404</h2>
    <p class="hint">
      Halaman tidak ditemukan. <a href="/console/">Kembali ke daftar warung</a>.
    </p>
  </div>
);

const routes = [
  { path: "/login", component: Login },
  {
    path: "/",
    component: RequireAuth,
    children: [
      { path: "/", component: Tenants },
      { path: "/wizard", component: Wizard },
      { path: "/t/:slug", component: Wizard },
    ],
  },
  { path: "*404", component: NotFound },
];

/** Router root — boot the session check INSIDE the render owner. */
export default function App() {
  return (
    <Router>
      {(props) => {
        onSettled(checkSession);
        return props.children;
      }}
    </Router>
  );
}

// browser history + wrangler assets not_found_handling=SPA: deep links like
// /admin/login serve the app entry, the router reads the real URL
const Router = createRouter({
  routes,
  base: "/console",
});
