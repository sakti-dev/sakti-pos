import { createSignal } from "solid-js";

import { api } from "./api";

/**
 * Module-level auth signal shared by the route guard and the login page.
 * null = not yet checked, false = checked & unauthenticated, true = in.
 */
const [authed, setAuthed] = createSignal<boolean | null>(null);

/** Boot check — ONLY a verified 200 counts as authenticated. Deliberately
 * NOT wrapped in onSettled/lifecycle APIs: it is called at module scope,
 * where a plain async call works but lifecycle hooks do not (the turnkey
 * client build renders Memuat… forever without this). */
function checkSession(): void {
  void api.me().then((inSession) => {
    console.info("[admin-debug] session check →", inSession ? "in" : "out");
    setAuthed(inSession);
  });
}

checkSession();

export { authed, setAuthed, checkSession };
