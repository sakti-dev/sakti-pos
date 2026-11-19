import { createSignal } from "solid-js";

import { api } from "./api";

/**
 * Module-level auth signal shared by the route guard and the login page.
 * null = not yet checked, false = checked & unauthenticated, true = in.
 */
const [authed, setAuthed] = createSignal<boolean | null>(null);

/** Run once at boot — ONLY a verified 200 counts as authenticated. */
function checkSession(): void {
  void api.me().then((inSession) => {
    console.info("[admin-debug] session check →", inSession ? "in" : "out");
    setAuthed(inSession);
  });
}

export { authed, setAuthed, checkSession };
