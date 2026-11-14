import { Loading } from "solid-js";

import { Router } from "./router";

import "./App.css";

// The portal is a utility flow, not a marketing page: no nav, no footer.
// Each screen (landing scan, claim) owns its own header and wordmark.
export default function App() {
  return (
    <Router>
      {(props) => (
        <Loading
          fallback={<main class="mx-auto max-w-xl px-6 py-16">Memuat…</main>}
        >
          <main class="mx-auto w-full max-w-xl px-6 pb-16">
            {props.children}
          </main>
        </Loading>
      )}
    </Router>
  );
}
