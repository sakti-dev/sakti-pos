import {
  k as a,
  x as c,
  D as e,
  _ as i,
  y as l,
  S as n,
  p as o,
  T as r,
  w as s,
  E as t,
} from "./virtual_solid-ssr-entry-client-BH6rCCsW.js";

function u() {
  return !0;
}
var d = Object.freeze({});
function f(e, t) {
  return t === 3 ? ((e = e()) ?? d) : e;
}
var p = class {
  source;
  kind;
  hidden;
  table = 0;
  keys = void 0;
  descs = void 0;
  constructor(e, t, n) {
    (this.source = e), (this.kind = t), (this.hidden = n);
  }
};
function m(e, t) {
  const n = e.hidden;
  return typeof n == "function" ? n(t) : n.includes(t);
}
function h(e, t) {
  if (typeof e != "function" && typeof t != "function") {
    const n = e.slice();
    for (let e = 0; e < t.length; e++) {
      n.push(t[e]);
    }
    return n;
  }
  return (n) =>
    (typeof e == "function" ? e(n) : e.includes(n)) ||
    (typeof t == "function" ? t(n) : t.includes(n));
}
function g(e) {
  return f(e.source, e.kind);
}
function _(e) {
  return e[r];
}
function v(e, t) {
  return t === 0
    ? Object.keys(e)
    : t === 2 || e[s] === e
      ? Reflect.ownKeys(e)
      : Object.keys(e);
}
function y(e, t, n) {
  return t === 1
    ? m(e, n)
      ? !1
      : e.kind === 4
        ? V(e.source, n)
        : n in g(e)
    : n in f(e, t);
}
function b(e, t) {
  return t === 0
    ? !0
    : t === 1
      ? e.kind === 0 || (e.kind === 4 && x(e.source))
      : !1;
}
function x(e) {
  const t = e.sources,
    n = e.kinds;
  for (let e = 0; e < t.length; e++) {
    if (!b(t[e], n[e])) {
      return !1;
    }
  }
  return !0;
}
function S(e, t = !0) {
  return { configurable: !0, enumerable: t, get: e, set: u };
}
function C(e, t, n, r = !1) {
  if (t === 1) {
    return m(e, n) ? void 0 : C(e.source, e.kind, n, r);
  }
  if (t === 4) {
    return H(e, n);
  }
  if (t === 3) {
    return r || n in f(e, t) ? S(() => f(e, t)[n]) : void 0;
  }
  if (t === 2) {
    return _(e) === void 0
      ? r || n in e
        ? S(() => e[n])
        : void 0
      : Reflect.getOwnPropertyDescriptor(e, n);
  }
  const i = Reflect.getOwnPropertyDescriptor(e, n);
  if (i !== void 0) {
    return i.get !== void 0 || i.set !== void 0
      ? S(() => e[n], i.enumerable)
      : i.configurable
        ? i
        : {
            configurable: !0,
            enumerable: i.enumerable,
            writable: !0,
            value: i.value,
          };
  }
}
function w(t, n) {
  {
    if (t.kind === 4) {
      return K(t.source, t);
    }
    const n = e(g(t)),
      r = [];
    for (let e = 0; e < n.length; e++) {
      m(t, n[e]) || r.push(n[e]);
    }
    return r;
  }
}
var T = class {
  sources;
  kinds;
  table = 0;
  keys = void 0;
  descs = void 0;
  constructor(e, t) {
    (this.sources = e), (this.kinds = t);
  }
};
function E(e) {
  let t = e.table;
  if (typeof t != "object") {
    const n = e.sources,
      r = e.kinds;
    for (let t = 0; t < n.length; t++) {
      if (!b(n[t], r[t])) {
        e.table = null;
        return;
      }
    }
    (t = new Map()), D(t, e, void 0), (e.table = t);
  }
  return t === null ? void 0 : t;
}
function D(e, t, n) {
  const r = t.sources,
    i = t.kinds;
  for (let t = 0; t < r.length; t++) {
    const a = r[t];
    if (i[t] === 1) {
      if (a.kind === 4) {
        n === void 0 ? (n = [a]) : n.push(a), D(e, a.source, n), n.pop();
        continue;
      }
      const t = a.source,
        r = Reflect.ownKeys(t);
      for (let i = 0; i < r.length; i++) {
        const o = r[i];
        !(m(a, o) || O(n, o)) && k(e, o, t);
      }
    } else {
      const t = Reflect.ownKeys(a);
      for (let r = 0; r < t.length; r++) {
        const i = t[r];
        O(n, i) || k(e, i, a);
      }
    }
  }
}
function O(e, t) {
  if (e !== void 0) {
    for (let n = e.length - 1; n >= 0; n--) {
      if (m(e[n], t)) {
        return !0;
      }
    }
  }
  return !1;
}
function k(e, t, n) {
  e.has(t) && e.delete(t), e.set(t, n);
}
function A(e) {
  let t = e.table;
  if (typeof t != "object") {
    const n = e.source;
    if (e.kind === 4) {
      if (!x(n)) {
        e.table = null;
        return;
      }
      (t = new Map()), D(t, n, [e]);
    } else if (e.kind === 0) {
      t = new Map();
      const r = Reflect.ownKeys(n);
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        m(e, a) || t.set(a, n);
      }
    } else {
      e.table = null;
      return;
    }
    e.table = t;
  }
  return t === null ? void 0 : t;
}
var j = Object.prototype.propertyIsEnumerable;
function M(e, t) {
  let n = e.keys;
  if (n === void 0) {
    n = e.keys = [];
    for (const [e, r] of t) {
      j.call(r, e) && n.push(e);
    }
  }
  return n;
}
function N(e, t, n) {
  const r = t.get(n);
  if (r === void 0) {
    return;
  }
  let i = e.descs;
  i === void 0 && (i = e.descs = new Map());
  let a = i.get(n);
  return a === void 0
    ? ((a = C(r, 0, n)), a === void 0 ? void 0 : (i.set(n, a), a))
    : a.get === void 0
      ? {
          configurable: !0,
          enumerable: a.enumerable,
          writable: a.writable,
          value: r[n],
        }
      : a;
}
var P = 16;
function F(e) {
  const t = e.table;
  if (typeof t == "object") {
    return t === null ? void 0 : t;
  }
  if (t + 1 < P) {
    e.table = t + 1;
  } else {
    return E(e);
  }
}
function I(e) {
  const t = e.table;
  if (typeof t == "object") {
    return t === null ? void 0 : t;
  }
  if (t + 1 < P) {
    e.table = t + 1;
  } else {
    return A(e);
  }
}
function L(e) {
  const t = e.table;
  return typeof t == "object" && t ? t : void 0;
}
var R = Symbol();
function z(e, t) {
  const n = L(e);
  if (n !== void 0) {
    const e = n.get(t);
    return e === void 0 ? R : e[t];
  }
  const r = e.sources,
    i = e.kinds;
  for (let e = r.length - 1; e >= 0; e--) {
    const n = i[e];
    if (n === 0) {
      const n = r[e];
      if (t in n) {
        return n[t];
      }
    } else if (n === 1) {
      const n = r[e];
      if (m(n, t)) {
        continue;
      }
      if (n.kind === 4) {
        const e = z(n.source, t);
        if (e !== R) {
          return e;
        }
        continue;
      }
      const i = g(n);
      if (t in i) {
        return i[t];
      }
    } else {
      const i = f(r[e], n);
      if (t in i) {
        return i[t];
      }
    }
  }
  return R;
}
function B(e, t) {
  const n = z(e, t);
  return n === R ? void 0 : n;
}
function V(e, t) {
  const n = L(e);
  if (n !== void 0) {
    return n.has(t);
  }
  const r = e.sources,
    i = e.kinds;
  for (let e = r.length - 1; e >= 0; e--) {
    if (y(r[e], i[e], t)) {
      return !0;
    }
  }
  return !1;
}
function H(e, t) {
  const n = L(e);
  if (n !== void 0) {
    return N(e, n, t);
  }
  const r = e.sources,
    i = e.kinds;
  for (let n = r.length - 1; n >= 0; n--) {
    if (y(r[n], i[n], t)) {
      return C(r[n], i[n], t, !0) ?? S(() => B(e, t));
    }
  }
}
function U(e, t, n) {
  const r = [];
  return W(e, n === void 0 ? void 0 : [n], t, r, null), r;
}
function W(t, n, r, i, a) {
  const o = t.sources,
    s = t.kinds;
  for (let t = 0; t < o.length; t++) {
    let c = o[t],
      l = s[t],
      u;
    if (l === 1) {
      if (c.kind === 4) {
        n === void 0 ? (n = [c]) : n.push(c), W(c.source, n, r, i, a), n.pop();
        continue;
      }
      (u = c), (l = c.kind), (c = c.source);
    }
    c = f(c, l);
    const d = r ? e(c) : v(c, l);
    for (let e = 0; e < d.length; e++) {
      const t = d[e];
      (u !== void 0 && m(u, t)) || O(n, t) || G(i, a, t, c);
    }
  }
}
function G(e, t, n, r) {
  const i = e.indexOf(n);
  i !== -1 && (e.splice(i, 1), t !== null && t.splice(i, 1)),
    e.push(n),
    t !== null && t.push(r);
}
function K(e, t) {
  const n = E(e);
  if (n === void 0) {
    return U(e, !0, t);
  }
  const r = M(e, n);
  if (t === void 0) {
    return r;
  }
  const i = [];
  for (let e = 0; e < r.length; e++) {
    m(t, r[e]) || i.push(r[e]);
  }
  return i;
}
var q = {
    get(e, n, i) {
      if (typeof n == "symbol") {
        if (n === s) {
          return i;
        }
        if (n === r) {
          return e;
        }
        if (n === t) {
          return;
        }
      }
      let a = e.table,
        o;
      if (typeof a != "object") {
        if (a + 1 < P) {
          e.table = a + 1;
          const t = e.sources,
            r = e.kinds;
          for (let i = t.length - 1; i >= 0; i--) {
            if (r[i] !== 0) {
              return B(e, n);
            }
            const a = t[i][n];
            if (a !== void 0 || n in t[i]) {
              return a;
            }
          }
          return;
        }
        if (((o = E(e)), o === void 0)) {
          return B(e, n);
        }
      } else if (a === null) {
        return B(e, n);
      } else {
        o = a;
      }
      const c = o.get(n);
      return c === void 0 ? void 0 : c[n];
    },
    has(e, n) {
      if (n === s) {
        return !0;
      }
      if (n === t || n === r) {
        return !1;
      }
      const i = F(e);
      return i === void 0 ? V(e, n) : i.has(n);
    },
    set: u,
    deleteProperty: u,
    getOwnPropertyDescriptor(e, n) {
      if (n === s || n === t || n === r) {
        return;
      }
      const i = F(e);
      return i === void 0 ? H(e, n) : N(e, i, n);
    },
    ownKeys(e) {
      return K(e);
    },
  },
  J = {
    get(e, n, i) {
      if (n === s) {
        return i;
      }
      if (n === r) {
        return e;
      }
      if (n !== t) {
        if (e.kind === 4) {
          const t = I(e);
          if (t !== void 0) {
            const e = t.get(n);
            return e === void 0 ? void 0 : e[n];
          }
          return m(e, n) ? void 0 : B(e.source, n);
        }
        if (!m(e, n)) {
          return g(e)[n];
        }
      }
    },
    has(e, n) {
      if (n === s) {
        return !0;
      }
      if (n === t || n === r) {
        return !1;
      }
      if (e.kind === 4) {
        const t = I(e);
        return t === void 0 ? !m(e, n) && V(e.source, n) : t.has(n);
      }
      return !m(e, n) && n in g(e);
    },
    set: u,
    deleteProperty: u,
    getOwnPropertyDescriptor(e, n) {
      if (n !== s && n !== t && n !== r) {
        if (e.kind === 4) {
          const t = I(e);
          if (t !== void 0) {
            return N(e, t, n);
          }
        }
        return C(e, 1, n);
      }
    },
    ownKeys(e) {
      if (e.kind === 4) {
        const t = A(e);
        return t === void 0 ? w(e) : M(e, t);
      }
      const t = Reflect.ownKeys(g(e)),
        n = [];
      for (let r = 0; r < t.length; r++) {
        m(e, t[r]) || n.push(t[r]);
      }
      return n;
    },
  };
function Y(...e) {
  if (e.length === 1 && typeof e[0] != "function") {
    return e[0];
  }
  let t = Array(e.length),
    r = Array(e.length),
    i = 0,
    o,
    c = 0;
  for (let a = 0; a < e.length; a++) {
    const l = e[a];
    if (l) {
      if ((c++, (o = l), typeof l == "function")) {
        (t[i] = n(l)), (r[i++] = 3);
      } else if (s in l) {
        const e = _(l);
        if (e instanceof T) {
          for (let n = 0; n < e.sources.length; n++) {
            (t[i] = e.sources[n]), (r[i++] = e.kinds[n]);
          }
        } else {
          e === void 0
            ? ((t[i] = l), (r[i++] = 2))
            : ((t[i] = e), (r[i++] = 1));
        }
      } else {
        (t[i] = l), (r[i++] = 0);
      }
    }
  }
  if ((i !== t.length && ((t.length = i), (r.length = i)), a)) {
    return c === 1 && typeof o != "function" ? o : new Proxy(new T(t, r), q);
  }
  let l = Object.create(null),
    u = !1,
    d = t.length - 1;
  for (let e = d; e >= 0; e--) {
    const n = t[e];
    if (!n) {
      e === d && d--;
      continue;
    }
    const r = Object.getOwnPropertyNames(n);
    for (let t = r.length - 1; t >= 0; t--) {
      const i = r[t];
      if (i !== "__proto__" && i !== "constructor" && !l[i]) {
        u ||= e !== d;
        const t = Object.getOwnPropertyDescriptor(n, i);
        l[i] = t.get
          ? { enumerable: !0, configurable: !0, get: t.get.bind(n) }
          : t;
      }
    }
  }
  if (!u) {
    return t[d];
  }
  const f = {},
    p = Object.keys(l);
  for (let e = p.length - 1; e >= 0; e--) {
    const t = p[e],
      n = l[t];
    n.get ? Object.defineProperty(f, t, n) : (f[t] = n.value);
  }
  return f;
}
function X(e, ...t) {
  let n = t.length === 1 && typeof t[0] == "function" ? t[0] : t;
  if (a) {
    let t = e,
      r = 0;
    if (typeof e == "function") {
      r = 3;
    } else if (s in e) {
      r = 2;
      const i = _(e);
      i instanceof p
        ? ((t = i.source), (r = i.kind), (n = h(i.hidden, n)))
        : i !== void 0 && ((t = i), (r = 4));
    }
    return new Proxy(new p(t, r, n), J);
  }
  const r = {},
    i = Object.getOwnPropertyNames(e),
    o =
      typeof n == "function"
        ? n
        : n.length > 4 && i.length > n.length
          ? (
              (e) => (t) =>
                e.has(t)
            )(new Set(n))
          : (e) => n.includes(e);
  for (const t of i) {
    if (!o(t)) {
      const n = Object.getOwnPropertyDescriptor(e, t);
      !(n.get || n.set) && n.enumerable && n.writable && n.configurable
        ? (r[t] = n.value)
        : n.get || n.set
          ? Object.defineProperty(r, t, {
              enumerable: n.enumerable,
              configurable: !0,
              get: n.get && n.get.bind(e),
              set: n.set && n.set.bind(e),
            })
          : Object.defineProperty(r, t, n);
    }
  }
  return r;
}
var Z = i(null),
  Q = (e) =>
    typeof e == "function"
      ? Q(e())
      : Array.isArray(e)
        ? e.map(Q).join("")
        : e == null
          ? ""
          : String(e);
function $(e, t, n) {
  const r = X(t, "key", "children"),
    i = n ? l(() => Q(t.children)) : void 0,
    a = {
      tag: e,
      props: n
        ? Y(r, {
            get children() {
              return i();
            },
          })
        : r,
      key: () => t.key,
    },
    s = c(Z);
  return s ? s(a) : o(a), null;
}
var ee = (e) => $("title", e, !0);

export { ee as t };
