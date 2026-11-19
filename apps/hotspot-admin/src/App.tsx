import {
  createRouter,
  hashHistory,
  type RouteSectionProps,
} from "@solidjs/router";
import { onSettled, Switch, Match } from "solid-js";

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
  icon.href = "/admin/favicon.svg";
  document.head.appendChild(icon);
}

/** Layout chrome + auth gate for the protected pages. */
const Shell = (props: { children?: import("@solidjs/web").JSX.Element }) => {
  const navigate = useNavigate();
  onSettled(() => {
    void api.me().then((inSession) => {
      if (!inSession) {
        setAuthed(false);
        navigate("/login");
      }
    });
  });
  return (
    <Switch>
      <Match when={authed() === null}>
        <p class="hint">Memuat…</p>
      </Match>
      <Match when={authed() === false}>
        <p class="hint">Sesi berakhir — mengarahkan ke halaman login…</p>
      </Match>
      <Match when={authed() === true}>
        <div class="topbar">
          <h1>UMKM Hotspot</h1>
          <div class="who">
            {getUser()?.name ?? getUser()?.email}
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
          </div>
        </div>
        {props.children}
      </Match>
    </Switch>
  );
};

import { useNavigate } from "@solidjs/router";

const TenantsPage = () => (
  <Shell>
    <Tenants />
  </Shell>
);

const WizardPage = () => (
  <Shell>
    <Wizard />
  </Shell>
);

const routes = [
  { path: "/login", component: Login },
  { path: "/", component: TenantsPage },
  { path: "/wizard", component: WizardPage },
  { path: "/t/:slug", component: WizardPage },
  { path: "*404", component: NotFound },
];

function NotFound() {
  return (
    <Shell>
      <h2>404</h2>
      <p class="hint">
        Halaman tidak ditemukan. <a href="/">Kembali ke daftar warung</a>.
      </p>
    </Shell>
  );
}

// hash history: static assets only ever serve /admin/ — deep links can't 404
const Router = createRouter({
  routes,
  base: "/admin",
  history: hashHistory(),
});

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
