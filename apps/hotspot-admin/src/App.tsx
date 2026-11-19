import { Loading } from "solid-js";

import { Router } from "./router";
import "./App.css";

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
