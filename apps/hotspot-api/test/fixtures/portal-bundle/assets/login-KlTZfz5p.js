import { t as v } from "./dist-Dwp4RwA7.js";
import { n as e } from "./rolldown-runtime-WkwZ5CU-.js";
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
import { i as b, r as S, o as x, a as y } from "./voucher-history-CLswCdh-.js";
import { i as C, n as ee, t as T, r as w } from "./voucher-uFHgUcHz.js";

var E = () => (typeof window > "u" ? null : (window.HOTSPOT ?? null)),
  D = (e) => {
    const t = E()?.linkOrig;
    if (t) {
      try {
        const e = b(new URL(t).search);
        if (e) {
          return e;
        }
      } catch {}
    }
    return b(e);
  },
  O = e(C(), 1),
  k = o(
    `<article class="crop sheet p-6"style=--o:14px><p class=label> menit</p><div class="mt-3 flex items-start justify-between gap-6"><div class=min-w-0><p class=label>Nama akun</p><p class="cred mt-1 truncate text-ink text-lg"></p><p class="label mt-3">Kata sandi</p><p class="cred mt-1 truncate text-ink text-lg"></p></div><canvas aria-label="QR login WiFi"class=shrink-0></canvas></div><button class="btn mt-5 w-full"type=button>`
  ),
  A = o(
    `<section class="crop mt-10"style=--o:16px><h2 class=text-2xl>Bagi berapa perangkat?`
  ),
  j = o(
    `<div class="sheet mt-8 p-6"><label class=label for=split-slider>Jumlah perangkat</label><div class="mt-2 flex items-baseline gap-4"><span class="cred font-display text-4xl text-ink"></span><span class="cred text-[0.95rem] text-muted"> menit per perangkat</span></div><input class="mt-4 w-full accent-[var(--color-accent)]"id=split-slider min=1 type=range>`
  ),
  M = o(
    `<div class="mt-8 flex flex-col gap-3"><button class="btn btn--primary w-full"type=button></button><button class="btn w-full"type=button>Batal`
  ),
  N = o(
    `<section class="crop mt-10"style=--o:16px><h2 class=text-2xl>Voucher tidak bisa dibuka</h2><p class="mt-3 max-w-prose text-[1rem] text-ink-2"role=alert></p><p class="label mt-3 break-all">debug: `
  ),
  P = o(`<button class="btn btn--primary w-full"type=button>Coba lagi`),
  F = o(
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
  I = (e) => {
    let t,
      n = () =>
        `http://${e.routerHost}/login?username=${e.account.username}&password=${e.account.password}`;
    g(
      () => n(),
      (e) => {
        t &&
          O.toCanvas(t, e, {
            color: { dark: "#1f2533", light: "#fdfdfd" },
            margin: 1,
            width: 112,
          }).catch(() => {});
      }
    );
    const [o, s] = r(!1),
      c = () => {
        x("connect-click"), s(!0), (window.location.href = n());
      };
    var l = k(),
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
    var S = t;
    return (
      typeof S == "function" || Array.isArray(S) ? h(() => S, y) : (t = y),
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
function L(e) {
  const o = f(),
    p = e.tid,
    h = _(() => w(e.params, Math.floor(Date.now() / 1e3))),
    g = _(() => {
      const e = h();
      return "payload" in e && e.payload ? e.payload.tid !== p : !1;
    }),
    b = () => {
      const e = h();
      return !("payload" in e && e.payload) || e.expired || e.payload.tid !== p
        ? "failed"
        : "ready";
    };
  t(() => {
    x("claim-load", { href: window.location.href });
  });
  const [C, T] = r(n(b)),
    [E, D] = r(1),
    [O, k] = r(null),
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
      return e ? ee(e.dur, E()) : 0;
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
      x("create-click"), T("submitting");
      const r = await l(fetch, { p: t.p, sig: t.sig, splitCount: E() });
      x("split-done", { clientMs: r.clientMs, status: r.ok ? 200 : r.status }),
        r.ok
          ? (V(r.alreadyClaimed),
            S({
              accounts: r.accounts,
              expiresAt: n.exp * 1e3,
              p: t.p,
              routerHost: r.routerHost,
              savedAt: Date.now(),
              sig: t.sig,
              tid: p,
              tx: n.tx,
            }),
            k({ accounts: r.accounts, routerHost: r.routerHost }),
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
          return C() === "result" ? "WiFi siap" : "Klaim voucher";
        },
      }),
      X
    ),
    i(se, () => p.replaceAll("-", " ")),
    i(
      Y,
      s(c, {
        get when() {
          return C() === "ready" || C() === "submitting";
        },
        get children() {
          return [
            (() => {
              var e = A();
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
              var e = j(),
                t = e.firstChild.nextSibling,
                n = t.firstChild,
                r = n.nextSibling,
                o = r.firstChild,
                s = t.nextSibling;
              return (
                i(n, E),
                i(r, z, o),
                (s._$$input = (e) => D(e.currentTarget.valueAsNumber)),
                m(
                  () => ({
                    e: C() === "submitting",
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
              var e = M(),
                t = e.firstChild,
                n = t.nextSibling;
              return (
                (t._$$click = () => {
                  K();
                }),
                i(
                  t,
                  (() => {
                    var e = u(() => C() === "submitting");
                    return () =>
                      e() ? "Membuat akun…" : `Buat ${E()} akun WiFi`;
                  })()
                ),
                (n._$$click = J),
                m(
                  () => C() === "submitting",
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
          return u(() => C() === "result")() && O();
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
                    s(I, {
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
          return C() === "failed";
        },
        get children() {
          return [
            (() => {
              var e = N(),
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
              var e = F(),
                t = e.firstChild;
              return (
                i(
                  e,
                  s(c, {
                    get when() {
                      return H();
                    },
                    get children() {
                      var e = P();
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
    i(Y, s(y, {}), ce),
    Y
  );
}
p(["click", "input"]);
var R = o(
    `<div><header class="proof border-b pt-8 pb-6"style=border-color:var(--color-rule)><p class=label>Voucher WiFi</p><h1 class="mt-2 text-3xl"></h1></header><!><!>`
  ),
  z = o(`<p class="sheet mt-8 p-6 text-ink-2"role=alert>`),
  B = o(
    `<section class="crop mt-10"style=--o:16px><h2 class=text-2xl>Buka tautan dari voucher</h2><p class="mt-3 max-w-prose text-[1rem] text-ink-2">Pindai QR di struk belanja, atau buka tautan voucher dari kamera.`
  );
function V() {
  const e = E(),
    t = D(window.location.search),
    n = t ? T(t.p) : null,
    r = t && n ? { params: t, payload: n } : null;
  var a = R(),
    o = a.firstChild,
    l = o.firstChild.nextSibling,
    u = o.nextSibling,
    d = u.nextSibling;
  return (
    i(a, s(v, { children: "WiFi Warung" }), o),
    i(l, () => (n?.tid ?? "warung").replaceAll("-", " ")),
    i(
      a,
      s(c, {
        get when() {
          return e?.error;
        },
        children: (e) =>
          (() => {
            var t = z();
            return i(t, e), t;
          })(),
      }),
      u
    ),
    i(
      a,
      s(c, {
        get fallback() {
          return B();
        },
        when: r,
        children: (e) =>
          s(L, {
            get params() {
              return e().params;
            },
            get tid() {
              return e().payload.tid;
            },
          }),
      }),
      d
    ),
    a
  );
}

export { V as default };
