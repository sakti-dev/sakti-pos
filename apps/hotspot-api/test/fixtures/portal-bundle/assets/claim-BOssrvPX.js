import { t as v } from "./dist-Dwp4RwA7.js";
import { n as e } from "./rolldown-runtime-WkwZ5CU-.js";
import { t as w } from "./scan-BMG-dwzZ.js";
import {
  y as _,
  d as a,
  h as c,
  m as d,
  n as f,
  v as g,
  u as h,
  c as i,
  i as l,
  s as m,
  O as n,
  f as o,
  o as p,
  b as r,
  g as s,
  C as t,
  l as u,
} from "./virtual_solid-ssr-entry-client-BH6rCCsW.js";
import { r as C, a as ee, o as S } from "./voucher-history-CLswCdh-.js";
import { n as b, r as x, i as y } from "./voucher-uFHgUcHz.js";

var T = e(y(), 1),
  E = o(
    `<article class="crop sheet p-6"style=--o:14px><p class=label> menit</p><div class="mt-3 flex items-start justify-between gap-6"><div class=min-w-0><p class=label>Nama akun</p><p class="cred mt-1 truncate text-ink text-lg"></p><p class="label mt-3">Kata sandi</p><p class="cred mt-1 truncate text-ink text-lg"></p></div><canvas aria-label="QR login WiFi"class=shrink-0></canvas></div><button class="btn mt-5 w-full"type=button>`
  ),
  D = o(
    `<section class="crop mt-10"style=--o:16px><h2 class=text-2xl>Bagi berapa perangkat?`
  ),
  O = o(
    `<div class="sheet mt-8 p-6"><label class=label for=split-slider>Jumlah perangkat</label><div class="mt-2 flex items-baseline gap-4"><span class="cred font-display text-4xl text-ink"></span><span class="cred text-[0.95rem] text-muted"> menit per perangkat</span></div><input class="mt-4 w-full accent-[var(--color-accent)]"id=split-slider min=1 type=range>`
  ),
  k = o(
    `<div class="mt-8 flex flex-col gap-3"><button class="btn btn--primary w-full"type=button></button><button class="btn w-full"type=button>Batal`
  ),
  A = o(
    `<section class="crop mt-10"style=--o:16px><h2 class=text-2xl>Voucher tidak bisa dibuka</h2><p class="mt-3 max-w-prose text-[1rem] text-ink-2"role=alert></p><p class="label mt-3 break-all">debug: `
  ),
  j = o(`<button class="btn btn--primary w-full"type=button>Coba lagi`),
  M = o(
    `<div class="mt-8 flex flex-col gap-3"><button class="btn w-full"type=button>Kembali`
  ),
  te = o(
    `<div><header class="proof border-b pt-8 pb-6"style=border-color:var(--color-rule)><p class=label>Klaim voucher WiFi</p><h1 class="mt-2 text-3xl"></h1></header><!><!><!><!>`
  ),
  ne = o(
    `<p class="mt-3 max-w-prose text-[1rem] text-ink-2">Voucher ini berisi <!> menit WiFi, bisa dibagi sampai <!> perangkat.`
  ),
  re = o(
    `<p class="mt-3 max-w-prose text-[1rem] text-ink-2"role=status>Voucher ini sudah pernah dipakai — ini akun kamu, bisa langsung disambungkan lagi.`
  ),
  ie = o(
    `<section class=mt-10><h2 class=text-2xl>WiFi siap</h2><div class="mt-8 flex flex-col gap-10">`
  ),
  ae = o(
    `<p class="mt-3 max-w-prose text-[1rem] text-ink-2">Sambungkan tiap perangkat ke jaringan warung, lalu pakai akun di bawah ini.`
  ),
  N = (e) => {
    let t,
      n = () =>
        `http://${e.routerHost}/login?username=${e.account.username}&password=${e.account.password}`;
    g(
      () => n(),
      (e) => {
        t &&
          T.toCanvas(t, e, {
            color: { dark: "#1f2533", light: "#fdfdfd" },
            margin: 1,
            width: 112,
          }).catch(() => {});
      }
    );
    const [o, s] = r(!1),
      c = () => {
        S("connect-click"), s(!0), (window.location.href = n());
      };
    var l = E(),
      u = l.firstChild,
      d = u.firstChild,
      f = u.nextSibling,
      p = f.firstChild,
      _ = p.firstChild.nextSibling,
      v = _.nextSibling.nextSibling,
      y = p.nextSibling,
      b = f.nextSibling;
    i(u, () => e.account.duration, d),
      i(_, () => e.account.username),
      i(v, () => e.account.password);
    var x = t;
    return (
      typeof x == "function" || Array.isArray(x) ? h(() => x, y) : (t = y),
      (b._$$click = c),
      i(b, () => (o() ? "Menghubungkan…" : "Sambungkan perangkat ini")),
      m(
        () => ({ e: !!e.primary, t: o() }),
        ({ e, t }, n) => {
          e !== n?.e && b.classList.toggle("btn--primary", e),
            t !== n?.t && a(b, "disabled", t);
        }
      ),
      l
    );
  };
function P(e) {
  const o = f(),
    p = e.tid,
    h = _(() => x(e.params, Math.floor(Date.now() / 1e3))),
    g = _(() => {
      const e = h();
      return "payload" in e && e.payload ? e.payload.tid !== p : !1;
    }),
    y = () => {
      const e = h();
      return !("payload" in e && e.payload) || e.expired || e.payload.tid !== p
        ? "failed"
        : "ready";
    };
  t(() => {
    S("claim-load", { href: window.location.href });
  });
  const [w, T] = r(n(y)),
    [E, P] = r(1),
    [F, I] = r(null),
    L = _(() => {
      const e = h();
      return "payload" in e && e.payload ? e.payload : void 0;
    }),
    R = _(() => {
      const e = h();
      return g()
        ? "Voucher ini bukan dari warung ini"
        : "error" in e
          ? e.error
          : "";
    }),
    z = _(() => {
      const e = L();
      return e ? b(e.dur, E()) : 0;
    }),
    [B, V] = r(!1),
    [H, U] = r(!1),
    [W, G] = r(""),
    K = async () => {
      const e = h();
      if (!("params" in e && e.params && "payload" in e && e.payload)) {
        return;
      }
      const { params: t, payload: n } = e;
      S("create-click"), T("submitting");
      const r = await l(fetch, { p: t.p, sig: t.sig, splitCount: E() });
      S("split-done", { clientMs: r.clientMs, status: r.ok ? 200 : r.status }),
        r.ok
          ? (V(r.alreadyClaimed),
            C({
              accounts: r.accounts,
              expiresAt: n.exp * 1e3,
              p: t.p,
              routerHost: r.routerHost,
              savedAt: Date.now(),
              sig: t.sig,
              tid: p,
              tx: n.tx,
            }),
            I({ accounts: r.accounts, routerHost: r.routerHost }),
            T("result"))
          : (T("failed"), U(r.status === 502), G(r.error));
    },
    q = () => {
      G(""), U(!1), T(L() ? "ready" : "failed");
    },
    J = () => o(`/${p}`),
    oe = _(() => W() || R());
  var Y = te(),
    X = Y.firstChild,
    se = X.firstChild.nextSibling,
    Z = X.nextSibling,
    Q = Z.nextSibling,
    $ = Q.nextSibling,
    ce = $.nextSibling;
  return (
    i(
      Y,
      s(v, {
        get children() {
          return w() === "result" ? "WiFi siap" : "Klaim voucher";
        },
      }),
      X
    ),
    i(se, () => p.replaceAll("-", " ")),
    i(
      Y,
      s(c, {
        get when() {
          return w() === "ready" || w() === "submitting";
        },
        get children() {
          return [
            (() => {
              var e = D();
              return (
                e.firstChild,
                i(
                  e,
                  s(c, {
                    get when() {
                      return L();
                    },
                    children: (e) =>
                      (() => {
                        var t = ne(),
                          n = t.firstChild.nextSibling,
                          r = n.nextSibling.nextSibling;
                        return (
                          r.nextSibling,
                          i(t, () => e().dur, n),
                          i(t, () => e().max_s, r),
                          t
                        );
                      })(),
                  }),
                  null
                ),
                e
              );
            })(),
            (() => {
              var e = O(),
                t = e.firstChild.nextSibling,
                n = t.firstChild,
                r = n.nextSibling,
                o = r.firstChild,
                s = t.nextSibling;
              return (
                i(n, E),
                i(r, z, o),
                (s._$$input = (e) => P(e.currentTarget.valueAsNumber)),
                m(
                  () => ({
                    e: w() === "submitting",
                    t: L()?.max_s ?? 1,
                    a: E(),
                  }),
                  ({ e, t, a: n }, r) => {
                    e !== r?.e && a(s, "disabled", e),
                      t !== r?.t && a(s, "max", t),
                      (s.value = n ?? "");
                  }
                ),
                e
              );
            })(),
            (() => {
              var e = k(),
                t = e.firstChild,
                n = t.nextSibling;
              return (
                (t._$$click = () => {
                  K();
                }),
                i(
                  t,
                  (() => {
                    var e = u(() => w() === "submitting");
                    return () =>
                      e() ? "Membuat akun…" : `Buat ${E()} akun WiFi`;
                  })()
                ),
                (n._$$click = J),
                m(
                  () => w() === "submitting",
                  (e) => {
                    a(t, "disabled", e);
                  }
                ),
                e
              );
            })(),
          ];
        },
      }),
      Z
    ),
    i(
      Y,
      s(c, {
        get when() {
          return u(() => w() === "result")() && F();
        },
        children: (e) =>
          (() => {
            var t = ie(),
              n = t.firstChild.nextSibling;
            return (
              i(
                t,
                s(c, {
                  get fallback() {
                    return ae();
                  },
                  get when() {
                    return B();
                  },
                  get children() {
                    return re();
                  },
                }),
                n
              ),
              i(
                n,
                s(d, {
                  get each() {
                    return e().accounts;
                  },
                  children: (t, n) =>
                    s(N, {
                      account: t,
                      get primary() {
                        return n() === 0;
                      },
                      get routerHost() {
                        return e().routerHost;
                      },
                    }),
                })
              ),
              t
            );
          })(),
      }),
      Q
    ),
    i(
      Y,
      s(c, {
        get when() {
          return w() === "failed";
        },
        get children() {
          return [
            (() => {
              var e = A(),
                t = e.firstChild.nextSibling,
                n = t.nextSibling;
              return (
                n.firstChild,
                i(t, oe),
                i(
                  n,
                  () => window.location.href.slice(0, 140) || "(kosong)",
                  null
                ),
                e
              );
            })(),
            (() => {
              var e = M(),
                t = e.firstChild;
              return (
                i(
                  e,
                  s(c, {
                    get when() {
                      return H();
                    },
                    get children() {
                      var e = j();
                      return (e._$$click = q), e;
                    },
                  }),
                  t
                ),
                (t._$$click = J),
                e
              );
            })(),
          ];
        },
      }),
      $
    ),
    i(Y, s(ee, {}), ce),
    Y
  );
}
function F(e) {
  const t = e.params.tid,
    n = w(window.location.href, t, window.location.origin),
    r = "p" in n ? { p: n.p, sig: n.sig } : null;
  return s(P, { params: r, tid: t });
}
p(["click", "input"]);

export { F as default, P as ClaimView };
