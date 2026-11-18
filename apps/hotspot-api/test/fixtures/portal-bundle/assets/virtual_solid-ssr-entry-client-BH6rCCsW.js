const __vite__mapDeps = (
  i,
  m = __vite__mapDeps,
  d = m.f ||
    (m.f = [
      "assets/_.404_-CXGJiPaW.js",
      "assets/dist-Dwp4RwA7.js",
      "assets/claim-BOssrvPX.js",
      "assets/rolldown-runtime-WkwZ5CU-.js",
      "assets/voucher-uFHgUcHz.js",
      "assets/voucher-history-CLswCdh-.js",
      "assets/scan-BMG-dwzZ.js",
      "assets/index-BNW-ODsJ.js",
      "assets/login-KlTZfz5p.js",
    ])
) => i.map((i) => d[i]);
var e = class extends Error {
    constructor(e) {
      const t = Error,
        n = t.stackTraceLimit;
      n !== void 0 && (t.stackTraceLimit = 0),
        super(),
        n !== void 0 && (t.stackTraceLimit = n),
        (this.source = e);
    }
  },
  t = class extends Error {
    constructor(e, t) {
      try {
        var n = String(t instanceof Error ? t.message : t);
      } catch {}
      super(n, { cause: t }), (this.source = e);
    }
  };
function n(e) {
  return e instanceof t ? e.cause : e;
}
var r = class extends Error {
    constructor() {
      super("");
    }
  },
  i = class extends Error {
    constructor() {
      super("");
    }
  },
  a = 1024,
  o = 2048,
  s = 4096,
  c = 8192,
  l = 16_384,
  u = 32_768,
  d = 1 << 17,
  f = 1 << 18,
  p = 1 << 19,
  m = 1 << 22,
  h = 1 << 20,
  g = 1024,
  _ = 1 << 21,
  v = 16_384,
  y = 1 << 22,
  b = 1 << 23,
  x = {},
  ee = typeof Proxy == "function",
  te = {},
  ne = Symbol("refresh"),
  re = Set;
function S(e) {
  let t = e.pe;
  while (t) {
    (t.R |= 32), S(t), (t = t.Ge);
  }
}
function ie(e) {
  (e.l &= -33), qt(e);
}
var ae;
function oe(e) {
  try {
    e();
  } catch (e) {
    (ae ||= [e]), N();
  }
}
function se(e) {
  const t = ae;
  if (((ae = void 0), t && !e)) {
    throw t[0];
  }
}
function ce(e, t = !1, n) {
  const r = e.R;
  if (r & 64) {
    return;
  }
  t &&
    (n || e.T === null || (e.T.me === null && e.T.Le === null) || ce(e, !1, !0),
    (e.R = r | 64),
    e.X &&
      ($t(e), ((e.m & 1 && e.T?.Re != null) || r & 2048 || F.length) && N()));
  let i = n ? e.T.me : e.pe;
  for (n ? (e.T.me = null) : (e.pe = null); i; ) {
    const e = i;
    (e.l &= -33), It(e, j), Wt(e), (i.Me = i), ce(i, !0), (i = i.Ge);
  }
  if (
    (n || (e.be = 0),
    t && !n && !(r & 32) && e._parent !== null && !(e._parent.R & 64))
  ) {
    const t = e.Me,
      n = e.Ge;
    t === null ? (e._parent.pe = n) : (t.Ge = n),
      n !== null && (n.Me = t),
      (e.Me = null);
  }
  if ((ue(e, n), t && e.ze)) {
    const t = e.ze;
    (e.ze = void 0), oe(t);
  }
}
function le(e, t) {
  const n = e.pe;
  (t.Me = null), (t.Ge = n), n !== null && (n.Me = t), (e.pe = t);
}
function ue(e, t) {
  const n = t ? e.T.Le : e.ke;
  if (n) {
    if ((t ? (e.T.Le = null) : (e.ke = null), Array.isArray(n))) {
      for (let e = n.length - 1; e >= 0; e--) {
        oe(n[e]);
      }
    } else {
      oe(n);
    }
  }
}
function de(e, t) {
  let n = e;
  while (n.l & 4 && n._parent) {
    n = n._parent;
  }
  if (n.id != null) {
    return me(n.id, t ? n.be++ : n.be);
  }
  throw Error();
}
function fe(e) {
  return de(e, !0);
}
function pe(e, t, n) {
  return e?.id ?? (t ? n?.id : n?.id == null ? void 0 : fe(n));
}
function me(e, t) {
  const n = t.toString(36),
    r = n.length - 1;
  return e + (r ? String.fromCharCode(64 + r) : "") + n;
}
function he() {
  return R ? z : null;
}
function C() {
  return z;
}
function ge(e, t = z) {
  return (
    t &&
      (t.ke
        ? Array.isArray(t.ke)
          ? t.ke.push(e)
          : (t.ke = [t.ke, e])
        : (t.ke = e)),
    e
  );
}
function _e(e = !0) {
  ce(this, e), ae && !I.Y && se();
}
function ve(e) {
  const t = z,
    n = e?.transparent ?? !1,
    r = {
      id: pe(e, n, t),
      l: n ? 4 : 0,
      R: 0,
      Qe: !0,
      Ke: t?.Qe ? t.Ke : t,
      pe: null,
      Ge: null,
      Me: null,
      ke: null,
      A: t?.A || te,
      be: 0,
      T: null,
      _parent: t,
      dispose: _e,
    };
  return t && le(t, r), r;
}
function ye(e, t) {
  const n = ve(t);
  return W(n, () => e(_e.bind(n, !0)));
}
var be = null,
  xe = null,
  Se = null,
  Ce = null,
  we = null,
  Te = null,
  Ee = null,
  De = null,
  Oe = null,
  ke = null,
  Ae = null,
  je = null;
function Me(e, t, n, r, i) {
  (De = e), (Oe = t), (ke = n), (Ae = r), (je = i);
}
var Ne = null,
  Pe = null,
  Fe = null,
  Ie = null,
  Le = null,
  Re = null,
  ze = null,
  Be = null,
  Ve = void 0,
  w = [];
function He(e, t = null) {
  const n = {
    ln: [],
    rn: [[], []],
    fn: [],
    eo: null,
    _parent: t,
    P: e,
    Pe: null,
    tt: 0,
    nt: !1,
    nn: null,
    Ue: !1,
    un: !1,
    I: null,
  };
  return e || w.push(n), n;
}
var T = null;
function Ue(e) {
  T = e;
}
var E = null,
  D = null;
function We(e, t) {
  if ((I.Y && !t) || E !== null) {
    return A(e);
  }
  D === null ? (D = k(e)) : Ke(k(e), D), N();
}
function O(e) {
  return (e.T.Re = k(e.T.Re));
}
function Ge(e) {
  return (e = k(e)), w.indexOf(e) === -1 ? null : e;
}
function k(e) {
  while (e.eo !== null) {
    e = e.eo;
  }
  return e;
}
function A(e) {
  const t = E;
  t === null ? (E = e === null ? He(!1) : k(e)) : e !== null && Ke(k(e), t),
    I.Y || N();
}
function Ke(e, t) {
  (e = k(e)),
    (t = k(t)),
    e === t ||
      e.P ||
      t.P ||
      ((e.eo = t),
      (t.tt += e.tt),
      (t.nt ||= e.nt),
      xt(t.ln, e.ln),
      xt(t.rn[0], e.rn[0]),
      xt(t.rn[1], e.rn[1]),
      xt(t.fn, e.fn),
      e.I !== null && xt((t.I ??= []), e.I),
      w.splice(w.indexOf(e), 1));
}
function qe(e) {
  const t = Je;
  Je ??= e;
  const n = e.tt !== 0 || Xe(e.ln, e) || !!we?.(e);
  return (Je = t), n;
}
var Je = null;
function Ye(e, t) {
  const n = e.T?.se;
  if (n === void 0) {
    return !0;
  }
  for (const e of n) {
    const n = e.T?.Re;
    if (n == null || k(n) === t) {
      return !0;
    }
  }
  return !1;
}
function Xe(e, t, n = !1) {
  for (let r = 0; r < e.length; r++) {
    const i = e[r];
    if (
      !(
        !(i.m & 1) ||
        i.R & 64 ||
        i.l & 8192 ||
        (i.T.Re !== null && O(i) !== t) ||
        (n && !Ye(i, t))
      )
    ) {
      if (i.i === 1) {
        if (Ze(i, Je ?? t)) {
          return !0;
        }
      } else {
        for (let e = i.o; e !== null; e = e.t) {
          const n = e.u;
          if (
            ((n.i === 1 && n.m & 1) ||
              n.R & 2048 ||
              (n.l & 16_384 && n.m === 1)) &&
            (e.Ne === n.de || n.T?.U != null) &&
            !(n.R & 64) &&
            Ze(n, Je ?? t)
          ) {
            return !0;
          }
        }
      }
    }
  }
  return !1;
}
function Ze(e, t) {
  return !((e.R & 32 && Qe(e, t)) || ke?.(e));
}
function Qe(e, t) {
  let n = e;
  while (n?.R & 32) {
    n = n._parent;
  }
  return n?.l & 256 && n.T?.Re != null && O(n) === k(t);
}
var $e = [];
function et(e) {
  $e.push(e);
}
var tt = [];
function nt(e) {
  It(e, j), (e.R &= -4), tt.push(e);
}
function rt(e, t) {
  (e.l |= 256), it(e, t);
}
function it(e, t) {
  const n = H(e);
  n.Re !== t && ((n.Re = t), t.ln.push(e));
}
function at(e, t) {
  for (let n = e.pe; n !== null; n = n.Ge) {
    n.T?.Re?.P ||
      (n.X !== void 0 && (n.l & 256 || rt(n, t), (n.l |= h)), at(n, t));
  }
}
function ot(e, t, n) {
  for (let r = e.pe; r !== null; r = r.Ge) {
    (r.l & 2304) == 256 && O(r) !== t && n(r), ot(r, t, n);
  }
}
function st(e) {
  (e.T.Re = null), (e.l &= -257);
}
var j = { et: Array(2e3).fill(void 0), p: !1, Fe: 0, Et: 0 },
  M = 0,
  ct = !1,
  lt = !1,
  ut = !1,
  dt = 0,
  ft = 0,
  pt = 0;
function N() {
  lt ? _t() : ct || ((ct = !0), !(dt || I.Y) && queueMicrotask(jt));
}
var mt = Symbol.for("solid-js/root-error-hook"),
  ht = "[REACTIVITY_HALTED]";
function gt(e) {
  if (lt) {
    return;
  }
  (lt = !0), se(!0);
  const t = ht,
    n = e !== void 0 && globalThis.reportError;
  n || e === void 0 ? console.error(t) : console.error(t, e), n && n(e);
}
function _t() {
  ut || ((ut = !0), console.error(ht));
}
var P = class e {
  rn = [[], []];
  Y = !1;
  flush() {
    if (!this.Y) {
      (this.Y = !0), Un(), (T = null), (D = null);
      try {
        Yt(),
          zt(j, e._e),
          this.settle(),
          M++,
          (ct = j.Et >= j.Fe || F.length !== 0),
          this.run(1),
          this.run(2);
      } finally {
        (this.Y = !1), (D = null);
      }
    }
  }
  settle() {
    Se?.() && zt(j, e._e);
    const t = E;
    (E = null), xe?.(t);
    const n = t !== null && !t.P ? k(t) : null;
    if (n === null) {
      At();
      for (let e = 0; e < $e.length; e++) {
        const t = $e[e];
        t.T?.U == null && !t.Ae && Ut(t);
      }
    } else {
      const e = F.length;
      for (let t = 0; t < e; t++) {
        const e = F[t];
        if (!(e.l & 2304) && (e.T === null || e.T.Re === null || !e.T.Re.P)) {
          if (e.ue === x && e.m & 4 && e.i !== 1) {
            continue;
          }
          if (
            e.ue !== x &&
            !(e.m & 5) &&
            e.T?.me == null &&
            e.T?.Le == null &&
            Zn(e, e.le, e.ue)
          ) {
            (e.ue = x), (e.l &= -129);
            continue;
          }
          rt(e, n);
        }
        e.l & 128 && at(e, n);
      }
      (F.length = 0), Ne?.(n), tt.splice(0);
    }
    $e.length &&= 0;
    const r = this.rn;
    this.rn = [[], []];
    for (let e = w.length - 1; e >= 0; e--) {
      const t = w[e];
      qe(t) || (w.splice(e, 1), Ce?.(t), yt(t), (e = w.length));
    }
    Pe?.();
    const i = n && Ge(n);
    Fe?.(i);
    const a = i !== null;
    for (let e = 0; e < 2; e++) {
      a && xt(i.rn[e], r[e]),
        (this.rn[e] =
          a || this.rn[e].length ? [].concat(a ? [] : r[e], this.rn[e]) : r[e]);
    }
    if (tt.length !== 0) {
      const e = tt.splice(0).sort((e, t) => e.he - t.he);
      for (let t = 0; t < e.length; t++) {
        e[t].R & 64 || B(e[t]);
      }
    }
    Ae?.();
  }
  run(e) {
    const t = this.rn[e - 1];
    t.length && ((this.rn[e - 1] = []), Mt(t, e));
  }
  enqueue(e, t, n = T) {
    e && (n?.P ? n : this).rn[e - 1].push(t), N();
  }
  notify(e, t, n, r) {
    return De?.(e, n & t, r)
      ? !0
      : t & 1
        ? (n & 1 && T === null && A(null), !0)
        : !1;
  }
};
function vt(e) {
  let t;
  for (let n = 0; n < e.fn.length; n++) {
    const r = e.fn[n],
      i = r.T?.U?.source;
    if (
      !(
        r.R & 64 ||
        (r.m & 2 && (r.i || !(r.l & 8_388_608)) && i !== r && (i?.m ?? 2) & 2)
      ) &&
      r.R & 2048
    ) {
      (t ||= r.i || i === r || r.l & 256), e.P || (r.R &= ~o), (r.Ae = !1);
      for (let e = r.pe; e !== null; e = e.Ge) {
        e.i && (e.Ae = !1);
      }
      Te?.(r) || L(r);
    }
  }
  return (e.fn.length = 0), t;
}
function yt(e) {
  const t = vt(e);
  for (let t = 0; t < e.ln.length; t++) {
    const n = e.ln[t];
    n.T.Re !== null && O(n) === e && ((n.T.Re = null), kt(n));
  }
  E === e && (E = null), t ? I.rn[1].push(() => bt(e)) : bt(e);
}
function bt(e) {
  for (let t = 0; t < 2; t++) {
    xt(I.rn[t], e.rn[t]), (e.rn[t] = []);
  }
}
function xt(e, t) {
  for (let n = 0; n < t.length; n++) {
    e.push(t[n]);
  }
}
var F = [];
function St(e, t) {
  e.R & 2048 || ((e.R |= o), t.fn.push(e));
}
function Ct(e) {
  F.push(e), I.Y || Rn();
}
var wt = 0;
function Tt() {
  wt++;
}
function Et(e) {
  e.we = wt;
  const t = !!(e.l & 512) && e.T?.De !== void 0;
  for (let n = e.o; n !== null; n = n.t) {
    const e = n.u;
    e.R & 4 && n.Ne === e.de && n !== e._ && (e.R |= s),
      t && e.l & 8 ? (e.R |= 256) : L(e);
  }
}
function Dt(e) {
  (e.Ae = !0), I.enqueue(e.i, (e.W ??= P.q.bind(null, e)));
}
function Ot(e) {
  return e.ue !== x && ((e.le = e.ue), (e.ue = x));
}
function kt(e) {
  const t = e;
  if (!t.X) {
    (e.l &= -385), Ot(e);
    return;
  }
  const n = e.ue === x && !!(t.m & 1),
    r = e.l & _;
  if (
    (!n && t.T && (t.T.Te = null),
    (e.l = n ? (e.l & -1_048_833) | g : e.l & -3_147_137),
    r)
  ) {
    const n = e.ue;
    (e.ue = x), (e.ie = M + 1), _n(t, 2, n);
  } else {
    Ot(e) &&
      ((t.m &= -5),
      t.T != null && ((t.T.Ve = !1), (t.T.je = x)),
      e.i && e.i !== 3 && Dt(e));
  }
  (t.Ie = !1),
    (t.R &= ~a),
    t.T?.U ?? Ut(t),
    t.m & 1 || (t.m &= -5),
    n || t.T == null || (t.T.me === null && t.T.Le === null) || P.Ce(t, !1, !0);
}
function At() {
  for (let e = 0; e < F.length; e++) {
    const t = F[e];
    t.l & 2304 || kt(t);
  }
  F.length = 0;
}
var I = new P();
function jt(e) {
  if (ft > 0) {
    return e ? e() : void 0;
  }
  if (e) {
    dt++;
    try {
      return e();
    } finally {
      try {
        jt();
      } finally {
        dt--;
      }
    }
  }
  if (!(I.Y || lt)) {
    while (ct) {
      I.flush();
    }
    se();
  }
}
function Mt(e, t) {
  for (let n = 0; n < e.length; n++) {
    e[n](t);
  }
}
function L(e) {
  j.Fe > e.he && (j.Fe = e.he), Pt(e, j);
}
function Nt(e, t) {
  const n = (e._parent?.Qe ? e._parent.Ke?.he : e._parent?.he) ?? -1;
  n >= e.he && (e.he = n + 1);
  const r = e.he,
    i = t.et[r];
  if (i === void 0) {
    t.et[r] = e;
  } else {
    const t = i.We;
    (t.ve = e), (e.We = t), (i.We = e);
  }
  r > t.Et && (t.Et = r);
}
function Pt(e, t) {
  const n = e.R;
  n & 12 ||
    (n & 1 ? (e.R = (n & -4) | 10) : ((e.R = n | 8), t.p && Rt(e)),
    n & 16 || Nt(e, t));
}
function Ft(e, t) {
  const n = e.R;
  n & 28 || ((e.R = n | 16), Nt(e, t));
}
function It(e, t) {
  const n = e.R;
  if (!(n & 24)) {
    return;
  }
  e.R = n & -25;
  const r = e.he;
  if (e.We === e) {
    t.et[r] = void 0;
  } else {
    const n = e.ve,
      i = t.et[r],
      a = n ?? i;
    e === i ? (t.et[r] = n) : (e.We.ve = n), (a.We = e.We);
  }
  (e.We = e), (e.ve = void 0);
}
function Lt(e) {
  if (!e.p) {
    e.p = !0;
    for (let t = 0; t <= e.Et; t++) {
      for (let n = e.et[t]; n !== void 0; n = n.ve) {
        n.R & 8 && Rt(n);
      }
    }
  }
}
function Rt(e, t = 2) {
  const n = e.R;
  if (!((n & 3) >= t)) {
    e.R = (n & -4) | t;
    for (let t = e.o; t !== null; t = t.t) {
      Rt(t.u, 1);
    }
  }
}
function zt(e, t) {
  for (e.p = !1, e.Fe = 0; e.Fe <= e.Et; e.Fe++) {
    let n = e.et[e.Fe];
    while (n !== void 0) {
      n.R & 8 ? t(n) : Bt(n, e), (n = e.et[e.Fe]);
    }
  }
  e.Et = 0;
}
function Bt(e, t) {
  It(e, t);
  let n = e.he;
  for (let t = e.C; t; t = t.G) {
    const e = t.S;
    e.X && e.he >= n && (n = e.he + 1);
  }
  if (e.he !== n) {
    e.he = n;
    for (let n = e.o; n !== null; n = n.t) {
      Ft(n.u, t);
    }
  }
}
var Vt;
function Ht(e) {
  const t = e.S,
    n = e.G,
    r = e.t,
    i = e.en;
  if ((r === null ? (t.Ze = i) : (r.en = i), i !== null)) {
    i.t = r;
  } else if (((t.o = r), r === null)) {
    t.l & 4096 ? Vt(t) : t.T?.Ye && oe(t.T.Ye);
    const e = t;
    e.X && e.l & 32 && !(e.R & 32) && !(e.m & 1) && (Gt ? Gt.push(e) : qt(e));
  }
  return n;
}
function Ut(e) {
  let t = e._,
    n = t === null ? e.C : t.G;
  if (n !== null) {
    do {
      n = Ht(n);
    } while (n !== null);
    t === null ? (e.C = null) : (t.G = null);
  }
}
function Wt(e) {
  e.C && ((e._ = null), Ut(e));
}
var Gt = null,
  Kt = (e) => (Gt = e);
function qt(e) {
  It(e, j), Wt(e), ce(e, !0);
}
var Jt = new re();
function Yt() {
  if (Jt.size !== 0) {
    for (const e of Jt) {
      !e.o && e.l & 32 && !(e.m & 1) && !(e.R & 96) && qt(e);
    }
    Jt.clear();
  }
}
function Xt(e, t) {
  const n = t._;
  if (n !== null && n.S === e) {
    return;
  }
  let r = null,
    i = t.R & 4;
  if (i && ((r = n === null ? t.C : n.G), r !== null && r.S === e)) {
    (r.Ne = t.de), (t._ = r);
    return;
  }
  const a = e.Ze;
  if (a !== null && a.u === t && (!i || a.Ne === t.de)) {
    return;
  }
  const o = (t._ = e.Ze = { S: e, u: t, G: r, en: a, t: null, Ne: t.de });
  n === null ? (t.C = o) : (n.G = o), a === null ? (e.o = o) : (a.t = o), Tt();
}
function Zt(e, t) {
  return !e.T?.se?.has(t) && ((H(e).se ??= new re()).add(t), !0);
}
function Qt(e, t) {
  const n = e.T?.se;
  return n?.delete(t) ? (n.size || (e.T.se = void 0), !0) : !1;
}
function $t(e) {
  e.T !== null && (e.T.Ee = null);
}
function en(e) {
  e.T !== null && (e.T.se = void 0);
}
function tn(e, t) {
  for (let n = e.C; n; n = n.G) {
    const e = n.S;
    if (e === t || e.T?.se?.has(t)) {
      return !0;
    }
  }
  return !1;
}
function nn(e, t) {
  (H(e).fe = !0), t.source && Zt(e, t.source), e.m & 2 || rn(e, t.source, t);
}
function rn(t, n, r) {
  if (!n) {
    t.T !== null && (t.T.U = null);
    return;
  }
  const i = r instanceof e && r.source === n ? r : t.T?.U;
  H(t).U = i instanceof e && i.source === n ? i : new e(n);
}
function an(e, t) {
  for (let n = e.o; n !== null; n = n.t) {
    t(n.u, n);
  }
}
function on(e, t) {
  const n = new re(),
    r = (e) => {
      const i = n.has(e);
      t(e, i) !== !1 && !i && (n.add(e), an(e, r));
    };
  an(e, r);
}
function sn(e) {
  e.X &&
    e.l & 32 &&
    !e.o &&
    !(e.R & 32) &&
    !(e.m & 1) &&
    (e.R & 8 ? (e.R |= m) : qt(e));
}
function cn(e) {
  let t;
  if (
    (on(e, (e, n) => {
      !(n || e.o) && e.l & 32 && (t ??= []).push(e);
    }),
    t)
  ) {
    for (const e of t) {
      sn(e);
    }
  }
}
function ln(e, n, r) {
  return !(e.l & 256 || (r && e.R & 16_384 && I.Y && !e.rr)) || T
    ? !1
    : (en(e),
      e.T && (e.T.fe = !1),
      (e.m &= 6) & 2 || rn(e),
      (e.ue = n instanceof t ? n : new t(e, n)),
      (e.l |= 128 | _),
      dn(e),
      N(),
      !0);
}
function un(e, t) {
  let n = !1;
  on(e, (e, r) => {
    !r && e.T?.U === t && (L(e), (n = !0));
  }),
    n && N();
}
function dn(e, t = e) {
  Qt(e, t);
  let n = !1,
    r;
  if (
    (on(e, (i, a) => {
      if (a || (t !== e && tn(i, t)) || !Qt(i, t)) {
        return !1;
      }
      i.ie = M;
      const o = i.T?.se?.values().next().value,
        s = i.m & 2;
      o
        ? s || rn(i, o)
        : ((i.m &= -2),
          s || rn(i),
          i.l & 256 && A(O(i)),
          i.T?.fe && (L(i), (n = !0)),
          i.T !== null && (i.T.fe = !1),
          !i.o && i.l & 32 && (r ??= []).push(i),
          Re?.(i, e));
    }),
    r)
  ) {
    for (const e of r) {
      sn(e);
    }
  }
  n && N();
}
function fn(e) {
  return typeof e == "object" && !!e && typeof e.then == "function";
}
function pn(e) {
  const t = e.T?.Se;
  t != null && ((e.T.Se = null), t());
}
function mn(t, n, r, i) {
  let a = !1,
    o = !1;
  if (
    (typeof n == "object" &&
      n &&
      U(() => {
        (a = n[Symbol.asyncIterator]), (o = !a && fn(n));
      }),
    !(o || a))
  ) {
    return t.T !== null && (t.T.Ee = null), (t.Ie = !1), n;
  }
  (H(t).Ee = n), (t.T.ce = pt || 2_147_483_647), (t.T.se = void 0);
  let s,
    c = (r) => {
      if (t.T?.Ee !== n) {
        return;
      }
      const a = r instanceof e;
      a && t.Ie
        ? ($t(t), nn(t, r), (t.ie = M))
        : ((a || !ln(t, r)) && (_n(t, a ? 1 : 2, r), a || ce(t, !1, !0)),
          a && dn(t),
          (t.ie = M),
          a || cn(t),
          i?.(r, a));
    },
    l = (e, i) => {
      if (t.T?.Ee !== n || t.R & 2) {
        return;
      }
      const a = Le && F.some((e) => e.ue !== x),
        o = t.m & 4;
      if ((gn(t), r)) {
        try {
          r(e);
        } catch (e) {
          c(e);
          return;
        }
        t.l & 256 || ((t.T.Te = null), (t.l &= ~g)), o && gn(t, !0);
      } else {
        Qn(t, () => e);
      }
      t.ue === x && ((t.Ie = !1), Ut(t)), dn(t), N(), (i || !a) && jt(), i?.();
    },
    u = () => (t.l & 32 && !t.o && !(t.m & 1) ? (qt(t), !0) : !1),
    d = (e, r) => {
      let i = e[Symbol.asyncIterator](),
        a = !1,
        o = !1,
        d = !r,
        f = () => {
          if (!o) {
            o = !0;
            try {
              const e = i.return?.();
              fn(e) && e.then(void 0, () => {});
            } catch {}
          }
        };
      ge(f, r), (H(t).Se = f);
      const p = () => {
          try {
            u() || m();
          } catch (e) {
            c(e);
          }
        },
        m = () => {
          let e,
            r,
            f = !1,
            h = !1,
            g = !0,
            _ = i.next();
          if (
            ((fn(_) ? _ : { then: (e) => void e(_) }).then(
              (r) => {
                if (g && d) {
                  (e = r), (f = !0), r.done && (o = !0);
                } else if (t.T?.Ee === n) {
                  r.done
                    ? ((o = !0), a ? (N(), jt()) : l(void 0), u())
                    : ((a = !0), l(r.value, p));
                } else {
                  return;
                }
              },
              (e) => {
                g && d
                  ? ((r = e), (h = !0))
                  : t.T?.Ee === n && ((o = !0), c(e), u());
              }
            ),
            (g = !1),
            h)
          ) {
            if (((o = !0), c(r), d)) {
              throw r;
            }
            return !0;
          }
          return f && !e.done ? ((s = e.value), (a = !0), m()) : f && e.done;
        },
        h = m();
      return (d = !1), a || h;
    },
    f = null,
    p = (e, t) => {
      let n = !1;
      if (
        (typeof e == "object" &&
          e &&
          U(() => {
            n = e[Symbol.asyncIterator];
          }),
        !n)
      ) {
        return !1;
      }
      s = void 0;
      const r = d(e, t);
      return t || (f = r), !0;
    };
  if (o) {
    let e = !1,
      r = !1,
      i,
      a = !0;
    if (
      (n.then(
        (r) => {
          if (a) {
            (s = r), (e = !0);
          } else {
            try {
              if (t.T?.Ee === n && !(t.R & 64) && p(r, t)) {
                return;
              }
              l(r);
            } catch (e) {
              c(e);
            }
            u();
          }
        },
        (e) => {
          a ? ((i = e), (r = !0)) : (c(e), u());
        }
      ),
      (a = !1),
      r)
    ) {
      throw (c(i), i);
    }
    e ? p(s) || (t.Ie = !1) : (f = !1);
  }
  if ((a && p(n), f !== null)) {
    if (!f) {
      if (t.Ie) {
        return t.le;
      }
      throw new e(z);
    }
    t.Ie = !1;
  }
  return s;
}
function hn(e, t = !1) {
  e.T?.se && en(e),
    e.T?.fe && (e.T.fe = !1),
    (e.m = t ? 0 : e.m & 4),
    e.T?.U && rn(e);
  const n = kn(e);
  n && n.call(e);
}
function gn(e, t = !1) {
  const n = e.T?.se;
  n && (n.delete(e), n.size)
    ? ((e.T.fe = !1), t && (e.m = 1), rn(e, n.values().next().value))
    : hn(e, t);
}
function _n(n, r, i) {
  r === 2 && !(i instanceof t) && !(i instanceof e) && (i = new t(n, i));
  const a = r === 1 && i instanceof e && i.source;
  a ? (n.m & 2 && (n.T.Te = n.T.U), Zt(n, a)) : en(n),
    (n.m =
      r | (r === 2 ? (n.m & 12 ? 8 : 0) : r === 1 && n.m & 8 ? 4 : n.m & 4)),
    a ? rn(n, a, i) : (H(n).U = i);
  const o = kn(n);
  o ? o.call(n) : vn(n, r, i);
}
function vn(t, n, r) {
  const i = n === 1 && r instanceof e && r.source;
  an(t, (e, a) => {
    (e.ie = M),
      e.l & 16_384 || (n === 1 && a.Ne !== e.de)
        ? (n !== 1 && Qt(e, t), L(e), N())
        : i && e.T?.se?.has(i)
          ? T === null &&
            (e.l & 2304) == 256 &&
            I.Y &&
            !Oe?.(e, i.ie === M) &&
            A(O(e))
          : (i || (n !== 1 && (e.T?.U !== r || e.T?.se))) &&
            (Ct(e),
            n === 1 && (e.l & 2304) == 256 && !e.i && A(O(e)),
            _n(e, n, r),
            e.rr?.st(n, r));
  });
}
(P._e = (e) => {
  e.i === 3
    ? (It(e, j), (e.Ae = !0), I.enqueue(2, e.Z))
    : e.R & 32 && !(e.R & 65_536)
      ? nt(e)
      : B(e);
}),
  (P.Ce = ce);
var R = !1,
  z = null,
  yn;
function B(t, n = !1) {
  Tt();
  let r = t.i,
    i,
    a = T,
    u = be && (yn = n && (a || yn)),
    h = t.l & _;
  if (!n) {
    if ((It(t, j), t.T !== null)) {
      const e = be && t.T.He;
      e && e !== t.T.Ee && (t.T.He = void 0), (t.T.Ee = null), pn(t);
    }
    if (t.l & 256) {
      const e = O(t);
      e.P ||
        t.l & 524_288 ||
        (t.l & 8_421_376
          ? e !== E &&
            !(t.m & 4 || t.l & 1_048_576) &&
            (t.ue !== x && Et(t), (t.ue = x), (t.l &= -257))
          : We(e, Oe?.(t, t.m & 4)));
    }
    if (r === 3 || t.l & 128) {
      const e = Gt;
      Kt((i = [])), ce(t), Kt(e);
    } else {
      (t.pe !== null || t.ke !== null) && Tn(t);
    }
    t.l & 2_097_152 && ((t.ue = x), (t.l ^= _));
  }
  let g = t.m & 4,
    v = t.m & 2 && t.T?.U,
    y = !!(t.m & 1) && t.T?.se,
    b = t.T?.se?.has(t),
    ee = !1,
    te = !!(t.R & 8192) && !(t.m & 1 && t.T !== null && !t.T.Ve),
    ne = z;
  (z = t), (t._ = null), t.de++;
  const re = t.R & m;
  (t.R = 4 | (t.R & (32 | c))), (t.ie = M);
  let S = t.ue === x ? (t.l & 2048 && t.T.P !== x ? t.T.P : t.le) : t.ue,
    ie = t.he,
    ae = !1,
    oe = !1,
    se = R;
  R = !0;
  try {
    if (t.l & 64) {
      (S = t.X(S)), t.T !== null && (t.T.Ee = null), (t.Ie = !1);
    } else {
      const e = t.T?.Ee,
        n = t.X(S),
        r = typeof n == "object" && !!n,
        i = t.T?.Ee !== e;
      (S = i || !r ? n : mn(t, n)),
        !(i || r) && (t.T !== null && (t.T.Ee = null), (t.Ie = !1));
    }
    (t.m !== 0 || t.T !== null) && hn(t, n);
  } catch (n) {
    const r = n instanceof e;
    if (r && t.Ie) {
      nn(t, n);
    } else if (
      ((r || !(ee = ln(t, n, !0))) &&
        (r && (H(t).fe = !0), _n(t, r ? 1 : 2, n), r && b && !t.T?.Ee && dn(t)),
      (r || ee) && y)
    ) {
      for (const e of y) {
        e !== t && !(t.T?.se?.has(e) && (e.m & 1 || tn(t, e))) && dn(t, e);
      }
    }
  } finally {
    if (
      ((R = se),
      (ae = (t.R & s) !== 0),
      (oe = !!(t.R & (u ? (a || r || !(t.m & 1) ? 128 | l : 0) : 128))),
      (t.R = (t.R & (96 | o | l | d | f | p)) | (n ? t.R & 256 : 0)),
      (z = ne),
      i)
    ) {
      for (const e of i) {
        sn(e);
      }
    }
    t.T !== null && (t.T.Ve = te && !!(t.m & 1));
  }
  if (t.R & 64) {
    Wt(t), $t(t);
    return;
  }
  const le = !!t.T?.U || ee;
  if (!le) {
    const e = t.ue === x,
      i = e ? (t.l & 2048 && t.T.P !== x ? t.T.P : t.le) : t.ue,
      a = (e && g && !r) || !!t.T?.Te || !!h || !Zn(t, i, S);
    if (
      (r &&
        a &&
        !(t.R & 262_144 && !t.Ae && Object.is(t.ge, S)) &&
        e &&
        ((t.Ae = !t.T?.U),
        n || I.enqueue(r, (t.W ??= P.q.bind(null, t)), null)),
      !le)
    ) {
      if (a) {
        (
          n
            ? !((E !== null || D !== null) && (oe || wn(ne)?.R & 128))
            : r && t.ue === x
        )
          ? (t.le = S)
          : ((t.ue = S),
            v && (t.T.Te = v),
            n && (rt(t, E ?? D), (t.m |= 4), Oe?.(t, !u && E))),
          t.o !== null && Et(t);
      } else if (t.he != ie) {
        for (let e = t.o; e !== null; e = e.t) {
          Ft(e.u, j);
        }
      }
    }
    if (!(a || t.T?.U) && (v && un(t, v), y)) {
      for (const e of y) {
        e !== t && dn(t, e);
      }
    }
    b && !(t.m & 5) && dn(t);
  }
  if (n && oe && t.m & 1) {
    const e = E ?? D;
    e && !e.P && ((r && Oe?.(t) === 2) || rt(t, e));
  }
  !t.T?.U && t.ue === x && !(r && t.Ae) && (n || r === 3 ? Ut(t) : et(t)),
    (t.ue !== x ||
      (t.T !== null && (t.T.me !== null || t.T.Le !== null)) ||
      (t.m & 5 && (!n || t.m & 1))) &&
      ((t.l |= 128), Ct(t)),
    ae && (L(t), N()),
    re && sn(t);
}
function bn(e) {
  if (!(e.R & 68)) {
    if (e.R & 1) {
      for (let t = e.C; t; t = t.G) {
        const n = t.S;
        if ((n.X && bn(n), e.R & 2)) {
          break;
        }
      }
    }
    (e.R & 2 || (e.T?.U && e.ie < M && !e.T?.Ee)) && B(e),
      (e.R &= 376 | a | o | l | d | f | p);
  }
}
function V(e, t) {
  const n = t?.transparent ?? !1,
    r = typeof t == "object" && !!t && "loadingValue" in t,
    i = {
      id: pe(t, n, z),
      l:
        (n ? 4 : 0) |
        !!t?.ownedWrite |
        (!z || t?.lazy ? 32 : 0) |
        (t?.sync ? 64 : 0) |
        (t?.ae ? 2 : 0) |
        (t?.xe ?? 0),
      ye: t?.equals ?? Nn,
      ke: null,
      A: z?.A ?? te,
      be: 0,
      X: e,
      le: r ? t.loadingValue : void 0,
      he: 0,
      ve: void 0,
      We: null,
      C: null,
      _: null,
      de: 0,
      o: null,
      Ze: null,
      _parent: z,
      Ge: null,
      Me: null,
      pe: null,
      R: t?.lazy ? 512 : 0,
      m: r ? 0 : 4,
      ie: M,
      ue: x,
      we: -1,
      Ie: r,
      T: null,
    };
  return t?.unobserved && (H(i).Ye = t.unobserved), jn(i, t), i;
}
function H(e) {
  return (e.T ??= {
    Ee: null,
    Se: null,
    U: void 0,
    fe: void 0,
    se: void 0,
    Ye: void 0,
    De: void 0,
    me: null,
    Le: null,
    Re: null,
    Ve: !1,
    je: x,
    Be: -1,
    ce: 0,
    P: x,
    I: 0,
    Te: null,
  });
}
function xn(e, t) {
  (e.R |= 128),
    (t.m & 4 || e.i !== 1) && We(O(t), (!e.i && e.m & 4) || Oe?.(e));
}
function Sn(e, t) {
  const n = Ie && e.l & 32_768,
    r = be && T !== null;
  if (
    !(
      (n && Be(e, t)) ||
      ((!r || (e.m & 4 && t.m & 1)) && !n && (!(e.l & (1 << 23)) || t.l & 1024))
    )
  ) {
    const i = O(t);
    if (r && T.over && k(T.over) === i && !n) {
      return !1;
    }
    if (!((!r && i === E && !n) || Cn(e, i))) {
      return St(e, i), (r || n) && Ee(e, t), !0;
    }
  }
  return xn(e, t), !1;
}
function Cn(e, t) {
  return (e.m & 4 || e.l & 1_048_576) && e.l & 256 && O(e) === t;
}
function wn(e) {
  return e !== null && e.Qe ? e.Ke : e;
}
function Tn(e) {
  S(e);
  const t = H(e);
  (t.Le = e.ke), (t.me = e.pe), (e.ke = null), (e.pe = null), (e.be = 0);
}
function En(e, t, n, r, i) {
  const a = i?.transparent ?? !1,
    o = {
      id: pe(i, a, z),
      l:
        (r << 23) |
        (a ? 4 : 0) |
        !!i?.ownedWrite |
        (i?.sync ? 64 : 0) |
        (i?.xe ?? 0),
      ye: !1,
      ke: null,
      A: z?.A ?? te,
      be: 0,
      X: e,
      le: void 0,
      he: 0,
      ve: void 0,
      We: null,
      C: null,
      _: null,
      de: 0,
      o: null,
      Ze: null,
      _parent: z,
      Ge: null,
      Me: null,
      pe: null,
      R: 512,
      m: 4,
      ie: M,
      ue: x,
      we: -1,
      Ie: !1,
      Ae: !1,
      ge: void 0,
      qe: t,
      Je: n,
      ze: void 0,
      i: r,
      T: null,
    };
  return i?.unobserved && (H(o).Ye = i.unobserved), jn(o, An), o;
}
var Dn = null;
function On(e) {
  Dn = e;
}
function kn(e) {
  return e.i ? Dn : null;
}
var An = { lazy: !0 };
function jn(e, t) {
  e.We = e;
  const n = z?.Qe ? z.Ke : z;
  z && le(z, e), n && (e.he = n.he + 1), Ve?.(e), !t?.lazy && B(e, !0);
}
function Mn(e, t) {
  const n = {
    ye: t?.equals ?? Nn,
    l: +!!t?.ownedWrite | (t?.ae ? 2 : 0),
    le: e,
    o: null,
    Ze: null,
    ie: M,
    ue: x,
    we: -1,
    T: null,
  };
  return t?.unobserved && (H(n).Ye = t.unobserved), n;
}
function Nn(e, t) {
  return e === t;
}
var Pn = null;
function U(e, t) {
  const n = R;
  R = !1;
  try {
    return e();
  } finally {
    R = n;
  }
}
function Fn(e, t) {
  if (e.R & 512) {
    (e.R &= -513), B(e, !0);
  } else if (e.R & 64 && e.l & 32) {
    const t = e._parent;
    if (t !== null) {
      if (t.R & 64) {
        e.l &= -33;
        return;
      }
      e.R & 32 || le(t, e);
    }
    B(e, !0);
  }
}
function In(e, t) {
  return !t || e.ue === x || t.l & 16;
}
var Ln = !1;
function Rn() {
  Ln = !0;
}
function zn(e) {
  return I.Y || e.ue === x || e.l & 4_194_304
    ? x
    : e.l & 256
      ? e.T.Be === M
        ? e.T.je
        : x
      : e.le;
}
function Bn(e) {
  const t = e.T;
  t.Be !== M && ((t.je = e.ue), (t.Be = M), (Ln = !0));
}
var Vn = [];
function Hn(e) {
  return (e.R |= s), !0;
}
function Un() {
  if (((Ln = !1), Vn.length !== 0)) {
    for (const e of Vn) {
      e.l &= ~y;
    }
    Vn.length = 0;
  }
}
function Wn(e, t) {
  e.he >= j.Fe ? (Rt(t), Lt(j), bn(e)) : t.l & 65_536 && bn(e);
  const n = e.he;
  n >= t.he && e._parent !== t && (t.he = n + 1);
}
function Gn(e) {
  let t = z;
  t?.Qe && (t = t.Ke);
  const n = e,
    r = e;
  if (Pn !== null) {
    return Pn(e, t);
  }
  if (
    (typeof n.X == "function" && Fn(e),
    !n.X && e.T?.De === void 0 && (!Ln || e.ue === x) && !(e.l & 2048))
  ) {
    return (t && (R && Xt(e, t), e.l & 256 && !(t.l & 16) && Sn(t, e))) ||
      !t ||
      e.ue === x ||
      t.l & 16 ||
      (e.ue === e.le && Object.is(e.ue, e.le))
      ? e.le
      : (Jn(t), e.ue);
  }
  let i = !1;
  if (
    (t &&
      (R && (Xt(e, t), r.X && Wn(r, t)),
      e.l & 256 &&
        !(e.l & 2048) &&
        !(t.l & 16) &&
        (r.m & 4 ? xn(t, e) : (i = Sn(t, e)))),
    r.m & 1 && !i)
  ) {
    if (t) {
      if (!(t.l & 16) || r.m & 4) {
        throw (!R && e !== t && Xt(e, t), r.T?.U);
      }
    } else if (r.m & 4) {
      throw r.T?.U;
    }
  }
  if (r.X && r.m & 2) {
    if (R && r.ie < M) {
      return B(r), Gn(e);
    }
    throw (!i && e.l & 2_097_152 && qn(e, t), r.T?.U);
  }
  (i || !t) && Kn(e);
  const a = qn(e, i ? null : t);
  return (
    !t &&
      typeof n.X == "function" &&
      e.l & 32 &&
      !(r.m & 1) &&
      !e.o &&
      (Jt.add(e), N()),
    a
  );
}
function Kn(e) {
  if (e.T?.Te) {
    throw e.T.Te;
  }
}
function qn(t, n) {
  if (t.ue !== x && t.m & 4 && (!n || n.l & 16)) {
    throw new e(null);
  }
  const r = n && Ln ? zn(t) : x;
  if (r !== x) {
    return Hn(n), r;
  }
  if (In(t, n)) {
    return t.le;
  }
  if ((Jn(n, t), t.l & 2_097_152)) {
    throw t.ue;
  }
  return t.ue;
}
function Jn(e, t) {
  t?.m & 4 || (e.R |= l);
}
function Yn(e) {
  I.Y || e.l & 4_194_304 || ((e.l |= y), Vn.push(e));
}
var Xn = null;
function Zn(t, n, r) {
  if (t.ye === Nn) {
    return n === r;
  }
  try {
    return t.ye && t.ye(n, r);
  } catch (n) {
    if (!(n instanceof e)) {
      return _n(t, 2, n), !0;
    }
  }
}
function Qn(e, t) {
  Xn !== null && Xn(e);
  const n = e.ue === x ? e.le : e.ue;
  if (
    (typeof t == "function" && (t = t(n)),
    e.l & 256 && A(O(e)),
    !(e.m & 4 || e.T?.Te || !Zn(e, n, t)))
  ) {
    return t;
  }
  const r = e.ue !== x;
  return (
    r ? e.l & 256 && !I.Y && Bn(e) : Ct(e),
    (e.ue = t),
    z !== null && Yn(e),
    e.X !== void 0 && (e.ie = M),
    (r && e.we === wt) || (Et(e), N()),
    t
  );
}
function $n(e, t) {
  const n = e.l & 256 && !(e.R & 1024) && O(e) !== E;
  if (n && typeof t == "function") {
    const n = t(e.le);
    t = () => n;
  }
  return (
    e.m & 2 && ((e.T.Te = e.T.U), _n(e, 0)),
    (t = Qn(e, t)),
    (e.l &= ~_),
    n ? ((e.R = (e.R & -2) | 2), Pt(e, j), N()) : e.ue !== x && (e.R |= a),
    t
  );
}
function W(e, t) {
  const n = z,
    r = R;
  (z = e), (R = !1);
  try {
    return t();
  } finally {
    (z = n), (R = r);
  }
}
function er(e, t = !0) {
  try {
    return e();
  } finally {
  }
}
var tr = null;
function nr(e, t = C()) {
  let n;
  if (
    (t && (n = t.A[e.id]), n === void 0 && (n = e.defaultValue), n === void 0)
  ) {
    throw new i();
  }
  return n;
}
function rr(e, t, n = C()) {
  if (!n) {
    throw new r();
  }
  n.A = { ...n.A, [e.id]: t === void 0 ? e.defaultValue : t };
}
function ir(e, t, n, r) {
  const i = En(e, t, n, r?.user ? 2 : 1, r);
  B(i, !0),
    r?.defer
      ? Ot(i)
      : i.ue === x &&
        (i.T?.Re?.P || i.i === 2 || r?.schedule
          ? I.enqueue(i.i, sr.bind(null, i), i.T?.Re)
          : sr(i, 0));
}
function ar() {
  const e = this.m,
    t = this.T?.U;
  if (e & 2) {
    if ((I.notify(this, 1, 0), this.i === 2)) {
      this.m & 2 && Dt(this);
      return;
    }
    or(this, n(t));
  } else {
    this.i === 1 && I.notify(this, 3, e, t);
  }
}
function or(e, t, n) {
  if (!I.notify(e, 2, 2)) {
    throw (gt(t), t);
  }
}
function sr(e, r) {
  if (!e.Ae || e.R & 64 || (r && je?.(e)) || (r && ze?.(e))) {
    return;
  }
  if (e.m & 2 && e.i === 2) {
    const t = n(e.T?.U);
    (e.ge = e.le), (e.Ae = !1);
    try {
      e.Je
        ? e.Je(t, () => {
            const t = e.ze;
            (e.ze = void 0), t?.();
          })
        : console.error(t);
    } catch (t) {
      or(e, t);
    }
    return;
  }
  const i = e.T?.U == null,
    a = e.ze;
  e.ze = void 0;
  try {
    a?.(), (e.ze = e.qe(e.le, e.ge));
  } catch (n) {
    (H(e).U = new t(e, n)), (e.m |= 2), or(e, n);
  } finally {
    (e.ge = e.le), (e.Ae = !1), i && Ut(e);
  }
}
P.q = sr;
function cr(e, t) {
  let n = !1,
    r,
    i = () => {
      if (!a.Ae || a.R & 64 || je?.(a)) {
        return;
      }
      const e = wt;
      n = !1;
      try {
        (a.Ae = !1), B(a);
      } finally {
      }
      for (let t = a.C; t !== null; t = t.G) {
        const o = t.S;
        if (
          o.ue !== x &&
          !(o.l & 2048) &&
          (o.ue !== o.le || !Object.is(o.ue, o.le))
        ) {
          if (o.l & 256) {
            n ||
              ((n = !0),
              O(o).rn[1].push(
                (r ||= () => {
                  n && ((a.Ae = !0), i());
                })
              ));
          } else if (o.we <= e || o.X) {
            L(a), N();
            break;
          }
        }
      }
    },
    a = V(
      () => {
        const t = a.ze;
        (a.ze = void 0), t?.();
        const n = er(e);
        a.ze = n;
      },
      { ...t, lazy: !0 }
    );
  (a.ze = void 0),
    (a.l = (a.l & -33) | 16),
    (a.Ae = !0),
    (a.i = 3),
    (a.Z = i),
    L(a),
    N();
}
On(ar);
var lr = new WeakSet();
function ur(e) {
  for (let t = e; t; t = t._parent) {
    const e = t[mt];
    if (e !== void 0) {
      return e;
    }
  }
}
function dr(e) {
  const t = [];
  for (let n = e; n; n = n._parent) {
    const e = n._name;
    typeof e == "string" && e.length && t.push(e);
  }
  return t.length ? t.reverse() : void 0;
}
function fr(e, t, n) {
  if (e !== null && (typeof e == "object" || typeof e == "function")) {
    if (lr.has(e)) {
      return;
    }
    lr.add(e);
  }
  const r = ur(t);
  if (r === void 0) {
    return;
  }
  const i = {},
    a = dr(t),
    o = dr(n) ?? a;
  o !== void 0 && (i.ownerPath = o), a !== void 0 && (i.boundaryPath = a);
  try {
    r(e, i);
  } catch (e) {
    console.error(e);
  }
}
var pr = Symbol(0),
  mr = Symbol(0),
  hr = Symbol(0),
  gr = Symbol(0);
function _r(e) {
  return Reflect.ownKeys(e).filter((t) =>
    Object.prototype.propertyIsEnumerable.call(e, t)
  );
}
var vr = null;
function G(e) {
  return ge(e);
}
function K(e) {
  const t = Gn.bind(null, e);
  return (t[ne] = e), t;
}
function yr(e, t) {
  if (typeof e == "function") {
    const n = V(e, t);
    return (n.l &= -33), [K(n), $n.bind(null, n)];
  }
  const n = Mn(e, t);
  return tr !== null && tr(n), [K(n), Qn.bind(null, n)];
}
function q(e, t) {
  return K(V(e, t));
}
function br(e, t, n) {
  ir(e, t.effect || t, t.error, { user: !0, ...n });
}
function xr(e, t, n) {
  ir(e, t, void 0, n);
}
function Sr(e) {
  const t = C();
  t && !(t.l & 16)
    ? cr(() => U(e), void 0)
    : I.enqueue(2, function t() {
        if (j.Et >= j.Fe) {
          return I.enqueue(2, t);
        }
        e();
      });
}
function Cr(e, t, n) {
  const r = typeof n?.keyed == "function" ? n.keyed : void 0,
    i = t.length > 1,
    a = t,
    o = {
      H: ve(),
      it: 0,
      st: e,
      ot: [],
      ft: a,
      ht: [],
      ln: [],
      Xe: r,
      ct: r || n?.keyed === !1 ? [] : void 0,
      lt: i && n?.keyed !== !1 ? [] : void 0,
      ut: n?.keyed === !1,
      L: n?.fallback,
    },
    s = V(Ar.bind(o), void 0);
  return (s.l &= -33), K(s);
}
var wr = { ownedWrite: !0 };
function Tr(e, t, n, r) {
  let i = e.ot,
    a = e.it - 1,
    o = [],
    s = [],
    c = [],
    l = 256,
    u = r,
    d = r,
    f = !1;
  while (u <= a && d <= n - 1) {
    const e = i[u],
      r = t[d];
    if (e === r) {
      (f ||= (c.push(u, d, 0), !0)), c[c.length - 1]++, u++, d++;
      continue;
    }
    f = !1;
    let p = -1,
      m = Math.min(32 - o.length, a - u, l);
    for (let e = 1; e <= m; e++) {
      if (i[u + e] === r) {
        p = e;
        break;
      }
    }
    l -= p === -1 ? m : p;
    let h = -1;
    m = Math.min(32 - s.length, n - 1 - d, l);
    for (let n = 1; n <= m; n++) {
      if (t[d + n] === e) {
        h = n;
        break;
      }
    }
    if (((l -= h === -1 ? m : h), p !== -1 && (h === -1 || p <= h))) {
      while (p-- > 0) {
        o.push(u++);
      }
    } else if (h === -1) {
      if (l <= 0 || o.length === 32 || s.length === 32) {
        return !1;
      }
      o.push(u++), s.push(d++);
    } else {
      while (h-- > 0) {
        s.push(d++);
      }
    }
  }
  for (; u <= a; u++) {
    if (o.length === 32) {
      return !1;
    }
    o.push(u);
  }
  for (; d <= n - 1; d++) {
    if (s.length === 32) {
      return !1;
    }
    s.push(d);
  }
  return Er(e, t, n, o, s, c);
}
function Er(e, t, n, r, i, a) {
  let o = e.ot,
    s,
    c,
    l;
  if (i.length !== 0) {
    for (l = Array(r.length), c = 0; c < i.length; c++) {
      let e = -1;
      for (s = 0; s < r.length; s++) {
        if (!l[s] && o[r[s]] === t[i[c]]) {
          e = s;
          break;
        }
      }
      if (e === -1) {
        return !1;
      }
      (l[e] = !0), (i[c] = (i[c] << 6) | e);
    }
  }
  if (r.length !== 0 || i.length !== 0) {
    const e = new Set();
    for (s = 0; s < r.length; s++) {
      e.add(o[r[s]]);
    }
    for (c = 0; c < i.length; c++) {
      e.add(t[i[c] >> 6]);
    }
    for (let t = 0; t < a.length; t += 3) {
      const n = a[t];
      for (let r = 0, i = a[t + 2]; r < i; r++) {
        if (e.has(o[n + r])) {
          return !1;
        }
      }
    }
  }
  const u = e.ht,
    d = e.ln,
    f = u.slice(0, n),
    p = d.slice(0, n);
  for (let e = 0; e < a.length; e += 3) {
    const t = a[e],
      n = a[e + 1];
    if (t !== n) {
      for (let r = 0; r < a[e + 2]; r++) {
        (f[n + r] = u[t + r]), (p[n + r] = d[t + r]);
      }
    }
  }
  for (c = 0; c < i.length; c++) {
    const e = i[c] >> 6,
      t = r[i[c] & 63];
    (f[e] = u[t]), (p[e] = d[t]);
  }
  for (
    e.ht = f, e.ln = p, e.it = n, e.ot = t.slice(0), s = 0;
    s < r.length;
    s++
  ) {
    (l !== void 0 && l[s]) || d[r[s]].dispose();
  }
  return !0;
}
function Dr(e, t, n, r, i, a, o, s, c) {
  let l = e.Xe,
    u = e.ot,
    d = e.ln,
    f = [],
    p = n;
  for (let m = n; m <= i; p++, m++) {
    const i = l ? l(t[m]) : t[m];
    while (p <= r && (l ? l(u[p]) : u[p]) !== i) {
      f.push(d[p++]);
    }
    if (p > r) {
      return o.fill(void 0), null;
    }
    (a[m] = e.ht[p]),
      (o[m - n] = d[p]),
      s && (s[m - n] = e.ct[p]),
      c && (c[m - n] = e.lt[p]);
  }
  for (; p <= r; p++) {
    f.push(d[p]);
  }
  return f;
}
function Or(e, t, n, r, i, a, o, s, c) {
  let l = e.ln,
    u = e.ct,
    d = e.lt,
    f = e.it,
    p = n - f,
    m,
    h;
  if (p > 0) {
    for (
      l.length = n,
        u && (u.length = n),
        d && (d.length = n),
        m = f - 1,
        h = n - 1;
      m > i;
      m--, h--
    ) {
      (l[h] = l[m]), u && (u[h] = u[m]), d && (d[h] = d[m]);
    }
  } else if (p < 0) {
    for (m = i + 1, h = a + 1; m < f; m++, h++) {
      (l[h] = l[m]), u && (u[h] = u[m]), d && (d[h] = d[m]);
    }
    (l.length = n), u && (u.length = n), d && (d.length = n);
  }
  for (h = r; h <= a; h++) {
    (l[h] = o[h - r]),
      u && kr((u[h] = s[h - r]), t[h]),
      d && Qn((d[h] = c[h - r]), h);
  }
  for (h = a + 1; h < n; h++) {
    u && kr(u[h], t[h]), d && p !== 0 && Qn(d[h], h);
  }
}
var kr = (e, t) => (e.le === t && e.ue === x) || Qn(e, t);
function Ar() {
  this.H.Ke = C();
  let e = this.st() || [];
  e[pr], (e = vr?.(e[mr]) ?? e);
  const t = e.length;
  return (
    W(this.H, () => {
      let n,
        r,
        i,
        a,
        o,
        s = this.ct
          ? this.ut
            ? () => ((a[i] = Mn(e[r], wr)), this.ft(K(a[i]), r))
            : () => (
                (a[i] = Mn(e[r], wr)),
                o && (o[i] = Mn(r, wr)),
                this.ft(K(a[i]), o ? K(o[i]) : void 0)
              )
          : this.lt
            ? () => {
                const t = e[r];
                return (o[i] = Mn(r, wr)), this.ft(t, K(o[i]));
              }
            : () => {
                const t = e[r];
                return this.ft(t);
              };
      if (t === 0) {
        this.it !== 0 &&
          (this.H.dispose(!1),
          (this.ln = []),
          (this.ot = []),
          (this.ht = []),
          (this.it = 0),
          (this.ct &&= []),
          (this.lt &&= [])),
          this.L &&
            !this.ht.length &&
            (this.ln[0]?.dispose(),
            (this.ht[0] = W((this.ln[0] = ve()), this.L)));
      } else if (this.it === 0) {
        const c = Array(t),
          l = Array(t);
        (a = this.ct && Array(t)), (o = this.lt && Array(t));
        try {
          for (r = 0; r < t; r++) {
            (i = r), (c[r] = W((l[r] = ve()), s));
          }
        } catch (e) {
          for (n = 0; n <= r; n++) {
            l[n]?.dispose();
          }
          throw e;
        }
        this.ln[0] && this.ln[0].dispose(),
          (this.ht = c),
          (this.ln = l),
          a && (this.ct = a),
          o && (this.lt = o),
          (this.ot = e.slice(0)),
          (this.it = t);
      } else {
        let c, l, u, d, f, p, m, h, g;
        for (
          c = 0, l = Math.min(this.it, t);
          c < l &&
          (this.ot[c] === e[c] || (this.ct && jr(this.Xe, this.ot[c], e[c])));
          c++
        ) {
          this.ct && kr(this.ct[c], e[c]);
        }
        for (
          l = this.it - 1, u = t - 1;
          l >= c &&
          u >= c &&
          (this.ot[l] === e[u] || (this.ct && jr(this.Xe, this.ot[l], e[u])));
          l--, u--
        ) {}
        if (c === t && this.it === t) {
          this.ot = e.slice(0);
          return;
        }
        if (
          t <= this.it &&
          l - c > 64 &&
          this.ct === void 0 &&
          this.lt === void 0
        ) {
          let n = c + ((u - c) >> 1),
            r = e[n],
            i = Math.min(l, n + 32),
            a = Math.max(c, n - 32);
          while (a <= i && this.ot[a] !== r) {
            a++;
          }
          if (a <= i && Tr(this, e, t, c)) {
            return;
          }
        }
        const _ = t - this.it,
          v = u - c + 1,
          y = Array(t),
          b = Array(v);
        (a = this.ct ? Array(v) : void 0), (o = this.lt ? Array(v) : void 0);
        const x = _ < 0 ? Dr(this, e, c, l, u, y, b, a, o) : null;
        if (x === null) {
          for (p = new Map(), m = Array(v), r = u; r >= c; r--) {
            (d = e[r]),
              (f = this.Xe ? this.Xe(d) : d),
              (n = p.get(f)),
              (m[r - c] = n === void 0 ? -1 : n),
              p.set(f, r);
          }
          for (n = c; n <= l; n++) {
            (d = this.ot[n]),
              (f = this.Xe ? this.Xe(d) : d),
              (r = p.get(f)),
              r !== void 0 && r !== -1
                ? ((y[r] = this.ht[n]),
                  (b[r - c] = this.ln[n]),
                  a && (a[r - c] = this.ct[n]),
                  o && (o[r - c] = this.lt[n]),
                  (r = m[r - c]),
                  p.set(f, r))
                : (h ??= []).push(this.ln[n]);
          }
          try {
            for (r = c; r <= u; r++) {
              b[r - c] === void 0 &&
                ((g ??= []).push((b[r - c] = ve())),
                (i = r - c),
                (y[r] = W(b[r - c], s)));
            }
          } catch (e) {
            if (g) {
              for (n = 0; n < g.length; n++) {
                g[n].dispose();
              }
            }
            throw e;
          }
        } else {
          x.length !== 0 && (h = x);
        }
        for (n = 0; n < c; n++) {
          y[n] = this.ht[n];
        }
        for (r = u + 1; r < t; r++) {
          y[r] = this.ht[r - _];
        }
        if (
          (Or(this, e, t, c, l, u, b, a, o),
          (this.ht = y),
          (this.it = t),
          (this.ot = e.slice(0)),
          h)
        ) {
          for (n = 0; n < h.length; n++) {
            h[n].dispose();
          }
        }
      }
    }),
    this.ht
  );
}
function jr(e, t, n) {
  return !e || e(t) === e(n);
}
function Mr(e, t) {
  if (typeof e == "function" && !e.length) {
    if (t?.doNotUnwrap) {
      return e;
    }
    do {
      e = e();
    } while (typeof e == "function" && !e.length);
  }
  if (!t?.skipNonRendered || (e != null && e !== !0 && e !== !1 && e !== "")) {
    if (Array.isArray(e)) {
      const n = [];
      return Nr(e, n, t)
        ? () => {
            const e = [];
            return Nr(n, e, { ...t, doNotUnwrap: !1 }), e;
          }
        : n;
    }
    return e;
  }
}
function Nr(t, n = [], r) {
  let i = null,
    a = !1;
  for (let o = 0; o < t.length; o++) {
    try {
      let e = t[o];
      if (typeof e == "function" && !e.length) {
        if (r?.doNotUnwrap) {
          n.push(e), (a = !0);
          continue;
        }
        do {
          e = e();
        } while (typeof e == "function" && !e.length);
      }
      Array.isArray(e)
        ? (a = Nr(e, n, r) || a)
        : (r?.skipNonRendered &&
            (e == null || e === !0 || e === !1 || e === "")) ||
          n.push(e);
    } catch (t) {
      if (!(t instanceof e)) {
        throw t;
      }
      i = t;
    }
  }
  if (i) {
    throw i;
  }
  return a;
}
var Pr = Symbol(""),
  Fr = Symbol(""),
  Ir = null,
  Lr = new Set(),
  Rr = (e) => e.A[Pr],
  zr = (e) => !!e && ((e.i === 2 && e.L) || zr(e._parent)),
  Br = (e) => e.i === 2 || !e.D || e.h || zr(e._parent);
function Vr(e, t, n = t) {
  e.F.set(t, n), Lr.add(e);
}
function Hr(e, t, r, i = t) {
  if (e.i === 2) {
    (r ??= t.T?.U), (i = r?.source ?? t), i.R & 64 && (i = t);
    const a = n(r);
    Qn(e.U, a), fr(a, e.H, i);
  } else {
    e.D = !1;
  }
  Vr(e, t, i), e.h && Ur(e), e.L || Wr(e);
}
function Ur(e) {
  (e.D = !1), (e.P = e.B);
  const t = e.j;
  !e.P && t.l & 256 && O(t) !== E && st(t);
}
function Wr(e) {
  e.j !== null && !(e.j.R & 96) && (L(e.j), N());
}
function Gr(e, t, n) {
  if (t === 0) {
    if (Lr.size) {
      for (let t = Rr(e); t; t = t._parent) {
        !(t.F.get(e)?.m & (t.i | 1)) &&
          t.F.delete(e) &&
          !Qr(t, 0) &&
          t.L &&
          Wr(t);
      }
    }
    return !1;
  }
  for (let r = Rr(e); r; r = r._parent) {
    if (r.i & t) {
      if (Br(r)) {
        return Hr(r, e, n), !r.h || 2;
      }
      Vr(r, e);
    } else {
      r.L && r.i > t && Vr(r, e);
    }
  }
  return !1;
}
function Kr(e) {
  for (let t = Rr(e); t; t = t._parent) {
    if (t.i & 1 && Br(t)) {
      return t.h;
    }
  }
}
function qr(e, t) {
  for (let t = Rr(e); t; t = t._parent) {
    if (t.L) {
      return t;
    }
  }
  let n,
    r = e.o;
  if (t || e.l & 16_384) {
    for (
      t ||= new Set(), n = e.i != 1;
      r && (n = t.size == t.add(r.u).size || qr(r.u, t));
    ) {
      r = r.t;
    }
  }
  return n;
}
function Jr(e) {
  const t = qr(e);
  return t !== void 0 && ((t.M ??= new Set()).add(e), !0);
}
function Yr(e) {
  if (e.M !== null) {
    for (const t of e.M) {
      const e = t.i;
      I.enqueue(e === 3 ? 2 : e, e === 3 ? t.Z : (t.W ??= P.q.bind(null, t)));
    }
    e.M = null;
  }
}
function Xr(e, t, n) {
  if (!(n.m & 3 || t.m & 2)) {
    for (let n = Rr(t); n && n !== e; n = n._parent) {
      if (n.i & 1 && Br(n)) {
        return !(n.j.l & 256);
      }
    }
  }
  return !1;
}
function Zr(e, t, n) {
  for (let r = e.C, i; r; r = r.G) {
    if (
      (i = r.S) === t ||
      ((n ||= new Set()).size < n.add(i).size && Zr(i, t, n))
    ) {
      return 1;
    }
  }
}
function Qr(e, t) {
  const n = e.i | 1;
  for (const [r, i] of e.F) {
    if (!((r.R | i.R) & 64)) {
      if (
        ((r.m & n || (i.m & n && Zr(r, i))) && !(n & 2 && Xr(e, r, i))) ||
        (n & 2 && i.l & 2_097_152) ||
        (r.l & 32_768 && r.R & 8)
      ) {
        if (t === 0) {
          break;
        }
        continue;
      }
      if ((i !== e.K || e.h) && (i.l & 2304) == 256) {
        if (!(t && e.D)) {
          continue;
        }
        A(O(i));
      }
    }
    e.F.delete(r);
  }
  return e.F.size;
}
function $r() {
  for (const e of Lr) {
    const t = e.j.R;
    if (t & 64) {
      Lr.delete(e);
      continue;
    }
    if (t & 32) {
      continue;
    }
    if (!e.D) {
      for (const [t] of e.F) {
        for (const n of t.m & 1 ? t.T?.se || [] : [t]) {
          if (!(n.l & 256)) {
            for (let r = n.C; r; r = r.G) {
              const i = r.S;
              i.l & 256 && (n === t || !O(i).tt) && Vr(e, i);
            }
          }
        }
      }
    }
    Qr(e);
    const n = e.j;
    e.i & 1 &&
      !e.D &&
      n.l & 256 &&
      [...e.F].every(([, e]) => !(e.m & 1) && e.l & 256 && O(e) === O(n)) &&
      (e.F.clear(), (e.D = !0)),
      (e.h = !1),
      e.F.size === 0 && (Lr.delete(e), e.L && Wr(e));
  }
}
function ei(e) {
  if (!e.D) {
    e.L &&
      e.P === null &&
      e.B === null &&
      T !== null &&
      ((e.B = T), Ur(e), Wr(e));
    return;
  }
  (e.h = !0), (e.j.l &= ~b);
  let t = T;
  t === null && I.Y && C().l & 32_768 && (A(null), (t = P.J(E))),
    (e.B = t),
    Lr.add(e);
  const n = e.F.size;
  ot(e.H, E, (t) => Vr(e, t));
  for (const [t] of e.F) {
    if (e.F.size !== n || (t.m & 1 && !(t.R & 64))) {
      for (let t = e._parent; t !== null; t = t._parent) {
        if (t.i & 1) {
          for (const [n] of e.F) {
            t.F.delete(n);
          }
        }
      }
      Ur(e), Wr(e);
      return;
    }
  }
}
function ti(e) {
  for (const t of new Set(e.F.values())) {
    t.X !== void 0 && !(t.R & 64) && B(t);
  }
  N();
}
function ni(t, n, r, i) {
  const a = ve(),
    o = {
      i: t,
      _parent: Rr(a) ?? null,
      H: a,
      K: null,
      j: null,
      F: new Map(),
      D: t === 2,
      h: !1,
      B: null,
      P: null,
      L: !1,
      M: null,
      v: null,
      $: !1,
      ee: !1,
      U: t === 2 ? Mn(void 0, ii) : null,
      ne: r,
      re: null,
    };
  if (
    (t === 1 && a.A[Fr],
    C() &&
      ge(() => {
        Lr.delete(o);
      }),
    i)
  ) {
    let t = !1;
    W(a, () =>
      V(() => {
        try {
          i();
        } catch (t) {
          if (!(t instanceof e)) {
            if (!I.notify(C(), 2, 2, t)) {
              throw (gt(t), t);
            }
            return;
          }
        }
        t ? ei(o) : (t = !0);
      })
    ).l |= v;
  }
  const s = { ...a.A, [Pr]: o };
  Ir !== null && (s[Fr] = null), (a.A = s);
  const c = W(a, () => {
    const e = V(n);
    return V(() => Mr(Gn(e)));
  });
  o.K = c;
  const l = V(
    () => {
      const n = C();
      if ((!(o.h || n.l & 256) && (n.l |= b), o.$ && (Xt(c, n), o.$))) {
        if (o.ee) {
          o.L = !0;
          return;
        }
        return ri(o);
      }
      const r = c.m & 3;
      if (r !== 0) {
        if ((Xt(c, n), r & t)) {
          if (Br(o)) {
            return Hr(o, c, void 0), ri(o);
          }
          Vr(o, c);
        }
        throw c.T.U;
      }
      if (
        Br(o) &&
        ((o.F.size !== 0 && n.m & 4 && !(n.l & 256)) || Qr(o, !0) !== 0)
      ) {
        return ri(o);
      }
      let i;
      try {
        i = Gn(c);
      } catch (n) {
        if (n instanceof e ? t === 1 : t === 2) {
          if (Br(o)) {
            return Hr(o, c, n), ri(o);
          }
          Vr(o, c);
        }
        throw n;
      }
      if (Br(o) && o.F.size !== 0) {
        return ri(o);
      }
      (o.D = !0), (o.L = !1);
      const a = o.re,
        s = () => {
          !o.L && o.re === a && (a.m & 2 && N(), ie(a), (o.re = null));
        };
      return a !== null && (o.j.le === a.le ? I.enqueue(1, s) : s()), Yr(o), i;
    },
    { ae: !0 }
  );
  return (l.l |= v), (c.l |= b), (o.j = l), K(l);
}
function ri(e) {
  const t = C();
  e.P !== null && (Ue(e.P), (t.R |= d), (e.P = null)),
    (e.L = !0),
    e.re === null &&
      (e.re = W(t._parent, () => V(() => e.ne(e), { id: t.id, lazy: 1 })));
  const n = T,
    r = t.R,
    i = Gn(e.re);
  return Ue(n), (t.R ^= (t.R ^ r) & (u | d)), i;
}
var ii = { ownedWrite: !0, ae: !0 };
function ai(e, t, n) {
  return ni(1, e, () => t(), n?.on);
}
function oi(e, t) {
  return ni(2, e, (e) => t(K(e.U), () => ti(e)));
}
Me(Gr, (e, t) => !t && (e.m & 4 ? Gr(e, 1) : Kr(e)), qr, $r, Jr);
var si = !1;
function ci(e, t) {
  const n = Symbol((t && t.name) || "");
  function r(e) {
    return ye(() => (rr(r, e.value), ui(() => e.children)));
  }
  return (r.id = n), (r.defaultValue = e), r;
}
function li(e) {
  return nr(e);
}
function ui(e) {
  const t = q(e, { lazy: !0 }),
    n = q(() => Mr(t()), { lazy: !0, sync: !0 });
  return (
    (n.toArray = () => {
      const e = n();
      return Array.isArray(e) ? e : e == null ? [] : [e];
    }),
    n
  );
}
var di = { hydrating: !1, registry: void 0, done: !1 };
function fi() {
  return di.hydrating && (!di.isClaiming || di.isClaiming());
}
var pi,
  J = (...e) => q(...e),
  mi = (...e) => yr(...e),
  hi = (...e) => oi(...e),
  gi = (...e) => ye(...e),
  _i = (...e) => xr(...e),
  vi = (...e) => br(...e),
  yi = (e, t, n) => ai(e, t, n);
function Y(e, t, n, r) {
  return U(() => e(t || {}));
}
function bi(e, t, n) {
  let r = t?.export,
    i,
    a,
    o = () => {
      if (a) {
        return a;
      }
      const t = (a = e());
      return (
        t.then(
          (e) => {
            i = () => (r ? e[r] : e.default);
          },
          () => {
            a === t && (a = void 0);
          }
        ),
        t
      );
    },
    s = (e) => {
      di.hydrating && (i = pi(i, n, r));
      let t = i;
      t ||= (o(), q(() => o().then((e) => (r ? e[r] : e.default))));
      let a;
      return q(() => ((a = (i || t)()) ? Y(a, e) : ""), { sync: !0 });
    };
  return (s.preload = o), (s.moduleUrl = n), s;
}
var xi = (e) => {
  throw `Stale read from <${e}>.`;
};
function Si(e) {
  let t =
      "fallback" in e
        ? { keyed: e.keyed, fallback: () => e.fallback }
        : { keyed: e.keyed },
    n = C(),
    r,
    i = () => W(n, () => Cr(() => e.each, e.children, t));
  return di.hydrating && (r = i()), () => (r ??= i())();
}
function Ci(e) {
  const t = e.keyed,
    n = q(() => e.when, void 0),
    r = t ? n : q(n, { equals: (e, t) => !e == !t, sync: !0 });
  return q(
    () => {
      const i = r();
      if (i) {
        const a = e.children;
        return typeof a == "function" && a.length > 0
          ? U(t ? () => a(i) : () => a(() => (r() || xi("Show"), n())), si)
          : a;
      }
      return e.fallback;
    },
    { sync: !0 }
  );
}
function wi(e) {
  return hi(
    () => e.children,
    (t, n) => {
      const r = e.fallback;
      return typeof r == "function" ? r(t, n) : r;
    }
  );
}
function Ti(e) {
  return yi(
    () => e.children,
    () => e.fallback,
    "on" in e ? { on: () => e.on } : void 0
  );
}
var Ei = di,
  X = Symbol("slot"),
  Di = Symbol("host"),
  Oi = { transparent: !0, sync: !0 },
  ki = { sync: !0 };
function Ai(e, t, n) {
  _i(e, t, n ? { sync: !0, ...n, transparent: !n.scope } : Oi);
}
function ji(e) {
  return J(() => e(), ki);
}
function Mi(e, t, n, r) {
  let i = e.moveBefore && e.isConnected && document.activeElement;
  i === document.body && (i = null);
  const a = r || e,
    o = (t, n) => {
      i && t.isConnected && t.contains(i)
        ? e.moveBefore(t, n)
        : e.insertBefore(t, n),
        (r || t[X]) && (t[X] = a);
    };
  if (!t.length) {
    for (const e of n) {
      o(e, r);
    }
    return;
  }
  let s = (t) => {
      if (!t) {
        return !1;
      }
      const n = t[X];
      return t.parentNode === e && (!n || n === a);
    },
    c = n.length,
    l = t.length,
    u = c,
    d = 0,
    f = 0,
    p = t[l - 1],
    m = s(p) ? p.nextSibling : r || null,
    h = null,
    g,
    _;
  while (d < l || f < u) {
    if (t[d] === n[f]) {
      d++, f++;
    } else {
      while (l > d && u > f && t[l - 1] === n[u - 1]) {
        l--, u--;
      }
      if (l === d) {
        let e = u;
        while (e < c && !s(n[e])) {
          e++;
        }
        const t = e < c ? n[e] : m;
        while (f < u) {
          o(n[f++], t);
        }
      } else if (u === f) {
        while (d < l) {
          const e = t[d++];
          (h && h.has(e)) || !s(e) || e.remove();
        }
      } else if (
        (g = t[d]) === n[u - 1] &&
        n[f] === t[l - 1] &&
        g.parentNode === e &&
        (!(_ = g[X]) || _ === a)
      ) {
        do {
          if ((o(t[--l], g), f++, d >= l - 1 || f >= u)) {
            break;
          }
        } while (t[d] === n[u - 1] && n[f] === t[l - 1]);
      } else {
        if (!s(t[d])) {
          d++;
          continue;
        }
        if (!h) {
          h = new Map();
          let e = f;
          while (e < u) {
            h.set(n[e], e++);
          }
        }
        const c = h.get(t[d]);
        if (c == null) {
          t[d++].remove();
        } else if (f < c && c < u) {
          let s = d,
            p = 1,
            m;
          while (++s < l && s < u && (m = h.get(t[s])) != null && m === c + p) {
            p++;
          }
          if (p > c - f) {
            const e = t[d];
            while (f < c) {
              o(n[f++], e);
            }
          } else {
            const s = n[f++],
              c = t[d++];
            i && e.contains(i) ? o(s, c) : e.replaceChild(s, c),
              (r || s[X]) && (s[X] = a);
          }
        } else {
          d++;
        }
      }
    }
  }
}
var Ni = new Set(["title", "meta", "link", "style", "script", "base"]),
  Pi = /^[a-zA-Z_][a-zA-Z0-9_:.-]*$/,
  Fi = new Set([
    "preload",
    "modulepreload",
    "prefetch",
    "preconnect",
    "dns-prefetch",
    "stylesheet",
  ]),
  Ii = ["as", "crossorigin", "type", "media", "imagesrcset", "imagesizes"],
  Li = new Set(["crossorigin", "integrity", "referrerpolicy", "fetchpriority"]);
function Ri(e) {
  return typeof e == "function" ? e() : e;
}
function zi(e, t) {
  const n = {};
  for (const r in e) {
    n[r] = t && r in t ? t[r] : Ri(e[r]);
  }
  return n;
}
function Bi(e) {
  const t = e.tag;
  if (t === "link") {
    const t = Ri(e.props && e.props.rel);
    return { resource: Fi.has(t), rel: t };
  }
  return t === "style"
    ? { resource: !!(e.props && "href" in e.props) }
    : t === "script"
      ? { resource: !!(e.props && "src" in e.props) }
      : { resource: !1 };
}
function Vi(e, t) {
  if (t == null || t === !1) {
    return null;
  }
  if (e === "imagesrcset" || e === "imagesizes") {
    return typeof t == "string" && t !== "" ? t : null;
  }
  const n = t === !0 ? "" : String(t);
  return e === "as"
    ? Hi(n)
    : e === "crossorigin"
      ? n.length === 15 && n.toLowerCase() === "use-credentials"
        ? n.toLowerCase()
        : "anonymous"
      : n;
}
function Hi(e) {
  return e.replace(/[A-Z]/g, (e) => String.fromCharCode(e.charCodeAt(0) + 32));
}
var Ui =
  /^(?:importmap|speculationrules)$|^[\t\n\r ]*(?:application\/json|text\/json|[\w!#$%&'*+.^`|~-]+\/[\w!#$%&'*+.^`|~-]*\+json)[\t\n\r ]*(?:;|$)/i;
function Wi(e, t, n) {
  return e === "script" && Ui.test(String(t.type))
    ? n.replace(/</g, "\\u003C")
    : n;
}
function Gi(e, t) {
  let n = String(t.href || t.src || ""),
    r = "res:" + e + ":" + (t.rel || "") + ":" + n.length + ":" + n;
  for (let e = 0; e < Ii.length; e++) {
    const n = Ii[e],
      i = Vi(n, t[n]);
    i !== null && (r += ":" + n + "=" + i.length + ":" + i);
  }
  return r;
}
function Ki(e, t, n, r) {
  if (e === "title") {
    return "title";
  }
  if (e === "base") {
    return "base";
  }
  if (e === "meta" && t.charset != null) {
    return "charset";
  }
  if (n != null) {
    return e + ":key:" + n;
  }
  if (e === "meta") {
    for (const e of ["name", "property", "http-equiv"]) {
      if (t[e] != null) {
        return (
          "meta:" +
          e +
          ":" +
          t[e] +
          (t.media == null ? "" : ":media=" + t.media)
        );
      }
    }
    return r;
  }
  if (e === "link") {
    const e = t.rel || "";
    return e === "icon" || e === "apple-touch-icon"
      ? "link:" +
          e +
          (t.sizes == null ? "" : ":sizes=" + t.sizes) +
          (t.type == null ? "" : ":type=" + t.type)
      : "link:" + e + ":" + (t.href || "");
  }
  return r;
}
function qi(e) {
  const t = new Map(),
    n = e.slice().sort((e, t) => e.seq - t.seq);
  for (let e = 0; e < n.length; e++) {
    const r = n[e],
      i = new Map();
    for (let e = 0; e < r.tags.length; e++) {
      let t = r.tags[e],
        n = i.get(t.identity);
      n || i.set(t.identity, (n = [])), n.push(t);
    }
    for (const [e, n] of i) {
      e === "title"
        ? t.set(e, { seq: r.seq, tags: [n[n.length - 1]] })
        : t.set(e, { seq: r.seq, tags: n });
    }
  }
  return t;
}
var Ji = Symbol.for("solid.ServerFunctionMetadata");
function Yi(e) {
  if (typeof e == "function") {
    return e[Ji] || void 0;
  }
}
function Xi(e) {
  return typeof e == "function" && !!e[Ji];
}
var Zi = Symbol.for("solid.ServerFunctionRPC");
function Qi() {
  return globalThis[Zi];
}
var $i = new WeakMap(),
  ea = (e) => {
    let t = $i.get(e);
    t ||
      (W(null, () => {
        t = J(() => e, { transparent: !0 });
      }),
      $i.set(e, t)),
      t();
  },
  ta = "_$$",
  na = "_$SOLID_EVENT_OWNER",
  ra = {},
  ia = new Set(),
  aa = new Map();
function oa() {}
var sa = oa;
function ca(e) {
  const t = globalThis._$HY && globalThis._$HY.r;
  if (!(t && e in t)) {
    return;
  }
  const n = t[e];
  return (
    delete t[e],
    typeof n == "object" && n && typeof n.then == "function"
      ? n.s === 1
        ? { status: "resolved", value: n.v }
        : n.s === 2
          ? (n.then(void 0, oa), { status: "rejected", error: n.v })
          : { status: "pending", promise: n }
      : { status: "resolved", value: n }
  );
}
function la() {
  const e = globalThis._$HY && globalThis._$HY.r;
  return !!e && e.links === 1;
}
function ua(e, t, n, r = {}) {
  let i;
  ma(t);
  try {
    gi(
      (a) => {
        (i = a), r.onError && (C()[mt] = r.onError);
        const o = e();
        t === document
          ? Ai(
              () => Mr(o),
              () => {}
            )
          : Ma(t, () => o, t.firstChild ? null : void 0, n, {
              ...r.insertOptions,
              schedule: !0,
            });
      },
      { id: r.renderId }
    ),
      jt();
  } catch (e) {
    throw (i && i(), ha(t), e);
  }
  return () => {
    i(), ha(t), (t.textContent = "");
  };
}
function da(e, t, n) {
  const r = document.createElement("template");
  r.innerHTML = e;
  const i = r.content.firstChild;
  return n === 2 ? i.firstChild : i;
}
function fa(e, t) {
  let n;
  return t === 1
    ? (r) => document.importNode((n ||= da(e, r, t)), !0)
    : (r) => (n ||= da(e, r, t)).cloneNode(!0);
}
function pa(e) {
  for (const t of e) {
    ia.has(t) || (ia.add(t), aa.forEach((e, n) => va(t, n, e)));
  }
}
function ma(e) {
  const t = ga(e, e);
  t && (t.roots = (t.roots || 0) + 1);
}
function ha(e) {
  const t = aa.get(e);
  t && (t.roots > 1 ? t.roots-- : delete t.roots), _a(e, e);
}
function ga(e, t = e) {
  if (!(e && t)) {
    return;
  }
  let n = aa.get(e);
  return (
    n || aa.set(e, (n = { owners: new Map(), handlers: new Map() })),
    n.owners.set(t, (n.owners.get(t) || 0) + 1),
    ia.forEach((t) => va(t, e, n)),
    n
  );
}
function _a(e, t = e) {
  const n = aa.get(e);
  if (!n) {
    return;
  }
  const r = n.owners.get(t);
  r > 1 ? n.owners.set(t, r - 1) : n.owners.delete(t),
    n.owners.size ||
      (n.handlers.forEach((t, n) => e.removeEventListener(n, t)), aa.delete(e));
}
function va(e, t, n) {
  if (n.handlers.has(e)) {
    return;
  }
  const r = (e) => uo(e, t, n);
  n.handlers.set(e, r), t.addEventListener(e, r);
}
function ya(e, t) {
  return t();
}
var ba = (e) => e._$host || e.parentNode || e.host;
function xa(e, t) {
  let n = e,
    r = 0;
  while (n) {
    if (t.owners.has(n)) {
      return { owner: n, distance: r };
    }
    r++, (n = ba(n));
  }
}
var Z = null,
  Sa = [],
  Ca = Symbol.for("solid.element-claims");
function wa(e, t) {
  return (
    (Z ||= globalThis[Ca] = []).push(e),
    Sa.push(t?.attributes || ["href", "action"]),
    () => {
      const t = Z.indexOf(e);
      t > -1 && (Z.splice(t, 1), Sa.splice(t, 1));
    }
  );
}
function Ta(e, t) {
  for (let n = 0; n < e.length; n++) {
    e[n](t);
  }
}
function Ea(e, t) {
  Z !== null &&
    e._$claimed &&
    Sa.some((e) => e.includes(t.slice(t.indexOf(":") + 1))) &&
    Ta(Z, e);
}
function Da(e, t) {
  return (
    Z !== null &&
      !e._$claimed &&
      ((e._$claimed = !0), t === void 0 ? Ta(Z, e) : W(t, () => Ta(Z, e))),
    e
  );
}
function Oa(e, t, n) {
  if (co(e)) {
    return;
  }
  const r = t === "multiple" && e.localName === "select";
  if (n == null || n === !1) {
    e.removeAttribute(t);
  } else if ((e.setAttribute(t, n === !0 ? "" : n), r && !e._$multiple)) {
    const t = e.options;
    for (let e = 0; e < t.length; e++) {
      t[e].defaultSelected && (t[e].selected = !0);
    }
  }
  r && (e._$multiple = !0), Ea(e, t);
}
function ka(e, t) {
  Array.isArray(e) ? e.flat(1 / 0).forEach((e) => e && e(t)) : e(t);
}
function Aa(e, t) {
  const n = U(e);
  W(null, () => ka(n, t));
}
var ja = { scope: !0 },
  Q = null;
function Ma(e, t, n, r, i) {
  const a = n !== void 0,
    o = i && i.host;
  if (
    (a && !r && (r = []),
    Q !== null && (r = Q.claimInitial(e, a, r)),
    typeof t != "function" && ((t = po(t, r, a, !0)), typeof t != "function"))
  ) {
    fo(e, t, r, n), o && mo(t, o);
    return;
  }
  if (a && r.length === 0) {
    const t = document.createTextNode("");
    e.insertBefore(t, n), (r = [t]);
  }
  let s = r,
    c = !1;
  Ai(
    () => {
      Q !== null && (s = Q.reclaimRegion(s, e, n));
      const r = po(t(), s, a, !0),
        l = c;
      return (
        (c = !0),
        typeof r == "function"
          ? (Ai(
              () => (Q !== null && (s = Q.reclaimRegion(s, e, n)), po(r, s, a)),
              (t) => {
                (s = fo(e, t, s, n)), o && mo(s, o);
              },
              l && !(i && i.schedule) ? { ...i, schedule: !0 } : i
            ),
            ra)
          : r
      );
    },
    (t) => {
      t !== ra && ((s = fo(e, t, s, n)), o && mo(s, o));
    },
    t.$s ? (i ? { ...i, scope: !0 } : ja) : i
  );
}
var Na = 100,
  Pa = new Map();
function Fa(e) {
  return e.policy === "exclusive"
    ? "x|" + e.key
    : e.type === "inline-style"
      ? "i|" + e.id
      : e.type + "|" + e.href;
}
function $(e, t, n, r) {
  const i = document.querySelectorAll(e);
  outer: for (let e = 0; e < i.length; e++) {
    if (i[e].getAttribute(t) === n) {
      if (!r) {
        return i[e];
      }
      for (let t = 0; t < Ii.length; t++) {
        const n = Ii[t];
        if (Vi(n, r[n]) !== Vi(n, i[e].getAttribute(n))) {
          continue outer;
        }
      }
      return i[e];
    }
  }
  return null;
}
function Ia(e, t) {
  for (const n in t) {
    e.setAttribute(n, t[n]);
  }
}
function La(e) {
  let t;
  if (e.type === "inline-style") {
    (t = $("style[data-asset]", "data-asset", e.id)),
      t ||
        ((t = document.createElement("style")),
        t.setAttribute("data-asset", e.id),
        (t.textContent = e.content || ""));
  } else {
    const n = e.type === "module" ? "modulepreload" : "stylesheet";
    (t = $(`link[rel="${n}"]`, "href", e.href)),
      t ||
        ((t = document.createElement("link")), (t.rel = n), (t.href = e.href));
  }
  return (
    e.attrs && Ia(t, e.attrs), t.isConnected || document.head.appendChild(t), t
  );
}
var Ra = Promise.resolve();
function za(e, t) {
  if (e.loadPromise) {
    return;
  }
  let n = e.element,
    r = n.sheet != null;
  !r &&
    t &&
    typeof performance < "u" &&
    performance.getEntriesByName &&
    (r = performance.getEntriesByName(n.href).length > 0),
    r
      ? ((e.loadState = "loaded"), (e.loadPromise = Ra))
      : ((e.loadState = "pending"),
        (e.loadPromise = new Promise((t) => {
          const r = (e.settle = (n) => {
            (e.loadState = n), t();
          });
          n.addEventListener("load", () => r("loaded"), { once: !0 }),
            n.addEventListener("error", () => r("errored"), { once: !0 });
        })));
}
function Ba(e) {
  if (e.policy === "exclusive" || e.type === "inline-style") {
    return;
  }
  let t = Fa(e),
    n = Pa.get(t);
  n || ((n = { count: 0, element: null, timer: null }), Pa.set(t, n));
  let r = !0;
  if (!(n.element && n.element.isConnected)) {
    let t = $(
      `link[rel="${e.type === "module" ? "modulepreload" : "stylesheet"}"]`,
      "href",
      e.href
    );
    !t &&
      e.type === "style" &&
      (t = $(`link[rel="preload"][as="style"]`, "href", e.href)),
      t ||
        ((r = !1),
        (t = document.createElement("link")),
        e.type === "style"
          ? (t.setAttribute("rel", "preload"), t.setAttribute("as", "style"))
          : t.setAttribute("rel", "modulepreload"),
        t.setAttribute("href", e.href),
        document.body || t.setAttribute("blocking", "render")),
      e.attrs && Ia(t, e.attrs),
      t.isConnected || document.head.appendChild(t),
      (n.element = t),
      (n.loadState = void 0),
      (n.loadPromise = void 0);
  }
  return e.type === "style" && za(n, r), n;
}
function Va(e) {
  let t = Fa(e),
    n = Pa.get(t);
  if (e.policy === "exclusive") {
    n || ((n = { original: e.get(), set: e.set, writers: [] }), Pa.set(t, n));
    const r = { value: e.value };
    n.writers.push(r), n.set(r.value);
    let i = !1;
    return () => {
      if (i) {
        return;
      }
      i = !0;
      const e = n.writers.indexOf(r),
        a = e === n.writers.length - 1;
      n.writers.splice(e, 1),
        a &&
          (n.writers.length
            ? n.set(n.writers[n.writers.length - 1].value)
            : (n.set(n.original), Pa.delete(t)));
    };
  }
  n || ((n = { count: 0, element: null, timer: null }), Pa.set(t, n)),
    n.timer && (clearTimeout(n.timer), (n.timer = null)),
    n.count++,
    n.element && n.element.isConnected
      ? e.type === "style" &&
        n.element.getAttribute("rel") === "preload" &&
        (n.element.removeAttribute("as"),
        n.element.setAttribute("rel", "stylesheet"))
      : (n.element = La(e));
  let r = !1;
  return () => {
    r ||
      ((r = !0),
      --n.count > 0 ||
        (n.timer = setTimeout(() => {
          Pa.delete(t),
            n.element && n.element.remove(),
            n.loadState === "pending" && n.settle("errored");
        }, Na)));
  };
}
var Ha = null,
  Ua = 0,
  Wa = 0,
  Ga = null,
  Ka = null,
  qa = null,
  Ja = !1,
  Ya = new Set();
function Xa() {
  if (Ha) {
    return;
  }
  (Ha = []), (Ga = new Map()), (Ka = new Map());
  const e = document.querySelector("title");
  (qa = e
    ? e.hasAttribute("data-dh")
      ? e.getAttribute("data-dhf")
      : e.textContent
    : null),
    globalThis._$HY && (globalThis._$HY.h = Za);
}
function Za(e) {
  for (let t = 0; t < e.length; t++) {
    const n = e[t],
      r = n[0] === "t" ? "title" : n[1];
    if (!Ga.has(r)) {
      if (n[0] === "t") {
        $a(n[1]);
      } else if (n[0] === "r") {
        const e = Qa(r);
        for (let t = 0; t < e.length; t++) {
          e[t].remove();
        }
      } else {
        const e = document.createElement(n[2]);
        for (const t in n[3]) {
          e.setAttribute(t, n[3][t]);
        }
        n[4] != null && (e.textContent = n[4]),
          e.setAttribute("data-dh", r),
          document.head.appendChild(e);
      }
    }
  }
}
function Qa(e) {
  const t = document.head.querySelectorAll("[data-dh]"),
    n = [];
  for (let r = 0; r < t.length; r++) {
    t[r].getAttribute("data-dh") === e && n.push(t[r]);
  }
  return n;
}
function $a(e) {
  let t = document.querySelector("title");
  return (
    t || ((t = document.createElement("title")), document.head.appendChild(t)),
    (t.textContent = e),
    t.setAttribute("data-dh", "title"),
    t
  );
}
function eo() {
  Ja || ((Ja = !0), queueMicrotask(to));
}
function to() {
  if (Ei.hydrating) {
    setTimeout(to, 0);
    return;
  }
  Ja = !1;
  const e = qi(Ha);
  for (const [t, n] of Ga) {
    if (!e.has(t)) {
      if ((Ga.delete(t), Ka.delete(t), t === "title")) {
        if (qa != null) {
          const e = $a(qa);
          e.removeAttribute("data-dh"), e.removeAttribute("data-dhf");
        }
      } else {
        for (let e = 0; e < n.length; e++) {
          n[e].remove();
        }
      }
    }
  }
  for (const [t, n] of e) {
    let e = "";
    for (let t = 0; t < n.tags.length; t++) {
      e += n.tags[t].tag + JSON.stringify(n.tags[t].props) + "|";
    }
    if (Ka.get(t) === e || (Ka.set(t, e), t === "base" || t === "charset")) {
      continue;
    }
    if (t === "title") {
      const e = n.tags[0].props.children;
      $a(e == null ? "" : String(e)), Ga.set(t, []);
      continue;
    }
    const r = Qa(t),
      i = [];
    for (let e = 0; e < n.tags.length; e++) {
      i.push(ro(n.tags[e], t, r));
    }
    for (let e = 0; e < r.length; e++) {
      i.indexOf(r[e]) === -1 && r[e].remove();
    }
    Ga.set(t, i);
  }
}
function no(e, t) {
  const n = document.createElement(e);
  for (const e in t) {
    if (e === "children" || e === "ref" || /^on[A-Z]/.test(e) || !Pi.test(e)) {
      continue;
    }
    const r = t[e];
    r != null && r !== !1 && n.setAttribute(e, r === !0 ? "" : String(r));
  }
  return (
    t.children != null && (n.textContent = Wi(e, t, String(t.children))), n
  );
}
function ro(e, t, n) {
  for (let t = 0; t < n.length; t++) {
    if (io(n[t], e)) {
      return n.splice(t, 1)[0];
    }
  }
  const r = no(e.tag, e.props);
  return r.setAttribute("data-dh", t), document.head.appendChild(r), r;
}
function io(e, t) {
  if (e.tagName.toLowerCase() !== t.tag) {
    return !1;
  }
  for (const n in t.props) {
    if (n === "children" || n === "ref" || /^on[A-Z]/.test(n) || !Pi.test(n)) {
      continue;
    }
    const r = t.props[n];
    if (r == null || r === !1) {
      if (e.hasAttribute(n)) {
        return !1;
      }
    } else if (e.getAttribute(n) !== (r === !0 ? "" : String(r))) {
      return !1;
    }
  }
  const n = t.props.children;
  return (n == null ? "" : Wi(t.tag, t.props, String(n))) === e.textContent;
}
function ao(e, t) {
  const n = Gi(e, t);
  if (Ya.has(n)) {
    return;
  }
  Ya.add(n);
  let r = t.href || t.src,
    i = null;
  e === "link" && r == null && typeof t.imagesrcset == "string"
    ? (i = $(`link[rel="${t.rel}"]`, "href", null, t))
    : r != null &&
      (i =
        e === "link"
          ? $(`link[rel="${t.rel}"]`, "href", r, t)
          : e === "script"
            ? $("script[src]", "src", r)
            : $("style[href]", "href", r)),
    i || document.head.appendChild(no(e, t));
}
function oo(e) {
  let t = { type: e.rel === "stylesheet" ? "style" : "module", href: e.href },
    n = e.rel === "stylesheet" && e.href != null,
    r = null;
  for (const t in e) {
    if (t === "rel" || t === "href" || (Li.has(t) || (n = !1), !Pi.test(t))) {
      continue;
    }
    const i = e[t];
    i != null && i !== !1 && ((r ||= {})[t] = i === !0 ? "" : String(i));
  }
  r && (t.attrs = r),
    Ai(
      () => {
        const e = Ba(t);
        n &&
          !co() &&
          e.loadState === "pending" &&
          typeof ea == "function" &&
          ea(e.loadPromise);
      },
      () => Va(t)
    );
}
function so(e) {
  Xa();
  const t = { seq: -1, tags: null },
    n = ++Wa;
  Ai(
    () => {
      let t = typeof e == "function" ? e() : e;
      Array.isArray(t) || (t = [t]);
      const r = [],
        i = [];
      for (let e = 0; e < t.length; e++) {
        const a = t[e];
        if (!(a && Ni.has(a.tag))) {
          continue;
        }
        const o = Bi(a),
          s = zi(a.props || {}, o.rel === void 0 ? void 0 : { rel: o.rel });
        if (o.resource) {
          a.tag === "link" &&
          (s.rel === "stylesheet" || s.rel === "modulepreload")
            ? oo(s)
            : a.tag === "link"
              ? ao(a.tag, s)
              : i.push({ tag: a.tag, props: s });
        } else {
          const t = Ri(a.key);
          r.push({
            tag: a.tag,
            props: s,
            identity: Ki(a.tag, s, t, "u:c" + n + ":" + e),
          });
        }
      }
      return { replaceable: r, resources: i };
    },
    (e) => {
      for (let t = 0; t < e.resources.length; t++) {
        ao(e.resources[t].tag, e.resources[t].props);
      }
      return (
        (t.tags = e.replaceable),
        t.seq < 0 && (t.seq = ++Ua),
        Ha.indexOf(t) === -1 && Ha.push(t),
        eo(),
        () => {
          const e = Ha.indexOf(t);
          e > -1 && Ha.splice(e, 1), eo();
        }
      );
    }
  );
}
function co(e) {
  return !Ei.hydrating || (Ei.isClaiming && !Ei.isClaiming())
    ? !1
    : !e || e.isConnected
      ? !0
      : lo !== null && lo.claimed(e);
}
var lo = null;
function uo(e, t, n) {
  if (Q !== null && Q.dedupEvent(e)) {
    return;
  }
  let r = e[na],
    i;
  if (r) {
    if (r === !0 || r === t || !t.contains(r)) {
      return;
    }
    i = r;
  }
  const a = n.owners.size === 1 && n.owners.has(t) ? t : xa(e.target, n)?.owner;
  if (!a || a === i) {
    return;
  }
  e[na] = a;
  let o = i || e.target,
    s = ta + e.type,
    c = (t) =>
      Object.defineProperty(e, "target", { configurable: !0, value: t }),
    l = () => {
      const t = o[s];
      if (t && !o.disabled) {
        const n = o[`${s}Data`];
        if (
          (n === void 0
            ? typeof t == "function"
              ? t.call(o, e)
              : t.handleEvent(e)
            : t.call(o, n, e),
          e.cancelBubble)
        ) {
          return;
        }
      }
      return (
        o.host &&
          typeof o.host != "string" &&
          !o.host._$host &&
          o.contains(e.target) &&
          c(o.host),
        !0
      );
    },
    u = () => o === a || o.parentNode === a,
    d = () => {
      while (o && l() && !u()) {
        o = ba(o);
      }
    };
  if (
    (Object.defineProperty(e, "currentTarget", {
      configurable: !0,
      get() {
        return o || a;
      },
    }),
    i)
  ) {
    i === e.target && (o = ba(i)), o && o !== a && d();
  } else if (e.composedPath) {
    const t = e.composedPath();
    if (t.length) {
      c(t[0]);
      for (let e = 0; e < t.length && ((o = t[e]), l()); e++) {
        if (o._$host) {
          (o = o._$host), d();
          break;
        }
        if (u()) {
          break;
        }
      }
    } else {
      d();
    }
  } else {
    d();
  }
  delete e.target, delete e.currentTarget;
}
function fo(e, t, n, r) {
  if (Q !== null && co(e)) {
    if (t && t !== n) {
      const e = Array.isArray(t);
      for (const r of e ? t : [t]) {
        if (r && r.nodeType) {
          if (!co(r)) {
            return n;
          }
        } else if (e && (typeof r == "string" || typeof r == "number")) {
          return n;
        }
      }
    }
    return t;
  }
  if (t === n) {
    return t;
  }
  if (Q !== null && Ei.hydrating && t && t.length !== 0) {
    const r = [].concat(n ?? []);
    if (
      []
        .concat(t)
        .every((t) => (t === r[0] && r.shift(), t?.parentNode === e)) &&
      !r.length
    ) {
      return t;
    }
  }
  const i = typeof t,
    a = r !== void 0;
  if (i === "string" || i === "number") {
    const r = typeof n;
    r === "string" || r === "number"
      ? (e.firstChild.data = t)
      : ho(e, n)
        ? (e.textContent = t)
        : (go(e, n), e.insertBefore(document.createTextNode(t), e.firstChild));
  } else if (t === void 0) {
    _o(e, n, r);
  } else if (t.nodeType) {
    Array.isArray(n)
      ? _o(e, n, a ? r : null, t)
      : n != null && n.nodeType
        ? n.parentNode === e
          ? e.replaceChild(t, n)
          : e.appendChild(t)
        : n != null && e.firstChild
          ? e.replaceChild(t, e.firstChild)
          : e.appendChild(t),
      (r || t[X]) && (t[X] = r || e);
  } else if (Array.isArray(t)) {
    const i = Array.isArray(n);
    for (let e = 0, r = t.length; e < r; e++) {
      const r = t[e],
        a = typeof r;
      if (a === "string" || a === "number") {
        const a = i ? n[e] : void 0;
        a && a.nodeType === 3
          ? (a.data !== "" + r && (a.data = r), (t[e] = a))
          : (t[e] = document.createTextNode(r));
      }
    }
    t.length === 0
      ? _o(e, n, r)
      : i
        ? Mi(e, n, t, r)
        : (n != null && _o(e, n), Mi(e, [], t));
  }
  return t;
}
function po(e, t, n, r) {
  if (
    ((e = Mr(e, { skipNonRendered: !0, doNotUnwrap: r })),
    r && typeof e == "function")
  ) {
    return e;
  }
  if (
    (n && !Array.isArray(e) && (e = [e ?? ""]),
    Q !== null && Ei.hydrating && Array.isArray(e))
  ) {
    for (let n = 0, r = e.length; n < r; n++) {
      const r = e[n],
        i = t && t[n],
        a = typeof r;
      (a === "string" || a === "number") &&
        i &&
        i.nodeType === 3 &&
        co(i) &&
        (e[n] = i);
    }
  }
  return e;
}
function mo(e, t) {
  if (Array.isArray(e)) {
    for (let n = 0, r = e.length; n < r; n++) {
      mo(e[n], t);
    }
  } else {
    e &&
      e.nodeType &&
      e[Di] !== t &&
      ((e[Di] = t),
      Object.defineProperty(e, "_$host", { get: t, configurable: !0 }));
  }
}
function ho(e, t) {
  if (t == null) {
    return !0;
  }
  if (Array.isArray(t)) {
    return t.length
      ? e.firstChild === t[0] && e.lastChild === t[t.length - 1]
      : e.firstChild === null;
  }
  if (t === "") {
    return e.firstChild === null;
  }
  if (t.nodeType) {
    return e.firstChild === t && e.lastChild === t;
  }
  const n = e.firstChild;
  return n !== null && n.nodeType === 3 && e.lastChild === n;
}
function go(e, t) {
  if (Array.isArray(t)) {
    for (let n = 0; n < t.length; n++) {
      const r = t[n];
      r.parentNode === e && r.remove();
    }
  } else if (t.nodeType) {
    t.parentNode === e && t.remove();
  } else {
    const t = e.firstChild;
    t && t.nodeType === 3 && t.remove();
  }
}
function _o(e, t, n, r) {
  if (n === void 0) {
    return ho(e, t) ? (e.textContent = "") : go(e, t);
  }
  if (t.length) {
    let i = !1;
    for (let a = t.length - 1; a >= 0; a--) {
      const o = t[a];
      if (r === o) {
        i = !0;
      } else {
        const t = o[X],
          s = o.parentNode === e && (!t || t === (n || e));
        r && !i && !a
          ? s
            ? e.replaceChild(r, o)
            : e.insertBefore(r, n)
          : s && o.remove();
      }
    }
  } else {
    r && e.insertBefore(r, n);
  }
  r && (n || r[X]) && (r[X] = n || e);
}
var vo = Symbol.for("solid.ResponseEnvelope");
function yo(e) {
  return !!(e && typeof e == "object" && e[vo]);
}
var bo = "X-Revalidate",
  xo = fa(
    "<span style=font-size:1.5em;text-align:center;position:fixed;left:0;bottom:55%;width:100%>"
  );
function So(e) {
  console.error(e.error());
  var t = xo();
  return Ma(t, "Error | Uncaught Client Exception"), t;
}
function Co(e) {
  return Y(wi, {
    fallback: (e) => Y(So, { error: e }),
    get children() {
      return e.children;
    },
  });
}
var wo = { preload: () => void 0 },
  To = () => "https://hotspot.hieka.id",
  Eo = async (e, t) => {
    let n = performance.now(),
      r;
    try {
      r = await e(`${To()}/api/v1/split`, {
        body: JSON.stringify({ p: t.p, sig: t.sig, splitCount: t.splitCount }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
    } catch {
      return {
        clientMs: Math.round(performance.now() - n),
        error: "router tidak bisa dihubungi",
        ok: !1,
        status: 502,
      };
    }
    const i = await r.json(),
      a = Math.round(performance.now() - n);
    return i.success && i.accounts && i.routerHost
      ? {
          accounts: i.accounts,
          alreadyClaimed: i.already_claimed === !0,
          clientMs: a,
          ok: !0,
          routerHost: i.routerHost,
        }
      : {
          clientMs: a,
          error: i.error ?? "terjadi kesalahan",
          ok: !1,
          status: r.status,
        };
  },
  Do = async (e, t) => {
    const n = await e(`${To()}/api/v1/tenant/${encodeURIComponent(t)}/config`);
    if (!n.ok) {
      throw Error(`tenant config failed: ${n.status}`);
    }
    return await n.json();
  },
  Oo = {
    preload: ({ params: e }) => {
      e.tid && Do(fetch, e.tid).catch(() => null);
    },
  };
pa(["click"]);
var ko = "modulepreload",
  Ao = (e) => "/" + e,
  jo = {},
  Mo = (e) => e.pathname.endsWith(".css"),
  No = (e, t, n) => {
    if (t in e) {
      return e[t];
    }
    const r = n();
    if (!r) {
      e[t] = void 0;
      return;
    }
    const i = r.then(
      () => {
        e[t] = void 0;
      },
      (n) => {
        throw ((e[t] = void 0), n);
      }
    );
    return (e[t] = i), i;
  },
  Po = (e, t, n) => {
    let r = Promise.resolve();
    if (t && t.length > 0) {
      let e,
        i = document.querySelector("meta[property=csp-nonce]"),
        a = i?.nonce || i?.getAttribute("nonce");
      function o(e) {
        return Promise.all(
          e.map((e) =>
            Promise.resolve(e).then(
              (e) => ({ status: "fulfilled", value: e }),
              (e) => ({ status: "rejected", reason: e })
            )
          )
        );
      }
      function s(e) {
        return import.meta.resolve
          ? new URL(import.meta.resolve(e))
          : new URL(e, import.meta.url);
      }
      r = o(
        t
          .map((t) => {
            t = Ao(t, n);
            const r = s(t),
              i = Mo(r);
            return No(jo, r.href, () => {
              if (e === void 0) {
                e = { all: new Set(), styles: new Set() };
                const t = document.getElementsByTagName("link");
                for (let n = t.length - 1; n >= 0; n--) {
                  const r = t[n];
                  e.all.add(r.href),
                    r.rel === "stylesheet" && e.styles.add(r.href);
                }
              }
              if ((i ? e.styles : e.all).has(r.href)) {
                return;
              }
              const t = document.createElement("link");
              if (
                ((t.rel = i ? "stylesheet" : ko),
                i || (t.as = "script"),
                (t.crossOrigin = ""),
                (t.href = r.href),
                a && t.setAttribute("nonce", a),
                document.head.appendChild(t),
                i)
              ) {
                return new Promise((e, n) => {
                  const i = (a) => {
                    t.removeEventListener("load", i),
                      t.removeEventListener("error", i),
                      a.type === "error"
                        ? n(Error(`Unable to preload CSS for ${r}`))
                        : e(a);
                  };
                  t.addEventListener("load", i), t.addEventListener("error", i);
                });
              }
            });
          })
          .filter((e) => e !== void 0)
      );
    }
    function i(e) {
      const t = new Event("vite:preloadError", { cancelable: !0 });
      if (((t.payload = e), window.dispatchEvent(t), !t.defaultPrevented)) {
        throw e;
      }
    }
    return r.then((t) => {
      for (const e of t || []) {
        e.status === "rejected" && i(e.reason);
      }
      return e().catch(i);
    });
  },
  Fo = {
    page: !0,
    $component: {
      src: "src/routes/[...404].tsx?pick=default&pick=$css&lang.tsx",
      build: () =>
        Po(() => import("./_.404_-CXGJiPaW.js"), __vite__mapDeps([0, 1])),
      import: () =>
        Po(() => import("./_.404_-CXGJiPaW.js"), __vite__mapDeps([0, 1])),
    },
    $$route: { require: () => ({ route: wo }) },
    path: "/*404",
  },
  Io = {
    page: !0,
    $component: {
      src: "src/routes/[tid]/claim.tsx?pick=ClaimView&pick=default&pick=$css&lang.tsx",
      build: () =>
        Po(
          () => import("./claim-BOssrvPX.js"),
          __vite__mapDeps([2, 3, 1, 4, 5, 6])
        ),
      import: () =>
        Po(
          () => import("./claim-BOssrvPX.js"),
          __vite__mapDeps([2, 3, 1, 4, 5, 6])
        ),
    },
    path: "/:tid/claim",
  },
  Lo = {
    page: !0,
    $component: {
      src: "src/routes/[tid]/index.tsx?pick=default&pick=$css&lang.tsx",
      build: () =>
        Po(
          () => import("./index-BNW-ODsJ.js"),
          __vite__mapDeps([7, 3, 1, 5, 6])
        ),
      import: () =>
        Po(
          () => import("./index-BNW-ODsJ.js"),
          __vite__mapDeps([7, 3, 1, 5, 6])
        ),
    },
    $$route: { require: () => ({ route: Oo }) },
    path: "/:tid/",
  },
  Ro = {
    page: !0,
    $component: {
      src: "src/routes/login.tsx?pick=default&pick=$css&lang.tsx",
      build: () =>
        Po(
          () => import("./login-KlTZfz5p.js"),
          __vite__mapDeps([8, 3, 1, 5, 4])
        ),
      import: () =>
        Po(
          () => import("./login-KlTZfz5p.js"),
          __vite__mapDeps([8, 3, 1, 5, 4])
        ),
    },
    path: "/login",
  },
  zo = [
    { ...Fo, id: "/*404", path: "/*404" },
    { ...Lo, id: "/:tid/", path: "/:tid/" },
    { ...Ro, id: "/login", path: "/login" },
    { ...Io, id: "/:tid/claim", path: "/:tid/claim" },
  ],
  Bo = /^(?:[a-z0-9]+:)?\/\//i,
  Vo = /^\/+|(\/)\/+$/g,
  Ho = "http://sr";
function Uo(e, t = !1) {
  const n = e.replace(Vo, "$1");
  return n ? (t || /^[?#]/.test(n) ? n : "/" + n) : "";
}
var Wo = (e) => {
  const t = Uo(e.split(/[?#]/, 1)[0]);
  return new URL(Ho + t).pathname.toLowerCase().replace(/\/$/, "");
};
function Go(e, t) {
  const n = t.toLowerCase().replace(/\/+$/, ""),
    r = e.split(/[?#]/, 1)[0].toLowerCase();
  return !(n && r) || r === n || r.startsWith(n + "/");
}
var Ko = (e) => {
  const t = new URLSearchParams(e);
  return t.sort(), t.toString();
};
function qo({ pathname: e, search: t }, n, r) {
  const i = Wo(e),
    a = Wo(n);
  return (e, n = e === void 0 ? "" : Wo(e)) => {
    if (e === void 0) {
      return { active: !1, current: !1 };
    }
    if (i !== n) {
      return {
        active: !r && n !== "" && n !== a && i.startsWith(n + "/"),
        current: !1,
      };
    }
    const o = e.split("#", 1)[0],
      s = o.indexOf("?");
    return { active: !0, current: Ko(t) === Ko(s < 0 ? "" : o.slice(s)) };
  };
}
function Jo(e, t, n) {
  if (Bo.test(t)) {
    return;
  }
  const r = Uo(e),
    i = n && Uo(n),
    a = t.startsWith("/")
      ? ""
      : i
        ? i.toLowerCase().indexOf(r.toLowerCase()) === 0
          ? i
          : r + i
        : r;
  return (a || "/") + Uo(t, !a);
}
function Yo(e, t) {
  if (e == null) {
    throw Error(t);
  }
  return e;
}
function Xo(e, t) {
  return Uo(e).replace(/\/*(\*.*)?$/g, "") + Uo(t);
}
function Zo(e, t) {
  const n = e["~standard"].validate(t);
  if (n instanceof Promise) {
    throw Error(
      "Async Standard Schema validation is not supported for search params"
    );
  }
  return n;
}
function Qo(e) {
  const t = Object.create(null);
  return (
    e.searchParams.forEach((e, n) => {
      n in t
        ? Array.isArray(t[n])
          ? t[n].push(e)
          : (t[n] = [t[n], e])
        : (t[n] = e);
    }),
    { ...t }
  );
}
function $o(e, t, n) {
  const [r, i] = e.split("/*", 2),
    a = r.split("/").filter(Boolean),
    o = a.length;
  return (e) => {
    const r = e.split("/");
    if (
      (r[0] === "" && r.shift(),
      r.length && r[r.length - 1] === "" && r.pop(),
      r.includes(""))
    ) {
      return null;
    }
    const s = r.length - o;
    if (s < 0 || (s > 0 && i === void 0 && !t)) {
      return null;
    }
    const c = { path: o ? "" : "/", params: {} },
      l = n;
    for (let e = 0; e < o; e++) {
      let t = a[e],
        n = t[0] === ":",
        i = n ? r[e] : r[e].toLowerCase(),
        o = n ? t.slice(1) : t.toLowerCase(),
        s;
      if (n && ts((s = es(i)), l?.[o])) {
        c.params[o] = s;
      } else if (n || !ts(i, o)) {
        return null;
      }
      c.path += `/${i}`;
    }
    if (i) {
      const e = s ? r.slice(-s).map(es).join("/") : "";
      if (ts(e, l?.[i])) {
        c.params[i] = e;
      } else {
        return null;
      }
    }
    return c;
  };
}
var es = (e) => {
    try {
      return decodeURIComponent(e);
    } catch {
      return e;
    }
  },
  ts = (e, t) =>
    t === void 0 ||
    (typeof t == "function"
      ? t(e)
      : Array.isArray(t)
        ? t.includes(e)
        : t instanceof RegExp
          ? t.test(e)
          : t === e);
function ns(e) {
  const [t, n] = e.pattern.split("/*", 2),
    r = t.split("/").filter(Boolean);
  return r.reduce(
    (e, t) => e + (t.startsWith(":") ? 2 : 3),
    r.length - (n === void 0 ? 0 : 1)
  );
}
function rs(e) {
  const t = new Map(),
    n = C();
  return new Proxy(
    {},
    {
      get(r, i) {
        return (
          t.has(i) ||
            W(n, () =>
              t.set(
                i,
                J(() => e()[i])
              )
            ),
          t.get(i)()
        );
      },
      getOwnPropertyDescriptor() {
        return { enumerable: !0, configurable: !0 };
      },
      ownKeys() {
        return Reflect.ownKeys(e());
      },
      has(t, n) {
        return n in e();
      },
    }
  );
}
function is(e, t) {
  const n = new URLSearchParams(e);
  Object.entries(t).forEach(([e, t]) => {
    t == null || t === "" || (t instanceof Array && !t.length)
      ? n.delete(e)
      : t instanceof Array
        ? (n.delete(e),
          t.forEach((t) => {
            n.append(e, String(t));
          }))
        : n.set(e, String(t));
  });
  const r = n.toString();
  return r ? `?${r}` : "";
}
function as(e) {
  let t = /(\/?:[^/]+)\?/.exec(e);
  if (!t) {
    return [e];
  }
  let n = e.slice(0, t.index),
    r = e.slice(t.index + t[0].length),
    i = [n, (n += t[1])];
  while ((t = /^(\/:[^/]+)\?/.exec(r))) {
    i.push((n += t[1])), (r = r.slice(t[0].length));
  }
  return as(r).reduce((e, t) => [...e, ...i.map((e) => e + t)], []);
}
var os;
function ss(e, t, n) {
  const r = e.base.path(),
    i = n && n(e, r),
    a = la(),
    o = new WeakMap(),
    s = new Set();
  function c(e) {
    return e.namespaceURI === "http://www.w3.org/2000/svg";
  }
  function l(e) {
    if (t && !e.hasAttribute("link")) {
      return;
    }
    const n = c(e);
    return cs(
      {
        href: n ? e.href.baseVal : e.getAttribute("href"),
        target: n ? e.target.baseVal : e.target,
        rel: e.getAttribute("rel"),
        download: e.hasAttribute("download"),
        link: !0,
      },
      !1,
      document.baseURI,
      window.location.origin,
      r
    );
  }
  const u = ls(e, r);
  function d(t) {
    e.location;
    const n = i && i.track(),
      r = l(t),
      a = r && r.pathname + r.search,
      { active: o, current: s } = u(a);
    return { active: o, pending: !!n && i.pending(a), current: s };
  }
  function f(e, t, { active: n, pending: r, current: a }) {
    n ? e.setAttribute("data-active", "") : e.removeAttribute("data-active"),
      i &&
        (r
          ? e.setAttribute("data-pending", "")
          : e.removeAttribute("data-pending"));
    const o = e.getAttribute("aria-current");
    t.owned && o !== null && o !== "page"
      ? (t.owned = !1)
      : a
        ? o === null && (e.setAttribute("aria-current", "page"), (t.owned = !0))
        : (t.owned &&= (o !== null && e.removeAttribute("aria-current"), !1));
  }
  const p = (e, t) => U(() => f(e, t, d(e)));
  _i(
    () => (e.location.pathname, e.location.search, i && i.track()),
    () => s.forEach((e) => p(e, o.get(e))),
    { transparent: !0 }
  ),
    G(
      wa((e) => {
        const t = e.nodeName.toUpperCase();
        if (t === "FORM") {
          return os;
        }
        if (t !== "A") {
          return;
        }
        const n = e,
          r = o.get(n);
        if (r) {
          return p(n, r);
        }
        const i = a && fi(),
          c = {
            owned:
              (i || (a && n.isConnected)) &&
              n.getAttribute("aria-current") === "page" &&
              n.hasAttribute("data-active"),
          };
        o.set(n, c),
          C() && (s.add(n), G(() => s.delete(n))),
          (!i || (!c.owned && n.getAttribute("aria-current") !== null)) &&
            p(n, c);
      })
    );
}
function cs(e, t, n, r, i) {
  if (
    (t && !e.link) ||
    e.target ||
    !e.href ||
    e.download ||
    (e.rel && e.rel.split(/\s+/).includes("external"))
  ) {
    return;
  }
  let a;
  if (!a) {
    let t;
    try {
      t = new URL(e.href, n);
    } catch {
      return;
    }
    if (t.origin !== r) {
      return;
    }
    a = t;
  }
  if (Go(a.pathname, i)) {
    return a;
  }
}
function ls(e, t) {
  let n, r;
  return (i, a) => {
    const o = e.location,
      s = o.pathname + o.search;
    return s !== n && ((n = s), (r = qo(o, t))), r(i, a);
  };
}
var us;
function ds(e) {
  us = e;
}
function fs({
  preload: e,
  explicitLinks: t = !1,
  actionBase: n = "/_server",
} = {}) {
  return (r) => {
    const i = r.base.path(),
      a = r.navigatorFactory(r.base);
    function o(e) {
      return e.namespaceURI === "http://www.w3.org/2000/svg";
    }
    function s(e) {
      if (
        !(
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.altKey ||
          e.ctrlKey ||
          e.shiftKey
        )
      ) {
        return c(e);
      }
    }
    function c(e) {
      const t = e
          .composedPath()
          .find((e) => e instanceof Node && e.nodeName.toUpperCase() === "A"),
        n = t && l(t);
      return n && [t, n];
    }
    function l(e) {
      if (t && !e.hasAttribute("link")) {
        return;
      }
      const n = o(e),
        r = n ? e.href.baseVal : e.href;
      if (
        (n ? e.target.baseVal : e.target) ||
        !(r || e.hasAttribute("state"))
      ) {
        return;
      }
      const a = (e.getAttribute("rel") || "").split(/\s+/);
      if (e.hasAttribute("download") || a.includes("external")) {
        return;
      }
      const s = new URL(r, document.baseURI);
      if (
        (s.protocol === "https:" || s.protocol === "http:") &&
        s.origin === window.location.origin &&
        Go(s.pathname, i)
      ) {
        return s;
      }
    }
    function u(e) {
      const t = s(e);
      if (!t) {
        return;
      }
      const [n, i] = t,
        o = r.parsePath(i.pathname + i.search + i.hash),
        c = n.getAttribute("state");
      e.preventDefault(),
        ya(e, () =>
          a(o, {
            resolve: !1,
            replace: n.hasAttribute("replace"),
            scroll: !n.hasAttribute("noscroll"),
            state: c ? JSON.parse(c) : void 0,
          })
        );
    }
    function d(e) {
      if (e.defaultPrevented) {
        return;
      }
      const t = e.target,
        i =
          e.submitter && e.submitter.hasAttribute("formaction")
            ? e.submitter.getAttribute("formaction")
            : t.getAttribute("action");
      if (!i || i.startsWith("https://action/")) {
        return;
      }
      const a = new URL(i, document.baseURI);
      r.parsePath(a.pathname + a.search).startsWith(n) &&
        t.method.toUpperCase();
    }
    const f = (e) => ya(e, () => d(e));
    pa(["click", "submit"]),
      document.addEventListener("click", u),
      document.addEventListener("submit", f),
      G(() => {
        document.removeEventListener("click", u),
          document.removeEventListener("submit", f);
      }),
      e &&
        e !== !0 &&
        []
          .concat(e)
          .forEach((e) =>
            e({ anchor: c, url: l, preload: (e, t) => us(r, e, t) })
          );
  };
}
var ps = "true",
  ms = { consumers: new Map() };
function hs(e) {
  if (e === ps || e === "" || e.includes(",")) {
    throw TypeError(
      `Invalid flight data source id "${e}": ids ride the ${ys} header as a comma-separated list, and "true" is reserved for the unnamed registration (the bare consumer/hook signatures).`
    );
  }
}
function gs(e, t) {
  const n = typeof e == "string";
  n && hs(e);
  const r = n ? e : ps,
    i = n ? t : e;
  return (
    ms.consumers.set(r, i),
    () => {
      ms.consumers.get(r) === i && ms.consumers.delete(r);
    }
  );
}
var _s = "X-Server-Function-Redirect";
function vs(e) {
  if (typeof e != "string") {
    return;
  }
  const t = e.indexOf(" ");
  if (t < 0) {
    return;
  }
  const n = Number(e.slice(0, t)),
    r = e.slice(t + 1);
  if (
    !(Number.isInteger(n) && r) ||
    (n !== 301 && n !== 302 && n !== 303 && n !== 307 && n !== 308)
  ) {
    return;
  }
  let i;
  try {
    i = new URL(r);
  } catch {
    return;
  }
  if (i.protocol === "http:" || i.protocol === "https:") {
    return { status: n, url: r };
  }
}
var ys = "X-Single-Flight",
  bs = (e) => String(e).split("/").map(encodeURIComponent).join("/"),
  xs = Symbol.for("solid.Href");
function Ss(e = (e) => e, t = "") {
  const n = (t, n = "") => e(t || "/") + n;
  function r(e) {
    return new Proxy(
      (...t) => {
        let i = e;
        for (let e = 0; e < t.length; e++) {
          const r = t[e];
          if (typeof r == "object" && r) {
            const a = typeof t[e + 1] == "string" ? `#${t[e + 1]}` : "";
            return n(i, is("", r) + a);
          }
          i += `/${bs(r)}`;
        }
        return t.length ? r(i) : n(i);
      },
      {
        get(t, i) {
          return i === "toString" || i === Symbol.toPrimitive
            ? () => n(e)
            : typeof i == "symbol"
              ? i === xs
                ? e || "/"
                : void 0
              : r(`${e}/${i}`);
        },
      }
    );
  }
  return r(Uo(t));
}
var Cs = Symbol("solid-router.serverRoute");
function ws(e) {
  return e?.[Cs];
}
function Ts(e, t, n) {
  const r = e.key?.search;
  if (r) {
    const e = { ...n },
      i = Zo(r, e);
    return { params: { ...t }, search: i.issues ? e : i.value };
  }
  return { params: { ...t } };
}
var Es = (e, t) =>
  e === t ||
  (!!e &&
    !!t &&
    typeof e == "object" &&
    typeof t == "object" &&
    Object.keys(e).length === Object.keys(t).length &&
    Object.keys(e).every((n) => e[n] === t[n]));
function Ds(e, t) {
  return Es(e.params, t.params) && Es(e.search, t.search);
}
var Os = 100;
function ks(e, t) {
  const n = typeof t.value == "function" ? t.value(e) : t.value;
  if (!(n === void 0 || (n === e.value && t.state === e.state))) {
    return { ...t, value: n };
  }
}
var As = ci(),
  js = ci();
function Ms(e) {
  try {
    return li(e);
  } catch {
    return;
  }
}
var Ns = () =>
    Yo(
      li(As),
      `<A> and 'use' router primitives can be only used inside a Route.`
    ),
  Ps = () => Ns().navigatorFactory(),
  Fs = () => Ns().location,
  Is = (e) =>
    encodeURIComponent(e).replace(/%(2B|40|3A|24|26|2C|3B|3D)/g, (e) =>
      decodeURIComponent(e)
    ),
  Ls = new WeakMap(),
  Rs = 0,
  [zs, Bs] = mi(0);
function Vs() {
  return zs();
}
function Hs(e) {
  let t = Ls.get(e);
  return t || Ls.set(e, (t = { thunk: e })), t;
}
function Us(e) {
  if (e.resolved) {
    return e.resolved;
  }
  if (e.error !== void 0) {
    throw (
      (e.sweep ||
        ((e.sweep = !0), queueMicrotask(() => (e.error = e.sweep = void 0))),
      e.error)
    );
  }
  return (e.promise ||= Promise.resolve(e.thunk()).then(
    (t) => (
      (e.resolved = Array.isArray(t) ? t : t.default || t.routes || []),
      Rs++,
      Bs(Rs),
      e.resolved
    ),
    (t) => {
      throw (
        ((e.error = t ?? Error()),
        (e.sweep = !0),
        queueMicrotask(() => (e.error = e.sweep = void 0)),
        (e.promise = void 0),
        t)
      );
    }
  ));
}
function Ws(e) {
  const t = [];
  for (const n of e) {
    n.route.lazy && !n.route.lazy.resolved && t.push(n.route.lazy);
  }
  return t;
}
function Gs(e, t) {
  const n = e + "/*";
  return { key: t, originalPath: "*", pattern: n, matcher: $o(n), lazy: t };
}
function Ks(e, t = "") {
  const { component: n, preload: r, children: i, info: a } = e,
    o = !i || (Array.isArray(i) && !i.length),
    s = { key: e, component: n, preload: r, info: a };
  return Js(e.path).reduce((n, r) => {
    for (const i of as(r)) {
      let a = Xo(t, i),
        c = o ? a : a.split("/*", 1)[0];
      (c = c
        .split("/")
        .map((e) => (/^[:*]/.test(e) ? e : Is(e)))
        .join("/")),
        n.push({
          ...s,
          originalPath: r,
          pattern: c,
          matcher: $o(c, !o, e.matchFilters),
        });
    }
    return n;
  }, []);
}
function qs(e, t = 0) {
  return {
    routes: e,
    score: ns(e[e.length - 1]) * 1e4 - t,
    matcher(t) {
      const n = [];
      for (let r = e.length - 1; r >= 0; r--) {
        const i = e[r],
          a = i.matcher(t);
        if (!a) {
          return null;
        }
        n.unshift({ ...a, route: i });
      }
      return n;
    },
  };
}
function Js(e) {
  return Array.isArray(e) ? e : [e];
}
function Ys(e, t = "", n = [], r = []) {
  const i = Js(e);
  for (let e = 0, a = i.length; e < a; e++) {
    const a = i[e];
    if (a && typeof a == "object") {
      a.path === void 0 && (a.path = "");
      const e = Ks(a, t);
      for (const t of e) {
        n.push(t);
        let e = a.children;
        if (typeof e == "function") {
          const i = Hs(e);
          if (i.resolved) {
            e = i.resolved;
          } else {
            n.push(Gs(t.pattern, i)),
              r.push(qs([...n], r.length)),
              n.pop(),
              n.pop();
            continue;
          }
        }
        const i = Array.isArray(e) && e.length === 0;
        if (e && !i) {
          Ys(e, t.pattern, n, r);
        } else {
          const e = qs([...n], r.length);
          r.push(e);
        }
        n.pop();
      }
    }
  }
  return n.length ? r : r.sort((e, t) => t.score - e.score);
}
function Xs(e, t) {
  for (let n = 0, r = e.length; n < r; n++) {
    const r = e[n].matcher(t);
    if (r) {
      return r;
    }
  }
  return [];
}
function Zs(e) {
  const t = {};
  for (let n = 0; n < e.length; n++) {
    Object.assign(t, e[n].params);
  }
  return t;
}
function Qs(e, t, n) {
  const r = J(
      (t = new URL(Ho)) => {
        const n = e();
        try {
          return new URL(n[0] === "/" ? Ho + n : n, Ho);
        } catch {
          return t;
        }
      },
      { equals: (e, t) => e.href === t.href }
    ),
    i = J(() => r().pathname),
    a = J(() => r().search),
    o = J(() => r().hash),
    s = J(() => Qo(new URL(a(), Ho)));
  return {
    get pathname() {
      return i();
    },
    get search() {
      return a();
    },
    get hash() {
      return o();
    },
    get state() {
      return t();
    },
    get key() {
      return "";
    },
    query: n ? n(s) : rs(s),
  };
}
var $s;
function ec() {
  return $s || Ms(As)?.intent?.();
}
function tc(e) {
  const t = $s;
  return ($s = e), t;
}
var nc = !1;
function rc() {
  return nc;
}
function ic(e) {
  nc = e;
}
function ac(e, t, n, r = {}) {
  const {
      signal: [i, a],
      utils: o = {},
    } = e,
    s = o.parsePath || ((e) => e),
    c = o.renderPath || ((e) => e),
    l = o.beforeLeave || {},
    u = Jo("", r.base || ""),
    d = U(i);
  if (u === void 0) {
    throw Error(`${u} is not a valid base path`);
  }
  u && !d.value && a({ value: u, replace: !0, scroll: !1, _navigation: 1 });
  let f = d,
    p = Qs(
      () => (f = i()).value,
      () => i().state,
      o.queryWrapper
    ),
    m,
    h = C(),
    g = new WeakMap(),
    _ = (e) => {
      let t = g.get(e);
      return (
        t ||
          ((t = W(h, () =>
            J(
              () => {
                const t = Us(e);
                return t instanceof Promise ? t.then(() => void 0) : void 0;
              },
              { transparent: !0 }
            )
          )),
          g.set(e, t)),
        t()
      );
    },
    v = (e) => Xs(t(), r.transformUrl ? r.transformUrl(e) : e),
    y = J(
      () => {
        const e = v(p.pathname),
          t = Ws(e);
        if (t.length) {
          for (const e of t) {
            _(e);
          }
        }
        return e;
      },
      void 0
    ),
    b = () => f,
    x = (t) => t._navigation !== void 0 && !!e.settled && !e.settled(t),
    ee = () => {
      const e = b();
      if (!x(e)) {
        return;
      }
      const t = e._navigation;
      return t === -1 ? "native" : t && t > 0 ? "navigate" : void 0;
    },
    te = () => Zs(y()),
    ne = o.paramsWrapper ? (e) => o.paramsWrapper(e, t) : (e) => rs(e),
    re = ne(te),
    S = {
      pattern: u,
      params: re,
      path: () => u,
      outlet: () => null,
      resolvePath(e) {
        return Jo(u, e);
      },
    };
  return {
    base: S,
    location: p,
    params: re,
    wrapParams: ne,
    intent: ee,
    _source: i,
    _owner: h,
    _routeOwner: n,
    _match: v,
    renderPath: c,
    parsePath: s,
    navigatorFactory: ae,
    matches: y,
    beforeLeave: l,
    singleFlight: r.singleFlight === void 0 || r.singleFlight,
    get submissions() {
      return (m ||= mi([], { ownedWrite: !0 }));
    },
  };
  function ie(e, t, n) {
    U(() => {
      if (typeof t == "number") {
        t && o.go && o.go(t);
        return;
      }
      let {
          replace: r,
          resolve: i,
          scroll: c,
          state: d,
        } = { replace: !1, resolve: !0, scroll: !0, ...n },
        f = (t) => {
          if ((t[0] === "#" && (t = s(t)), !i)) {
            return Jo(((!t || t[0] === "?") && p.pathname) || "", t);
          }
          if (t[0] === "/") {
            return e.resolvePath(t);
          }
          const n = new URL(t, Ho + p.pathname + p.search + p.hash);
          return n.origin === "http://sr"
            ? n.pathname + n.search + n.hash
            : void 0;
        },
        m = (e) => Error(`Path '${e}' is not a routable path`),
        h = b(),
        g,
        _,
        v = typeof t == "string" ? void 0 : t[xs];
      if (v === void 0 && typeof t == "function") {
        const e = t;
        (g = (t) => {
          const n = e(t),
            r = f(n);
          if (r === void 0) {
            throw m(n);
          }
          return r;
        }),
          (_ = g(h));
      } else if (
        (typeof t != "string" && (t = v || t.toString()),
        (_ = f(t)),
        _ === void 0)
      ) {
        throw m(t);
      }
      const y =
        h._navigation !== void 0 && h._navigation > 0 && x(h)
          ? h._navigation
          : 0;
      if (y >= Os) {
        throw Error("Too many redirects");
      }
      Go(_, u)
        ? (!l.current || l.current.confirm(_, n)) &&
          W(null, () =>
            a({
              value: g || _,
              state: d,
              replace: y ? h.replace : r,
              scroll: y ? h.scroll : c,
              _navigation: y + 1,
            })
          )
        : (window.location.href = _);
    });
  }
  function ae(e) {
    return (e = e || Ms(js) || S), (t, n) => ie(e, t, n);
  }
}
function oc(e, t, n, r, i = () => [r()]) {
  const { base: a, location: o, wrapParams: s } = e,
    { pattern: c, component: l, preload: u } = r().route,
    d = J(() => r().path),
    f = s(() => Zs(i()));
  l?.preload?.();
  const p = nc;
  nc = !0;
  let m;
  try {
    m = u
      ? u({ params: f, location: o, intent: e.intent?.() || "initial" })
      : void 0;
  } finally {
    nc = p;
  }
  return {
    parent: t,
    pattern: c,
    params: f,
    path: d,
    outlet: () => {
      if (!l) {
        return n();
      }
      const e = {
          params: f,
          location: o,
          data: m,
          get children() {
            return n();
          },
        },
        t = ws(l);
      if (t) {
        const n = J(() => Ts(r().route, r().params, o.query), { equals: Ds });
        return t.render(n, e);
      }
      return Y(l, e);
    },
    resolvePath(e) {
      return Jo(a.path(), e, d());
    },
  };
}
var sc = "Location",
  cc = new Set([301, 302, 303, 307, 308]),
  lc = 5e3,
  uc = 18e4,
  dc = new Set([
    "content-type",
    "content-length",
    "content-encoding",
    "transfer-encoding",
    "content-disposition",
    "content-language",
    "content-location",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ]),
  fc = Date.now(),
  pc = Promise,
  mc = new Map();
setInterval(() => {
  const e = Date.now();
  for (const [t, n] of mc.entries()) {
    !n[4].count && e - n[0] > uc && mc.delete(t);
  }
}, 3e5);
function hc() {
  return mc;
}
var gc = [],
  _c = [];
function vc(e) {
  for (const t of _c) {
    t(e);
  }
}
function yc(e, t = !0) {
  const n = Date.now();
  bc(e, (e) => {
    t && (e[0] = 0), e[4][1]((e) => (e === n ? n + 1 : n));
  });
  const r = e === void 0 ? void 0 : Array.isArray(e) ? e : [e];
  for (const e of gc) {
    e(r, t);
  }
}
function bc(e, t) {
  e && !Array.isArray(e) && (e = [e]);
  for (const n of mc.keys()) {
    (e === void 0 || Ec(n, e)) && t(mc.get(n));
  }
}
function xc(e, t) {
  if (Xi(e) && !Yi(e)?.method) {
    const t = Qi();
    t && (e = t.GET(e));
  }
  const n = (...n) => {
    let r = hc(),
      i = U(ec),
      a = rc(),
      o = C() ? Ns() : void 0,
      s = o && o.navigatorFactory(),
      c = Date.now(),
      l = t + Dc(n),
      u = r.get(l),
      d;
    if (
      (he() && ((d = !0), G(() => u[4].count--)),
      u &&
        u[0] &&
        (i === "native" ||
          u[4].count ||
          (!i && fi()) ||
          Date.now() - u[0] < lc))
    ) {
      d && (u[4].count++, u[4][0]()),
        u[3] === "preload" && i !== "preload" && (u[0] = c);
      let e = u[1];
      return (
        i !== "preload" && ((e = h(e)), i === "navigate" && u[4][1](u[0])),
        a && "then" in e && e.catch(() => {}),
        e
      );
    }
    let f,
      p = !1;
    if (!i || c - fc < (i === "native" ? uc : lc)) {
      const e = ca(l);
      e &&
        ((p = !0),
        (f =
          e.status === "pending"
            ? e.promise
            : e.status === "resolved"
              ? pc.resolve(e.value)
              : pc.reject(e.error)));
    }
    p || (f = e(...n));
    const m = p ? fc : c;
    return (
      u
        ? ((u[0] = m),
          (u[1] = f),
          (u[3] = i),
          i === "navigate" && u[4][1](u[0]))
        : (r.set(l, (u = [m, f, , i, mi(m, { ownedWrite: !0 })])),
          (u[4].count = 0)),
      d && (u[4].count++, u[4][0]()),
      i !== "preload" && (f = h(f)),
      a && "then" in f && f.catch(() => {}),
      f
    );
    function h(e) {
      let t;
      return "then" in e ? e.then(g(!1, e, t), g(!0, e, t)) : g(!1, e, t)(e);
    }
    function g(e, t, n) {
      return async (r) => {
        let i,
          a = !1;
        if (
          (yo(r) && ((i = r.value), (a = !0), (r = r.response)),
          r instanceof Response)
        ) {
          const e = sa();
          if (e) {
            const t = e.response.headers,
              i = n?.has(t);
            for (const [e, n] of r.headers) {
              dc.has(e) ||
                (e === "set-cookie"
                  ? i || t.append(e, n)
                  : t.get(e) !== n && t.set(e, n));
            }
            !i && r.headers.has("set-cookie") && n?.add(t);
          }
          if (Sc(r, o, s, !1, e)) {
            return new Promise(() => {});
          }
          if (a) {
            r = i;
          } else if (r.body) {
            const e = Qi();
            if (e) {
              const t = await e.decodeResponse(r);
              t !== void 0 && (r = t);
            }
          }
        }
        if (e) {
          throw r;
        }
        return u[1] === t && (u[2] = r), r;
      };
    }
  };
  return (n.keyFor = (...e) => t + Dc(e)), (n.key = t), n;
}
(xc.get = (e) => hc().get(e)[2]),
  (xc.set = (e, t) => {
    let n = hc(),
      r = Date.now(),
      i = n.get(e);
    i
      ? ((i[0] = r),
        (i[1] = Promise.resolve(t)),
        (i[2] = t),
        (i[3] = "preload"))
      : (n.set(
          e,
          (i = [r, Promise.resolve(t), t, "preload", mi(r, { ownedWrite: !0 })])
        ),
        (i[4].count = 0));
  }),
  (xc.delete = (e) => hc().delete(e)),
  (xc.clear = () => hc().clear());
function Sc(e, t, n, r, i, a) {
  let o = e ? e.headers.get(sc) : null,
    s,
    c = null;
  if (
    (e &&
      ((s = vs(e.headers.get(_s))),
      (o = s?.url ?? (cc.has(e.status) ? o : null)),
      (c = e.headers.get(bo))),
    o === null && !r)
  ) {
    return !1;
  }
  const l = r || c !== null,
    u = c === null ? void 0 : Tc(c);
  if ((l && bc(u, (e) => (e[0] = 0)), o !== null)) {
    const e = new URL(o, window.location.href);
    if (n && e.origin === window.location.origin) {
      const r = !!s || (o[0] === "/" && o[1] !== "/"),
        i = e.pathname + e.search + e.hash,
        a = r ? i : t.parsePath(i);
      Go(a, t.base.path()) &&
      (r || new URL(t.renderPath(a), window.location.href).href === e.href)
        ? n(a, { replace: !0, resolve: !1 })
        : (window.location.href = e.href);
    } else {
      window.location.href = e.href;
    }
  }
  return (
    a && (Object.keys(a).forEach((e) => xc.set(e, a[e])), vc(a)),
    l && yc(u, !1),
    o !== null
  );
}
var Cc = 0;
function wc(e) {
  return gs((t, { response: n }) => {
    Cc++, Sc(n, e, e.navigatorFactory(), !0, void 0, t);
  });
}
function Tc(e) {
  const t = e.split(",");
  return t.includes("*") ? void 0 : t;
}
function Ec(e, t) {
  for (const n of t) {
    if (n && e.startsWith(n)) {
      return !0;
    }
  }
  return !1;
}
function Dc(e) {
  return JSON.stringify(e, (e, t) =>
    Oc(t)
      ? Object.keys(t)
          .sort()
          .reduce((e, n) => ((e[n] = t[n]), e), Object.create(null))
      : t
  );
}
function Oc(e) {
  let t;
  return (
    typeof e == "object" &&
    !!e &&
    (!(t = Object.getPrototypeOf(e)) || t === Object.prototype)
  );
}
function kc(e) {
  const t = e.routerState.location,
    n = e.routerState.params,
    r = J(
      () =>
        e.preload &&
        U(() => {
          ic(!0);
          try {
            return e.preload({
              params: n,
              location: t,
              intent: ec() || "initial",
            });
          } finally {
            ic(!1);
          }
        })
    ),
    i = e.root;
  return i
    ? Y(i, {
        params: n,
        location: t,
        get data() {
          return r();
        },
        get children() {
          return e.children;
        },
      })
    : e.children;
}
function Ac(e) {
  let t = [],
    n,
    r;
  G(() => t.forEach((e) => e()));
  const i = gi(() => C()),
    a = J((o) => {
      let s = e.routerState.matches(),
        c = r,
        l = c && s.length === c.length,
        u = [];
      for (let n = 0, r = s.length; n < r; n++) {
        const r = c && c[n],
          d = s[n];
        o && r && d.route.key === r.route.key
          ? (u[n] = o[n])
          : ((l = !1),
            t[n]?.(),
            W(i, () =>
              gi((r) => {
                t[n] = r;
                const i = d.route.key,
                  o = J((t) => {
                    const r = e.routerState.matches(),
                      a = r[n];
                    return a && a.route.key === i ? r : t || s;
                  });
                u[n] = oc(
                  e.routerState,
                  u[n - 1] || e.routerState.base,
                  jc(() => a()?.[n + 1]),
                  () => o()[n],
                  o
                );
              })
            ));
      }
      return (
        t.splice(s.length).forEach((e) => e()),
        o && l ? ((r = s), o) : ((n = u[0]), (r = s), u)
      );
    });
  return ji(jc(() => a() && n));
}
var jc = (e) => () =>
  Y(Ci, {
    get when() {
      return e();
    },
    keyed: !0,
    children: (e) =>
      Y(js, {
        value: e,
        get children() {
          return e.outlet();
        },
      }),
  });
function Mc(e, t, n) {
  return e.addEventListener(t, n), () => e.removeEventListener(t, n);
}
var Nc;
function Pc() {
  let e = window.history,
    t = e.state?._depth;
  t ??
    ((t = Nc == null ? e.length - 1 : Nc + 1),
    e.replaceState({ ...e.state, _depth: t }, "")),
    (Nc = e.state?._depth ?? t);
}
function Fc(e) {
  return { ...e, _depth: window.history.state && window.history.state._depth };
}
function Ic(e) {
  return { ...e, _depth: (Nc ?? window.history.length - 1) + 1 };
}
function Lc(e, t) {
  let n = !1;
  return () => {
    const r = Nc;
    Pc();
    const i = r == null ? null : Nc - r;
    n ? (n = !1) : i && t(i) ? ((n = !0), window.history.go(-i)) : e();
  };
}
function Rc(e, t) {
  const n = e && document.getElementById(e);
  n ? n.scrollIntoView() : t && window.scrollTo(0, 0);
}
function zc() {
  const e = () => {
      const e = window.history.state;
      return {
        value:
          window.location.pathname +
          window.location.search +
          window.location.hash,
        state: e && e._depth && Object.keys(e).length === 1 ? void 0 : e,
      };
    },
    t = {};
  return (
    Pc(),
    {
      get: e,
      set({ value: e, replace: t, scroll: n, state: r }) {
        t
          ? window.history.replaceState(Fc(r), "", e)
          : window.history.pushState(Ic(r), "", e),
          Rc(decodeURIComponent(window.location.hash.slice(1)), n),
          Pc();
      },
      init: (n) =>
        Mc(
          window,
          "popstate",
          Lc(n, (n) => {
            const r = t.current;
            if (!r) {
              return !1;
            }
            if (n) {
              return !r.confirm(n);
            }
            {
              const t = e();
              return !r.confirm(t.value, { state: t.state });
            }
          })
        ),
      utils: { go: (e) => window.history.go(e), beforeLeave: t },
    }
  );
}
var Bc = "solid-router:scroll",
  Vc = "solid-router:scroll-auto";
function Hc(e) {
  const t = window.history;
  Pc();
  let n = () => window.history.state && window.history.state._depth,
    r = {},
    i = {};
  try {
    (r = JSON.parse(sessionStorage.getItem(Bc)) || {}),
      (i = JSON.parse(sessionStorage.getItem(Vc)) || {});
  } catch {}
  let a = () => {
      t.scrollRestoration = "manual";
      const e = n();
      e != null && delete i[e];
    },
    o = n(),
    s = !!e && (t.scrollRestoration === "auto" || (o != null && !!i[o]));
  s || a();
  let c = () => {
      s && ((s = !1), a());
    },
    l,
    u = !1,
    d,
    f = [
      Mc(window, "scroll", () => {
        const e = n();
        e != null && (r[e] = window.scrollY), u || (d = void 0);
      }),
      Mc(window, "pagehide", () => {
        t.scrollRestoration = "auto";
        const e = n();
        e != null && (i[e] = 1);
        try {
          sessionStorage.setItem(Bc, JSON.stringify(r)),
            sessionStorage.setItem(Vc, JSON.stringify(i));
        } catch {}
      }),
      Mc(window, "pageshow", (e) => {
        e.persisted && a();
      }),
      Mc(window, "load", () => s && (l = setTimeout(c))),
      () => clearTimeout(l),
    ],
    p = () => {
      if (d == null) {
        return;
      }
      const e = r[d];
      (d = void 0), e != null && ((u = !0), window.scrollTo(0, e), (u = !1));
    };
  return {
    onPop() {
      c(), (d = n()), W(null, () => Sr(p));
    },
    settled: () => p(),
    beforeWrite: c,
    onPush() {
      const e = n();
      if (e != null) {
        for (const t in r) {
          +t >= e && delete r[t];
        }
        for (const t in i) {
          +t >= e && delete i[t];
        }
      }
    },
    create() {
      if ((G(() => f.forEach((e) => e())), s)) {
        document.readyState === "complete" && c();
        return;
      }
      const [e] = performance.getEntriesByType?.("navigation");
      e && e.type !== "navigate" && (d = n());
    },
  };
}
function Uc(e, t) {
  return {
    ...e,
    set(n) {
      t.beforeWrite(), e.set(n), n.replace || t.onPush();
    },
    init:
      e.init &&
      ((n) =>
        e.init((e) => {
          t.onPop(), n(e);
        })),
  };
}
function Wc(e, t) {
  let n = !1,
    r = new WeakSet(),
    i = (e) => (typeof e == "string" ? { value: e } : e),
    [a, o] = mi(i(e.get()), {
      equals: (e, t) =>
        e.value === t.value &&
        e.state === t.state &&
        e._navigation === t._navigation,
      ownedWrite: !0,
    }),
    s = [
      a,
      (t) => {
        let i;
        U(a).value,
          (() => {
            if ((o((e) => (i = ks(e, t)) || e), i && i._navigation)) {
              const t = i;
              W(null, () =>
                Sr(() => {
                  if ((r.add(t), !(t._navigation < 0 || a() !== t))) {
                    n = !0;
                    try {
                      e.set(t);
                    } finally {
                      n = !1;
                    }
                  }
                })
              );
            }
          })();
      },
    ];
  return (
    e.init &&
      G(
        e.init((t = e.get()) => {
          n || s[1]({ ...i(t), _navigation: -1 });
        })
      ),
    { signal: s, settled: (e) => r.has(e), utils: e.utils }
  );
}
function Gc(e) {
  let t = (e.base || "").replace(/\/+$/, ""),
    n,
    r = -1,
    i = () => {
      const i = Vs();
      return (n && r === i) || ((n = Ys(e.routes, t)), (r = i)), n;
    },
    a = (e.history && e.history.utils && e.history.utils.renderPath) || void 0,
    o = (t) => Xs(i(), e.transformUrl ? e.transformUrl(t) : t),
    s = (e) => (typeof e == "string" ? new URL(e, Ho).pathname : e[xs]);
  function c(n) {
    let r = U(() => n.children),
      a,
      s = e.history;
    (e.scrollRestoration ?? !s) && ((a = Hc(fi())), (s = Uc(s || zc(), a)));
    let c = Wc(s || zc(), o),
      l,
      u = ac(c, i, () => l, {
        base: t,
        singleFlight: e.singleFlight,
        transformUrl: e.transformUrl,
      });
    return (
      fs({
        preload: e.preloadLinks,
        explicitLinks: e.explicitLinks,
        actionBase: e.actionBase,
      })(u),
      ss(u, e.explicitLinks, e.links),
      u.singleFlight && G(wc(u)),
      a && a.create(),
      Sr(() => a && a.settled()),
      Y(As, {
        value: u,
        get children() {
          return Y(kc, {
            routerState: u,
            root: r,
            get preload() {
              return e.preload;
            },
            get children() {
              return [
                ji(() => (l = C()) && null),
                Y(Ac, { routerState: u, branches: i }),
              ];
            },
          });
        },
      })
    );
  }
  let l = Object.assign(c, {
      routes: e.routes,
      config: e,
      match(e) {
        return o(s(e)).map(({ route: e, path: t, params: n }) => ({
          path: e.originalPath,
          pattern: e.pattern,
          match: t,
          params: n,
          info: e.info,
        }));
      },
      keysFor(e) {
        const t = [];
        for (const { route: n } of o(s(e))) {
          const e = ws(n.component)?.call?.key;
          typeof e == "string" && e && !t.includes(e) && t.push(e);
        }
        return t;
      },
    }),
    u;
  return Object.defineProperty(l, "paths", { get: () => (u ||= Ss(a, t)) }), l;
}
function Kc(e, t, n) {
  const r = e._match(t.pathname),
    i = r.find((e) => e.route.lazy && !e.route.lazy.resolved);
  if (i) {
    try {
      Us(i.route.lazy).then(
        () => Kc(e, t, n),
        () => {}
      );
    } catch {}
  }
  let a;
  try {
    a = U(e.matches);
  } catch {}
  const { location: o } = e,
    s = Qo(t),
    c = (e, t, n, r) => {
      const i = Ts(r, e, t);
      return i.search === void 0 && (i.search = n), i;
    },
    l = tc("preload"),
    u = rc();
  try {
    for (const i in r) {
      const { route: l, params: d } = r[i],
        { preload: f, component: p } = l;
      p?.preload?.();
      const m = a && a[i],
        h =
          m &&
          m.route.key === l.key &&
          Ds(c(d, s, t.search, l), c(m.params, o.query, o.search, l));
      ic(!0),
        n &&
          !h &&
          W(e._routeOwner(), () => {
            const e = ws(p);
            e && e.call(Ts(l, d, s)),
              f &&
                f({
                  params: d,
                  location: {
                    pathname: t.pathname,
                    search: t.search,
                    hash: t.hash,
                    query: s,
                    state: null,
                    key: "",
                  },
                  intent: "preload",
                });
          }),
        ic(u);
    }
  } finally {
    ic(u), tc(l);
  }
}
var qc =
  ({ delay: e = 20, data: t = !0 } = {}) =>
  (n) => {
    let r, i;
    ds(Kc);
    const a = (a) => {
        const o = a.type === "mousemove";
        o && clearTimeout(r);
        const s = n.anchor(a),
          c = s && s[0].getAttribute("preload") !== "false" ? s : void 0;
        if (!c) {
          return (i = void 0);
        }
        const [l, u] = c;
        if (i !== l) {
          if (!o) {
            return clearTimeout(r), (i = l), n.preload(u, t);
          }
          r = setTimeout(() => {
            n.preload(u, t), (i = l);
          }, e);
        }
      },
      o = { passive: !0 };
    document.addEventListener("focusin", a, o),
      document.addEventListener("touchstart", a, o),
      document.addEventListener("mousemove", a, o),
      G(() => {
        clearTimeout(r),
          document.removeEventListener("focusin", a),
          document.removeEventListener("touchstart", a),
          document.removeEventListener("mousemove", a);
      });
  };
function Jc(e) {
  const t = new Map(),
    n = (e, n) => {
      const r = e.$component;
      if ("require" in r) {
        return r.require().default;
      }
      let i = t.get(r.src);
      return i || ((i = bi(r.import, void 0, r.src)), t.set(r.src, i)), i;
    },
    r = (e) => {
      const t = e.$$route?.require().route ?? {};
      return {
        ...t,
        path: e.path,
        component: e.$component ? n(e, t) : void 0,
        info: { ...t.info, filesystem: !0 },
        children: e.children ? e.children.map(r) : void 0,
      };
    };
  return e.map(r);
}
var Yc = Gc({ preloadLinks: qc(), routes: Jc(zo) }),
  { paths: Xc } = Yc,
  Zc = fa(`<main class="mx-auto w-full max-w-xl px-6 pb-16">`),
  Qc = fa(`<main class="mx-auto max-w-xl px-6 py-16">Memuat…`);
function $c() {
  return Y(Yc, {
    children: (e) =>
      Y(Ti, {
        get fallback() {
          return Qc();
        },
        get children() {
          var t = Zc();
          return Ma(t, () => e.children), t;
        },
      }),
  });
}
ua(
  () =>
    Y(Co, {
      get children() {
        return Y($c, {});
      },
    }),
  document.body
);

export {
  _r as D,
  Aa as u,
  Ai as s,
  Ci as h,
  ci as _,
  Da as a,
  Do as r,
  Eo as i,
  ee as k,
  Fs as t,
  fa as f,
  gr as T,
  hr as w,
  J as y,
  ji as l,
  li as x,
  Ma as c,
  mi as b,
  mr as E,
  Oa as d,
  Ps as n,
  pa as o,
  q as S,
  Si as m,
  Sr as C,
  so as p,
  U as O,
  vi as v,
  Y as g,
};
