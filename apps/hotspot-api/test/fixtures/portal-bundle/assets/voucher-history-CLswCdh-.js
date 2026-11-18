import {
  m as a,
  b as e,
  l as i,
  f as n,
  o,
  g as r,
  c as t,
} from "./virtual_solid-ssr-entry-client-BH6rCCsW.js";

var s = "umkm-trace",
  c = (e, t) => {
    try {
      const n = { name: e, t: Date.now(), ...t },
        r = localStorage.getItem(s),
        i = r ? JSON.parse(r) : [];
      i.push(n), localStorage.setItem(s, JSON.stringify(i.slice(-50)));
    } catch {}
  },
  l = () => {
    try {
      const e = localStorage.getItem(s);
      return e ? JSON.parse(e) : [];
    } catch {
      return [];
    }
  },
  u = () => {
    try {
      localStorage.removeItem(s);
    } catch {}
  },
  d = (e) => e.slice(1).map((t, n) => t.t - e[n].t),
  f = n(`<li class="label py-1">belum ada event tercatat`),
  p = n(
    `<details class="mt-12 border-t pt-4"style=border-color:var(--color-rule)><summary class="label cursor-pointer">debug trace</summary><ol class="mt-3 list-none p-0"><!><!></ol><div class="mt-3 flex gap-2"><button class=btn type=button></button><button class=btn type=button>Hapus`
  ),
  m = n(
    `<li class="border-b py-1"style=border-color:var(--color-rule)><span class=cred></span><span class="label ml-2">`
  ),
  h = n(`<span class="label ml-2">+`),
  g = (e) => (e >= 1e3 ? `${(e / 1e3).toFixed(2)}s` : `${e}ms`),
  _ = () => f(),
  v = () => {
    const [n, o] = e(!1),
      [s, c] = e(!1),
      f = () => {
        navigator.clipboard
          .writeText(JSON.stringify(l()))
          .then(() => c(!0))
          .catch(() => null);
      };
    var v = p(),
      y = v.firstChild.nextSibling,
      b = y.firstChild,
      x = b.nextSibling,
      S = y.nextSibling.firstChild,
      C = S.nextSibling;
    return (
      v.addEventListener("toggle", (e) => {
        o(e.currentTarget.open);
      }),
      t(
        y,
        r(a, {
          get each() {
            return i(() => !!n())() ? l() : [];
          },
          children: (e, r) =>
            (() => {
              var a = m(),
                o = a.firstChild,
                s = o.nextSibling;
              return (
                t(o, () => e.name),
                t(
                  a,
                  (() => {
                    var e = i(() => r() > 0);
                    return () =>
                      e() &&
                      (() => {
                        var e = h();
                        return (
                          e.firstChild,
                          t(e, () => g(d(n() ? l() : [])[r() - 1] ?? 0), null),
                          e
                        );
                      })();
                  })(),
                  s
                ),
                t(s, () =>
                  Object.keys(e)
                    .filter((e) => e !== "name" && e !== "t")
                    .map((t) => `${t}=${String(e[t])}`)
                    .join("  ")
                ),
                a
              );
            })(),
        }),
        b
      ),
      t(y, r(_, {}), x),
      (S._$$click = () => {
        f();
      }),
      t(S, () => (s() ? "Tersalin" : "Salin JSON")),
      (C._$$click = () => {
        u();
      }),
      v
    );
  };
o(["click"]);
var y = (e) => {
    const t = new URLSearchParams(e),
      n = t.get("p"),
      r = t.get("sig");
    return n && r ? { p: n, sig: r } : null;
  },
  b = "umkm-voucher-history",
  x = 20,
  S = () => {
    try {
      const e = localStorage.getItem(b),
        t = e ? JSON.parse(e) : [];
      return Array.isArray(t) ? t : [];
    } catch {
      return [];
    }
  },
  C = (e) => {
    const t = S().filter((t) => t.tx !== e.tx);
    t.unshift(e), localStorage.setItem(b, JSON.stringify(t.slice(0, x)));
  },
  w = (e) => Date.now() >= e.expiresAt;

export { C as r, c as o, S as n, v as a, w as t, y as i };
