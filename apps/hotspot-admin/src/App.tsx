import { Loading } from "solid-js";

import { Router } from "./router";
import { checkSession } from "./auth";
import "./App.css";

// boot: module scope on purpose — a plain async fetch + global signal, no
// lifecycle context needed (the previous onSettled-in-root-layout version
// silently never ran and left the app stuck on "Memuat…")
checkSession();

if (
  typeof document !== "undefined" &&
  !document.querySelector('link[rel="icon"]')
) {
  const icon = document.createElement("link");
  icon.rel = "icon";
  icon.href = "/console/favicon.svg";
  document.head.appendChild(icon);
}

export default function App() {
  return (
    <Router>
      {(props) => {
        return (
          <Loading fallback={<main class="shell">Memuat…</main>}>
            {props.children}
          </Loading>
        );
      }}
    </Router>
  );
}
