// Editable presentation, interactive demos, guide routes and shortcuts.
import { Kv, L, Pp, bv, c } from "./vendor/runtime.js";
/* Supplied Arena production application, adapted for static GitHub Pages.
 * Bundled React / ReactDOM, Rough.js and Marked: licenses in ../notices/.
 * Handbook, original artwork and fonts are served locally. */
import { articles } from "./handbook.js";
const Ln = [
    {
      id: "classic",
      name: "Classic violet",
      a: "#b8a6ff",
      b: "#7a68ee",
      c: "#ff9ad5",
    },
    {
      id: "ocean",
      name: "Ocean blue",
      a: "#72c8ff",
      b: "#2b8bd6",
      c: "#7ef0e0",
    },
    {
      id: "evergreen",
      name: "Evergreen",
      a: "#7ae8b0",
      b: "#2fae7a",
      c: "#e6f27a",
    },
    {
      id: "terracotta",
      name: "Terracotta",
      a: "#ff9d78",
      b: "#d9663a",
      c: "#ffd08a",
    },
    {
      id: "graphite",
      name: "Graphite",
      a: "#c5ccd8",
      b: "#7b8798",
      c: "#9ad0ff",
    },
  ],
  wp = "revamped.site.v1";
function kp(r) {
  const A = parseInt(r.slice(1), 16),
    i = ((A >> 16) & 255) / 255,
    s = ((A >> 8) & 255) / 255,
    u = (A & 255) / 255,
    d = Math.max(i, s, u),
    h = Math.min(i, s, u),
    f = (d + h) / 2;
  let m = 0,
    g = 0;
  if (d !== h) {
    const x = d - h;
    ((g = f > 0.5 ? x / (2 - d - h) : x / (d + h)),
      d === i
        ? (m = (s - u) / x + (s < u ? 6 : 0))
        : d === s
          ? (m = (u - i) / x + 2)
          : (m = (i - s) / x + 4),
      (m *= 60));
  }
  return [m, g * 100, f * 100];
}
function Vn(r, A, i) {
  ((r = ((r % 360) + 360) % 360), (A /= 100), (i /= 100));
  const s = (f) => (f + r / 30) % 12,
    u = A * Math.min(i, 1 - i),
    d = (f) => i - u * Math.max(-1, Math.min(s(f) - 3, Math.min(9 - s(f), 1))),
    h = (f) =>
      Math.round(f * 255)
        .toString(16)
        .padStart(2, "0");
  return `#${h(d(0))}${h(d(8))}${h(d(4))}`;
}
const yv = (r) => typeof r == "string" && /^#[0-9a-f]{6}$/i.test(r);
function wv(r) {
  let A, i, s;
  if (r.palette === "custom") {
    const [u, d, h] = kp(r.custom),
      f = Math.max(d, 35);
    ((A = Vn(u, f, Math.min(Math.max(h, 66), 80))),
      (i = Vn(u, Math.max(f - 5, 40), 58)),
      (s = Vn(u + 55, Math.max(f, 60), 74)));
  } else ({ a: A, b: i, c: s } = Ln.find((d) => d.id === r.palette) ?? Ln[0]);
  return { a: A, b: i, c: s };
}
function kv({ a: r, b: A, c: i }) {
  const [s, u] = kp(r),
    d = Math.min(Math.max(u * 0.5, 9), 46),
    h = document.documentElement.style;
  (h.setProperty("--a", r),
    h.setProperty("--b", A),
    h.setProperty("--c", i),
    h.setProperty("--bg", Vn(s, d, 4.4)),
    h.setProperty("--bg2", Vn(s, d, 7.4)),
    h.setProperty("--ink", Vn(s, 80, 96.5)),
    h.setProperty("--mute", Vn(s, Math.min(d, 24), 66)),
    h.setProperty(
      "--glass",
      `hsl(${s.toFixed(0)} ${Math.min(d + 4, 50)}% 9% / 0.55)`,
    ));
}
const Cp = L.createContext(null);
function Cv() {
  const A = {
    palette: "classic",
    custom: "#187f78",
    platform:
      typeof navigator < "u" &&
      /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
        ? "mac"
        : "win",
  };
  try {
    const i = JSON.parse(localStorage.getItem(wp) || "null");
    if (i)
      return {
        palette:
          i.palette === "custom" || Ln.some((s) => s.id === i.palette)
            ? i.palette
            : A.palette,
        custom: yv(i.custom) ? i.custom : A.custom,
        platform:
          i.platform === "mac" || i.platform === "win"
            ? i.platform
            : A.platform,
      };
  } catch {}
  return A;
}
function zv({ children: r }) {
  const [A, i] = L.useState(Cv),
    s = L.useMemo(() => wv(A), [A]);
  L.useEffect(() => {
    (kv(s),
      document.documentElement.setAttribute("data-platform", A.platform),
      document.documentElement.setAttribute("data-palette", A.palette));
    try {
      localStorage.setItem(wp, JSON.stringify(A));
    } catch {}
  }, [s, A]);
  const u = L.useCallback((m) => i((g) => ({ ...g, palette: m })), []),
    d = L.useCallback(
      (m) => i((g) => ({ ...g, custom: m, palette: "custom" })),
      [],
    ),
    h = L.useCallback((m) => i((g) => ({ ...g, platform: m })), []),
    f = L.useMemo(
      () => ({ ...A, colors: s, setPalette: u, setCustom: d, setPlatform: h }),
      [A, s, u, d, h],
    );
  return c.jsx(Cp.Provider, { value: f, children: r });
}
function QA() {
  const r = L.useContext(Cp);
  if (!r) throw new Error("ThemeProvider missing");
  return r;
}
function Qh(r) {
  const A = r.replace(/^#/, "") || "/",
    [i, s = ""] = A.split("?"),
    u = i.split("/").filter(Boolean),
    d = new URLSearchParams(s);
  return u[0] === "docs"
    ? { name: "docs", slug: u[1], anchor: u[2], q: d.get("q") ?? void 0 }
    : u[0] === "s"
      ? { name: "home", anchor: u[1] }
      : { name: "home" };
}
function Nv() {
  const [r, A] = L.useState(() => Qh(window.location.hash));
  return (
    L.useEffect(() => {
      const i = () => A(Qh(window.location.hash));
      return (
        window.addEventListener("hashchange", i),
        () => window.removeEventListener("hashchange", i)
      );
    }, []),
    r
  );
}
function EA(r) {
  window.location.hash === r
    ? window.dispatchEvent(new HashChangeEvent("hashchange"))
    : (window.location.hash = r);
}
const Ll = "https://github.com/K0g1/Excalidraw-Revamped",
  ki = `${Ll}/releases`;
const Ph = Kv.generator();
function Wv(r, A = {}) {
  const i = Ph.path(r, { roughness: 1.1, bowing: 1.1, strokeWidth: 1.6, ...A });
  return Ph.toPaths(i).map((s) => ({
    d: s.d,
    kind:
      s.stroke === "none" || (s.fill && s.fill !== "none") ? "fill" : "stroke",
  }));
}
function un(r, A, i) {
  return (
    (i = Math.min(i, r / 2, A / 2)),
    `M${i} 0 L${r - i} 0 Q${r} 0 ${r} ${i} L${r} ${A - i} Q${r} ${A} ${r - i} ${A} L${i} ${A} Q0 ${A} 0 ${A - i} L0 ${i} Q0 0 ${i} 0 Z`
  );
}
function Dt({
  d: r,
  seed: A = 1,
  stroke: i = "currentColor",
  fill: s,
  strokeWidth: u = 1.6,
  roughness: d = 1.1,
  fillStyle: h = "hachure",
  hachureGap: f = 7,
  className: m,
  opacity: g,
  draw: x,
}) {
  const k = L.useMemo(
    () =>
      Wv(r, {
        seed: A,
        strokeWidth: u,
        roughness: d,
        ...(s
          ? {
              fill: s,
              fillStyle: h,
              hachureGap: f,
              fillWeight: h === "solid" ? 1 : 1.2,
            }
          : {}),
      }),
    [r, A, u, d, s, h, f],
  );
  return c.jsx("g", {
    className: m,
    opacity: g,
    children: k.map((y, w) =>
      y.kind === "fill"
        ? h === "solid"
          ? c.jsx("path", { d: y.d, fill: s, stroke: "none" }, w)
          : c.jsx(
              "path",
              {
                d: y.d,
                fill: "none",
                stroke: s,
                strokeWidth: 1.1,
                strokeLinecap: "round",
                opacity: 0.55,
              },
              w,
            )
        : c.jsx(
            "path",
            {
              d: y.d,
              fill: "none",
              stroke: i,
              strokeWidth: u,
              strokeLinecap: "round",
              strokeLinejoin: "round",
              pathLength: x ? 1 : void 0,
            },
            w,
          ),
    ),
  });
}
function Zv(r) {
  let A = r >>> 0;
  return () => {
    ((A |= 0), (A = (A + 1831565813) | 0));
    let i = Math.imul(A ^ (A >>> 15), 1 | A);
    return (
      (i = (i + Math.imul(i ^ (i >>> 7), 61 | i)) ^ i),
      ((i ^ (i >>> 14)) >>> 0) / 4294967296
    );
  };
}
function Pv() {
  const r = L.useRef(null),
    { colors: A } = QA(),
    i = L.useRef(A);
  i.current = A;
  const s = L.useRef(null);
  return (
    L.useEffect(() => {
      const u = r.current,
        d = u.getContext("2d");
      if (!d) return;
      const h = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let f = 0,
        m = 0,
        g = 1,
        x = 0,
        k = 0,
        y = 0,
        w = 0,
        T = 0,
        M = 0,
        N = [],
        q = [];
      const O = [];
      let Q = 2500;
      const F = () => {
          ((g = Math.min(window.devicePixelRatio || 1, 2)),
            (f = window.innerWidth),
            (m = window.innerHeight),
            (u.width = f * g),
            (u.height = m * g),
            (u.style.width = f + "px"),
            (u.style.height = m + "px"),
            d.setTransform(g, 0, 0, g, 0, 0));
          const le = Zv(7),
            ye = Math.round((f * m) / 7500);
          ((N = Array.from({ length: ye }, () => ({
            x: le() * f,
            y: le() * m * 1.6,
            z: 0.15 + le() * 0.85,
            r: 0.3 + le() * 1.2,
            tw: 0.4 + le() * 1.6,
            ph: le() * 6.28,
          }))),
            (q = []));
          const ee = f < 700 ? 3 : 6;
          for (let ie = 0; ie < ee; ie++) {
            const Z = le() * f,
              ne = le() * m * 1.5,
              j = 4 + Math.floor(le() * 4),
              R = [];
            let _ = Z,
              oe = ne;
            for (let ve = 0; ve < j; ve++)
              ((_ += (le() - 0.35) * 150),
                (oe += (le() - 0.5) * 120),
                R.push({ x: _, y: oe }));
            q.push({ pts: R, z: 0.35 + le() * 0.5 });
          }
        },
        I = (le) => {
          ((w = (le.clientX / f - 0.5) * 2),
            (T = (le.clientY / m - 0.5) * 2),
            s.current &&
              (s.current.style.setProperty("--mx", le.clientX + "px"),
              s.current.style.setProperty("--my", le.clientY + "px")));
        },
        Y = () => (M = window.scrollY);
      let J = performance.now();
      const ae = (le) => {
        const ye = Math.min(64, le - J);
        ((J = le), (k += (w - k) * 0.04), (y += (T - y) * 0.04));
        const { a: ee, c: ie } = i.current;
        d.clearRect(0, 0, f, m);
        for (const Z of N) {
          const ne = Z.x - k * 26 * Z.z;
          let j = Z.y - M * 0.22 * Z.z - y * 18 * Z.z;
          j = (((j % (m * 1.6)) + m * 1.6) % (m * 1.6)) - m * 0.3;
          const R = h ? 1 : 0.55 + 0.45 * Math.sin(le * 0.001 * Z.tw + Z.ph);
          ((d.globalAlpha = (0.25 + Z.z * 0.6) * R),
            (d.fillStyle = Z.z > 0.82 ? ie : Z.z > 0.55 ? ee : "#ffffff"),
            d.beginPath(),
            d.arc(ne, j, Z.r * (0.6 + Z.z * 0.7), 0, 6.283),
            d.fill());
        }
        ((d.lineWidth = 1), (d.lineCap = "round"));
        for (const Z of q) {
          const ne = -k * 40 * Z.z,
            j = -M * 0.3 * Z.z - y * 28 * Z.z;
          ((d.globalAlpha = 0.18 + 0.08 * Math.sin(le * 6e-4 + Z.z * 9)),
            (d.strokeStyle = ee),
            d.setLineDash([2, 6]),
            d.beginPath(),
            Z.pts.forEach((R, _) => {
              const oe = R.x + ne,
                ve =
                  ((((R.y + j) % (m * 1.5)) + m * 1.5) % (m * 1.5)) - m * 0.2;
              _ === 0 ? d.moveTo(oe, ve) : d.lineTo(oe, ve);
            }),
            d.stroke(),
            d.setLineDash([]),
            (d.globalAlpha = 0.85),
            (d.fillStyle = "#fff"),
            Z.pts.forEach((R) => {
              const _ = R.x + ne,
                oe =
                  ((((R.y + j) % (m * 1.5)) + m * 1.5) % (m * 1.5)) - m * 0.2;
              (d.beginPath(),
                d.arc(_, oe, 1.7, 0, 6.283),
                d.fill(),
                (d.globalAlpha = 0.12),
                (d.fillStyle = ee),
                d.beginPath(),
                d.arc(_, oe, 7, 0, 6.283),
                d.fill(),
                (d.globalAlpha = 0.85),
                (d.fillStyle = "#fff"));
            }));
        }
        if (!h) {
          ((Q -= ye),
            Q < 0 &&
              ((Q = 4500 + Math.random() * 6500),
              O.push({
                x: Math.random() * f * 0.8,
                y: Math.random() * m * 0.4,
                vx: 0.9 + Math.random() * 0.5,
                vy: 0.35 + Math.random() * 0.25,
                life: 1,
              })));
          for (let Z = O.length - 1; Z >= 0; Z--) {
            const ne = O[Z];
            if (
              ((ne.x += ne.vx * ye),
              (ne.y += ne.vy * ye),
              (ne.life -= ye / 1100),
              ne.life <= 0)
            ) {
              O.splice(Z, 1);
              continue;
            }
            const j = d.createLinearGradient(
              ne.x,
              ne.y,
              ne.x - ne.vx * 120,
              ne.y - ne.vy * 120,
            );
            (j.addColorStop(0, ee),
              j.addColorStop(1, "transparent"),
              (d.globalAlpha = Math.min(1, ne.life * 1.5)),
              (d.strokeStyle = j),
              (d.lineWidth = 1.6),
              d.beginPath(),
              d.moveTo(ne.x, ne.y),
              d.lineTo(ne.x - ne.vx * 120, ne.y - ne.vy * 120),
              d.stroke(),
              (d.fillStyle = "#fff"),
              d.beginPath(),
              d.arc(ne.x, ne.y, 1.8, 0, 6.283),
              d.fill());
          }
        }
        ((d.globalAlpha = 1), (x = h ? 0 : requestAnimationFrame(ae)));
      };
      (F(),
        ae(performance.now()),
        window.addEventListener("resize", F),
        window.addEventListener("pointermove", I, { passive: !0 }),
        window.addEventListener("scroll", Y, { passive: !0 }));
      const ge = () => {
        document.hidden
          ? cancelAnimationFrame(x)
          : h || ((J = performance.now()), (x = requestAnimationFrame(ae)));
      };
      return (
        document.addEventListener("visibilitychange", ge),
        () => {
          (cancelAnimationFrame(x),
            window.removeEventListener("resize", F),
            window.removeEventListener("pointermove", I),
            window.removeEventListener("scroll", Y),
            document.removeEventListener("visibilitychange", ge));
        }
      );
    }, []),
    c.jsxs("div", {
      className: "pointer-events-none fixed inset-0 z-0 overflow-hidden",
      "aria-hidden": !0,
      children: [
        c.jsx("div", {
          className:
            "absolute -left-[15%] -top-[20%] h-[70vw] max-h-[900px] w-[70vw] max-w-[900px] rounded-full opacity-[0.22] blur-[110px]",
          style: {
            background: "radial-gradient(circle, var(--b), transparent 68%)",
            animation: "aurora 28s ease-in-out infinite",
          },
        }),
        c.jsx("div", {
          className:
            "absolute -right-[18%] top-[20%] h-[60vw] max-h-[800px] w-[60vw] max-w-[800px] rounded-full opacity-[0.14] blur-[120px]",
          style: {
            background: "radial-gradient(circle, var(--c), transparent 68%)",
            animation: "aurora 36s ease-in-out -9s infinite",
          },
        }),
        c.jsx("div", {
          className:
            "absolute bottom-[-25%] left-[20%] h-[55vw] max-h-[700px] w-[55vw] max-w-[700px] rounded-full opacity-[0.15] blur-[120px]",
          style: {
            background: "radial-gradient(circle, var(--a), transparent 68%)",
            animation: "aurora 32s ease-in-out -17s infinite",
          },
        }),
        c.jsx("div", {
          className: "dotgrid absolute inset-0 opacity-[0.35]",
          style: {
            maskImage:
              "radial-gradient(ellipse 80% 70% at 50% 35%, #000 10%, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 80% 70% at 50% 35%, #000 10%, transparent 75%)",
          },
        }),
        c.jsx("canvas", { ref: r, className: "absolute inset-0" }),
        c.jsx("div", {
          ref: s,
          className: "absolute inset-0 opacity-70",
          style: {
            background:
              "radial-gradient(420px circle at var(--mx, 50%) var(--my, 30%), color-mix(in srgb, var(--a) 10%, transparent), transparent 60%)",
          },
        }),
        c.jsx("div", {
          className: "absolute inset-0",
          style: {
            background:
              "radial-gradient(ellipse at 50% 40%, transparent 40%, var(--bg) 105%)",
          },
        }),
      ],
    })
  );
}
const Fh = {
  spark:
    "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8",
  download: "M12 4v11m0 0l-4-4m4 4l4-4M5 19h14",
  folder:
    "M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  files:
    "M7 3.5h7l4 4v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2zM14 3.5v4h4M8.5 12h7M8.5 15.5h5",
  shield:
    "M12 3l7 3v5.5c0 4.3-2.8 7.4-7 9.5-4.2-2.1-7-5.2-7-9.5V6z M9 12l2.2 2.2L15.5 10",
  keys: "M3.5 7h17a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 15.5v-7A1.5 1.5 0 0 1 3.5 7zM6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10",
  fit: "M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4M9 12h6",
  organize:
    "M12 5a2 2 0 1 0 0 .01M5 19a2 2 0 1 0 0 .01M19 19a2 2 0 1 0 0 .01M12 7v4M12 11l-6 6M12 11l6 6",
  pdf: "M7 3.5h7l4 4v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM14 3.5v4h4M8 15.5h2a1.2 1.2 0 0 0 0-2.4H8v4.4M13 17.5v-4.4h1.2a2.2 2.2 0 0 1 0 4.4z",
  export: "M12 15V4m0 0L8 8m4-4l4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4",
  palette:
    "M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.4-1.9-.5-1.2.2-2.4 1.5-2.4H17a3.5 3.5 0 0 0 3.5-3.5C20.5 7 16.8 3.5 12 3.5zM7.8 11.5h.01M10.2 7.8h.01M14.4 7.8h.01",
  map: "M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
  lock: "M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5V12a1.5 1.5 0 0 1 1.5-1.5zM8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2",
  refresh:
    "M20 11a8 8 0 0 0-14.5-3.5M4 5v3.5h3.5M4 13a8 8 0 0 0 14.5 3.5M20 19v-3.5h-3.5",
  wrench:
    "M14.5 6.5a4 4 0 0 0 4.9 4.9L20 12l-2.5 2.5-1-1L7 23l-3-3 9.5-9.5-1-1L15 7z",
  scroll:
    "M7 4h11a2 2 0 0 1 2 2v1H10v10a2 2 0 0 1-2 2M7 4a2 2 0 0 0-2 2v11a2 2 0 0 0 3 1.7M7 4h0M13 11h5M13 14h5",
  github:
    "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4M9 18c-4.51 2-5-2-7-2",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  arrow: "M5 12h14m-5-5l5 5-5 5",
  arrowUR: "M7 17L17 7M8 7h9v9",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6L6 18",
  menu: "M4 7h16M4 12h16M4 17h10",
  chevron: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  undo: "M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12",
  hand: "M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-4.500a1.500 1.500 0 0 1 3 0V12m0-2.500a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.500a6 6 0 0 1-4.500-2L4.500 14.500a1.500 1.500 0 0 1 2.300-1.900L8 14",
  cursor: "M5 4l14 6-6 2-2 6z",
  rect: "M5 6.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z",
  diamond: "M12 3.500l8.500 8.500-8.500 8.500L3.500 12z",
  circle: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z",
  line: "M5 12h14",
  pencil: "M4 20l1-4L16.500 4.500a2 2 0 0 1 3 3L8 19z",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  eraser:
    "M8 20h11M5.500 15.500l8-8a2 2 0 0 1 2.800 0l2.200 2.200a2 2 0 0 1 0 2.800L13 18.500H9z",
  layout: "M4 5h16v14H4zM4 10h16M9 10v9",
  star: "M12 3.5l2.600 5.400 5.900.8-4.300 4.100 1 5.800L12 16.800 6.800 19.600l1-5.800L3.500 9.700l5.900-.8z",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.500l3 2",
  cmd: "M9 9V6.500A2.500 2.500 0 1 0 6.500 9H9zm0 0h6m-6 0v6m6-6V6.500A2.500 2.500 0 1 1 17.500 9H15zm0 0v6m0 0h2.500A2.500 2.500 0 1 1 15 17.500V15zm0 0H9m0 0H6.500A2.500 2.500 0 1 0 9 17.500V15z",
  split: "M4 5h16v14H4zM12 5v14",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
};
function de({ name: r, size: A = 20, strokeWidth: i = 1.6, ...s }) {
  return c.jsx("svg", {
    width: A,
    height: A,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: i,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": !0,
    ...s,
    children: c.jsx("path", { d: Fh[r] ?? Fh.spark }),
  });
}
function Fv({ size: r = 28, className: A = "" }) {
  return c.jsxs("svg", {
    width: r,
    height: r,
    viewBox: "0 0 48 48",
    fill: "none",
    className: A,
    "aria-hidden": !0,
    children: [
      c.jsx("path", {
        d: "M5 21l22-2 2 18-23 2z",
        fill: "color-mix(in srgb, var(--ink) 88%, transparent)",
        stroke: "var(--bg)",
        strokeWidth: "2.2",
        strokeLinejoin: "round",
      }),
      c.jsx("path", {
        d: "M19 8l24 1-1.500 18-23.500-1.500z",
        fill: "var(--a)",
        stroke: "var(--bg)",
        strokeWidth: "2.2",
        strokeLinejoin: "round",
      }),
      c.jsx("path", {
        d: "M22 22l9-9 6 0M37 13l-.500 5.500M31 13h6",
        stroke: "#fff",
        strokeWidth: "2.400",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
    ],
  });
}
const Gh = [
  { label: "Intro", href: "#/s/what" },
  { label: "Features", href: "#/s/features" },
  { label: "Keys", href: "#/s/keys" },
  { label: "Install", href: "#/s/install" },
  { label: "Docs", href: "#/docs" },
];
function Gv({ route: r, openPalette: A }) {
  const {
      palette: i,
      custom: s,
      platform: u,
      setPalette: d,
      setCustom: h,
      setPlatform: f,
      colors: m,
    } = QA(),
    [g, x] = L.useState(!1),
    [k, y] = L.useState(!1),
    [w, T] = L.useState(!1),
    M = L.useRef(null),
    menuTrigger = L.useRef(null),
    menuPanel = L.useRef(null);
  return (
    L.useEffect(() => {
      const N = () => T(window.scrollY > 24);
      return (
        N(),
        window.addEventListener("scroll", N, { passive: !0 }),
        () => window.removeEventListener("scroll", N)
      );
    }, []),
    L.useEffect(() => {
      if (!g) return;
      const N = (q) => {
          M.current?.contains(q.target) || x(!1);
        },
        esc = (q) => {
          if (q.key === "Escape") {
            x(!1);
            M.current?.querySelector("button")?.focus({ preventScroll: true });
          }
        };
      window.addEventListener("keydown", esc);
      window.addEventListener("mousedown", N);
      return () => {
        window.removeEventListener("mousedown", N);
        window.removeEventListener("keydown", esc);
      };
    }, [g]),
    L.useEffect(() => {
      if (!k) return;
      const insideMenu = (event) => {
        const path = event.composedPath();
        return path.includes(menuTrigger.current) || path.includes(menuPanel.current);
      };
      const dismissOnEscape = (event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !insideMenu(event)) return;
        event.preventDefault();
        y(false);
        menuTrigger.current?.focus({ preventScroll: true });
      };
      const dismissOutside = (event) => {
        // Leave the pointer's native focus and click action to the tapped control.
        if (!insideMenu(event)) y(false);
      };
      document.addEventListener("keydown", dismissOnEscape);
      document.addEventListener("pointerdown", dismissOutside, true);
      return () => {
        document.removeEventListener("keydown", dismissOnEscape);
        document.removeEventListener("pointerdown", dismissOutside, true);
      };
    }, [k]),
    L.useEffect(() => y(!1), [r]),
    c.jsx("header", {
      className:
        "fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 sm:px-5 sm:pt-4",
      children: c.jsxs("nav", {
        className: `relative flex w-full max-w-6xl items-center gap-2 rounded-2xl px-3 py-2 transition-all duration-500 sm:gap-3 sm:px-4 ${w || r.name === "docs" ? "glass shadow-[0_12px_50px_-12px_rgba(0,0,0,0.8)] !bg-[color-mix(in_srgb,var(--bg)_82%,transparent)]" : "border border-transparent"}`,
        children: [
          c.jsxs("a", {
            href: "#/",
            className: "group flex items-center gap-2.5 pr-2",
            "aria-label": "Excalidraw Revamped — home",
            children: [
              c.jsx("span", {
                className:
                  "grid h-9 w-9 place-items-center rounded-xl bg-white/5 ring-1 ring-white/10 transition group-hover:ring-acc/60",
                children: c.jsx(Fv, { size: 24 }),
              }),
              c.jsx("span", {
                className: "hidden leading-none sm:block",
                children: c.jsx("span", {
                  className: "block font-serif text-[1.35rem] tracking-tight",
                  children: "Revamped",
                }),
              }),
            ],
          }),
          c.jsx("div", {
            className: "mx-auto hidden items-center gap-1 lg:flex",
            children: Gh.map((N) => {
              const q = N.label === "Docs" && r.name === "docs";
              return c.jsxs(
                "a",
                {
                  href: N.href,
                  className: `relative rounded-lg px-3.5 py-2 text-[13px] font-medium transition ${q ? "text-ink" : "text-mute hover:text-ink"}`,
                  children: [
                    N.label,
                    q &&
                      c.jsx("span", {
                        className:
                          "absolute inset-x-3 -bottom-0.5 h-px bg-acc shadow-[0_0_10px_var(--a)]",
                      }),
                  ],
                },
                N.label,
              );
            }),
          }),
          c.jsxs("div", {
            className: "ml-auto flex items-center gap-1.5 sm:gap-2 lg:ml-0",
            children: [
              c.jsxs("button", {
                onClick: A,
                className:
                  "group hidden items-center gap-3 rounded-xl border border-line bg-white/[0.03] py-2 pl-3 pr-2 text-[13px] text-mute transition hover:border-acc/40 hover:text-ink md:flex",
                children: [
                  c.jsx(de, { name: "search", size: 15 }),
                  c.jsx("span", {
                    className: "pr-4",
                    children: "Search the docs",
                  }),
                  c.jsxs("span", {
                    className: "inline-flex",
                    children: [
                      c.jsxs("kbd", {
                        className: "kc !m-0 !text-[10px]",
                        children: [
                          c.jsx("span", { className: "w", children: "Ctrl" }),
                          c.jsx("span", { className: "m", children: "⌘" }),
                        ],
                      }),
                      c.jsx("kbd", {
                        className: "kc !text-[10px]",
                        children: "K",
                      }),
                    ],
                  }),
                ],
              }),
              c.jsx("button", {
                onClick: A,
                "aria-label": "Search",
                className:
                  "grid h-9 w-9 place-items-center rounded-xl border border-line text-mute transition hover:text-ink md:hidden",
                children: c.jsx(de, { name: "search", size: 16 }),
              }),
              c.jsx("div", {
                className:
                  "hidden rounded-xl border border-line p-0.5 text-[11px] font-medium sm:flex",
                role: "group",
                "aria-label": "Keyboard platform",
                children: ["win", "mac"].map((N) =>
                  c.jsx(
                    "button",
                    {
                      onClick: () => f(N),
                      "aria-pressed": u === N,
                      className: `rounded-[9px] px-2.5 py-1.5 transition ${u === N ? "bg-acc/20 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--a)_45%,transparent)]" : "text-mute hover:text-ink"}`,
                      children: N === "win" ? "Win" : "Mac",
                    },
                    N,
                  ),
                ),
              }),
              c.jsxs("div", {
                className: "relative",
                ref: M,
                children: [
                  c.jsx("button", {
                    onClick: () => x((N) => !N),
                    "aria-label": "Interface palette",
                    "aria-expanded": g,
                    className:
                      "grid h-9 w-9 place-items-center rounded-xl border border-line transition hover:border-acc/50",
                    children: c.jsx("span", {
                      className: "h-4.5 w-4.5 rounded-full",
                      style: {
                        width: 18,
                        height: 18,
                        background: `conic-gradient(from 200deg, ${m.a}, ${m.c}, ${m.b}, ${m.a})`,
                        boxShadow: `0 0 14px ${m.a}88`,
                      },
                    }),
                  }),
                  g &&
                    c.jsxs("div", {
                      className:
                        "glass absolute right-0 top-12 w-72 rounded-2xl p-4 shadow-2xl",
                      style: {
                        animation: "rise .25s ease both",
                        background:
                          "color-mix(in srgb, var(--bg2) 92%, transparent)",
                      },
                      children: [
                        c.jsxs("div", {
                          className: "mb-3 flex items-baseline justify-between",
                          children: [
                            c.jsx("span", {
                              className: "font-serif text-xl",
                              children: "Interface palette",
                            }),
                            c.jsx("span", {
                              className:
                                "font-mono text-[10px] uppercase tracking-widest text-mute",
                              children: "like the extension",
                            }),
                          ],
                        }),
                        c.jsxs("div", {
                          className: "space-y-1",
                          children: [
                            Ln.map((N) =>
                              c.jsxs(
                                "button",
                                {
                                  onClick: () => d(N.id),
                                  className: `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${i === N.id ? "bg-acc/15 text-ink" : "text-mute hover:bg-white/5 hover:text-ink"}`,
                                  children: [
                                    c.jsx("span", {
                                      className:
                                        "h-5 w-5 rounded-full ring-1 ring-white/20",
                                      style: {
                                        background: `conic-gradient(from 200deg, ${N.a}, ${N.c}, ${N.b}, ${N.a})`,
                                      },
                                    }),
                                    N.name,
                                    i === N.id &&
                                      c.jsx(de, {
                                        name: "check",
                                        size: 14,
                                        className: "ml-auto text-acc",
                                      }),
                                  ],
                                },
                                N.id,
                              ),
                            ),
                            c.jsxs("label", {
                              className: `flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${i === "custom" ? "bg-acc/15 text-ink" : "text-mute hover:bg-white/5 hover:text-ink"}`,
                              children: [
                                c.jsx("span", {
                                  className:
                                    "relative h-5 w-5 overflow-hidden rounded-full ring-1 ring-white/20",
                                  style: { background: s },
                                  children: c.jsx("input", {
                                    type: "color",
                                    value: s,
                                    onChange: (N) => h(N.target.value),
                                    className:
                                      "absolute inset-0 h-full w-full opacity-0",
                                    "aria-label": "Custom accent",
                                  }),
                                }),
                                "Custom accent",
                                c.jsx("span", {
                                  className:
                                    "ml-auto font-mono text-[11px] opacity-70",
                                  children: s,
                                }),
                              ],
                            }),
                          ],
                        }),
                        c.jsx("p", {
                          className:
                            "mt-3 border-t border-line pt-3 text-[11px] leading-relaxed text-mute",
                          children:
                            "Revamped lets you re-tint its UI without touching a single color in your drawing. So does this page.",
                        }),
                      ],
                    }),
                ],
              }),
              c.jsx("a", {
                href: Ll,
                target: "_blank",
                rel: "noopener noreferrer",
                "aria-label": "GitHub repository",
                className:
                  "grid h-9 w-9 place-items-center rounded-xl border border-line text-mute transition hover:border-acc/50 hover:text-ink",
                children: c.jsx(de, { name: "github", size: 17 }),
              }),
              c.jsx("button", {
                onClick: () => y((N) => !N),
                ref: menuTrigger,
                "aria-label": "Menu",
                "aria-expanded": k,
                "aria-controls": k ? "mobile-navigation" : undefined,
                className:
                  "grid h-9 w-9 place-items-center rounded-xl border border-line text-mute lg:hidden",
                children: c.jsx(de, { name: k ? "x" : "menu", size: 17 }),
              }),
            ],
          }),
          k &&
            c.jsxs("div", {
              id: "mobile-navigation",
              ref: menuPanel,
              className:
                "glass absolute inset-x-0 top-[calc(100%+8px)] rounded-2xl p-3 lg:hidden",
              style: {
                animation: "rise .25s ease both",
                background: "color-mix(in srgb, var(--bg2) 94%, transparent)",
              },
              children: [
                Gh.map((N) =>
                  c.jsx(
                    "a",
                    {
                      href: N.href,
                      className:
                        "block rounded-xl px-4 py-3 text-[15px] text-mute transition hover:bg-white/5 hover:text-ink",
                      onClick: () => EA(N.href),
                      children: N.label,
                    },
                    N.label,
                  ),
                ),
                c.jsxs("div", {
                  className:
                    "mt-2 flex items-center justify-between rounded-xl border border-line px-4 py-2.5 text-sm text-mute sm:hidden",
                  children: [
                    "Keyboard",
                    c.jsx("div", {
                      className: "flex gap-1",
                      children: ["win", "mac"].map((N) =>
                        c.jsx(
                          "button",
                          {
                            onClick: () => f(N),
                            className: `rounded-lg px-3 py-1 text-xs ${u === N ? "bg-acc/20 text-ink" : ""}`,
                            children: N === "win" ? "Windows" : "Mac",
                          },
                          N,
                        ),
                      ),
                    }),
                  ],
                }),
              ],
            }),
        ],
      }),
    })
  );
}
const Yv = articles["overview"],
  Jv = articles["install"],
  Iv = articles["first-workspace"],
  _v = articles["explorer"],
  $v = articles["recovery"],
  e0 = articles["keyboard"],
  t0 = articles["fit"],
  a0 = articles["organize"],
  n0 = articles["pdf"],
  A0 = articles["export"],
  l0 = articles["appearance"],
  s0 = articles["privacy"],
  i0 = articles["updates"],
  r0 = articles["development"],
  o0 = articles["releases"],
  qp = ["Begin", "Workspace", "Canvas", "Assets", "Reference"],
  Mt = (r) => `https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/${r}`,
  Hn = [
    {
      slug: "overview",
      title: "Introduction",
      blurb:
        "What Revamped is, what it changes, and what it deliberately isn't.",
      group: "Begin",
      icon: "spark",
      md: Yv,
      github: "https://github.com/K0g1/Excalidraw-Revamped#readme",
    },
    {
      slug: "install",
      title: "Install & update",
      blurb:
        "Load the unpacked extension, update it in place, roll back or remove it.",
      group: "Begin",
      icon: "download",
      md: Jv,
      github: Mt("USER-GUIDE.md"),
    },
    {
      slug: "first-workspace",
      title: "Your first workspace",
      blurb:
        "Pick a folder, grant access once, and watch a board land on disk.",
      group: "Begin",
      icon: "folder",
      md: Iv,
      github: Mt("USER-GUIDE.md"),
    },
    {
      slug: "explorer",
      title: "Files, tabs & split view",
      blurb: "Navigate, rename, favorite and split — all from the keyboard.",
      group: "Workspace",
      icon: "files",
      md: _v,
      github: Mt("USER-GUIDE.md"),
    },
    {
      slug: "recovery",
      title: "When a save doesn't finish",
      blurb: "Permissions, conflicts, snapshots and what 'local' really means.",
      group: "Workspace",
      icon: "refresh",
      md: $v,
      github: Mt("USER-GUIDE.md"),
    },
    {
      slug: "keyboard",
      title: "Keyboard-first drawing",
      blurb:
        "Create, connect and travel through a diagram without touching the mouse.",
      group: "Canvas",
      icon: "keys",
      md: e0,
      github: Mt("SHORTCUTS-WINDOWS.md"),
    },
    {
      slug: "fit",
      title: "Fit & resize",
      blurb:
        "Shrink-wrap a shape around its label, or scale shape and text as one.",
      group: "Canvas",
      icon: "fit",
      md: t0,
      github: Mt("USER-GUIDE.md"),
    },
    {
      slug: "organize",
      title: "Organize a mind map",
      blurb:
        "A deterministic, undoable layout planner that runs in your browser.",
      group: "Canvas",
      icon: "organize",
      md: a0,
      github: Mt("ORGANIZE.md"),
    },
    {
      slug: "pdf",
      title: "PDFs & file drop",
      blurb: "Crop a figure from a PDF and drop it on the board as an image.",
      group: "Assets",
      icon: "pdf",
      md: n0,
      github: Mt("PDF-WORKSPACE.md"),
    },
    {
      slug: "export",
      title: "Export a drawing",
      blurb: "PNG, SVG and PDF — with the limits and the privacy caveats.",
      group: "Assets",
      icon: "export",
      md: A0,
      github: Mt("DRAWING-EXPORTS.md"),
    },
    {
      slug: "appearance",
      title: "Interface colors",
      blurb:
        "Five palettes and a custom accent. Your drawing keeps its own colors.",
      group: "Assets",
      icon: "palette",
      md: l0,
      github: Mt("APPEARANCE.md"),
    },
    {
      slug: "shortcuts",
      title: "Shortcut map",
      blurb: "All 179 commands on an interactive keyboard — Windows and Mac.",
      group: "Reference",
      icon: "map",
      github: Mt("SHORTCUTS-WINDOWS.md"),
    },
    {
      slug: "privacy",
      title: "Privacy & permissions",
      blurb: "Exactly which permissions exist, and why each one does.",
      group: "Reference",
      icon: "lock",
      md: s0,
      github: Mt("PRIVACY.md"),
    },
    {
      slug: "updates",
      title: "Updates",
      blurb: "Compare release tags without a background check or a token.",
      group: "Reference",
      icon: "refresh",
      md: i0,
      github: Mt("UPDATES.md"),
    },
    {
      slug: "development",
      title: "Build & verify",
      blurb: "Reproducible ZIPs, pinned dependencies, and a two-step release.",
      group: "Reference",
      icon: "wrench",
      md: r0,
      github: Mt("DEVELOPMENT.md"),
    },
    {
      slug: "releases",
      title: "Release notes",
      blurb:
        "Earlier releases and verification evidence. Newer builds are on GitHub.",
      group: "Reference",
      icon: "scroll",
      md: o0,
      github: "https://github.com/K0g1/Excalidraw-Revamped/releases",
    },
  ],
  c0 = (r) => Hn.find((A) => A.slug === r),
  u0 = (r) => (r ? Math.max(1, Math.round(r.split(/\s+/).length / 210)) : 0);
const Rn = {
    Ctrl: ["Ctrl", "⌘"],
    Cmd: ["Ctrl", "⌘"],
    Command: ["Ctrl", "⌘"],
    Alt: ["Alt", "⌥"],
    Option: ["Alt", "⌥"],
    Shift: ["Shift", "⇧"],
    Enter: ["Enter", "↩"],
    Return: ["Enter", "↩"],
    Backspace: ["Bksp", "⌫"],
    Delete: ["Del", "⌦"],
    Esc: ["Esc", "esc"],
    Tab: ["Tab", "⇥"],
    Space: ["Space", "space"],
    "Page Up": ["PgUp", "PgUp"],
    "Page Down": ["PgDn", "PgDn"],
    Home: ["Home", "Home"],
    End: ["End", "End"],
    Menu: ["Menu", "Menu"],
  },
  Fp = {
    Command: "⌘",
    Option: "⌥",
    Shift: "⇧",
    Control: "⌃",
    Return: "↩",
    Delete: "⌫",
    "Forward Delete": "⌦",
    Esc: "esc",
    Tab: "⇥",
    Space: "space",
    "Page Up": "PgUp",
    "Page Down": "PgDn",
  },
  rp = new Set([
    ...Object.keys(Rn),
    ...Object.keys(Fp),
    "Forward Delete",
    "Control",
  ]),
  k1 = /^(?:[A-Za-z0-9/\[\]\\.,'=\-;`]|F\d{1,2}|[←→↑↓])$/,
  pc = (r) =>
    r.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function C1(r) {
  const A = r.split(" + ");
  return A.every((i) => rp.has(i) || k1.test(i))
    ? A.length > 1
      ? !0
      : rp.has(A[0]) || /^F\d{1,2}$/.test(A[0]) || /^[←→↑↓]$/.test(A[0])
    : !1;
}
const z1 = (r) => `<kbd class="kc">${r}</kbd>`,
  op = (r, A) =>
    r
      .map((i) => `<kbd class="kc">${pc(i)}</kbd>`)
      .join(A === "mac" ? "" : '<span class="kc-sep">+</span>');
function N1(r, A) {
  const i = r
      .split(" + ")
      .map((u) => (Rn[u] ? Rn[u][0] : u.length === 1 ? u.toUpperCase() : u)),
    s = A
      ? A.split(" + ").map(
          (u) => Fp[u] ?? (u.length === 1 ? u.toUpperCase() : u),
        )
      : r
          .split(" + ")
          .map((u) =>
            Rn[u] ? Rn[u][1] : u.length === 1 ? u.toUpperCase() : u,
          );
  return `<span class="kc-chord w">${op(i, "win")}</span><span class="kc-chord m">${op(s, "mac")}</span>`;
}
function S1(r) {
  return `<span class="kc-chord">${r
    .split(" + ")
    .map((i) => {
      const [s, u] = Rn[i] ?? [
        i.length === 1 ? i.toUpperCase() : i,
        i.length === 1 ? i.toUpperCase() : i,
      ];
      return z1(
        `<span class="w">${pc(s)}</span><span class="m">${pc(u)}</span>`,
      );
    })
    .join("")}</span>`;
}
function Rl({ win: r, mac: A, className: i, style: s }) {
  return r
    ? c.jsx("span", {
        className: i,
        style: s,
        dangerouslySetInnerHTML: { __html: N1(r, A ?? void 0) },
      })
    : c.jsx("span", {
        className: "text-mute/70 text-xs italic",
        children: "unassigned",
      });
}
function cp({ k: r, className: A = "" }) {
  const [i, s] = Rn[r] ?? [r, r];
  return c.jsxs("kbd", {
    className: `kc ${A}`,
    children: [
      c.jsx("span", { className: "w", children: i }),
      c.jsx("span", { className: "m", children: s }),
    ],
  });
}
const mc = (r) =>
    r
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&"),
  Gp = (r) => r.replace(/<[^>]+>/g, ""),
  j1 = (r) =>
    mc(Gp(r))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
function Yp(r, A) {
  const i = [],
    s = new Map();
  let d = new Pp({
    gfm: !0,
    renderer: {
      heading({ tokens: h, depth: f }) {
        const m = this.parser.parseInline(h);
        let g = j1(m) || "section";
        const x = s.get(g) ?? 0;
        return (
          s.set(g, x + 1),
          x && (g = `${g}-${x}`),
          f === 2 || f === 3
            ? (i.push({ id: g, text: mc(Gp(m)), depth: f }),
              `<h${f} id="${g}"><a class="anchor" href="#/docs/${A}/${g}" aria-label="Link to this section">#</a>${m}</h${f}>`)
            : `<h${f} id="${g}">${m}</h${f}>`
        );
      },
      codespan({ text: h }) {
        const f = mc(h);
        return C1(f) ? S1(f) : `<code>${h}</code>`;
      },
      link({ href: h, title: f, tokens: m }) {
        const g = this.parser.parseInline(m),
          x = f ? ` title="${f}"` : "";
        return h.startsWith("#/")
          ? `<a href="${h}"${x}>${g}</a>`
          : `<a href="${h}"${x} target="_blank" rel="noopener noreferrer">${g}</a>`;
      },
    },
  }).parse(r, { async: !1 });
  return (
    (d = d
      .replace(/<table>/g, '<div class="tablewrap"><table>')
      .replace(/<\/table>/g, "</table></div>")),
    { html: d, headings: i }
  );
}
const T1 = JSON.parse(
    `[{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a separate shape above","win":null,"mac":null,"nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a separate shape on the right","win":"Ctrl + Enter","mac":"Command + Return","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a separate shape below","win":null,"mac":null,"nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a separate shape on the left","win":null,"mac":null,"nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a connected shape above","win":"Ctrl + ↑","mac":"Command + ↑","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a connected shape on the right","win":"Ctrl + →","mac":"Command + →","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a connected shape below","win":"Ctrl + ↓","mac":"Command + ↓","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add a connected shape on the left","win":"Ctrl + ←","mac":"Command + ←","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Mark or unmark the focused element","win":"Alt + M","mac":"Option + M","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Add elements to the selection while navigating","win":"Alt + Shift + M","mac":"Option + Shift + M","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Connect marks or Shift-clicked shapes","win":"Alt + K","mac":"Option + K","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Delete the focused element","win":"Alt + Backspace","mac":"Option + Delete","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Enlarge shape and text","win":"Alt + E","mac":"Option + E","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Shrink shape and text","win":"Alt + C","mac":"Option + C","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Enlarge shape only","win":"Alt + ]","mac":"Option + ]","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Shrink shape only","win":"Alt + [","mac":"Option + [","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Fit shape to text","win":"Alt + Shift + E","mac":"Option + Shift + E","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Open or cycle the shape/connector type switcher","win":"Tab","mac":"Tab","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Open Mermaid diagram insertion","win":"Ctrl + Alt + Shift + T","mac":"Command + Option + Shift + T","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Convert selected ink to a shape","win":"Ctrl + Alt + Shift + O","mac":"Command + Option + Shift + O","nat":false},{"sec":"Canvas shortcuts","sub":"Drawing and selection","action":"Toggle pen mode","win":"Ctrl + Alt + Shift + Y","mac":"Command + Option + Shift + Y","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Focus the first visible element","win":"Alt + Enter","mac":"Option + Return","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Focus the next element","win":"Alt + N","mac":"Option + N","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Focus the previous element","win":"Alt + P","mac":"Option + P","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Focus the next part of a group","win":"F8","mac":"F8","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the outgoing connection","win":"Alt + F","mac":"Option + F","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the incoming connection","win":"Alt + A","mac":"Option + A","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Next unconnected element or branch","win":"Alt + G","mac":"Option + G","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Previous unconnected element or branch","win":"Alt + B","mac":"Option + B","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Clear the focus ring","win":"Alt + X","mac":"Option + X","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Open properties of the target","win":"Alt + Q","mac":"Option + Q","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the diagram up","win":"Alt + ↑","mac":"Option + ↑","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the diagram right","win":"Alt + →","mac":"Option + →","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the diagram down","win":"Alt + ↓","mac":"Option + ↓","nat":false},{"sec":"Canvas shortcuts","sub":"Spatial navigation","action":"Follow the diagram left","win":"Alt + ←","mac":"Option + ←","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move up","win":"↑","mac":"↑","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move right","win":"→","mac":"→","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move down","win":"↓","mac":"↓","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move left","win":"←","mac":"←","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a larger step up","win":"Shift + ↑","mac":"Shift + ↑","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a larger step right","win":"Shift + →","mac":"Shift + →","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a larger step down","win":"Shift + ↓","mac":"Shift + ↓","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a larger step left","win":"Shift + ←","mac":"Shift + ←","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a fine step up","win":"Ctrl + Alt + Shift + ↑","mac":"Command + Option + Shift + ↑","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a fine step right","win":"Ctrl + Alt + Shift + →","mac":"Command + Option + Shift + →","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a fine step down","win":"Ctrl + Alt + Shift + ↓","mac":"Command + Option + Shift + ↓","nat":false},{"sec":"Canvas shortcuts","sub":"Move a selection","action":"Move by a fine step left","win":"Ctrl + Alt + Shift + ←","mac":"Command + Option + Shift + ←","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle stroke colour","win":"Alt + O","mac":"Option + O","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle fill colour","win":"Alt + I","mac":"Option + I","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle stroke width","win":"Alt + W","mac":"Option + W","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle fill pattern","win":"Alt + L","mac":"Option + L","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle sketch style","win":"Alt + D","mac":"Option + D","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle opacity","win":"Alt + T","mac":"Option + T","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle label size","win":"Alt + U","mac":"Option + U","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle label font","win":"Alt + Y","mac":"Option + Y","nat":false},{"sec":"Canvas shortcuts","sub":"Style cycles","action":"Cycle label alignment","win":"Alt + J","mac":"Option + J","nat":false},{"sec":"Canvas shortcuts","sub":"Reusable components","action":"Save selected elements as a component","win":"Ctrl + Alt + L","mac":"Command + Option + L","nat":false},{"sec":"Canvas shortcuts","sub":"Reusable components","action":"Find and insert a saved component","win":"/","mac":"/","nat":false},{"sec":"Canvas shortcuts","sub":"Reusable components","action":"Manage saved components","win":"Ctrl + Alt + M","mac":"Command + Option + M","nat":false},{"sec":"Canvas shortcuts","sub":"Reusable components","action":"Import an .excalidrawlib component library","win":"Ctrl + Alt + Shift + L","mac":"Command + Option + Shift + L","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Command palette","win":"Ctrl + K","mac":"Command + K","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Open the workspace folder menu","win":"Ctrl + Alt + W","mac":"Command + Option + W","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Browse whiteboards","win":"Ctrl + Alt + A","mac":"Command + Option + A","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Show favorites","win":"Ctrl + Alt + Q","mac":"Command + Option + Q","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Show recent files","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Show templates","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Workspace trash","win":"Ctrl + Alt + X","mac":"Command + Option + X","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Workspace settings","win":"Ctrl + Shift + B","mac":"Command + Shift + B","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Add workspace","win":"Ctrl + Alt + Shift + W","mac":"Command + Option + Shift + W","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Find and open a workspace board","win":"Ctrl + Alt + O","mac":"Command + Option + O","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Import a .excalidraw file as a new board","win":"Ctrl + O","mac":"Command + O","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Download a .excalidraw copy of the active board","win":"Ctrl + Shift + E","mac":"Command + Shift + E","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"New whiteboard","win":"Ctrl + Alt + N","mac":"Command + Option + N","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"New folder","win":"Ctrl + Shift + F","mac":"Command + Shift + F","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Duplicate whiteboard","win":"Ctrl + Alt + D","mac":"Command + Option + D","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Move whiteboard","win":"Ctrl + Shift + M","mac":"Command + Shift + M","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Keyboard shortcuts","win":"Ctrl + /","mac":"Command + /","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Shortcut reference (alternate)","win":"Shift + /","mac":"Shift + /","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Next tab","win":"Alt + Shift + ↓","mac":"Option + Shift + ↓","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Previous tab","win":"Alt + Shift + ↑","mac":"Option + Shift + ↑","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"New whiteboard tab","win":"Alt + Shift + N","mac":"Option + Shift + N","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Duplicate tab","win":"Alt + Shift + D","mac":"Option + Shift + D","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Close tab","win":"Alt + Shift + Backspace","mac":"Option + Shift + Delete","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Rename whiteboard","win":"F2","mac":"F2","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Move tab left","win":"Alt + Shift + ←","mac":"Option + Shift + ←","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Move tab right","win":"Alt + Shift + →","mac":"Option + Shift + →","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Pin or unpin tab","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Toggle file explorer","win":"Ctrl + B","mac":"Command + B","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Toggle split view","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Focus other pane","win":"Alt + Shift + P","mac":"Option + Shift + P","nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Refresh files","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Review save status","win":null,"mac":null,"nat":false},{"sec":"Workspace shortcuts","sub":null,"action":"Export drawing as PNG, SVG or PDF","win":null,"mac":null,"nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Hand","win":"H","mac":"H","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Selection","win":"V","mac":"V","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Selection (alternate)","win":"1","mac":"1","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Rectangle","win":"R","mac":"R","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Rectangle (alternate)","win":"2","mac":"2","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Diamond","win":"D","mac":"D","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Diamond (alternate)","win":"3","mac":"3","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Ellipse","win":"O","mac":"O","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Ellipse (alternate)","win":"4","mac":"4","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Arrow","win":"A","mac":"A","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Arrow (alternate)","win":"5","mac":"5","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Line","win":"L","mac":"L","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Line (alternate)","win":"6","mac":"6","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Freehand","win":"P","mac":"P","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Freehand (alternate)","win":"7","mac":"7","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Text","win":"T","mac":"T","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Text (alternate)","win":"8","mac":"8","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Sticky note","win":"N","mac":"N","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Insert an image","win":"9","mac":"9","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Eraser","win":"E","mac":"E","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Eraser (alternate)","win":"0","mac":"0","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Frame","win":"F","mac":"F","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Laser pointer","win":"K","mac":"K","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Bucket fill","win":"B","mac":"B","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Draw to shape","win":"Shift + X","mac":"Shift + X","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native drawing tools","action":"Pick color from the canvas","win":"I","mac":"I","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Edit a label, crop a selected image or finish a line","win":"Enter","mac":"Return","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Deselect or finish a drawing operation","win":"Esc","mac":"Esc","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Undo","win":"Ctrl + Z","mac":"Command + Z","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Redo","win":"Ctrl + Shift + Z","mac":"Command + Shift + Z","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Redo (alternate)","win":"Ctrl + Y","mac":"Command + Y","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Cut","win":"Ctrl + X","mac":"Command + X","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Copy","win":"Ctrl + C","mac":"Command + C","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Paste","win":"Ctrl + V","mac":"Command + V","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Duplicate the canvas selection","win":"Ctrl + D","mac":"Command + D","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Delete selected canvas elements","win":"Delete","mac":"Forward Delete","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Copy appearance","win":"Ctrl + Alt + C","mac":"Command + Option + C","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Paste appearance","win":"Ctrl + Alt + V","mac":"Command + Option + V","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Copy selection as PNG","win":"Alt + Shift + C","mac":"Option + Shift + C","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Reduce font size","win":"Ctrl + Shift + ,","mac":"Command + Shift + ,","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Increase font size","win":"Ctrl + Shift + .","mac":"Command + Shift + .","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle element lock","win":"Ctrl + Shift + L","mac":"Command + Shift + L","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Add an element link","win":"Ctrl + Shift + K","mac":"Command + Shift + K","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Group","win":"Ctrl + G","mac":"Command + G","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Ungroup","win":"Ctrl + Shift + G","mac":"Command + Shift + G","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Send backward","win":"Ctrl + [","mac":"Command + [","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Bring forward","win":"Ctrl + ]","mac":"Command + ]","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Send to back","win":"Ctrl + Shift + [","mac":"Command + Option + [","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Bring to front","win":"Ctrl + Shift + ]","mac":"Command + Option + ]","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Flip horizontally","win":"Shift + H","mac":"Shift + H","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Flip vertically","win":"Shift + V","mac":"Shift + V","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Distribute horizontally","win":"Alt + H","mac":"Option + H","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Distribute vertically","win":"Alt + V","mac":"Option + V","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Align top edges","win":"Ctrl + Shift + ↑","mac":"Command + Shift + ↑","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Align right edges","win":"Ctrl + Shift + →","mac":"Command + Shift + →","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Align bottom edges","win":"Ctrl + Shift + ↓","mac":"Command + Shift + ↓","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Align left edges","win":"Ctrl + Shift + ←","mac":"Command + Shift + ←","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Select all","win":"Ctrl + A","mac":"Command + A","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Keep active tool","win":"Q","mac":"Q","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Zoom in","win":"Ctrl + =","mac":"Command + =","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Zoom out","win":"Ctrl + -","mac":"Command + -","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Reset zoom","win":"Ctrl + 0","mac":"Command + 0","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Fit the drawing","win":"Shift + 1","mac":"Shift + 1","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Frame the selection","win":"Shift + 2","mac":"Shift + 2","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Zoom to selection (host-dependent)","win":"Shift + 3","mac":"Shift + 3","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Find canvas text","win":"Ctrl + F","mac":"Command + F","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Show element dimensions","win":"Alt + /","mac":"Option + /","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle grid","win":"Ctrl + '","mac":"Command + '","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle zen mode","win":"Alt + Z","mac":"Option + Z","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle snapping","win":"Alt + S","mac":"Option + S","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle view mode","win":"Alt + R","mac":"Option + R","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Open stroke colour picker","win":"S","mac":"S","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Open background colour picker","win":"G","mac":"G","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Open font picker","win":"Shift + F","mac":"Shift + F","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pick stroke colour on canvas","win":"Shift + S","mac":"Shift + S","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pick fill colour on canvas","win":"Shift + G","mac":"Shift + G","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Wrap or unwrap selection","win":"W","mac":"W","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Toggle text auto-resizing","win":null,"mac":null,"nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Switch native light/dark theme","win":"Ctrl + Alt + T","mac":"Command + Option + T","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Open native command palette","win":"Ctrl + Shift + P","mac":"Command + Shift + P","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pan one page up","win":"Page Up","mac":"Page Up","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pan one page down","win":"Page Down","mac":"Page Down","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pan one page left","win":"Shift + Page Up","mac":"Shift + Page Up","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Pan one page right","win":"Shift + Page Down","mac":"Shift + Page Down","nat":false},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Paste unformatted text","win":"Ctrl + Shift + V","mac":"Command + Shift + V","nat":true},{"sec":"Native Excalidraw shortcuts","sub":"Native editor actions","action":"Edit selected line or arrow points","win":null,"mac":null,"nat":false}]`,
  ),
  Hl = T1,
  pi = (r) =>
    r.nat || r.sec.startsWith("Native")
      ? "native"
      : r.sec.startsWith("Workspace")
        ? "workspace"
        : "canvas",
  Jp = (r) => (r.C ? "C" : "") + (r.A ? "A" : "") + (r.S ? "S" : "");
function O1(r, A) {
  const i = r.split(" + "),
    s = { C: !1, A: !1, S: !1 };
  let u = i[i.length - 1];
  for (const d of i.slice(0, -1))
    d === "Ctrl" || d === "Command"
      ? (s.C = !0)
      : d === "Alt" || d === "Option"
        ? (s.A = !0)
        : d === "Shift" && (s.S = !0);
  return (
    A === "mac" &&
      (u === "Return"
        ? (u = "Enter")
        : u === "Delete"
          ? (u = "Backspace")
          : u === "Forward Delete" && (u = "Delete")),
    u.length === 1 && (u = u.toUpperCase()),
    { mods: Jp(s), key: u }
  );
}
function q1(r) {
  const A = [];
  for (const i of Hl) {
    const s = r === "mac" ? i.mac : i.win;
    if (!s) continue;
    const { mods: u, key: d } = O1(s, r);
    A.push({
      mods: u,
      key: d,
      action: i.action,
      cat: pi(i),
      sub: i.sub,
      nat: i.nat,
      chord: s,
    });
  }
  return A;
}
const tc = {};
function M1(r) {
  if (!tc[r]) {
    const A = q1(r),
      i = new Map(),
      s = new Map();
    for (const u of A) {
      const d = `${u.mods}|${u.key}`;
      (i.set(d, [...(i.get(d) ?? []), u]),
        s.set(u.mods, [...(s.get(u.mods) ?? []), u]));
    }
    tc[r] = { all: A, byKey: i, byLayer: s };
  }
  return tc[r];
}
const ze = (r, A = 1, i = {}) => ({ id: r, w: A, ...i }),
  di = (r) => r.split("").map((A) => ze(A));
function D1(r) {
  const A = [
      ze("Esc", 1.5),
      ...Array.from({ length: 12 }, (m, g) => ze(`F${g + 1}`, 1.125)),
    ],
    i = [...di("`1234567890-="), ze("Backspace", 2)],
    s = [ze("Tab", 1.5), ...di("QWERTYUIOP[]"), ze("\\", 1.5)],
    u = [ze("Caps", 1.75), ...di("ASDFGHJKL;'"), ze("Enter", 2.25)],
    d = [
      ze("Shift", 2.25, { mod: "S" }),
      ...di("ZXCVBNM,./"),
      ze("Shift", 2.75, { mod: "S" }),
    ],
    h =
      r === "mac"
        ? [
            ze("Fn", 1.1, { label: "fn" }),
            ze("Control", 1.1, { label: "⌃" }),
            ze("Option", 1.25, { mod: "A" }),
            ze("Command", 1.4, { mod: "C" }),
            ze("Space", 4.65),
            ze("Command", 1.4, { mod: "C" }),
            ze("Option", 1.25, { mod: "A" }),
            ze("←"),
            ze("↑"),
            ze("↓"),
            ze("→"),
          ]
        : [
            ze("Ctrl", 1.35, { mod: "C" }),
            ze("Win", 1.15, { label: "❖" }),
            ze("Alt", 1.35, { mod: "A" }),
            ze("Space", 5),
            ze("Alt", 1.35, { mod: "A" }),
            ze("Menu", 1.15),
            ze("Ctrl", 1.35, { mod: "C" }),
            ze("←"),
            ze("↑"),
            ze("↓"),
            ze("→"),
          ],
    f = [
      ze("", 6.5, { gap: !0 }),
      ze("Delete", 1.5),
      ze("Home", 1.5),
      ze("End", 1.5),
      ze("Page Up", 2),
      ze("Page Down", 2),
    ];
  return [A, i, s, u, d, h, f];
}
function E1(r) {
  return /^Key[A-Z]$/.test(r)
    ? r.slice(3)
    : /^Digit\d$/.test(r)
      ? r.slice(5)
      : /^F\d{1,2}$/.test(r)
        ? r
        : ({
            Minus: "-",
            Equal: "=",
            BracketLeft: "[",
            BracketRight: "]",
            Backslash: "\\",
            Semicolon: ";",
            Quote: "'",
            Comma: ",",
            Period: ".",
            Slash: "/",
            Backquote: "`",
            Enter: "Enter",
            Backspace: "Backspace",
            Tab: "Tab",
            Space: "Space",
            Escape: "Esc",
            CapsLock: "Caps",
            ArrowUp: "↑",
            ArrowDown: "↓",
            ArrowLeft: "←",
            ArrowRight: "→",
            Delete: "Delete",
            Home: "Home",
            End: "End",
            PageUp: "Page Up",
            PageDown: "Page Down",
          }[r] ?? null);
}
const B1 = {
    Backspace: "⌫",
    Enter: "↩",
    Tab: "⇥",
    Shift: "⇧",
    Option: "⌥",
    Command: "⌘",
    Space: "",
    Esc: "esc",
    Caps: "⇪",
    Delete: "⌦",
    "Page Up": "PgUp",
    "Page Down": "PgDn",
  },
  X1 = {
    Backspace: "Bksp",
    Space: "",
    "Page Up": "PgUp",
    "Page Down": "PgDn",
    Delete: "Del",
    Caps: "Caps",
  };
function Q1(r, A) {
  return r.label
    ? r.label
    : A === "mac"
      ? (B1[r.id] ?? r.id)
      : (X1[r.id] ?? r.id);
}
function ac(r, A) {
  if (!r) return "Bare keys";
  const i = [];
  return (
    r.includes("C") && i.push(A === "mac" ? "⌘" : "Ctrl"),
    r.includes("A") && i.push(A === "mac" ? "⌥" : "Alt"),
    r.includes("S") && i.push(A === "mac" ? "⇧" : "Shift"),
    i.join(A === "mac" ? " " : " + ")
  );
}
function V1({ open: r, onClose: A }) {
  const { setPalette: i, setPlatform: s, platform: u } = QA(),
    [d, h] = L.useState(""),
    [f, m] = L.useState(0),
    g = L.useRef(null),
    x = L.useRef(null),
    k = L.useMemo(() => {
      const N = [];
      for (const q of Hn)
        if (
          (N.push({
            id: `doc-${q.slug}`,
            group: "Pages",
            title: q.title,
            sub: q.blurb,
            icon: "files",
            run: () => EA(`#/docs/${q.slug}`),
          }),
          q.md)
        ) {
          const { headings: O } = Yp(q.md, q.slug);
          for (const Q of O)
            (Q.depth !== 2 && Q.depth !== 3) ||
              N.push({
                id: `h-${q.slug}-${Q.id}`,
                group: "Sections",
                title: Q.text,
                sub: q.title,
                icon: "chevron",
                run: () => EA(`#/docs/${q.slug}/${Q.id}`),
              });
        }
      for (const q of Hl)
        q.win &&
          N.push({
            id: `sc-${q.action}-${q.win}`,
            group: "Shortcuts",
            title: q.action,
            sub: q.sub ?? q.sec,
            icon: "keys",
            keys: { win: q.win, mac: q.mac },
            run: () => EA(`#/docs/shortcuts?q=${encodeURIComponent(q.action)}`),
          });
      return N;
    }, []),
    y = L.useMemo(
      () => [
        {
          id: "a-install",
          group: "Actions",
          title: "Download the latest release",
          sub: "GitHub Releases",
          icon: "download",
          run: () => window.open(ki, "_blank", "noopener,noreferrer"),
        },
        {
          id: "a-repo",
          group: "Actions",
          title: "Open the repository",
          sub: "K0g1/Excalidraw-Revamped",
          icon: "github",
          run: () => window.open(Ll, "_blank", "noopener,noreferrer"),
        },
        {
          id: "a-plat",
          group: "Actions",
          title: `Show ${u === "win" ? "Mac" : "Windows"} keys`,
          sub: "Switch keyboard platform",
          icon: "keys",
          run: () => s(u === "win" ? "mac" : "win"),
        },
        {
          id: "a-top",
          group: "Actions",
          title: "Back to the intro",
          sub: "Home",
          icon: "spark",
          run: () => EA("#/"),
        },
        ...Ln.map((N) => ({
          id: `a-pal-${N.id}`,
          group: "Actions",
          title: `Palette: ${N.name}`,
          sub: "Re-tint the whole site",
          icon: "palette",
          run: () => i(N.id),
        })),
      ],
      [u, i, s],
    ),
    w = L.useMemo(() => {
      const N = d.toLowerCase().split(/\s+/).filter(Boolean);
      if (!N.length)
        return [...k.filter((Q) => Q.group === "Pages"), ...y.slice(0, 4)];
      const q = (Q) =>
          `${Q.title} ${Q.sub ?? ""} ${Q.keys?.win ?? ""} ${Q.keys?.mac ?? ""}`.toLowerCase(),
        O = (Q) => {
          const F = Q.title.toLowerCase(),
            I = q(Q);
          if (!N.every((J) => I.includes(J))) return -1;
          let Y = 1;
          return (
            N.every((J) => F.includes(J)) && (Y += 3),
            F.startsWith(N[0]) && (Y += 2),
            Q.group === "Pages" && (Y += 2),
            Q.group === "Sections" && (Y += 1),
            Y
          );
        };
      return [...k, ...y]
        .map((Q) => [Q, O(Q)])
        .filter(([, Q]) => Q > 0)
        .sort((Q, F) => F[1] - Q[1])
        .slice(0, 40)
        .map(([Q]) => Q);
    }, [d, k, y]);
  if (
    (L.useEffect(() => {
      if (!r) return;
      h("");
      m(0);
      const prev = document.activeElement;
      const timer = setTimeout(() => g.current?.focus(), 0);
      const guard = (evt) => {
        if (evt.key === "Escape") {
          evt.preventDefault();
          evt.stopPropagation();
          A();
          return;
        }
        if (evt.key !== "Tab") return;
        const dialog = g.current?.closest('[role="dialog"]');
        if (!dialog) return;
        const options = Array.from(
          dialog.querySelectorAll("input,button,a[href]"),
        ).filter((el) => !el.disabled && el.getClientRects().length);
        if (!options.length) return;
        const first = options[0],
          last = options[options.length - 1];
        if (evt.shiftKey && document.activeElement === first) {
          evt.preventDefault();
          last.focus();
        } else if (!evt.shiftKey && document.activeElement === last) {
          evt.preventDefault();
          first.focus();
        }
      };
      document.addEventListener("keydown", guard, true);
      return () => {
        clearTimeout(timer);
        document.removeEventListener("keydown", guard, true);
        if (prev?.isConnected) prev.focus({ preventScroll: true });
      };
    }, [r]),
    L.useEffect(() => m(0), [d]),
    L.useEffect(() => {
      x.current
        ?.querySelector(`[data-i="${f}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }, [f]),
    !r)
  )
    return null;
  const T = (N) => {
    N && (A(), N.run());
  };
  let M = "";
  return c.jsxs("div", {
    className:
      "fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh]",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Search",
    children: [
      c.jsx("div", {
        className: "absolute inset-0 bg-black/60 backdrop-blur-sm",
        onClick: A,
        style: { animation: "rise .2s ease both" },
      }),
      c.jsxs("div", {
        className:
          "glass relative w-full max-w-2xl overflow-hidden rounded-3xl shadow-[0_40px_120px_-20px_var(--b)]",
        style: {
          background: "color-mix(in srgb, var(--bg2) 94%, transparent)",
          animation: "rise .25s ease both",
        },
        children: [
          c.jsxs("div", {
            className: "flex items-center gap-3 border-b border-line px-5 py-4",
            children: [
              c.jsx(de, { name: "search", size: 18, className: "text-acc" }),
              c.jsx("input", {
                ref: g,
                value: d,
                onChange: (N) => h(N.target.value),
                onKeyDown: (N) => {
                  N.key === "ArrowDown"
                    ? (N.preventDefault(),
                      m((q) => Math.min(w.length - 1, q + 1)))
                    : N.key === "ArrowUp"
                      ? (N.preventDefault(), m((q) => Math.max(0, q - 1)))
                      : N.key === "Enter"
                        ? (N.preventDefault(), T(w[f]))
                        : N.key === "Escape" && A();
                },
                placeholder: "Search docs, sections, shortcuts…",
                className:
                  "flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-mute/60",
                "aria-label": "Search",
              }),
              c.jsx("kbd", { className: "kc !text-[10px]", children: "Esc" }),
            ],
          }),
          c.jsxs("ul", {
            ref: x,
            className: "noscroll max-h-[52vh] overflow-y-auto p-2",
            children: [
              w.length === 0 &&
                c.jsxs("li", {
                  className: "px-4 py-10 text-center text-mute",
                  children: [
                    "Nothing matches “",
                    d,
                    "”. Try “organize”, “fit” or “alt k”.",
                  ],
                }),
              w.map((N, q) => {
                const O = N.group !== M ? N.group : null;
                return (
                  (M = N.group),
                  c.jsxs(
                    "li",
                    {
                      children: [
                        O &&
                          c.jsx("div", {
                            className:
                              "px-3 pb-1 pt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-mute/70",
                            children: O,
                          }),
                        c.jsxs("button", {
                          "data-i": q,
                          onMouseMove: () => m(q),
                          onClick: () => T(N),
                          className: `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${q === f ? "bg-acc/15" : ""}`,
                          children: [
                            c.jsx("span", {
                              className: `grid h-8 w-8 shrink-0 place-items-center rounded-lg ${q === f ? "bg-acc/25 text-acc" : "bg-white/5 text-mute"}`,
                              children: c.jsx(de, { name: N.icon, size: 16 }),
                            }),
                            c.jsxs("span", {
                              className: "min-w-0 flex-1",
                              children: [
                                c.jsx("span", {
                                  className:
                                    "block truncate text-[14px] text-ink",
                                  children: N.title,
                                }),
                                N.sub &&
                                  c.jsx("span", {
                                    className:
                                      "block truncate text-xs text-mute",
                                    children: N.sub,
                                  }),
                              ],
                            }),
                            N.keys &&
                              c.jsx(Rl, {
                                win: N.keys.win,
                                mac: N.keys.mac,
                                className: "shrink-0 text-[13px]",
                              }),
                            q === f &&
                              c.jsx(de, {
                                name: "arrow",
                                size: 15,
                                className: "text-acc",
                              }),
                          ],
                        }),
                      ],
                    },
                    N.id,
                  )
                );
              }),
            ],
          }),
          c.jsxs("div", {
            className:
              "flex items-center justify-between border-t border-line px-5 py-3 font-mono text-[10px] text-mute",
            children: [
              c.jsx("span", { children: "↑↓ navigate · ↵ open · esc close" }),
              c.jsxs("span", { children: [w.length, " results"] }),
            ],
          }),
        ],
      }),
    ],
  });
}
const la = 1e3,
  sa = 520,
  Ip = (r, A) => ({
    w: Math.round(
      Math.min(
        280,
        Math.max(150, Math.max(r.length * 13.5, (A?.length ?? 0) * 8) + 52),
      ),
    ),
    h: A ? 84 : 62,
  }),
  Xn = (r, A, i, s, u) => ({
    id: r,
    label: A,
    sub: i,
    hue: s,
    seed: u,
    ...Ip(A, i),
  }),
  up = [
    Xn("core", "Your boards", ".excalidraw files", 0, 3),
    Xn("capture", "Capture", "Notice the starting point", 1, 11),
    Xn("connect", "Connect", "Group related ideas", 2, 23),
    Xn("revisit", "Revisit", "Choose the next thread", 0, 37),
    Xn("organize", "Organize", "One undo step", 1, 41),
    Xn("export", "Export", "SVG · PNG · PDF", 2, 53),
  ],
  dp = {
    core: { x: 455, y: 262 },
    capture: { x: 175, y: 150 },
    connect: { x: 770, y: 140 },
    revisit: { x: 815, y: 360 },
    organize: { x: 205, y: 400 },
    export: { x: 540, y: 440 },
  },
  fp = [
    { from: "core", to: "capture" },
    { from: "core", to: "connect" },
    { from: "core", to: "revisit" },
    { from: "core", to: "organize" },
    { from: "revisit", to: "export" },
    { from: "organize", to: "export" },
  ],
  U1 = ["var(--a)", "var(--c)", "color-mix(in srgb, var(--b) 65%, white)"],
  hp = [
    ["Sketch", "rough it out"],
    ["Branch", "grow a thread"],
    ["Signal", "what matters"],
    ["Orbit", "come back later"],
    ["Anchor", "pin the idea"],
    ["Atlas", "map the terrain"],
    ["Echo", "say it again"],
    ["Fold", "tuck it away"],
    ["Drift", "let it wander"],
    ["Trace", "follow the line"],
  ],
  nc = {
    ArrowUp: [0, -1, "↑"],
    ArrowDown: [0, 1, "↓"],
    ArrowLeft: [-1, 0, "←"],
    ArrowRight: [1, 0, "→"],
  },
  pp = 10;
function mp(r, A, i, s, u, d, h = 6) {
  const f = u - r,
    m = d - A;
  if (!f && !m) return { x: r, y: A };
  const g = i / 2 + h,
    x = s / 2 + h,
    k = Math.min(f ? g / Math.abs(f) : 1 / 0, m ? x / Math.abs(m) : 1 / 0);
  return { x: r + f * k, y: A + m * k };
}
function R1(r, A, i, s, u) {
  const d = mp(A.x, A.y, r.w, r.h, s.x, s.y, 4),
    h = mp(s.x, s.y, i.w, i.h, A.x, A.y, 10),
    f = (d.x + h.x) / 2,
    m = (d.y + h.y) / 2,
    g = h.x - d.x,
    x = h.y - d.y,
    k = Math.hypot(g, x) || 1,
    y = ((u % 2 ? 1 : -1) * (10 + ((u * 7) % 16)) * Math.min(k, 320)) / 220,
    w = f + (-x / k) * y,
    T = m + (g / k) * y,
    M = h.x - w,
    N = h.y - T,
    q = Math.hypot(M, N) || 1,
    O = M / q,
    Q = N / q,
    F = (I) => {
      const Y = Math.cos(I),
        J = Math.sin(I);
      return `M${h.x} ${h.y} l${(-(O * Y - Q * J) * 13).toFixed(1)} ${(-(O * J + Q * Y) * 13).toFixed(1)}`;
    };
  return {
    d: `M${d.x.toFixed(1)} ${d.y.toFixed(1)} Q${w.toFixed(1)} ${T.toFixed(1)} ${h.x.toFixed(1)} ${h.y.toFixed(1)}`,
    head: F(0.5) + F(-0.5),
  };
}
function H1(r, A, i, s = "core") {
  const u = new Map();
  (r.forEach((O) => u.set(O.id, [])),
    A.forEach((O) => {
      (u.get(O.from)?.push(O.to), u.get(O.to)?.push(O.from));
    }));
  const d = r.find((O) => O.id === s) ?? r[0],
    h = new Map(),
    f = new Map([[d.id, 0]]),
    m = [d.id];
  for (; m.length; ) {
    const O = m.shift();
    h.set(O, []);
    for (const Q of u.get(O) ?? [])
      f.has(Q) || (f.set(Q, f.get(O) + 1), h.get(O).push(Q), m.push(Q));
  }
  const g = (O) => {
      const Q = h.get(O) ?? [];
      return Q.length ? Q.reduce((F, I) => F + g(I), 0) : 1;
    },
    x = la / 2,
    k = sa / 2 + 14,
    y = { [d.id]: { x, y: k } },
    w = [0, 270, 405, 470],
    T = [0, 160, 205, 225],
    M = (O, Q, F) => {
      const I = h.get(O) ?? [],
        Y = I.reduce((ae, ge) => ae + g(ge), 0) || 1;
      let J = Q;
      for (const ae of I) {
        const ge = ((F - Q) * g(ae)) / Y,
          le = J + ge / 2,
          ye = Math.min(f.get(ae), 3);
        ((y[ae] = { x: x + w[ye] * Math.cos(le), y: k + T[ye] * Math.sin(le) }),
          M(ae, J, J + ge),
          (J += ge));
      }
    };
  (M(d.id, -Math.PI * 0.9, Math.PI * 1.1),
    r.forEach((O) => {
      y[O.id] || (y[O.id] = { ...i[O.id] });
    }),
    new Map(r.map((O) => [O.id, O])));
  const N = () =>
      r.forEach((O) => {
        const Q = y[O.id];
        ((Q.x = Math.min(la - O.w / 2 - 14, Math.max(O.w / 2 + 14, Q.x))),
          (Q.y = Math.min(sa - O.h / 2 - 18, Math.max(O.h / 2 + 76, Q.y))));
      }),
    q = (O, Q) => {
      let F = 0;
      for (let I = 0; I < r.length; I++)
        for (let Y = I + 1; Y < r.length; Y++) {
          const J = r[I],
            ae = r[Y];
          (J.w + ae.w) / 2 + O - Math.abs(y[J.id].x - y[ae.id].x) > 0 &&
            (J.h + ae.h) / 2 + Q - Math.abs(y[J.id].y - y[ae.id].y) > 0 &&
            F++;
        }
      return F;
    };
  for (let O = 0; O < 500; O++) {
    let Q = !1;
    for (let F = 0; F < r.length; F++)
      for (let I = F + 1; I < r.length; I++) {
        const Y = r[F],
          J = r[I],
          ae = y[Y.id],
          ge = y[J.id],
          le = (Y.w + J.w) / 2 + 20 - Math.abs(ae.x - ge.x),
          ye = (Y.h + J.h) / 2 + 16 - Math.abs(ae.y - ge.y);
        if (le > 0 && ye > 0) {
          Q = !0;
          const ee = Y.id === d.id ? 0 : J.id === d.id ? 1 : 0.5,
            ie = 1 - ee;
          if (ye < le) {
            const Z = ae.y === ge.y ? (F % 2 ? 1 : -1) : ae.y < ge.y ? -1 : 1;
            ((ae.y += Z * (ye / 2 + 0.5) * 2 * ee),
              (ge.y -= Z * (ye / 2 + 0.5) * 2 * ie));
          } else {
            const Z = ae.x === ge.x ? (F % 2 ? 1 : -1) : ae.x < ge.x ? -1 : 1;
            ((ae.x += Z * (le / 2 + 0.5) * 2 * ee),
              (ge.x -= Z * (le / 2 + 0.5) * 2 * ie));
          }
        }
      }
    if ((N(), !Q)) break;
  }
  if (q(6, 4) > 0) {
    const O = [...f.entries()].sort((I, Y) => I[1] - Y[1]).map(([I]) => I);
    r.forEach((I) => !O.includes(I.id) && O.push(I.id));
    const Q = 4,
      F = Math.ceil(O.length / Q);
    (O.forEach((I, Y) => {
      const J = Y % Q,
        ae = Math.floor(Y / Q);
      y[I] = { x: ((J + 0.5) * la) / Q, y: 78 + ((ae + 0.5) * (sa - 90)) / F };
    }),
      N());
  }
  return y;
}
const L1 = L.memo(function ({
  n: A,
  x: i,
  y: s,
  focused: u,
  mark: d,
  fresh: h,
  dim: f,
}) {
  const m = U1[A.hue];
  return c.jsx("g", {
    transform: `translate(${(i - A.w / 2).toFixed(1)} ${(s - A.h / 2).toFixed(1)})`,
    style: { cursor: "grab", opacity: f ? 0.55 : 1, transition: "opacity .3s" },
    "data-node": A.id,
    children: c.jsxs("g", {
      style: {
        transformBox: "fill-box",
        transformOrigin: "center",
        animation: h ? "popIn .5s cubic-bezier(.2,1.4,.4,1) both" : void 0,
        filter: u
          ? `drop-shadow(0 0 16px color-mix(in srgb, ${m} 70%, transparent))`
          : void 0,
        transition: "filter .3s",
      },
      children: [
        c.jsx(Dt, {
          d: un(A.w, A.h, 16),
          seed: A.seed,
          fill: `color-mix(in srgb, ${m} ${u ? 22 : 13}%, var(--bg2))`,
          fillStyle: "solid",
          stroke: m,
          strokeWidth: u ? 2.2 : 1.7,
          roughness: 1.25,
        }),
        c.jsx("text", {
          x: A.w / 2,
          y: A.sub ? 36 : A.h / 2 + 9,
          textAnchor: "middle",
          fill: "var(--ink)",
          style: {
            fontFamily: "var(--font-hand)",
            fontSize: 28,
            fontWeight: 600,
          },
          children: A.label,
        }),
        A.sub &&
          c.jsx("text", {
            x: A.w / 2,
            y: 62,
            textAnchor: "middle",
            fill: "var(--mute)",
            style: { fontFamily: "var(--font-hand)", fontSize: 19 },
            children: A.sub,
          }),
        u &&
          c.jsx("rect", {
            x: -8,
            y: -8,
            width: A.w + 16,
            height: A.h + 16,
            rx: 22,
            fill: "none",
            stroke: "var(--ink)",
            strokeWidth: 1.6,
            strokeDasharray: "7 7",
            className: "ring-march",
            opacity: 0.9,
          }),
        d > 0 &&
          c.jsxs("g", {
            transform: `translate(${A.w - 6} -6)`,
            children: [
              c.jsx("circle", {
                r: 13,
                fill: "var(--a)",
                stroke: "var(--bg)",
                strokeWidth: 2.5,
              }),
              c.jsx("text", {
                y: 5,
                textAnchor: "middle",
                fill: "var(--bg)",
                style: {
                  fontFamily: "var(--font-mono)",
                  fontSize: 14,
                  fontWeight: 700,
                },
                children: d,
              }),
            ],
          }),
      ],
    }),
  });
});
function K1() {
  const [r, A] = L.useState(up),
    [i, s] = L.useState(fp),
    [u, d] = L.useState(dp),
    [h, f] = L.useState("core"),
    [m, g] = L.useState([]),
    [x, k] = L.useState(null),
    [y, w] = L.useState(""),
    [T, M] = L.useState(!0),
    [N, q] = L.useState(!1),
    [O, Q] = L.useState(!1),
    [F, I] = L.useState(null),
    [Y, J] = L.useState(null),
    [ae, ge] = L.useState(null),
    [le, ye] = L.useState(!0),
    [ee, ie] = L.useState([]),
    Z = L.useRef(null),
    ne = L.useRef(null),
    j = L.useRef({
      nodes: r,
      edges: i,
      pos: u,
      focus: h,
      marks: m,
      history: ee,
    });
  j.current = { nodes: r, edges: i, pos: u, focus: h, marks: m, history: ee };
  const R = L.useRef(0),
    _ = L.useRef(null),
    oe = L.useRef(0),
    ve = L.useRef(0),
    C = L.useMemo(() => new Map(r.map((B) => [B.id, B])), [r]),
    V = L.useCallback(() => {
      (ye(!1),
        window.clearTimeout(V.t),
        (V.t = window.setTimeout(() => ye(!0), 900)));
    }, []),
    G = L.useCallback((B) => {
      (ge(B),
        window.clearTimeout(G.t),
        (G.t = window.setTimeout(() => ge(null), 2400)));
    }, []),
    P = L.useCallback((B, $) => J({ chord: B, label: $, n: ++ve.current }), []);
  L.useEffect(() => {
    if (!Y) return;
    const B = setTimeout(() => J(null), 1500);
    return () => clearTimeout(B);
  }, [Y]);
  const ce = L.useCallback((B, $ = 950) => {
    cancelAnimationFrame(R.current);
    const te = { ...j.current.pos },
      ue = performance.now(),
      he = (we) =>
        we < 0.5 ? 4 * we * we * we : 1 - Math.pow(-2 * we + 2, 3) / 2,
      Me = (we) => {
        const Be = Math.min(1, (we - ue) / $),
          Je = he(Be),
          Ge = { ...j.current.pos };
        for (const wt of Object.keys(B)) {
          const ot = te[wt] ?? B[wt];
          Ge[wt] = {
            x: ot.x + (B[wt].x - ot.x) * Je,
            y: ot.y + (B[wt].y - ot.y) * Je,
          };
        }
        (d(Ge), Be < 1 && (R.current = requestAnimationFrame(Me)));
      };
    R.current = requestAnimationFrame(Me);
  }, []);
  L.useEffect(() => () => cancelAnimationFrame(R.current), []);
  const xe = L.useCallback((B) => {
      const { nodes: $, pos: te, focus: ue } = j.current,
        he = nc[B];
      if (!ue) return f($[0]?.id ?? null);
      const Me = te[ue];
      let we = null,
        Be = 1 / 0,
        Je = null,
        Ge = 1 / 0;
      for (const ot of $) {
        if (ot.id === ue) continue;
        const at = te[ot.id].x - Me.x,
          ta = te[ot.id].y - Me.y,
          Et = at * he[0] + ta * he[1];
        if (Et <= 4) continue;
        const kt = Math.abs(at * he[1] - ta * he[0]),
          vt = Math.hypot(at, ta);
        if (kt <= Et * 1.6) {
          const xt = Et + kt * 2.2;
          xt < Be && ((Be = xt), (we = ot.id));
        }
        vt < Ge && ((Ge = vt), (Je = ot.id));
      }
      const wt = we ?? Je;
      wt && f(wt);
    }, []),
    qe = L.useCallback(
      (B, $ = !0) => {
        const { nodes: te, pos: ue, focus: he, edges: Me } = j.current;
        if (te.length >= pp)
          return G(
            `That's the demo's limit — ${pp} nodes. Try Reset, or install the real thing.`,
          );
        const we = te.find((vt) => vt.id === he) ?? te[0],
          Be = ue[we.id],
          Je = nc[B],
          [Ge, wt] = hp[oe.current++ % hp.length],
          ot = `n${Date.now()}${oe.current}`,
          at = Xn(ot, Ge, wt, (oe.current + 1) % 3, 61 + oe.current * 17),
          ta = Je[0] !== 0,
          Et = ta ? we.w / 2 + 92 + at.w / 2 : we.h / 2 + 66 + at.h / 2;
        let kt = { x: Be.x + Je[0] * Et, y: Be.y + Je[1] * Et };
        for (const vt of [0, 1, -1, 2, -2, 3, -3]) {
          const xt = ta
              ? { x: Be.x + Je[0] * Et, y: Be.y + vt * 104 }
              : { x: Be.x + vt * (at.w + 28), y: Be.y + Je[1] * Et },
            fn =
              xt.x > at.w / 2 + 14 &&
              xt.x < la - at.w / 2 - 14 &&
              xt.y > at.h / 2 + 76 &&
              xt.y < sa - at.h / 2 - 16,
            Ti = te.every(
              (hn) =>
                Math.abs(ue[hn.id].x - xt.x) > (hn.w + at.w) / 2 + 20 ||
                Math.abs(ue[hn.id].y - xt.y) > (hn.h + at.h) / 2 + 18,
            );
          if (fn && Ti) {
            kt = xt;
            break;
          }
        }
        ((kt.x = Math.min(la - at.w / 2 - 14, Math.max(at.w / 2 + 14, kt.x))),
          (kt.y = Math.min(sa - at.h / 2 - 16, Math.max(at.h / 2 + 76, kt.y))),
          A([...te, at]),
          d({ ...ue, [ot]: kt }),
          $ && s([...Me, { from: we.id, to: ot }]),
          I(ot),
          f(ot),
          V());
      },
      [G, V],
    ),
    rt = L.useCallback(() => {
      const { focus: B, nodes: $ } = j.current,
        te = $.find((ue) => ue.id === B);
      te && (w(te.label), k(te.id));
    }, []),
    Ze = L.useCallback(
      (B) => {
        const $ = x;
        if ((k(null), Z.current?.focus(), !$ || !B)) return;
        const te = y.trim().slice(0, 18);
        te &&
          (A((ue) =>
            ue.map((he) =>
              he.id === $ ? { ...he, label: te, ...Ip(te, he.sub) } : he,
            ),
          ),
          V());
      },
      [x, y, V],
    ),
    ma = L.useCallback(() => {
      const { nodes: B, edges: $, pos: te, history: ue } = j.current;
      (ie([...ue, { ...te }]), ce(H1(B, $, te)), V());
    }, [ce, V]),
    ga = L.useCallback(() => {
      const { history: B } = j.current;
      if (!B.length) return G("Nothing to undo — try Organize first.");
      const $ = B[B.length - 1];
      (ie(B.slice(0, -1)), ce($, 800), V());
    }, [ce, G, V]),
    RA = L.useCallback(() => {
      (cancelAnimationFrame(R.current),
        A(up),
        s(fp),
        d(dp),
        f("core"),
        g([]),
        ie([]),
        (oe.current = 0));
    }, []),
    HA = L.useCallback(() => {
      const { focus: B, marks: $ } = j.current;
      B && g($.includes(B) ? $.filter((te) => te !== B) : [...$, B]);
    }, []),
    oa = L.useCallback(() => {
      const { marks: B, edges: $ } = j.current;
      if (B.length < 2)
        return G("Mark two or more shapes first (⌥ M), then connect (⌥ K).");
      const te = [];
      for (let ue = 0; ue < B.length - 1; ue++) {
        const he = { from: B[ue], to: B[ue + 1] };
        [...$, ...te].some((Me) => Me.from === he.from && Me.to === he.to) ||
          te.push(he);
      }
      (te.length && s([...$, ...te]), g([]), V());
    }, [G, V]),
    Pn = L.useCallback(() => {
      const { focus: B, nodes: $, edges: te, pos: ue } = j.current;
      if (!B) return;
      if (B === "core")
        return G("The root stays — it's holding the diagram together.");
      const he =
        te.find((we) => we.to === B)?.from ??
        te.find((we) => we.from === B)?.to ??
        "core";
      (A($.filter((we) => we.id !== B)),
        s(te.filter((we) => we.from !== B && we.to !== B)));
      const Me = { ...ue };
      (delete Me[B], d(Me), f(he), g((we) => we.filter((Be) => Be !== B)), V());
    }, [G, V]),
    Fn = L.useCallback((B) => {
      const { nodes: $, focus: te } = j.current,
        ue = $.findIndex((he) => he.id === te);
      f($[(ue + B + $.length) % $.length].id);
    }, []),
    Fl = L.useCallback((B) => {
      const { edges: $, focus: te } = j.current,
        ue = $.find((he) => (B ? he.from : he.to) === te);
      ue && f(B ? ue.to : ue.from);
    }, []),
    Gl = (B) => {
      if (x) return;
      const $ = B.altKey && !B.ctrlKey && !B.metaKey,
        te = (B.ctrlKey || B.metaKey) && !B.altKey,
        ue = nc[B.key],
        he = "Alt",
        Me = "Ctrl";
      let we = !0;
      ($ && ue
        ? (xe(B.key), P([he, ue[2]], "focus moves"))
        : te && ue
          ? (qe(B.key), P([Me, ue[2]], "connected shape"))
          : te && B.code === "Enter"
            ? (qe("ArrowRight", !1), P([Me, "Enter"], "new shape"))
            : $ && B.code === "KeyN"
              ? (Fn(1), P([he, "N"], "next element"))
              : $ && B.code === "KeyP"
                ? (Fn(-1), P([he, "P"], "previous element"))
                : $ && B.code === "KeyF"
                  ? (Fl(!0), P([he, "F"], "follow connection"))
                  : $ && B.code === "KeyA"
                    ? (Fl(!1), P([he, "A"], "follow back"))
                    : $ && B.code === "KeyM"
                      ? (HA(), P([he, "M"], "mark"))
                      : $ && B.code === "KeyK"
                        ? (oa(), P([he, "K"], "connect marks"))
                        : $ && B.code === "KeyX"
                          ? (f(null), P([he, "X"], "clear focus"))
                          : $ && B.code === "Enter"
                            ? (f(j.current.nodes[0]?.id ?? null),
                              P([he, "Enter"], "first element"))
                            : $ && B.code === "Backspace"
                              ? (Pn(), P([he, "Backspace"], "delete"))
                              : te && B.code === "KeyZ" && !B.shiftKey
                                ? (ga(), P([Me, "Z"], "undo"))
                                : !$ && !te && B.key === "Enter"
                                  ? (rt(), P(["Enter"], "edit label"))
                                  : B.key === "Escape"
                                    ? (f(null), g([]))
                                    : (we = !1),
        we && (B.preventDefault(), B.stopPropagation(), M(!1)));
    },
    Gn = (B, $) => {
      const te = ne.current.getBoundingClientRect();
      return {
        x: ((B - te.left) / te.width) * la,
        y: (($ - te.top) / te.height) * sa,
      };
    },
    LA = (B) => {
      M(!1);
      const $ = B.target.closest("[data-node]");
      if ((Z.current?.focus(), !$)) return;
      const te = $.getAttribute("data-node"),
        ue = Gn(B.clientX, B.clientY),
        he = j.current.pos[te];
      ((_.current = { id: te, dx: he.x - ue.x, dy: he.y - ue.y, moved: !1 }),
        cancelAnimationFrame(R.current),
        f(te),
        B.currentTarget.setPointerCapture(B.pointerId));
    },
    KA = (B) => {
      const $ = _.current;
      if (!$) return;
      $.moved = !0;
      const te = Gn(B.clientX, B.clientY),
        ue = C.get($.id),
        he = Math.min(la - ue.w / 2 - 6, Math.max(ue.w / 2 + 6, te.x + $.dx)),
        Me = Math.min(sa - ue.h / 2 - 6, Math.max(ue.h / 2 + 70, te.y + $.dy));
      d((we) => ({ ...we, [$.id]: { x: he, y: Me } }));
    },
    Ni = () => {
      (_.current?.moved && V(), (_.current = null));
    };
  (L.useEffect(() => {
    const B = Z.current;
    if (!B) return;
    const $ = new IntersectionObserver(([te]) => q(te.isIntersecting), {
      threshold: 0.35,
    });
    return ($.observe(B), () => $.disconnect());
  }, []),
    L.useEffect(() => {
      if (!T || !N) return;
      const B = [
        "core",
        "capture",
        "core",
        "connect",
        "revisit",
        "export",
        "organize",
        "ORG",
        "core",
        "capture",
        "connect",
        "export",
        "UNDO",
        "core",
      ];
      let $ = 0;
      const te = () => {
        const he = B[$++ % B.length],
          Me = j.current;
        if (he === "ORG") (P(["Click"], "Organize"), ma());
        else if (he === "UNDO") (P(["Ctrl", "Z"], "undo"), ga());
        else if (Me.nodes.some((we) => we.id === he)) {
          const we = Me.focus && Me.pos[Me.focus],
            Be = Me.pos[he];
          if (we && Me.focus !== he) {
            const Je = Be.x - we.x,
              Ge = Be.y - we.y,
              wt =
                Math.abs(Je) > Math.abs(Ge)
                  ? Je > 0
                    ? "→"
                    : "←"
                  : Ge > 0
                    ? "↓"
                    : "↑";
            P(["Alt", wt], "focus moves");
          }
          f(he);
        }
      };
      te();
      const ue = setInterval(te, 1900);
      return () => clearInterval(ue);
    }, [T, N, ma, ga, P]));
  const Si = (B) => m.indexOf(B) + 1,
    tt = x ? C.get(x) : null,
    ji = (B) => h && (B.from === h || B.to === h),
    Yl = [
      {
        k: ["Alt", "→"],
        label: "Travel",
        run: () => (M(!1), xe("ArrowRight"), Z.current?.focus()),
      },
      {
        k: ["Ctrl", "→"],
        label: "Branch",
        run: () => (M(!1), qe("ArrowRight"), Z.current?.focus()),
      },
      { k: ["Enter"], label: "Rename", run: () => (M(!1), rt()) },
      {
        k: ["Alt", "M"],
        label: "Mark",
        run: () => (M(!1), HA(), Z.current?.focus()),
      },
      {
        k: ["Alt", "K"],
        label: "Connect",
        run: () => (M(!1), oa(), Z.current?.focus()),
      },
      {
        k: ["Alt", "Backspace"],
        label: "Delete",
        run: () => (M(!1), Pn(), Z.current?.focus()),
      },
    ];
  return c.jsxs("div", {
    className: "relative",
    children: [
      c.jsxs("div", {
        className:
          "glass relative overflow-hidden rounded-[22px] shadow-[0_50px_140px_-40px_var(--b)] sm:rounded-[30px]",
        children: [
          c.jsx("div", {
            className:
              "pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-acc/70 to-transparent",
          }),
          c.jsxs("div", {
            className:
              "flex items-center gap-2 border-b border-line px-3 py-2 text-xs sm:gap-3 sm:px-4",
            children: [
              c.jsxs("div", {
                className: "hidden gap-1.5 sm:flex",
                children: [
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                ],
              }),
              c.jsx(de, {
                name: "layout",
                size: 16,
                className: "ml-1 text-mute",
              }),
              c.jsxs("div", {
                className:
                  "flex items-center gap-2 rounded-lg bg-acc/15 px-3 py-1.5 text-ink ring-1 ring-acc/30",
                children: [
                  c.jsx(de, { name: "rect", size: 13, className: "text-acc" }),
                  c.jsx("span", {
                    className: "font-medium",
                    children: "Research map",
                  }),
                  c.jsx(de, { name: "x", size: 12, className: "text-mute" }),
                ],
              }),
              c.jsxs("div", {
                className: "ml-auto flex items-center gap-3 text-mute",
                children: [
                  c.jsxs("span", {
                    className:
                      "inline-flex items-center gap-1.5 font-mono text-[11px]",
                    children: [
                      c.jsx("i", {
                        className: `h-1.5 w-1.5 rounded-full transition-colors ${le ? "bg-emerald-400" : "bg-amber-300"}`,
                      }),
                      le ? "Saved locally" : "Saving…",
                    ],
                  }),
                  c.jsx(de, {
                    name: "split",
                    size: 16,
                    className: "hidden sm:block",
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("div", {
            className: "flex",
            children: [
              c.jsxs("aside", {
                className:
                  "hidden w-[206px] shrink-0 border-r border-line bg-black/15 p-4 md:block",
                children: [
                  c.jsxs("div", {
                    className:
                      "mb-4 flex items-center gap-2 text-[13px] font-semibold",
                    children: [
                      c.jsx(de, {
                        name: "folder",
                        size: 16,
                        className: "text-acc",
                      }),
                      "Studio notebook",
                    ],
                  }),
                  c.jsx("div", {
                    className: "mb-4 flex gap-1.5 text-mute",
                    children: ["folder", "star", "clock", "layout"].map(
                      (B, $) =>
                        c.jsx(
                          "span",
                          {
                            className: `grid h-7 w-7 place-items-center rounded-md ${$ === 0 ? "bg-acc/20 text-acc" : ""}`,
                            children: c.jsx(de, { name: B, size: 15 }),
                          },
                          B,
                        ),
                    ),
                  }),
                  c.jsx("div", {
                    className:
                      "mb-3 rounded-md border border-line px-2.5 py-1.5 text-[11px] text-mute/70",
                    children: "Search files",
                  }),
                  c.jsxs("ul", {
                    className: "space-y-0.5 text-[13px] text-mute",
                    children: [
                      c.jsxs("li", {
                        className:
                          "flex items-center gap-2 rounded-md px-2 py-1.5",
                        children: [
                          c.jsx(de, { name: "chevron", size: 12 }),
                          c.jsx(de, { name: "folder", size: 14 }),
                          "Reading",
                        ],
                      }),
                      ["Field notes", "Research map", "Sketchbook"].map((B) =>
                        c.jsxs(
                          "li",
                          {
                            className: `flex items-center gap-2 rounded-md px-2 py-1.5 pl-6 ${B === "Research map" ? "bg-acc/15 font-medium text-ink" : ""}`,
                            children: [
                              c.jsx(de, { name: "rect", size: 13 }),
                              B,
                            ],
                          },
                          B,
                        ),
                      ),
                    ],
                  }),
                  c.jsxs("div", {
                    className:
                      "mt-6 border-t border-line pt-3 font-mono text-[10px] text-mute/70",
                    children: [
                      "~/Studio notebook/",
                      c.jsx("br", {}),
                      "4 boards · plain files",
                    ],
                  }),
                ],
              }),
              c.jsxs("div", {
                ref: Z,
                tabIndex: 0,
                role: "application",
                "aria-label":
                  "Interactive diagram. Use Alt plus arrow keys to move focus, Control or Command plus arrow keys to branch.",
                onKeyDown: Gl,
                onFocus: () => Q(!0),
                onBlur: () => Q(!1),
                onPointerDown: LA,
                onPointerMove: KA,
                onPointerUp: Ni,
                className:
                  "dotgrid relative min-w-0 flex-1 touch-none select-none outline-none",
                children: [
                  c.jsx("div", {
                    className:
                      "pointer-events-none absolute left-1/2 top-3 z-10 hidden -translate-x-1/2 items-center gap-0.5 rounded-xl border border-line bg-black/30 p-1 text-mute backdrop-blur sm:flex",
                    children: [
                      "hand",
                      "cursor",
                      "rect",
                      "diamond",
                      "circle",
                      "arrow",
                      "line",
                      "pencil",
                      "text",
                      "eraser",
                    ].map((B) =>
                      c.jsx(
                        "span",
                        {
                          className: `grid h-7 w-7 place-items-center rounded-lg ${B === "cursor" ? "bg-acc/25 text-acc" : ""}`,
                          children: c.jsx(de, {
                            name: B === "arrow" ? "arrow" : B,
                            size: 15,
                          }),
                        },
                        B,
                      ),
                    ),
                  }),
                  c.jsxs("div", {
                    className:
                      "absolute right-3 top-3 z-10 flex items-center gap-2",
                    children: [
                      c.jsxs("button", {
                        onPointerDown: (B) => B.stopPropagation(),
                        onClick: () => (M(!1), ma()),
                        className:
                          "inline-flex items-center gap-1.5 rounded-lg bg-acc px-3 py-1.5 text-xs font-semibold text-void shadow-[0_0_24px_-4px_var(--a)] transition hover:brightness-110 active:scale-95",
                        children: [
                          c.jsx(de, { name: "organize", size: 14 }),
                          " Organize",
                        ],
                      }),
                      c.jsx("button", {
                        onPointerDown: (B) => B.stopPropagation(),
                        onClick: () => (M(!1), ga()),
                        className:
                          "grid h-8 w-8 place-items-center rounded-lg border border-line bg-black/20 text-mute transition hover:text-ink",
                        "aria-label": "Undo",
                        title: "Undo",
                        children: c.jsx(de, { name: "undo", size: 15 }),
                      }),
                      c.jsx("button", {
                        onPointerDown: (B) => B.stopPropagation(),
                        onClick: () => (M(!1), RA()),
                        className:
                          "rounded-lg border border-line bg-black/20 px-2.5 py-1.5 text-xs text-mute transition hover:text-ink",
                        children: "Reset",
                      }),
                    ],
                  }),
                  c.jsxs("svg", {
                    ref: ne,
                    viewBox: `0 0 ${la} ${sa}`,
                    className: "block w-full",
                    style: { aspectRatio: `${la} / ${sa}`, minHeight: 300 },
                    children: [
                      i.map((B, $) => {
                        const te = C.get(B.from),
                          ue = C.get(B.to);
                        if (!te || !ue || !u[te.id] || !u[ue.id]) return null;
                        const he = R1(
                            te,
                            u[te.id],
                            ue,
                            u[ue.id],
                            te.seed + ue.seed + $,
                          ),
                          Me = ji(B);
                        return c.jsxs(
                          "g",
                          {
                            fill: "none",
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                            stroke: Me
                              ? "var(--a)"
                              : "color-mix(in srgb, var(--ink) 38%, transparent)",
                            strokeWidth: Me ? 2.2 : 1.6,
                            style: { transition: "stroke .3s" },
                            children: [
                              c.jsx("path", {
                                d: he.d,
                                strokeDasharray: Me ? "7 9" : void 0,
                                className: Me ? "animate-flow" : void 0,
                              }),
                              c.jsx("path", { d: he.head }),
                            ],
                          },
                          `${B.from}>${B.to}`,
                        );
                      }),
                      r.map((B) => {
                        const $ = u[B.id];
                        return $
                          ? c.jsx(
                              L1,
                              {
                                n: B,
                                x: $.x,
                                y: $.y,
                                focused: h === B.id,
                                mark: Si(B.id),
                                fresh: F === B.id,
                                dim: !1,
                              },
                              B.id,
                            )
                          : null;
                      }),
                    ],
                  }),
                  x &&
                    tt &&
                    u[x] &&
                    c.jsx("input", {
                      autoFocus: !0,
                      onFocus: (B) => B.currentTarget.select(),
                      value: y,
                      maxLength: 18,
                      onChange: (B) => w(B.target.value),
                      onBlur: () => Ze(!0),
                      onKeyDown: (B) => {
                        (B.stopPropagation(),
                          B.key === "Enter" && Ze(!0),
                          B.key === "Escape" && Ze(!1));
                      },
                      onPointerDown: (B) => B.stopPropagation(),
                      className:
                        "absolute z-20 rounded-2xl border-2 border-acc bg-void/90 text-center text-ink outline-none",
                      style: {
                        left: `${((u[x].x - tt.w / 2) / la) * 100}%`,
                        top: `${((u[x].y - tt.h / 2) / sa) * 100}%`,
                        width: `${(tt.w / la) * 100}%`,
                        height: `${((tt.sub ? 46 : tt.h) / sa) * 100}%`,
                        fontFamily: "var(--font-hand)",
                        fontSize: "clamp(14px, 2.7vw, 30px)",
                        fontWeight: 600,
                      },
                    }),
                  c.jsx("div", {
                    className:
                      "pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center",
                    children:
                      Y &&
                      c.jsxs(
                        "div",
                        {
                          className:
                            "flex items-center gap-2 rounded-full border border-acc/40 bg-void/80 px-3 py-1.5 text-sm backdrop-blur",
                          style: { animation: "rise .25s ease both" },
                          children: [
                            Y.chord.map((B, $) =>
                              B.length > 1 || /[A-Z]/.test(B)
                                ? c.jsx(
                                    cp,
                                    { k: B === "Click" ? "Click" : B },
                                    $,
                                  )
                                : c.jsx(
                                    "kbd",
                                    { className: "kc", children: B },
                                    $,
                                  ),
                            ),
                            c.jsx("span", {
                              className: "pl-1 font-hand text-lg text-acc",
                              children: Y.label,
                            }),
                          ],
                        },
                        Y.n,
                      ),
                  }),
                  !O &&
                    c.jsxs("div", {
                      className:
                        "pointer-events-none absolute bottom-3 left-3 z-10 hidden items-center gap-2 rounded-full border border-line bg-black/30 px-3 py-1.5 font-mono text-[11px] text-mute backdrop-blur sm:flex",
                      children: [
                        c.jsx("span", {
                          className:
                            "h-1.5 w-1.5 animate-pulse-soft rounded-full bg-acc",
                        }),
                        T
                          ? "a ghost is driving — click to take over"
                          : "click the canvas, then use your keys",
                      ],
                    }),
                  ae &&
                    c.jsx("div", {
                      className:
                        "absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-acc/40 bg-void/90 px-4 py-2 text-xs text-ink backdrop-blur",
                      style: { animation: "rise .25s ease both" },
                      children: ae,
                    }),
                ],
              }),
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className:
          "mt-5 flex flex-wrap items-center justify-center gap-2 sm:gap-3",
        children: [
          c.jsx("span", {
            className: "mr-1 hidden font-hand text-xl text-acc sm:inline",
            children: "try it →",
          }),
          Yl.map((B) =>
            c.jsxs(
              "button",
              {
                onClick: B.run,
                className:
                  "group inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] py-1.5 pl-2 pr-3.5 text-[13px] text-mute transition hover:border-acc/50 hover:bg-acc/10 hover:text-ink",
                children: [
                  c.jsx("span", {
                    className: "flex items-center",
                    children: B.k.map(($, te) =>
                      c.jsx(
                        cp,
                        { k: $, className: "!m-0 ml-0.5 first:ml-0" },
                        te,
                      ),
                    ),
                  }),
                  B.label,
                ],
              },
              B.label,
            ),
          ),
        ],
      }),
    ],
  });
}
const ea = { fontFamily: "var(--font-hand)" },
  BA = { fontFamily: "var(--font-mono)" };
function W1() {
  const r = [
    { t: "Reading", d: 0, folder: !0 },
    { t: "Field notes", d: 1 },
    { t: "Research map", d: 2, active: !0 },
    { t: "Sketchbook", d: 3 },
    { t: "Ideas", d: 4, fresh: !0 },
  ];
  return c.jsxs("svg", {
    viewBox: "0 0 520 380",
    className: "h-full w-full",
    fill: "none",
    children: [
      c.jsx("style", {
        children: `
        @keyframes rowIn{0%,4%{opacity:0;transform:translateX(-14px)}12%,92%{opacity:1;transform:none}100%{opacity:0}}
        @keyframes selSweep{0%,22%{transform:translateY(0)}38%,56%{transform:translateY(40px)}72%,100%{transform:translateY(80px)}}
        @keyframes saveBlink{0%,45%{opacity:0}50%,90%{opacity:1}100%{opacity:0}}
        @keyframes drawIn{0%{stroke-dashoffset:1}30%,90%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}
      `,
      }),
      c.jsx(Dt, {
        d: un(500, 360, 18),
        seed: 5,
        stroke: "color-mix(in srgb, var(--ink) 35%, transparent)",
        strokeWidth: 1.4,
        className: "",
      }),
      c.jsxs("g", {
        transform: "translate(10 10)",
        children: [
          c.jsx("line", {
            x1: "150",
            y1: "0",
            x2: "150",
            y2: "360",
            stroke: "var(--line)",
          }),
          c.jsxs("g", {
            transform: "translate(166 14)",
            children: [
              c.jsx("rect", {
                width: "124",
                height: "28",
                rx: "9",
                fill: "color-mix(in srgb, var(--a) 18%, transparent)",
                stroke: "color-mix(in srgb, var(--a) 40%, transparent)",
              }),
              c.jsx("text", {
                x: "14",
                y: "19",
                fontSize: "12",
                fill: "var(--ink)",
                style: BA,
                children: "Research map",
              }),
            ],
          }),
          c.jsx("text", {
            x: "320",
            y: "33",
            fontSize: "11",
            fill: "var(--mute)",
            style: BA,
            children: "Saved locally",
          }),
          c.jsx("circle", {
            cx: "308",
            cy: "29",
            r: "3",
            fill: "#4ade80",
            style: { animation: "saveBlink 7s ease-in-out infinite" },
          }),
          c.jsx("text", {
            x: "18",
            y: "34",
            fontSize: "13",
            fontWeight: "600",
            fill: "var(--ink)",
            children: "Studio notebook",
          }),
          c.jsxs("g", {
            transform: "translate(8 54)",
            children: [
              c.jsx("rect", {
                y: "0",
                width: "134",
                height: "32",
                rx: "8",
                fill: "color-mix(in srgb, var(--a) 20%, transparent)",
                style: {
                  animation: "selSweep 7s ease-in-out infinite",
                  transformBox: "fill-box",
                },
              }),
              r.map((A, i) =>
                c.jsx(
                  "g",
                  {
                    style: {
                      animation: `rowIn 7s ease-out ${i * 0.18}s infinite`,
                      opacity: 0,
                    },
                    children: c.jsxs("g", {
                      transform: `translate(${A.folder ? 8 : 20} ${i * 40 + 20})`,
                      children: [
                        A.folder
                          ? c.jsx("path", {
                              d: "M0 -8h8l3 3h11v13h-22z",
                              stroke: "var(--mute)",
                              strokeWidth: "1.3",
                            })
                          : c.jsx("rect", {
                              x: "0",
                              y: "-8",
                              width: "15",
                              height: "15",
                              rx: "3",
                              stroke: A.fresh ? "var(--c)" : "var(--mute)",
                              strokeWidth: "1.3",
                            }),
                        c.jsx("text", {
                          x: A.folder ? 30 : 24,
                          y: "4",
                          fontSize: "13",
                          fill: A.fresh ? "var(--c)" : "var(--ink)",
                          children: A.t,
                        }),
                      ],
                    }),
                  },
                  A.t,
                ),
              ),
            ],
          }),
          c.jsx("text", {
            x: "18",
            y: "342",
            fontSize: "10",
            fill: "var(--mute)",
            style: BA,
            children: "~/Studio notebook/",
          }),
          c.jsxs("g", {
            transform: "translate(190 80)",
            children: [
              c.jsx(Dt, {
                d: un(120, 56, 12),
                seed: 12,
                stroke: "var(--a)",
                fill: "color-mix(in srgb, var(--a) 14%, var(--bg2))",
                fillStyle: "solid",
              }),
              c.jsx("text", {
                x: "60",
                y: "34",
                textAnchor: "middle",
                fontSize: "19",
                fill: "var(--ink)",
                style: ea,
                children: "Capture",
              }),
              c.jsx("path", {
                d: "M122 28 C 150 28, 150 110, 178 110",
                stroke: "color-mix(in srgb, var(--ink) 50%, transparent)",
                strokeWidth: "1.6",
                pathLength: 1,
                strokeDasharray: "1",
                style: { animation: "drawIn 7s ease-in-out infinite" },
              }),
              c.jsxs("g", {
                transform: "translate(180 84)",
                children: [
                  c.jsx(Dt, {
                    d: un(120, 56, 12),
                    seed: 21,
                    stroke: "var(--c)",
                    fill: "color-mix(in srgb, var(--c) 14%, var(--bg2))",
                    fillStyle: "solid",
                  }),
                  c.jsx("text", {
                    x: "60",
                    y: "34",
                    textAnchor: "middle",
                    fontSize: "19",
                    fill: "var(--ink)",
                    style: ea,
                    children: "Connect",
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("g", {
            transform: "translate(250 170)",
            children: [
              c.jsx(Dt, {
                d: un(120, 56, 12),
                seed: 33,
                stroke: "color-mix(in srgb, var(--b) 60%, white)",
                fill: "color-mix(in srgb, var(--b) 18%, var(--bg2))",
                fillStyle: "solid",
              }),
              c.jsx("text", {
                x: "60",
                y: "34",
                textAnchor: "middle",
                fontSize: "19",
                fill: "var(--ink)",
                style: ea,
                children: "Revisit",
              }),
            ],
          }),
          c.jsx("path", {
            d: "M300 140 C 312 152, 312 160, 310 166",
            stroke: "color-mix(in srgb, var(--ink) 50%, transparent)",
            strokeWidth: "1.6",
            strokeLinecap: "round",
          }),
          c.jsx("text", {
            x: "190",
            y: "300",
            fontSize: "24",
            fill: "var(--a)",
            style: ea,
            children: "every board is a plain file →",
          }),
        ],
      }),
    ],
  });
}
function Z1() {
  const r = [30, 200, 370];
  return c.jsxs("svg", {
    viewBox: "0 0 520 210",
    className: "h-full w-full",
    fill: "none",
    children: [
      c.jsx("style", {
        children: `
        @keyframes k1{0%,30%{opacity:1;transform:translateY(0)}33%{opacity:.5;transform:translateY(3px)}36%,100%{opacity:.35}}
        .kf{animation:kf 6s steps(1,end) infinite}
        @keyframes capPress{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
      `,
      }),
      r.map((A, i) =>
        c.jsxs(
          "g",
          {
            transform: `translate(${A} 40)`,
            children: [
              c.jsx(Dt, {
                d: un(120, 62, 14),
                seed: 30 + i * 7,
                stroke: [
                  "var(--a)",
                  "var(--c)",
                  "color-mix(in srgb, var(--b) 60%, white)",
                ][i],
                fill: `color-mix(in srgb, ${["var(--a)", "var(--c)", "var(--b)"][i]} 14%, var(--bg2))`,
                fillStyle: "solid",
              }),
              c.jsx("text", {
                x: "60",
                y: "39",
                textAnchor: "middle",
                fontSize: "23",
                fill: "var(--ink)",
                style: ea,
                children: ["Idea", "Branch", "Result"][i],
              }),
            ],
          },
          A,
        ),
      ),
      [0, 1].map((A) =>
        c.jsxs(
          "g",
          {
            stroke: "color-mix(in srgb, var(--ink) 45%, transparent)",
            strokeWidth: "1.6",
            strokeLinecap: "round",
            children: [
              c.jsx("path", {
                d: `M${r[A] + 126} 71 Q ${r[A] + 150} 62 ${r[A + 1] - 8} 71`,
              }),
              c.jsx("path", {
                d: `M${r[A + 1] - 8} 71 l-11 -6 M${r[A + 1] - 8} 71 l-10 7`,
              }),
            ],
          },
          A,
        ),
      ),
      c.jsx("rect", {
        x: "-10",
        y: "-10",
        width: "140",
        height: "82",
        rx: "20",
        stroke: "var(--ink)",
        strokeWidth: "1.6",
        strokeDasharray: "7 7",
        transform: "translate(30 40)",
        children: c.jsx("animateTransform", {
          attributeName: "transform",
          type: "translate",
          values: "30 40;30 40;200 40;200 40;370 40;370 40;30 40",
          keyTimes: "0;.14;.3;.47;.63;.8;1",
          dur: "6s",
          repeatCount: "indefinite",
          calcMode: "spline",
          keySplines: "0 0 1 1;.5 0 .2 1;0 0 1 1;.5 0 .2 1;0 0 1 1;.5 0 .2 1",
        }),
      }),
      c.jsxs("g", {
        transform: "translate(150 150)",
        children: [
          ["⌥", "→"].map((A, i) =>
            c.jsxs(
              "g",
              {
                transform: `translate(${i * 54} 0)`,
                style: {
                  animation: "capPress 2s ease-in-out infinite",
                  animationDelay: `${i * 0.1}s`,
                },
                children: [
                  c.jsx("rect", {
                    width: "44",
                    height: "40",
                    rx: "9",
                    fill: "rgba(255,255,255,.06)",
                    stroke: "rgba(255,255,255,.2)",
                  }),
                  c.jsx("rect", {
                    y: "34",
                    width: "44",
                    height: "6",
                    rx: "3",
                    fill: "rgba(0,0,0,.35)",
                  }),
                  c.jsx("text", {
                    x: "22",
                    y: "26",
                    textAnchor: "middle",
                    fontSize: "18",
                    fill: "var(--ink)",
                    style: BA,
                    children: A,
                  }),
                ],
              },
              A,
            ),
          ),
          c.jsx("text", {
            x: "124",
            y: "27",
            fontSize: "22",
            fill: "var(--a)",
            style: ea,
            children: "hop between ideas",
          }),
        ],
      }),
    ],
  });
}
const Ac = [
    { x: 250, y: 100 },
    { x: 70, y: 40 },
    { x: 440, y: 30 },
    { x: 90, y: 160 },
    { x: 410, y: 170 },
    { x: 290, y: 188 },
  ],
  P1 = [
    { x: 260, y: 105 },
    { x: 260, y: 30 },
    { x: 395, y: 70 },
    { x: 395, y: 145 },
    { x: 125, y: 145 },
    { x: 125, y: 70 },
  ],
  F1 = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [0, 5],
  ];
function G1() {
  const [r, A] = L.useState(!1),
    [i, s] = L.useState(Ac),
    u = L.useRef(Ac),
    d = L.useRef(0);
  (L.useEffect(() => {
    const m = setInterval(() => A((g) => !g), 3200);
    return () => clearInterval(m);
  }, []),
    L.useEffect(() => {
      const m = u.current,
        g = r ? P1 : Ac,
        x = performance.now();
      cancelAnimationFrame(d.current);
      const k = (y) => {
        const w = Math.min(1, (y - x) / 1200),
          T = w < 0.5 ? 4 * w * w * w : 1 - Math.pow(-2 * w + 2, 3) / 2,
          M = m.map((N, q) => ({
            x: N.x + (g[q].x - N.x) * T,
            y: N.y + (g[q].y - N.y) * T,
          }));
        ((u.current = M),
          s(M),
          w < 1 && (d.current = requestAnimationFrame(k)));
      };
      return (
        (d.current = requestAnimationFrame(k)),
        () => cancelAnimationFrame(d.current)
      );
    }, [r]));
  const h = 74,
    f = 36;
  return c.jsxs("svg", {
    viewBox: "0 0 520 240",
    className: "h-full w-full",
    fill: "none",
    children: [
      F1.map(([m, g], x) =>
        c.jsx(
          "path",
          {
            d: `M${i[m].x} ${i[m].y} L${i[g].x} ${i[g].y}`,
            stroke: "color-mix(in srgb, var(--ink) 38%, transparent)",
            strokeWidth: "1.5",
            strokeLinecap: "round",
            strokeDasharray: r ? "0" : "4 6",
          },
          x,
        ),
      ),
      i.map((m, g) =>
        c.jsxs(
          "g",
          {
            transform: `translate(${m.x - h / 2} ${m.y - f / 2 + 10})`,
            children: [
              c.jsx("rect", {
                width: h,
                height: f,
                rx: "10",
                fill: `color-mix(in srgb, ${["var(--a)", "var(--c)", "var(--b)"][g % 3]} 18%, var(--bg2))`,
                stroke: [
                  "var(--a)",
                  "var(--c)",
                  "color-mix(in srgb, var(--b) 60%, white)",
                ][g % 3],
                strokeWidth: "1.5",
              }),
              c.jsx("rect", {
                x: "12",
                y: "13",
                width: g === 0 ? 50 : 34 + ((g * 7) % 18),
                height: "4",
                rx: "2",
                fill: "color-mix(in srgb, var(--ink) 50%, transparent)",
              }),
              c.jsx("rect", {
                x: "12",
                y: "21",
                width: 22 + ((g * 11) % 20),
                height: "3",
                rx: "1.5",
                fill: "color-mix(in srgb, var(--ink) 25%, transparent)",
              }),
            ],
          },
          g,
        ),
      ),
      c.jsxs("g", {
        transform: "translate(14 218)",
        children: [
          c.jsx("rect", {
            width: "92",
            height: "22",
            rx: "11",
            fill: r ? "var(--a)" : "rgba(255,255,255,.06)",
            style: { transition: "fill .4s" },
          }),
          c.jsx("text", {
            x: "46",
            y: "15",
            textAnchor: "middle",
            fontSize: "11",
            fontWeight: "600",
            fill: r ? "var(--bg)" : "var(--mute)",
            style: BA,
            children: r ? "organized" : "organize →",
          }),
        ],
      }),
    ],
  });
}
function Y1() {
  return c.jsxs("svg", {
    viewBox: "0 0 300 200",
    className: "h-full w-full",
    fill: "none",
    children: [
      c.jsxs("g", {
        children: [
          c.jsxs("rect", {
            rx: "16",
            fill: "color-mix(in srgb, var(--a) 12%, var(--bg2))",
            stroke: "var(--a)",
            strokeWidth: "1.8",
            strokeDasharray: "0",
            children: [
              c.jsx("animate", {
                attributeName: "x",
                values: "22;74;74;22;22",
                keyTimes: "0;.35;.6;.95;1",
                dur: "5s",
                repeatCount: "indefinite",
                calcMode: "spline",
                keySplines: ".6 0 .3 1;0 0 1 1;.6 0 .3 1;0 0 1 1",
              }),
              c.jsx("animate", {
                attributeName: "width",
                values: "256;152;152;256;256",
                keyTimes: "0;.35;.6;.95;1",
                dur: "5s",
                repeatCount: "indefinite",
                calcMode: "spline",
                keySplines: ".6 0 .3 1;0 0 1 1;.6 0 .3 1;0 0 1 1",
              }),
              c.jsx("animate", {
                attributeName: "y",
                values: "24;62;62;24;24",
                keyTimes: "0;.35;.6;.95;1",
                dur: "5s",
                repeatCount: "indefinite",
                calcMode: "spline",
                keySplines: ".6 0 .3 1;0 0 1 1;.6 0 .3 1;0 0 1 1",
              }),
              c.jsx("animate", {
                attributeName: "height",
                values: "152;76;76;152;152",
                keyTimes: "0;.35;.6;.95;1",
                dur: "5s",
                repeatCount: "indefinite",
                calcMode: "spline",
                keySplines: ".6 0 .3 1;0 0 1 1;.6 0 .3 1;0 0 1 1",
              }),
            ],
          }),
          c.jsx("text", {
            x: "150",
            y: "98",
            textAnchor: "middle",
            fontSize: "30",
            fill: "var(--ink)",
            style: ea,
            children: "Field notes",
          }),
          c.jsx("text", {
            x: "150",
            y: "122",
            textAnchor: "middle",
            fontSize: "18",
            fill: "var(--mute)",
            style: ea,
            children: "same font, snug box",
          }),
        ],
      }),
      c.jsx("g", {
        stroke: "var(--c)",
        strokeWidth: "1.4",
        strokeLinecap: "round",
        opacity: ".9",
        children: c.jsx("path", { d: "M74 40v-10m0 0h8M226 40v-10m0 0h-8" }),
      }),
      c.jsx("g", {
        transform: "translate(70 172)",
        children: ["Alt", "Shift", "E"].map((r, A) =>
          c.jsxs(
            "g",
            {
              transform: `translate(${A * 48} 0)`,
              children: [
                c.jsx("rect", {
                  width: r === "E" ? 28 : 42,
                  height: "22",
                  rx: "6",
                  fill: "rgba(255,255,255,.06)",
                  stroke: "rgba(255,255,255,.2)",
                }),
                c.jsx("text", {
                  x: r === "E" ? 14 : 21,
                  y: "15",
                  textAnchor: "middle",
                  fontSize: "10",
                  fill: "var(--ink)",
                  style: BA,
                  children: r,
                }),
              ],
            },
            r,
          ),
        ),
      }),
    ],
  });
}
function J1() {
  return c.jsxs("svg", {
    viewBox: "0 0 320 200",
    className: "h-full w-full",
    fill: "none",
    children: [
      c.jsxs("g", {
        transform: "translate(18 14)",
        children: [
          c.jsx("rect", {
            width: "120",
            height: "164",
            rx: "6",
            fill: "rgba(255,255,255,.05)",
            stroke: "rgba(255,255,255,.22)",
          }),
          [16, 26, 36].map((r) =>
            c.jsx(
              "rect",
              {
                x: "12",
                y: r,
                width: 96 - (r % 3) * 8,
                height: "3",
                rx: "1.5",
                fill: "rgba(255,255,255,.22)",
              },
              r,
            ),
          ),
          c.jsx("rect", {
            x: "26",
            y: "58",
            width: "68",
            height: "50",
            rx: "4",
            fill: "color-mix(in srgb, var(--c) 18%, transparent)",
            stroke: "color-mix(in srgb, var(--c) 60%, transparent)",
          }),
          c.jsx("path", {
            d: "M32 100l14-22 12 14 8-8 14 16z",
            fill: "color-mix(in srgb, var(--c) 40%, transparent)",
          }),
          [122, 132, 142, 152].map((r) =>
            c.jsx(
              "rect",
              {
                x: "12",
                y: r,
                width: 80 - (r % 5) * 4,
                height: "3",
                rx: "1.5",
                fill: "rgba(255,255,255,.18)",
              },
              r,
            ),
          ),
          c.jsx("rect", {
            x: "20",
            y: "52",
            width: "80",
            height: "62",
            fill: "none",
            stroke: "var(--a)",
            strokeWidth: "1.5",
            strokeDasharray: "5 4",
            className: "ring-march",
          }),
          [
            [20, 52],
            [100, 52],
            [20, 114],
            [100, 114],
          ].map(([r, A]) =>
            c.jsx(
              "rect",
              {
                x: r - 3.5,
                y: A - 3.5,
                width: "7",
                height: "7",
                rx: "1.5",
                fill: "var(--a)",
              },
              `${r}${A}`,
            ),
          ),
        ],
      }),
      c.jsxs("g", {
        transform: "translate(176 24)",
        children: [
          c.jsx("rect", {
            width: "128",
            height: "144",
            rx: "10",
            fill: "rgba(255,255,255,.02)",
            stroke: "rgba(255,255,255,.15)",
            strokeDasharray: "2 5",
          }),
          c.jsx("text", {
            x: "64",
            y: "132",
            textAnchor: "middle",
            fontSize: "18",
            fill: "var(--mute)",
            style: ea,
            children: "your board",
          }),
        ],
      }),
      c.jsx("g", {
        children: c.jsxs("g", {
          children: [
            c.jsx("rect", {
              x: "30",
              y: "60",
              width: "64",
              height: "48",
              rx: "5",
              fill: "color-mix(in srgb, var(--a) 25%, transparent)",
              stroke: "var(--a)",
              strokeWidth: "1.5",
            }),
            c.jsx("path", {
              d: "M38 100l12-18 10 11 7-7 12 14z",
              fill: "color-mix(in srgb, var(--c) 55%, transparent)",
            }),
            c.jsx("animateTransform", {
              attributeName: "transform",
              type: "translate",
              values: "0 0;0 0;178 4;178 4;0 0",
              keyTimes: "0;.15;.55;.9;1",
              dur: "5s",
              repeatCount: "indefinite",
              calcMode: "spline",
              keySplines: "0 0 1 1;.6 0 .3 1;0 0 1 1;.6 0 .3 1",
            }),
            c.jsx("animate", {
              attributeName: "opacity",
              values: "0;1;1;1;0",
              keyTimes: "0;.15;.5;.9;1",
              dur: "5s",
              repeatCount: "indefinite",
            }),
          ],
        }),
      }),
      c.jsx("text", {
        x: "198",
        y: "12",
        fontSize: "17",
        fill: "var(--a)",
        style: ea,
        children: "→ a plain PNG",
      }),
    ],
  });
}
function I1() {
  const r = [
    { l: "SVG", c: "var(--a)", r: -12, x: -62 },
    { l: "PNG", c: "var(--c)", r: 0, x: 0 },
    { l: "PDF", c: "color-mix(in srgb, var(--b) 60%, white)", r: 12, x: 62 },
  ];
  return c.jsxs("div", {
    className: "group relative h-[200px] w-full",
    children: [
      r.map((A, i) =>
        c.jsxs(
          "div",
          {
            className:
              "absolute left-1/2 top-1/2 h-[118px] w-[88px] rounded-xl border bg-void2/90 p-3 shadow-2xl transition-all duration-700 ease-out",
            style: {
              borderColor: `color-mix(in srgb, ${A.c} 60%, transparent)`,
              transform: `translate(-50%,-50%) rotate(${A.r / 1.6}deg) translateX(${A.x / 2}px)`,
              zIndex: i === 1 ? 2 : 1,
            },
            ref: (s) => {
              s && ((s.dataset.r = String(A.r)), (s.dataset.x = String(A.x)));
            },
            children: [
              c.jsxs("div", {
                className: "mb-2 font-mono text-[11px] font-semibold",
                style: { color: A.c },
                children: [".", A.l.toLowerCase()],
              }),
              c.jsxs("div", {
                className: "space-y-1.5 opacity-70",
                children: [
                  c.jsx("div", { className: "h-1 rounded bg-white/30" }),
                  c.jsx("div", { className: "h-1 w-3/4 rounded bg-white/20" }),
                  c.jsx("div", {
                    className: "mt-2 h-10 rounded",
                    style: {
                      background: `color-mix(in srgb, ${A.c} 22%, transparent)`,
                    },
                  }),
                ],
              }),
              c.jsx("div", {
                className:
                  "absolute inset-x-3 bottom-2 font-mono text-[9px] text-mute",
                children: ["vector", "pixels", "print"][i],
              }),
            ],
          },
          A.l,
        ),
      ),
      c.jsx("style", {
        children:
          ".group:hover > div:nth-child(1){transform:translate(-50%,-50%) rotate(-12deg) translateX(-62px)!important}.group:hover > div:nth-child(3){transform:translate(-50%,-50%) rotate(12deg) translateX(62px)!important}",
      }),
    ],
  });
}
function _1() {
  const { palette: r, setPalette: A } = QA();
  return c.jsxs("div", {
    className: "flex h-[200px] flex-col items-center justify-center gap-5",
    children: [
      c.jsx("div", {
        className: "flex items-center gap-3",
        children: Ln.map((i) =>
          c.jsx(
            "button",
            {
              onClick: () => A(i.id),
              "aria-label": i.name,
              title: i.name,
              className:
                "relative h-11 w-11 rounded-full transition-transform duration-300 hover:scale-110",
              style: {
                background: `conic-gradient(from 200deg, ${i.a}, ${i.c}, ${i.b}, ${i.a})`,
                boxShadow:
                  r === i.id
                    ? `0 0 0 3px var(--bg2), 0 0 0 5px ${i.a}, 0 0 30px ${i.a}`
                    : "inset 0 0 0 1px rgba(255,255,255,.2)",
              },
            },
            i.id,
          ),
        ),
      }),
      c.jsxs("div", {
        className: "font-hand text-2xl text-acc",
        children: [
          Ln.find((i) => i.id === r)?.name ?? "Custom accent",
          " — click one!",
        ],
      }),
    ],
  });
}
function $1() {
  return c.jsxs("svg", {
    viewBox: "0 0 320 190",
    className: "h-full w-full",
    fill: "none",
    children: [
      c.jsx(Dt, {
        d: un(296, 160, 14),
        seed: 77,
        stroke: "rgba(255,255,255,.3)",
        strokeWidth: 1.4,
      }),
      c.jsxs("g", {
        transform: "translate(12 12)",
        children: [
          c.jsx("g", {
            transform: "translate(40 40)",
            children: c.jsx(Dt, {
              d: un(70, 46, 12),
              seed: 3,
              stroke: "var(--a)",
              fill: "color-mix(in srgb, var(--a) 14%, var(--bg2))",
              fillStyle: "solid",
            }),
          }),
          c.jsx("text", {
            x: "12",
            y: "132",
            fontSize: "17",
            fill: "var(--mute)",
            style: ea,
            children: "alpha.excalidraw",
          }),
          c.jsx("g", {
            transform: "translate(180 54)",
            children: c.jsx(Dt, {
              d: "M30 0 L60 30 L30 60 L0 30 Z",
              seed: 9,
              stroke: "var(--c)",
              fill: "color-mix(in srgb, var(--c) 14%, var(--bg2))",
              fillStyle: "solid",
            }),
          }),
          c.jsx("text", {
            x: "160",
            y: "132",
            fontSize: "17",
            fill: "var(--mute)",
            style: ea,
            children: "beta.excalidraw",
          }),
        ],
      }),
      c.jsx("g", {
        children: c.jsx("rect", {
          x: "156",
          y: "14",
          width: "8",
          height: "156",
          rx: "4",
          fill: "var(--a)",
          opacity: ".85",
          children: c.jsx("animate", {
            attributeName: "x",
            values: "156;120;196;156",
            keyTimes: "0;.3;.7;1",
            dur: "6s",
            repeatCount: "indefinite",
            calcMode: "spline",
            keySplines: ".5 0 .5 1;.5 0 .5 1;.5 0 .5 1",
          }),
        }),
      }),
    ],
  });
}
function ex() {
  const r = [
    { t: "Saving…", c: "#fcd34d" },
    { t: "Saved locally", c: "#4ade80" },
    { t: "File changed elsewhere", c: "#fb923c" },
    { t: "Save a separate copy", c: "var(--a)" },
  ];
  return c.jsxs("div", {
    className:
      "relative flex h-[200px] flex-col items-center justify-center gap-4",
    children: [
      c.jsx("style", {
        children:
          "@keyframes st{0%,2%{opacity:0;transform:translateY(8px)}8%,22%{opacity:1;transform:none}28%,100%{opacity:0;transform:translateY(-8px)}}",
      }),
      c.jsxs("div", {
        className: "relative flex h-16 w-16 items-center justify-center",
        children: [
          c.jsx("div", {
            className:
              "absolute inset-0 animate-spin-slow rounded-full border border-dashed border-acc/50",
          }),
          c.jsxs("svg", {
            viewBox: "0 0 24 24",
            width: "30",
            height: "30",
            fill: "none",
            stroke: "var(--a)",
            strokeWidth: "1.6",
            strokeLinecap: "round",
            strokeLinejoin: "round",
            children: [
              c.jsx("path", {
                d: "M12 3l7 3v5.5c0 4.3-2.8 7.4-7 9.5-4.2-2.1-7-5.2-7-9.5V6z",
              }),
              c.jsx("path", { d: "M9 12l2.2 2.2L15.5 10" }),
            ],
          }),
        ],
      }),
      c.jsx("div", {
        className: "relative h-7 w-full",
        children: r.map((A, i) =>
          c.jsxs(
            "div",
            {
              className:
                "absolute inset-x-0 flex items-center justify-center gap-2 font-mono text-xs",
              style: {
                opacity: 0,
                animation: `st 8s ease-in-out ${i * 2}s infinite`,
              },
              children: [
                c.jsx("i", {
                  className: "h-2 w-2 rounded-full",
                  style: { background: A.c, boxShadow: `0 0 10px ${A.c}` },
                }),
                A.t,
              ],
            },
            A.t,
          ),
        ),
      }),
    ],
  });
}
const Zn = ({ n: r, children: A }) =>
    c.jsxs("div", {
      className:
        "reveal mb-6 flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.25em] text-acc",
      children: [
        c.jsx("span", { className: "text-mute", children: r }),
        c.jsx("span", { className: "h-px w-10 bg-acc/50" }),
        A,
      ],
    }),
  lc = [
    { C: !1, A: !1, S: !1 },
    { C: !1, A: !0, S: !1 },
    { C: !0, A: !1, S: !1 },
    { C: !0, A: !0, S: !1 },
    { C: !1, A: !0, S: !0 },
    { C: !0, A: !1, S: !0 },
    { C: !0, A: !0, S: !0 },
  ],
  Dn = {
    canvas: "var(--a)",
    workspace: "var(--c)",
    native: "color-mix(in srgb, var(--ink) 55%, var(--b))",
  },
  tx = {
    canvas: "Canvas",
    workspace: "Workspace",
    native: "Native Excalidraw",
  };
function _p({ autoplay: r = !1, className: A = "" }) {
  const { platform: i } = QA(),
    s = L.useMemo(() => M1(i), [i]),
    u = L.useMemo(() => D1(i), [i]),
    [d, h] = L.useState(lc[1]),
    [f, m] = L.useState({ C: !1, A: !1, S: !1 }),
    [g, x] = L.useState(r),
    [k, y] = L.useState(!1),
    [w, T] = L.useState(null),
    [M, N] = L.useState(null),
    [q, O] = L.useState(null),
    Q = L.useRef(null),
    F = L.useRef(1),
    I = { C: d.C || f.C, A: d.A || f.A, S: d.S || f.S },
    Y = Jp(I);
  (L.useEffect(() => {
    const ee = Q.current;
    if (!ee) return;
    const ie = new IntersectionObserver(([Z]) => y(Z.isIntersecting), {
      threshold: 0.25,
    });
    return (ie.observe(ee), () => ie.disconnect());
  }, []),
    L.useEffect(() => {
      if (!g || !k) return;
      const ee = setInterval(() => {
        ((F.current = (F.current + 1) % lc.length), h(lc[F.current]));
      }, 3200);
      return () => clearInterval(ee);
    }, [g, k]),
    L.useEffect(() => {
      if (!k) return;
      const ee = (R) =>
          R instanceof HTMLElement &&
          (R.tagName === "INPUT" ||
            R.tagName === "TEXTAREA" ||
            R.isContentEditable),
        ie = (R) =>
          m({ C: R.ctrlKey || R.metaKey, A: R.altKey, S: R.shiftKey }),
        Z = (R) => {
          if ((ie(R), ee(R.target))) return;
          (R.ctrlKey || R.metaKey || R.altKey) && x(!1);
          const _ = E1(R.code);
          _ && (N(_), (R.ctrlKey || R.metaKey || R.altKey) && T(_));
        },
        ne = (R) => {
          (ie(R), N(null));
        },
        j = () => {
          (m({ C: !1, A: !1, S: !1 }), N(null));
        };
      return (
        window.addEventListener("keydown", Z),
        window.addEventListener("keyup", ne),
        window.addEventListener("blur", j),
        () => {
          (window.removeEventListener("keydown", Z),
            window.removeEventListener("keyup", ne),
            window.removeEventListener("blur", j));
        }
      );
    }, [k]));
  const J = L.useCallback((ee) => {
      (x(!1), h((ie) => ({ ...ie, [ee]: !ie[ee] })));
    }, []),
    ae = s.byLayer.get(Y) ?? [],
    ge = w ? (s.byKey.get(`${Y}|${w}`) ?? []) : [],
    le = q?.key ?? w,
    ye = (ee) => (ee ? I[ee] : !1);
  return c.jsxs("div", {
    ref: Q,
    className: `pages-keyboard grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] ${A}`,
    children: [
      c.jsxs("div", {
        className: "pages-keyboard-panel glass relative rounded-3xl p-3 sm:p-5",
        children: [
          c.jsxs("div", {
            className: "mb-4 flex flex-wrap items-center justify-between gap-3",
            children: [
              c.jsx("div", {
                className: "flex items-center gap-2",
                children: ["C", "A", "S"].map((ee) => {
                  const ie =
                    ee === "C"
                      ? i === "mac"
                        ? "⌘ Command"
                        : "Ctrl"
                      : ee === "A"
                        ? i === "mac"
                          ? "⌥ Option"
                          : "Alt"
                        : i === "mac"
                          ? "⇧ Shift"
                          : "Shift";
                  return c.jsx(
                    "button",
                    {
                      onClick: () => J(ee),
                      "aria-pressed": I[ee],
                      className: `rounded-full border px-3 py-1.5 font-mono text-[11px] tracking-wide transition-all ${I[ee] ? "border-acc bg-acc/20 text-ink shadow-[0_0_24px_-4px_var(--a)]" : "border-line text-mute hover:border-acc/50 hover:text-ink"}`,
                      children: ie,
                    },
                    ee,
                  );
                }),
              }),
              c.jsxs("div", {
                className:
                  "flex items-center gap-3 font-mono text-[11px] text-mute",
                children: [
                  c.jsx("span", {
                    className: "hidden sm:inline",
                    children: "layer",
                  }),
                  c.jsx("span", {
                    className: "rounded-md bg-acc/10 px-2 py-1 text-acc",
                    children: ac(Y, i),
                  }),
                  c.jsxs("span", { children: [ae.length, " bindings"] }),
                  c.jsx("button", {
                    onClick: () => x((ee) => !ee),
                    className: `rounded-full border px-2.5 py-1 transition ${g ? "border-acc/60 text-acc" : "border-line text-mute hover:text-ink"}`,
                    "aria-pressed": g,
                    children: g ? "● auto" : "○ auto",
                  }),
                ],
              }),
            ],
          }),
          c.jsx("div", {
            className: "pages-keyboard-rows flex flex-col gap-[3px] sm:gap-1",
            role: "region",
            "aria-label": "Interactive shortcut keyboard. Scroll sideways on small screens.",
            tabIndex: 0,
            onMouseLeave: () => O(null),
            children: u.map((ee, ie) =>
              c.jsx(
                "div",
                {
                  className: "flex gap-[3px] sm:gap-1",
                  style: {
                    height:
                      ie === 0 || ie === 6
                        ? "clamp(20px, 2.6vw, 32px)"
                        : "clamp(30px, 4vw, 50px)",
                  },
                  children: ee.map((Z, ne) => {
                    if (Z.gap)
                      return c.jsx(
                        "div",
                        { style: { flex: `${Z.w} 1 0` } },
                        ne,
                      );
                    const j = Z.mod ? [] : (s.byKey.get(`${Y}|${Z.id}`) ?? []),
                      R = j.length > 0,
                      _ = j.find((P) => P.cat !== "native")?.cat ?? j[0]?.cat,
                      oe = !!Z.mod,
                      ve = oe && ye(Z.mod),
                      C = M === Z.id || (oe && f[Z.mod]),
                      V = le === Z.id && !oe,
                      G = _ ? Dn[_] : "var(--a)";
                    return c.jsxs(
                      "button",
                      {
                        tabIndex: -1,
                        onClick: () => {
                          (x(!1),
                            Z.mod
                              ? J(Z.mod)
                              : T((P) => (P === Z.id ? null : Z.id)));
                        },
                        title: R ? j.map((P) => P.action).join(" · ") : Z.id,
                        className:
                          "relative grid place-items-center overflow-hidden rounded-[7px] border font-mono text-[9px] leading-none transition-all duration-200 sm:rounded-lg sm:text-[11px]",
                        style: {
                          flex: `${Z.w} 1 0`,
                          minWidth: 0,
                          color:
                            R || ve
                              ? "var(--ink)"
                              : "color-mix(in srgb, var(--mute) 70%, transparent)",
                          borderColor: R
                            ? `color-mix(in srgb, ${G} 70%, transparent)`
                            : ve
                              ? "var(--a)"
                              : "var(--line)",
                          background: R
                            ? `linear-gradient(180deg, color-mix(in srgb, ${G} 30%, transparent), color-mix(in srgb, ${G} 9%, transparent))`
                            : ve
                              ? "color-mix(in srgb, var(--a) 28%, transparent)"
                              : "rgba(255,255,255,0.025)",
                          boxShadow: R
                            ? `0 0 18px -4px ${G}, inset 0 1px 0 rgba(255,255,255,.18)`
                            : ve
                              ? "0 0 22px -4px var(--a)"
                              : "inset 0 1px 0 rgba(255,255,255,.05)",
                          transform: C ? "translateY(2px) scale(.97)" : void 0,
                          outline: V ? "2px dashed var(--ink)" : void 0,
                          outlineOffset: V ? 2 : void 0,
                        },
                        onMouseEnter: () => j[0] && O(j[0]),
                        children: [
                          R &&
                            j.length > 1 &&
                            c.jsx("span", {
                              className:
                                "absolute right-[3px] top-[2px] text-[8px] opacity-70",
                              children: j.length,
                            }),
                          c.jsx("span", { children: Q1(Z, i) }),
                        ],
                      },
                      ne,
                    );
                  }),
                },
                ie,
              ),
            ),
          }),
          c.jsxs("div", {
            className:
              "mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[11px] text-mute",
            children: [
              c.jsx("div", {
                className: "flex flex-wrap items-center gap-x-4 gap-y-2",
                children: Object.keys(Dn).map((ee) =>
                  c.jsxs(
                    "span",
                    {
                      className: "inline-flex items-center gap-1.5",
                      children: [
                        c.jsx("i", {
                          className: "inline-block h-2.5 w-2.5 rounded-[3px]",
                          style: {
                            background: Dn[ee],
                            boxShadow: `0 0 10px ${Dn[ee]}`,
                          },
                        }),
                        tx[ee],
                      ],
                    },
                    ee,
                  ),
                ),
              }),
              c.jsx("span", {
                className: "hidden font-mono text-[10px] opacity-70 sm:inline",
                children: "hold keys on your own keyboard ↯",
              }),
            ],
          }),
          c.jsx("div", {
            className:
              "mt-3 min-h-[3.2rem] rounded-2xl border border-line bg-black/20 px-4 py-3 text-sm",
            children: w
              ? ge.length
                ? c.jsx("ul", {
                    className: "space-y-1",
                    children: ge.map((ee, ie) =>
                      c.jsxs(
                        "li",
                        {
                          className: "flex items-center gap-2",
                          children: [
                            c.jsx("i", {
                              className: "inline-block h-2 w-2 rounded-full",
                              style: { background: Dn[ee.cat] },
                            }),
                            c.jsx("span", {
                              className: "text-ink",
                              children: ee.action,
                            }),
                            ee.nat &&
                              c.jsx("span", {
                                className:
                                  "rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-mute",
                                children: "native only",
                              }),
                          ],
                        },
                        ie,
                      ),
                    ),
                  })
                : c.jsxs("span", {
                    className: "text-mute",
                    children: [
                      c.jsxs("b", {
                        className: "font-mono text-ink",
                        children: [ac(Y, i), " + ", w],
                      }),
                      " isn't bound in this layer.",
                    ],
                  })
              : c.jsx("span", {
                  className: "text-mute",
                  children:
                    "Click a lit key, or press one on your keyboard, to see what it does in this layer.",
                }),
          }),
        ],
      }),
      c.jsxs("div", {
        className:
          "glass flex max-h-[34rem] min-h-[20rem] flex-col rounded-3xl lg:h-[640px] lg:max-h-none",
        children: [
          c.jsxs("div", {
            className: "flex items-baseline justify-between px-5 pb-2 pt-5",
            children: [
              c.jsx("h4", {
                className: "font-serif text-2xl",
                children: ac(Y, i),
              }),
              c.jsxs("span", {
                className: "font-mono text-[11px] text-mute",
                children: [ae.length, " commands"],
              }),
            ],
          }),
          c.jsxs("ul", {
            className: "noscroll flex-1 space-y-0.5 overflow-y-auto px-2 pb-4",
            children: [
              ae.length === 0 &&
                c.jsx("li", {
                  className: "px-3 py-6 text-sm text-mute",
                  children:
                    "No command lives on this exact layer. Add a modifier.",
                }),
              ae.map((ee, ie) => {
                const Z = le === ee.key;
                return c.jsx(
                  "li",
                  {
                    children: c.jsxs("button", {
                      onMouseEnter: () => O(ee),
                      onMouseLeave: () => O(null),
                      onClick: () => {
                        (x(!1), T(ee.key));
                      },
                      className: `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition ${Z ? "bg-acc/15 text-ink" : "text-mute hover:bg-white/5 hover:text-ink"}`,
                      children: [
                        c.jsx("span", {
                          className:
                            "grid h-6 min-w-6 place-items-center rounded-md border px-1.5 font-mono text-[10px]",
                          style: {
                            borderColor: `color-mix(in srgb, ${Dn[ee.cat]} 60%, transparent)`,
                            color: Dn[ee.cat],
                          },
                          children:
                            ee.key === "Backspace" && i === "mac"
                              ? "⌫"
                              : ee.key === "Enter" && i === "mac"
                                ? "↩"
                                : ee.key,
                        }),
                        c.jsx("span", {
                          className: "leading-snug",
                          children: ee.action,
                        }),
                      ],
                    }),
                  },
                  ie,
                );
              }),
            ],
          }),
        ],
      }),
    ],
  });
}
const ax = "./assets/images/workspace-dark.png",
  nx = "./assets/images/workspace-light.png",
  Ax = "./assets/images/installed-split.png",
  gp = [
    {
      t: "real folders, on your disk",
      lx: 470,
      ly: 340,
      sx: 380,
      sy: 328,
      tx: 168,
      ty: 262,
      bend: -40,
    },
    {
      t: "tabs remember your place",
      lx: 440,
      ly: 160,
      sx: 380,
      sy: 146,
      tx: 215,
      ty: 34,
      bend: 30,
    },
    {
      t: "autosaves into the folder",
      lx: 1130,
      ly: 210,
      sx: 1170,
      sy: 192,
      tx: 1262,
      ty: 36,
      bend: -30,
    },
    {
      t: "an ordinary Excalidraw canvas",
      lx: 1020,
      ly: 650,
      sx: 1030,
      sy: 622,
      tx: 1070,
      ty: 492,
      bend: 30,
    },
    {
      t: "keymap & settings",
      lx: 430,
      ly: 780,
      sx: 360,
      sy: 792,
      tx: 222,
      ty: 850,
      bend: 30,
    },
  ],
  vp = [
    { id: "dark", label: "Dark", src: ax, w: 1380, h: 875, notes: gp },
    { id: "light", label: "Light", src: nx, w: 1380, h: 875, notes: gp },
    { id: "map", label: "Organize", src: "./assets/images/organized-board.png", before: "./assets/images/scrambled-board.png", w: 1450, h: 820, notes: [], caption: "Organize a crowded board in one step. Larger linked headings take priority; supporting ideas gather around them." },
    { id: "connect", label: "Connections", src: "./assets/images/optimized-links.png", before: "./assets/images/angled-links.png", w: 1450, h: 820, notes: [], caption: "Shorten a detour without moving either shape. Optimize Connections prefers facing edges and leaves blocked routes alone." },
    { id: "settings", label: "Settings", src: "./assets/images/editor-settings.png", w: 1450, h: 820, notes: [], caption: "Fit shapes while editing their labels. Turn this on to grow a shape with the words you type, without changing their font size." },
    {
      id: "split",
      label: "Split view",
      src: Ax,
      w: 1440,
      h: 940,
      notes: [
        {
          t: "pin & reorder tabs",
          lx: 470,
          ly: 140,
          sx: 420,
          sy: 124,
          tx: 235,
          ty: 36,
          bend: 30,
        },
        {
          t: "drag to resize · ⌥⇧P to hop",
          lx: 1060,
          ly: 330,
          sx: 1e3,
          sy: 322,
          tx: 820,
          ty: 400,
          bend: -30,
        },
        {
          t: "each pane saves its own file",
          lx: 470,
          ly: 640,
          sx: 520,
          sy: 618,
          tx: 690,
          ty: 420,
          bend: 30,
        },
      ],
    },
  ];
function lx(r) {
  const A = (r.sx + r.tx) / 2,
    i = (r.sy + r.ty) / 2,
    s = r.tx - r.sx,
    u = r.ty - r.sy,
    d = Math.hypot(s, u) || 1,
    h = r.bend ?? 30,
    f = A + (-u / d) * h * 2.2,
    m = i + (s / d) * h * 2.2,
    g = r.tx - f,
    x = r.ty - m,
    k = Math.hypot(g, x) || 1,
    y = (w) => {
      const T = Math.cos(w),
        M = Math.sin(w);
      return `M${r.tx} ${r.ty} l${(-((g / k) * T - (x / k) * M) * 24).toFixed(1)} ${(-((g / k) * M + (x / k) * T) * 24).toFixed(1)}`;
    };
  return {
    line: `M${r.sx} ${r.sy} Q${f.toFixed(1)} ${m.toFixed(1)} ${r.tx} ${r.ty}`,
    head: y(0.5) + y(-0.5),
  };
}
function sx() {
  const [r, A] = L.useState("dark"), [beforeFor, setBeforeFor] = L.useState(null),
    i = vp.find((d) => d.id === r),
    s = L.useRef(null),
    u = (d) => {
      const h = s.current;
      if (!h || matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(hover: hover)").matches) return;
      const f = h.getBoundingClientRect(),
        m = (d.clientX - f.left) / f.width - 0.5,
        g = (d.clientY - f.top) / f.height - 0.5;
      h.style.transform = `perspective(1800px) rotateY(${(m * 5).toFixed(2)}deg) rotateX(${(-g * 4).toFixed(2)}deg)`;
    };
  return c.jsxs("section", {
    id: "screens",
    className: "relative mx-auto max-w-7xl px-4 py-24 sm:px-8",
    children: [
      c.jsxs("div", {
        className:
          "mb-14 flex flex-col justify-between gap-8 md:flex-row md:items-end",
        children: [
          c.jsxs("div", {
            className: "max-w-2xl",
            children: [
              c.jsx(Zn, { n: "02", children: "the real thing" }),
              c.jsxs("h2", {
                className:
                  "reveal font-serif text-[clamp(2.4rem,5.5vw,5rem)] leading-[0.98] tracking-[-0.03em]",
                style: { "--d": "80ms" },
                children: [
                  "It lives ",
                  c.jsx("em", {
                    className: "text-aurora pr-1",
                    children: "inside",
                  }),
                  " the editor you already use.",
                ],
              }),
            ],
          }),
          c.jsx("div", {
            className:
              "reveal glass gallery-tabs inline-flex self-start rounded-2xl p-1 md:self-auto",
            role: "tablist",
            "aria-label": "Workspace screenshots",
            onKeyDown: (event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step && !["Home", "End"].includes(event.key)) return;
              const index = vp.findIndex(item => item.id === r);
              const next = event.key === "Home" ? 0 : event.key === "End" ? vp.length - 1 : (index + step + vp.length) % vp.length;
              event.preventDefault(); A(vp[next].id); event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus();
            },
            children: vp.map((d) =>
              c.jsx(
                "button",
                {
                  role: "tab",
                  "aria-selected": d.id === r,
                  id: 'gallery-tab-' + d.id, "aria-controls": "gallery-view", tabIndex: d.id === r ? 0 : -1,
                  onClick: () => A(d.id),
                  className: `rounded-xl px-5 py-2.5 text-sm font-medium transition ${d.id === r ? "bg-acc/20 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--a)_45%,transparent)]" : "text-mute hover:text-ink"}`,
                  children: d.label,
                },
                d.id,
              ),
            ),
          }),
        ],
      }),
      c.jsxs("div", {
        className: "reveal relative",
        onPointerMove: u,
        onPointerLeave: () => s.current && (s.current.style.transform = ""),
        children: [
          c.jsx("div", {
            className:
              "pages-feature-glow absolute -inset-10 -z-10 rounded-[60px] bg-gradient-to-br from-acc/25 via-acc2/10 to-acc3/20 opacity-70 blur-3xl",
          }),
          c.jsxs("div", {
            ref: s,
            className:
              "relative overflow-hidden rounded-[22px] border border-line shadow-[0_60px_160px_-40px_var(--b)] transition-transform duration-300 ease-out sm:rounded-[28px]",
            style: { background: "var(--bg2)" },
            children: [
              c.jsxs("div", {
                className:
                  "flex items-center gap-2 border-b border-line bg-black/30 px-4 py-2.5",
                children: [
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                  c.jsx("i", {
                    className: "h-2.5 w-2.5 rounded-full bg-white/15",
                  }),
                  c.jsxs("div", {
                    className:
                      "mx-auto flex items-center gap-2 rounded-lg bg-white/5 px-4 py-1 font-mono text-[11px] text-mute",
                    children: [
                      c.jsx(de, { name: "lock", size: 11 }),
                      " excalidraw.com",
                    ],
                  }),
                ],
              }),
              c.jsxs(
                "div",
                {
                  className: "relative gallery-frame",
                  role: "tabpanel", id: "gallery-view", "aria-labelledby": 'gallery-tab-' + i.id,
                  style: {
                    aspectRatio: `${i.w} / ${i.h}`,
                    animation: "rise .6s ease both",
                  },
                  children: [
                    c.jsx("img", {
                      src: i.before && beforeFor === i.id ? i.before : i.src,
                      alt: i.before && beforeFor === i.id ? (i.id === "map" ? "Before Organize: related topics are scattered and several arrows cross." : "Before optimizing: an arrow joins two offset boxes on a steep diagonal.") : i.caption || `Excalidraw Revamped: ${i.label} workspace`,
                      className: "block h-full w-full", style: {objectFit:"contain"}, decoding:"async",
                      draggable: !1,
                    }),
                    c.jsx("svg", {
                      viewBox: `0 0 ${i.w} ${i.h}`,
                      className:
                        "scribble in pointer-events-none absolute inset-0 h-full w-full",
                      fill: "none",
                      children: i.notes.map((d, h) => {
                        const f = lx(d);
                        return c.jsx(
                          "g",
                          {
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                            style: { "--d": `${0.5 + h * 0.25}s` },
                            children: [0, 1].map((m) =>
                              c.jsxs(
                                "g",
                                {
                                  stroke: m ? "var(--a)" : "rgba(8,6,16,.85)",
                                  strokeWidth: m ? 3.5 : 8,
                                  children: [
                                    c.jsx("path", { d: f.line, pathLength: 1 }),
                                    c.jsx("path", { d: f.head, pathLength: 1 }),
                                  ],
                                },
                                m,
                              ),
                            ),
                          },
                          h,
                        );
                      }),
                    }),
                    i.notes.map((d, h) =>
                      c.jsx(
                        "div",
                        {
                          className:
                            "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl border border-acc/50 bg-void/90 px-2.5 py-1 font-hand leading-none text-acc shadow-[0_8px_30px_-6px_rgba(0,0,0,.7)] backdrop-blur sm:px-3.5 sm:py-1.5",
                          style: {
                            left: `${(d.lx / i.w) * 100}%`,
                            top: `${(d.ly / i.h) * 100}%`,
                            fontSize: "clamp(11px, 1.9vw, 25px)",
                            animation: `popIn .5s ${0.7 + h * 0.25}s cubic-bezier(.2,1.4,.4,1) both`,
                            rotate: `${[-2, 1.5, -1.5, 2, -1][h % 5]}deg`,
                          },
                          children: d.t,
                        },
                        h,
                      ),
                    ),
                  ],
                },
                r,
              ),
            ],
          }),
        ],
      }),
      i.before ? c.jsxs("div", {className: "gallery-compare", role: "group", "aria-label": "Compare before and after", children: [
        c.jsx("button",{type:"button","aria-pressed":beforeFor===i.id,onClick:()=>setBeforeFor(i.id),children:"Before"}),
        c.jsx("button",{type:"button","aria-pressed":beforeFor!==i.id,onClick:()=>setBeforeFor(null),children:"After"})
      ]}) : null,
      c.jsx("p", {
        className:
          "reveal mx-auto mt-8 max-w-2xl text-center text-sm text-mute",
        children:
          i.caption || "The file explorer, tabs and native canvas in a sample workspace. Choose a screenshot to explore another feature.",
      }),
    ],
  });
}
function ix() {
  const r = [
    {
      win: "Alt + →",
      t: "Travel",
      d: "Follow the diagram up, right, down or left — focus is a dashed outline.",
    },
    {
      win: "Ctrl + →",
      t: "Branch",
      d: "Create a connected shape in any direction. Ctrl + Enter makes a loose one.",
    },
    {
      win: "Alt + M",
      t: "Mark & connect",
      d: "Mark shapes in order, then Alt + K draws the arrows. Shift-click works too.",
    },
  ];
  return c.jsxs("section", {
    id: "keys",
    className: "relative mx-auto max-w-7xl px-4 py-28 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "mb-14 max-w-3xl",
        children: [
          c.jsx(Zn, { n: "04", children: "167 default keys" }),
          c.jsxs("h2", {
            className:
              "reveal font-serif text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.98] tracking-[-0.03em]",
            style: { "--d": "80ms" },
            children: [
              "The keyboard ",
              c.jsx("em", { className: "text-aurora pr-1", children: "is" }),
              " the canvas.",
            ],
          }),
          c.jsx("p", {
            className: "reveal mt-6 max-w-xl text-lg leading-relaxed text-mute",
            style: { "--d": "160ms" },
            children:
              "Hold a modifier and the keyboard re-lights: each layer is a different verb. This is the entire default keymap — canvas, workspace and native Excalidraw — drawn from the project's own shortcut references.",
          }),
        ],
      }),
      c.jsx("div", {
        className: "reveal",
        children: c.jsx(_p, { autoplay: !0 }),
      }),
      c.jsx("div", {
        className: "mt-8 grid gap-4 md:grid-cols-3",
        children: r.map((A, i) =>
          c.jsxs(
            "div",
            {
              className: "reveal glass rounded-3xl p-6",
              style: { "--d": `${i * 100}ms` },
              children: [
                c.jsx("div", {
                  className: "mb-4 text-lg",
                  children: c.jsx(Rl, { win: A.win }),
                }),
                c.jsx("h3", {
                  className: "mb-1 font-serif text-2xl",
                  children: A.t,
                }),
                c.jsx("p", {
                  className: "text-sm leading-relaxed text-mute",
                  children: A.d,
                }),
              ],
            },
            A.t,
          ),
        ),
      }),
      c.jsx("div", {
        className: "reveal mt-8 text-center",
        children: c.jsxs("a", {
          href: "#/docs/shortcuts",
          className:
            "inline-flex items-center gap-2 rounded-xl border border-line px-5 py-3 text-sm font-medium transition hover:border-acc/50 hover:bg-white/5",
          children: [
            "Open the full shortcut map ",
            c.jsx(de, { name: "arrow", size: 15, className: "text-acc" }),
          ],
        }),
      }),
    ],
  });
}
function xp({ title: r, lines: A, note: i }) {
  return c.jsxs("div", {
    className: "reveal glass overflow-hidden rounded-3xl",
    children: [
      c.jsxs("div", {
        className:
          "flex items-center justify-between border-b border-line bg-black/20 px-5 py-3",
        children: [
          c.jsxs("div", {
            className: "flex items-center gap-2 font-mono text-xs text-ink",
            children: [
              c.jsx(de, { name: "files", size: 14, className: "text-acc" }),
              r,
            ],
          }),
          c.jsx("span", {
            className:
              "font-mono text-[10px] uppercase tracking-widest text-mute",
            children: i,
          }),
        ],
      }),
      c.jsx("pre", {
        className: "overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.75]",
        children: A.map((s, u) =>
          c.jsx(
            "div",
            { className: "codeline", style: { "--i": u }, children: s },
            u,
          ),
        ),
      }),
    ],
  });
}
const $t = ({ children: r }) =>
    c.jsx("span", { className: "text-acc", children: r }),
  Qa = ({ children: r }) =>
    c.jsx("span", { className: "text-acc3", children: r }),
  ha = ({ children: r }) =>
    c.jsx("span", { className: "text-mute", children: r });
function rx() {
  return c.jsxs("section", {
    id: "files",
    className: "relative mx-auto max-w-7xl px-4 py-28 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "mb-16 grid items-end gap-10 lg:grid-cols-2",
        children: [
          c.jsxs("div", {
            children: [
              c.jsx(Zn, { n: "05", children: "files you own" }),
              c.jsxs("h2", {
                className:
                  "reveal font-serif text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.98] tracking-[-0.03em]",
                style: { "--d": "80ms" },
                children: [
                  "Nothing to ",
                  c.jsx("em", {
                    className: "text-aurora pr-1",
                    children: "escape",
                  }),
                  " from.",
                ],
              }),
            ],
          }),
          c.jsxs("p", {
            className: "reveal text-lg leading-relaxed text-mute",
            style: { "--d": "160ms" },
            children: [
              "Revamped never invents a format. Every board is a standard ",
              c.jsx("code", {
                className:
                  "rounded bg-acc/10 px-1.5 py-0.5 font-mono text-[0.85em] text-acc",
                children: ".excalidraw",
              }),
              " file inside the folder you picked — open one in the original editor with the extension disabled and it simply works. No account, no analytics endpoint, no server.",
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className:
          "reveal glass relative mb-8 overflow-hidden rounded-[32px] p-6 sm:p-10",
        children: [
          c.jsx("div", {
            className:
              "dotgrid pointer-events-none absolute inset-0 opacity-40",
          }),
          c.jsxs("div", {
            className:
              "relative flex flex-col items-stretch gap-4 md:flex-row md:items-center",
            children: [
              c.jsx(sc, {
                icon: "keys",
                tag: "excalidraw.com",
                title: "Revamped",
                lines: ["explorer", "keyboard", "organize"],
                tone: "a",
              }),
              c.jsx(bp, { label: "reads & writes" }),
              c.jsx(sc, {
                icon: "folder",
                tag: "~/Studio notebook",
                title: "Your folder",
                lines: [
                  "Field notes.excalidraw",
                  "Research map.excalidraw",
                  "Reading/…pdf",
                ],
                tone: "c",
                mono: !0,
              }),
              c.jsx(bp, { label: "opens anywhere" }),
              c.jsx(sc, {
                icon: "spark",
                tag: "no extension",
                title: "Plain Excalidraw",
                lines: ["same file", "same drawing", "zero lock-in"],
                tone: "b",
              }),
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className: "grid gap-5 lg:grid-cols-2",
        children: [
          c.jsx(xp, {
            title: "Research map.excalidraw",
            note: "a standard scene",
            lines: [
              c.jsx(ha, { children: "{" }, "a"),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"type"' }),
                    ": ",
                    c.jsx(Qa, { children: '"excalidraw"' }),
                    ",",
                  ],
                },
                "b",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"version"' }),
                    ": ",
                    c.jsx(Qa, { children: "2" }),
                    ",",
                  ],
                },
                "c",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"source"' }),
                    ": ",
                    c.jsx(Qa, { children: '"https://excalidraw.com"' }),
                    ",",
                  ],
                },
                "d",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"elements"' }),
                    ": [",
                  ],
                },
                "e",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "    ",
                    "{",
                    " ",
                    c.jsx($t, { children: '"type"' }),
                    ": ",
                    c.jsx(Qa, { children: '"rectangle"' }),
                    ", ",
                    c.jsx($t, { children: '"roundness"' }),
                    ": ",
                    c.jsx(ha, { children: "{…}" }),
                    ",",
                  ],
                },
                "f",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "      ",
                    c.jsx($t, { children: '"boundElements"' }),
                    ": [",
                    c.jsx(ha, { children: "{ text, arrow }" }),
                    "] ",
                    "}",
                    ",",
                  ],
                },
                "g",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "    ",
                    c.jsx(ha, {
                      children: "… plain JSON. Diff it. Sync it. Keep it.",
                    }),
                  ],
                },
                "h",
              ),
              c.jsx("span", { children: "  ]" }, "i"),
              c.jsx(ha, { children: "}" }, "j"),
            ],
          }),
          c.jsx(xp, {
            title: "manifest.json",
            note: "the whole permission story",
            lines: [
              c.jsx(ha, { children: "{" }, "a"),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"manifest_version"' }),
                    ": ",
                    c.jsx(Qa, { children: "3" }),
                    ",",
                  ],
                },
                "b",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"permissions"' }),
                    ": [",
                    c.jsx(Qa, { children: '"storage"' }),
                    ", ",
                    c.jsx(Qa, { children: '"activeTab"' }),
                    "],",
                  ],
                },
                "c",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"optional_permissions"' }),
                    ": [",
                    c.jsx(Qa, { children: '"scripting"' }),
                    "],  ",
                    c.jsx(ha, { children: "// off by default" }),
                  ],
                },
                "d",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx($t, { children: '"content_scripts"' }),
                    ": [",
                    "{",
                  ],
                },
                "e",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "    ",
                    c.jsx($t, { children: '"matches"' }),
                    ": [",
                    c.jsx(Qa, { children: '"https://excalidraw.com/*"' }),
                    "]",
                  ],
                },
                "f",
              ),
              c.jsxs("span", { children: ["  ", "}", "],"] }, "g"),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx(ha, {
                      children:
                        "// no history · no cookies · no all-sites access",
                    }),
                  ],
                },
                "h",
              ),
              c.jsxs(
                "span",
                {
                  children: [
                    "  ",
                    c.jsx(ha, {
                      children: "// folder handles never leave the extension",
                    }),
                  ],
                },
                "i",
              ),
              c.jsx(ha, { children: "}" }, "j"),
            ],
          }),
        ],
      }),
    ],
  });
}
function sc({ icon: r, tag: A, title: i, lines: s, tone: u, mono: d }) {
  const h =
    u === "a"
      ? "var(--a)"
      : u === "c"
        ? "var(--c)"
        : "color-mix(in srgb, var(--b) 60%, white)";
  return c.jsxs("div", {
    className: "flex-1 rounded-3xl border bg-void/60 p-5 backdrop-blur",
    style: {
      borderColor: `color-mix(in srgb, ${h} 45%, transparent)`,
      boxShadow: `0 0 50px -20px ${h}`,
    },
    children: [
      c.jsxs("div", {
        className: "mb-4 flex items-center gap-3",
        children: [
          c.jsx("span", {
            className: "grid h-10 w-10 place-items-center rounded-xl",
            style: {
              background: `color-mix(in srgb, ${h} 16%, transparent)`,
              color: h,
            },
            children: c.jsx(de, { name: r, size: 20 }),
          }),
          c.jsxs("div", {
            children: [
              c.jsx("div", {
                className:
                  "font-mono text-[10px] uppercase tracking-widest text-mute",
                children: A,
              }),
              c.jsx("div", {
                className: "font-serif text-2xl leading-none",
                children: i,
              }),
            ],
          }),
        ],
      }),
      c.jsx("ul", {
        className: `space-y-1.5 text-[13px] text-mute ${d ? "font-mono text-[12px]" : ""}`,
        children: s.map((f) =>
          c.jsxs(
            "li",
            {
              className: "flex items-center gap-2",
              children: [
                c.jsx("span", {
                  className: "h-1 w-1 rounded-full",
                  style: { background: h },
                }),
                f,
              ],
            },
            f,
          ),
        ),
      }),
    ],
  });
}
function bp({ label: r }) {
  return c.jsxs("div", {
    className:
      "flex flex-col items-center justify-center gap-1 py-1 md:w-28 md:py-0",
    children: [
      c.jsxs("svg", {
        viewBox: "0 0 100 24",
        className: "h-6 w-24 rotate-90 md:rotate-0",
        fill: "none",
        children: [
          c.jsx("path", {
            d: "M2 12 H92",
            stroke: "var(--a)",
            strokeWidth: "2",
            strokeLinecap: "round",
            strokeDasharray: "6 8",
            className: "animate-flow",
          }),
          c.jsx("path", {
            d: "M86 5l10 7-10 7",
            stroke: "var(--a)",
            strokeWidth: "2",
            strokeLinecap: "round",
            strokeLinejoin: "round",
          }),
        ],
      }),
      c.jsx("span", {
        className: "hidden font-hand text-lg text-acc md:block",
        children: r,
      }),
    ],
  });
}
function ox({ to: r }) {
  const [A, i] = L.useState(0),
    s = L.useRef(null);
  return (
    L.useEffect(() => {
      const u = s.current;
      let d = 0;
      const h = new IntersectionObserver(
        ([f]) => {
          if (!f.isIntersecting) return;
          h.disconnect();
          const m = performance.now(),
            g = (x) => {
              const k = Math.min(1, (x - m) / 1600);
              (i(Math.round((1 - Math.pow(1 - k, 4)) * r)),
                k < 1 && (d = requestAnimationFrame(g)));
            };
          d = requestAnimationFrame(g);
        },
        { threshold: 0.6 },
      );
      return (
        h.observe(u),
        () => {
          (h.disconnect(), cancelAnimationFrame(d));
        }
      );
    }, [r]),
    c.jsx("span", { ref: s, children: A })
  );
}
function cx() {
  const r = [
    { n: 24, l: "installed Chrome tracks", s: "verified for v0.5.0" },
    { n: 172, l: "named checks", s: "incl. a same-ID upgrade from v0.3.0" },
    {
      n: 179,
      l: "keyboard commands",
      s: "167 with default keys · 12 left unassigned",
    },
    { n: 196, l: "pinned PDF.js assets", s: "hash-checked at packaging" },
    { n: 0, l: "accounts required", s: "or servers, or analytics" },
  ];
  return c.jsx("section", {
    className: "relative mx-auto max-w-7xl px-4 py-20 sm:px-8",
    children: c.jsxs("div", {
      className:
        "reveal glass relative overflow-hidden rounded-[32px] p-8 sm:p-12",
      children: [
        c.jsx("div", {
          className:
            "pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-acc/15 blur-3xl",
        }),
        c.jsxs("div", {
          className:
            "relative mb-10 flex flex-wrap items-end justify-between gap-4",
          children: [
            c.jsxs("h2", {
              className: "font-serif text-4xl tracking-tight sm:text-5xl",
              children: [
                "Beta, but ",
                c.jsx("em", {
                  className: "text-aurora pr-1",
                  children: "tested",
                }),
                " like it isn't.",
              ],
            }),
            c.jsx("span", {
              className:
                "max-w-xs font-mono text-[11px] leading-relaxed text-mute",
              children:
                "Headed Chromium on Linux — not native macOS/Windows certification. The project says so itself.",
            }),
          ],
        }),
        c.jsx("div", {
          className:
            "relative grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line md:grid-cols-5",
          children: r.map((A) =>
            c.jsxs(
              "div",
              {
                className: "bg-void2/90 p-6",
                children: [
                  c.jsx("div", {
                    className:
                      "font-serif text-6xl leading-none tracking-tight text-ink sm:text-7xl",
                    children: c.jsx(ox, { to: A.n }),
                  }),
                  c.jsx("div", {
                    className: "mt-4 text-sm font-medium text-ink",
                    children: A.l,
                  }),
                  c.jsx("div", {
                    className: "mt-1 text-xs leading-snug text-mute",
                    children: A.s,
                  }),
                ],
              },
              A.l,
            ),
          ),
        }),
      ],
    }),
  });
}
function ux() {
  const [r, A] = L.useState(0),
    i = [
      {
        t: "Download the ZIP",
        d: "From Releases → Assets, grab excalidraw-revamped-v….zip — not the source archive. Unzip it somewhere permanent.",
      },
      {
        t: "Load it unpacked",
        d: "Open chrome://extensions, turn on Developer mode, press Load unpacked and choose the folder containing manifest.json.",
      },
      {
        t: "Choose a folder",
        d: "Reload excalidraw.com, pick a folder, approve access once. Keep the Workspace access tab open while you draw.",
      },
    ],
    s = r === 0 ? 0 : r === 1 || r === 2 ? 1 : 2,
    u = [
      "flip the switch ↓",
      "now press this ↓",
      "now pick a folder ↓",
      "you're drawing ✓",
    ][r];
  return c.jsxs("section", {
    id: "install",
    className: "relative mx-auto max-w-7xl px-4 py-28 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "mb-14 max-w-3xl",
        children: [
          c.jsx(Zn, { n: "06", children: "install" }),
          c.jsxs("h2", {
            className:
              "reveal font-serif text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.98] tracking-[-0.03em]",
            style: { "--d": "80ms" },
            children: [
              "Three steps. ",
              c.jsx("em", {
                className: "text-aurora pr-1",
                children: "No build.",
              }),
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className: "grid items-start gap-10 lg:grid-cols-[1fr_1.15fr]",
        children: [
          c.jsxs("div", {
            className: "reveal",
            children: [
              c.jsx("ol", {
                className: "relative space-y-3",
                children: i.map((d, h) =>
                  c.jsx(
                    "li",
                    {
                      className: `relative rounded-3xl border p-6 transition-all duration-500 ${s === h ? "border-acc/50 bg-acc/[0.07] shadow-[0_0_60px_-24px_var(--a)]" : "border-line bg-white/[0.02] opacity-70"}`,
                      children: c.jsxs("div", {
                        className: "flex gap-5",
                        children: [
                          c.jsx("span", {
                            className: `grid h-10 w-10 shrink-0 place-items-center rounded-full border font-mono text-sm transition ${s > h || (r === 3 && h === 2) ? "border-acc bg-acc text-void" : s === h ? "border-acc text-acc" : "border-line text-mute"}`,
                            children:
                              s > h || (r === 3 && h === 2)
                                ? c.jsx(de, { name: "check", size: 16 })
                                : h + 1,
                          }),
                          c.jsxs("div", {
                            children: [
                              c.jsx("h3", {
                                className: "mb-1.5 font-serif text-2xl",
                                children: d.t,
                              }),
                              c.jsx("p", {
                                className:
                                  "text-[14.5px] leading-relaxed text-mute",
                                children: d.d,
                              }),
                            ],
                          }),
                        ],
                      }),
                    },
                    d.t,
                  ),
                ),
              }),
              c.jsxs("div", {
                className: "mt-6 flex flex-wrap gap-3",
                children: [
                  c.jsxs("a", {
                    href: ki,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    className:
                      "inline-flex items-center gap-2.5 rounded-2xl bg-acc px-6 py-3.5 text-[15px] font-semibold text-void shadow-[0_0_50px_-12px_var(--a)] transition hover:scale-[1.02]",
                    children: [
                      c.jsx(de, { name: "download", size: 18 }),
                      " Download from Releases",
                    ],
                  }),
                  c.jsxs("a", {
                    href: "#/docs/install",
                    className:
                      "inline-flex items-center gap-2 rounded-2xl border border-line px-6 py-3.5 text-[15px] font-medium transition hover:border-acc/50 hover:bg-white/5",
                    children: [
                      "Full install guide ",
                      c.jsx(de, {
                        name: "arrow",
                        size: 15,
                        className: "text-acc",
                      }),
                    ],
                  }),
                ],
              }),
              c.jsx("div", {
                className:
                  "mt-5 flex flex-wrap gap-2 font-mono text-[11px] text-mute",
                children: [
                  "Chrome 120+",
                  "desktop only",
                  "~25 MB",
                  "SHA-256 in every release",
                  "no Node.js needed",
                ].map((d) =>
                  c.jsx(
                    "span",
                    {
                      className: "rounded-full border border-line px-3 py-1.5",
                      children: d,
                    },
                    d,
                  ),
                ),
              }),
              c.jsxs("div", {
                className:
                  "mt-5 overflow-hidden rounded-2xl border border-line bg-black/30 font-mono text-[12px]",
                children: [
                  c.jsx("div", {
                    className:
                      "border-b border-line px-4 py-2 text-[10px] uppercase tracking-widest text-mute",
                    children: "verify the zip",
                  }),
                  c.jsxs("div", {
                    className: "space-y-1 p-4 text-mute",
                    children: [
                      c.jsxs("div", {
                        children: [
                          c.jsx("span", {
                            className: "text-acc",
                            children: "$",
                          }),
                          " ",
                          c.jsx("span", {
                            className: "text-ink",
                            children: "shasum -a 256 -c SHA256SUMS.txt",
                          }),
                          " ",
                          c.jsx("span", {
                            className: "opacity-60",
                            children: "# mac",
                          }),
                        ],
                      }),
                      c.jsxs("div", {
                        children: [
                          c.jsx("span", {
                            className: "text-acc",
                            children: "$",
                          }),
                          " ",
                          c.jsx("span", {
                            className: "text-ink",
                            children: "sha256sum -c SHA256SUMS.txt",
                          }),
                          " ",
                          c.jsx("span", {
                            className: "opacity-60",
                            children: "# linux",
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("div", {
            className: "reveal relative",
            style: { "--d": "120ms" },
            children: [
              c.jsx("div", {
                className:
                  "absolute -top-10 right-4 z-10 rotate-3 font-hand text-2xl text-acc",
                children: u,
              }),
              c.jsxs("div", {
                className:
                  "glass overflow-hidden rounded-[28px] shadow-[0_50px_120px_-40px_var(--b)]",
                children: [
                  c.jsxs("div", {
                    className:
                      "flex items-center gap-2 border-b border-line bg-black/30 px-4 py-2.5",
                    children: [
                      c.jsx("i", {
                        className: "h-2.5 w-2.5 rounded-full bg-white/15",
                      }),
                      c.jsx("i", {
                        className: "h-2.5 w-2.5 rounded-full bg-white/15",
                      }),
                      c.jsx("i", {
                        className: "h-2.5 w-2.5 rounded-full bg-white/15",
                      }),
                      c.jsx("div", {
                        className:
                          "mx-auto rounded-lg bg-white/5 px-4 py-1 font-mono text-[11px] text-mute",
                        children:
                          r < 2
                            ? "chrome://extensions"
                            : r === 2
                              ? "excalidraw.com"
                              : "excalidraw.com · Workspace access",
                      }),
                    ],
                  }),
                  r < 2
                    ? c.jsxs("div", {
                        className: "min-h-[360px] p-6",
                        children: [
                          c.jsxs("div", {
                            className: "mb-6 flex items-center justify-between",
                            children: [
                              c.jsx("span", {
                                className: "font-serif text-3xl",
                                children: "Extensions",
                              }),
                              c.jsxs("button", {
                                onClick: () => A((d) => (d === 0 ? 1 : 0)),
                                className:
                                  "flex items-center gap-3 text-sm text-mute",
                                "aria-pressed": r >= 1,
                                children: [
                                  "Developer mode",
                                  c.jsx("span", {
                                    className: `relative h-6 w-11 rounded-full transition-colors duration-300 ${r >= 1 ? "bg-acc" : "bg-white/15"} ${r === 0 ? "animate-pulse-soft ring-2 ring-acc/60" : ""}`,
                                    children: c.jsx("span", {
                                      className: `absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300 ${r >= 1 ? "left-[22px]" : "left-0.5"}`,
                                    }),
                                  }),
                                ],
                              }),
                            ],
                          }),
                          c.jsxs("div", {
                            className: `mb-8 flex flex-wrap gap-2 overflow-hidden transition-all duration-500 ${r >= 1 ? "max-h-14 opacity-100" : "max-h-0 opacity-0"}`,
                            children: [
                              c.jsx("button", {
                                onClick: () => A(2),
                                className:
                                  "rounded-lg bg-acc/20 px-4 py-2 text-sm font-medium text-ink ring-1 ring-acc/60 transition hover:bg-acc/30 animate-pulse-soft",
                                children: "Load unpacked",
                              }),
                              c.jsx("span", {
                                className:
                                  "rounded-lg border border-line px-4 py-2 text-sm text-mute",
                                children: "Pack extension",
                              }),
                              c.jsx("span", {
                                className:
                                  "rounded-lg border border-line px-4 py-2 text-sm text-mute",
                                children: "Update",
                              }),
                            ],
                          }),
                          c.jsxs("div", {
                            className:
                              "grid place-items-center rounded-2xl border border-dashed border-line py-16 text-center text-sm text-mute",
                            children: [
                              "No extensions installed yet",
                              c.jsx("span", {
                                className:
                                  "mt-1 font-mono text-[11px] opacity-60",
                                children:
                                  r === 0
                                    ? "developer tools are hidden"
                                    : "→ choose the folder with manifest.json",
                              }),
                            ],
                          }),
                        ],
                      })
                    : c.jsxs("div", {
                        className: "min-h-[360px] p-6",
                        children: [
                          c.jsxs("div", {
                            className:
                              "mb-5 flex items-center gap-4 rounded-2xl border border-line bg-white/[0.03] p-4",
                            children: [
                              c.jsx("span", {
                                className:
                                  "grid h-12 w-12 place-items-center rounded-xl bg-acc/15 text-acc",
                                children: c.jsx(de, { name: "keys", size: 22 }),
                              }),
                              c.jsxs("div", {
                                className: "flex-1",
                                children: [
                                  c.jsxs("div", {
                                    className: "text-sm font-semibold",
                                    children: [
                                      "Excalidraw Revamped ",
                                      c.jsx("span", {
                                        className:
                                          "ml-2 font-mono text-[11px] font-normal text-mute",
                                        children: "0.4.0",
                                      }),
                                    ],
                                  }),
                                  c.jsx("div", {
                                    className: "text-xs text-mute",
                                    children:
                                      "Keyboard-first workspace for local .excalidraw files",
                                  }),
                                ],
                              }),
                              c.jsx("span", {
                                className:
                                  "relative h-6 w-11 rounded-full bg-acc",
                                children: c.jsx("span", {
                                  className:
                                    "absolute left-[22px] top-0.5 h-5 w-5 rounded-full bg-white",
                                }),
                              }),
                            ],
                          }),
                          c.jsx("div", {
                            className:
                              "dotgrid relative grid min-h-[210px] place-items-center rounded-2xl border border-line bg-black/20 p-6 text-center",
                            children:
                              r === 2
                                ? c.jsxs("div", {
                                    children: [
                                      c.jsx("div", {
                                        className: "mb-1 font-serif text-3xl",
                                        children:
                                          "Keep your boards in a folder.",
                                      }),
                                      c.jsx("div", {
                                        className: "mb-5 text-sm text-mute",
                                        children:
                                          "Choose where your drawings live. You can change it any time.",
                                      }),
                                      c.jsxs("div", {
                                        className:
                                          "flex flex-wrap justify-center gap-2",
                                        children: [
                                          c.jsx("button", {
                                            onClick: () => A(3),
                                            className:
                                              "animate-pulse-soft rounded-xl bg-acc px-5 py-2.5 text-sm font-semibold text-void shadow-[0_0_30px_-6px_var(--a)]",
                                            children: "Choose folder",
                                          }),
                                          c.jsx("span", {
                                            className:
                                              "rounded-xl border border-line px-5 py-2.5 text-sm text-mute",
                                            children:
                                              "Continue without a folder",
                                          }),
                                        ],
                                      }),
                                    ],
                                  })
                                : c.jsxs("div", {
                                    style: {
                                      animation:
                                        "popIn .5s cubic-bezier(.2,1.4,.4,1) both",
                                    },
                                    children: [
                                      c.jsx("div", {
                                        className:
                                          "mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-300/40",
                                        children: c.jsx(de, {
                                          name: "check",
                                          size: 26,
                                        }),
                                      }),
                                      c.jsx("div", {
                                        className: "font-serif text-3xl",
                                        children: "Workspace connected",
                                      }),
                                      c.jsx("div", {
                                        className:
                                          "mt-1 font-mono text-xs text-mute",
                                        children:
                                          "~/Drawing notes · Saved locally",
                                      }),
                                      c.jsxs("div", {
                                        className:
                                          "mt-4 inline-flex items-center gap-2 rounded-lg border border-line bg-white/5 px-3 py-1.5 text-xs text-mute",
                                        children: [
                                          c.jsx(de, { name: "lock", size: 12 }),
                                          " keep the “Workspace access” tab open",
                                        ],
                                      }),
                                    ],
                                  }),
                          }),
                        ],
                      }),
                ],
              }),
              c.jsxs("div", {
                className:
                  "mt-4 flex items-center justify-between font-mono text-[11px] text-mute",
                children: [
                  c.jsx("span", {
                    children: "an interactive sketch of the real steps",
                  }),
                  c.jsx("button", {
                    onClick: () => A(0),
                    className:
                      "rounded-full border border-line px-3 py-1 transition hover:text-ink",
                    children: "↺ replay",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}
function dx() {
  const r = [
    {
      icon: "keys",
      t: "Keyboard-first drawing",
      d: "Create, connect and travel through a diagram.",
      h: "#/docs/keyboard",
    },
    {
      icon: "organize",
      t: "Organize a mind map",
      d: "A deterministic layout planner with one-step undo.",
      h: "#/docs/organize",
    },
    {
      icon: "fit",
      t: "Fit & resize",
      d: "Shrink-wrap boxes around words; scale shape and text.",
      h: "#/docs/fit",
    },
    {
      icon: "pdf",
      t: "PDFs & file drop",
      d: "Crop a figure and drag it onto the board.",
      h: "#/docs/pdf",
    },
    {
      icon: "lock",
      t: "Privacy & permissions",
      d: "Exactly which permissions exist — and why.",
      h: "#/docs/privacy",
    },
    {
      icon: "map",
      t: "Shortcut map",
      d: "All 179 commands on a lit-up keyboard.",
      h: "#/docs/shortcuts",
    },
  ];
  return c.jsxs("section", {
    className: "relative mx-auto max-w-7xl px-4 pb-24 pt-20 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "mb-12 flex flex-wrap items-end justify-between gap-6",
        children: [
          c.jsxs("div", {
            children: [
              c.jsx(Zn, { n: "07", children: "documentation" }),
              c.jsxs("h2", {
                className:
                  "reveal font-serif text-[clamp(2.4rem,5vw,4.6rem)] leading-[1] tracking-[-0.03em]",
                style: { "--d": "80ms" },
                children: [
                  "Read the ",
                  c.jsx("em", {
                    className: "text-aurora pr-1",
                    children: "manual.",
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("a", {
            href: "#/docs",
            className:
              "reveal inline-flex items-center gap-2 rounded-xl bg-acc px-6 py-3.5 text-sm font-semibold text-void shadow-[0_0_40px_-10px_var(--a)] transition hover:scale-[1.02]",
            children: [
              "Open all docs ",
              c.jsx(de, { name: "arrow", size: 16 }),
            ],
          }),
        ],
      }),
      c.jsx("div", {
        className: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3",
        children: r.map((A, i) =>
          c.jsxs(
            "a",
            {
              href: A.h,
              className:
                "reveal glass group relative flex items-start gap-4 overflow-hidden rounded-3xl p-6 transition duration-500 hover:-translate-y-1 hover:border-acc/40",
              style: { "--d": `${i * 70}ms` },
              children: [
                c.jsx("span", {
                  className:
                    "grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-acc/10 text-acc ring-1 ring-acc/25 transition group-hover:bg-acc/20",
                  children: c.jsx(de, { name: A.icon, size: 20 }),
                }),
                c.jsxs("span", {
                  children: [
                    c.jsx("span", {
                      className:
                        "mb-1 block font-serif text-2xl tracking-tight",
                      children: A.t,
                    }),
                    c.jsx("span", {
                      className: "block text-sm leading-relaxed text-mute",
                      children: A.d,
                    }),
                  ],
                }),
                c.jsx(de, {
                  name: "arrowUR",
                  size: 16,
                  className:
                    "absolute right-5 top-5 text-mute opacity-0 transition group-hover:text-acc group-hover:opacity-100",
                }),
              ],
            },
            A.t,
          ),
        ),
      }),
    ],
  });
}
function fx() {
  return c.jsxs("footer", {
    className: "relative mt-10 overflow-hidden border-t border-line",
    children: [
      c.jsx("div", {
        className:
          "pointer-events-none absolute inset-x-0 bottom-[-0.18em] select-none text-center font-serif text-[clamp(6rem,24vw,22rem)] italic leading-none tracking-[-0.04em]",
        "aria-hidden": !0,
        style: {
          WebkitTextStroke: "1px color-mix(in srgb, var(--a) 30%, transparent)",
          color: "transparent",
          maskImage: "linear-gradient(to bottom, #000 20%, transparent 95%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, #000 20%, transparent 95%)",
        },
        children: "Revamped",
      }),
      c.jsxs("div", {
        className:
          "relative mx-auto grid max-w-7xl gap-12 px-5 pb-56 pt-16 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:pb-72",
        children: [
          c.jsxs("div", {
            children: [
              c.jsx("div", {
                className: "mb-3 font-serif text-3xl",
                children: "Excalidraw Revamped",
              }),
              c.jsx("p", {
                className: "max-w-xs text-sm leading-relaxed text-mute",
                children:
                  "Keyboard-first drawing. Files you own. An independent beta — it isn't affiliated with Excalidraw or Blankpaper, and it doesn't unlock paid Excalidraw features.",
              }),
            ],
          }),
          [
            {
              h: "Project",
              l: [
                ["Repository", Ll],
                ["Releases", ki],
                ["Report a bug", `${Ll}/issues/new/choose`],
                ["Third-party notices", "./notices/"],
              ],
            },
            {
              h: "Docs",
              l: [
                ["Install", "#/docs/install"],
                ["Keyboard", "#/docs/keyboard"],
                ["Privacy", "#/docs/privacy"],
              ],
            },
            {
              h: "Reference",
              l: [
                ["Shortcut map", "#/docs/shortcuts"],
                ["Build & verify", "#/docs/development"],
                ["Release notes", "#/docs/releases"],
              ],
            },
          ].map((r) =>
            c.jsxs(
              "div",
              {
                children: [
                  c.jsx("div", {
                    className:
                      "mb-4 font-mono text-[10px] uppercase tracking-[0.22em] text-acc",
                    children: r.h,
                  }),
                  c.jsx("ul", {
                    className: "space-y-2.5 text-sm",
                    children: r.l.map(([A, i]) =>
                      c.jsx(
                        "li",
                        {
                          children: c.jsx("a", {
                            href: i,
                            ...(i.startsWith("http")
                              ? { target: "_blank", rel: "noopener noreferrer" }
                              : {}),
                            className: "text-mute transition hover:text-ink",
                            children: A,
                          }),
                        },
                        A,
                      ),
                    ),
                  }),
                ],
              },
              r.h,
            ),
          ),
        ],
      }),
      c.jsx("div", {
        className:
          "relative border-t border-line px-5 py-5 text-center font-mono text-[11px] text-mute sm:px-8",
        children:
          "Independent project. Not affiliated with Excalidraw or Blankpaper.",
      }),
    ],
  });
}
function hx() {
  return c.jsxs("section", {
    className: "relative px-4 pt-28 sm:px-6 sm:pt-36",
    id: "top",
    children: [
      c.jsxs("div", {
        className: "mx-auto max-w-5xl text-center",
        children: [
          c.jsxs("a", {
            href: ki,
            target: "_blank",
            rel: "noopener noreferrer",
            className:
              "group inline-flex items-center gap-3 rounded-full border border-acc/30 bg-acc/[0.07] py-1.5 pl-2 pr-4 text-[12px] text-ink backdrop-blur transition hover:border-acc/60",
            style: { animation: "rise .8s ease both" },
            children: [
              c.jsxs("span", {
                className: "relative flex h-5 w-5 items-center justify-center",
                children: [
                  c.jsx("span", {
                    className:
                      "absolute inset-0 animate-ping rounded-full bg-acc/40",
                  }),
                  c.jsx("span", {
                    className: "relative h-2 w-2 rounded-full bg-acc",
                  }),
                ],
              }),
              c.jsx("span", {
                className: "whitespace-nowrap font-mono tracking-wide",
                children: "Excalidraw Revamped",
              }),
              c.jsx("span", { className: "h-3 w-px bg-line" }),
              c.jsxs("span", {
                className: "text-mute",
                children: [
                  "Desktop Chrome beta",
                  c.jsx("span", {
                    className: "hidden sm:inline",
                    children: " · Chrome extension",
                  }),
                ],
              }),
              c.jsx(de, {
                name: "arrow",
                size: 14,
                className: "text-acc transition group-hover:translate-x-0.5",
              }),
            ],
          }),
          c.jsxs("h1", {
            className:
              "mt-9 font-serif text-[clamp(2.9rem,8.6vw,7.6rem)] leading-[0.93] tracking-[-0.035em]",
            style: { animation: "rise 1s .08s ease both" },
            children: [
              "Keep your boards in a",
              " ",
              c.jsxs("span", {
                className: "relative inline-block",
                children: [
                  c.jsx("em", {
                    className: "text-aurora pr-1",
                    children: "folder",
                  }),
                  c.jsx("svg", {
                    className:
                      "scribble in pointer-events-none absolute -bottom-[0.14em] left-[-2%] h-[0.3em] w-[104%]",
                    viewBox: "0 0 300 30",
                    preserveAspectRatio: "none",
                    fill: "none",
                    style: { "--d": "1.1s" },
                    children: c.jsx(Dt, {
                      d: "M4 20 C 50 6, 100 26, 150 14 S 250 8, 296 16",
                      stroke: "var(--c)",
                      strokeWidth: 3.2,
                      roughness: 1.6,
                      seed: 14,
                      draw: !0,
                    }),
                  }),
                ],
              }),
              ",",
              c.jsx("br", {}),
              "not a pile of ",
              c.jsx("span", {
                className: "text-outline",
                children: "browser tabs",
              }),
              ".",
            ],
          }),
          c.jsxs("p", {
            className:
              "mx-auto mt-8 max-w-2xl text-balance text-[17px] leading-relaxed text-mute sm:text-lg",
            style: { animation: "rise 1s .2s ease both" },
            children: [
              "A Chrome extension that adds a ",
              c.jsx("b", {
                className: "font-medium text-ink",
                children: "local file explorer",
              }),
              " and ",
              c.jsx("b", {
                className: "font-medium text-ink",
                children: "keyboard-first navigation",
              }),
              " to excalidraw.com. Your drawings stay ordinary ",
              c.jsx("code", {
                className:
                  "rounded-md bg-acc/10 px-1.5 py-0.5 font-mono text-[0.85em] text-acc",
                children: ".excalidraw",
              }),
              " files.",
            ],
          }),
          c.jsxs("div", {
            className:
              "mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row",
            style: { animation: "rise 1s .32s ease both" },
            children: [
              c.jsxs("a", {
                href: "#/s/install",
                className:
                  "group relative inline-flex items-center gap-2.5 overflow-hidden rounded-2xl bg-acc px-7 py-4 text-[15px] font-semibold text-void shadow-[0_0_60px_-10px_var(--a)] transition hover:scale-[1.02]",
                children: [
                  c.jsx("span", {
                    className:
                      "absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition duration-1000 group-hover:translate-x-full",
                  }),
                  c.jsx(de, { name: "download", size: 18 }),
                  " Get the extension",
                ],
              }),
              c.jsxs("a", {
                href: "#/docs",
                className:
                  "inline-flex items-center gap-2.5 rounded-2xl border border-line bg-white/[0.03] px-7 py-4 text-[15px] font-medium text-ink backdrop-blur transition hover:border-acc/50 hover:bg-white/[0.06]",
                children: [
                  "Read the docs ",
                  c.jsx(de, { name: "arrow", size: 16, className: "text-acc" }),
                ],
              }),
            ],
          }),
          c.jsx("div", {
            className:
              "mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-mono text-[11px] text-mute",
            style: { animation: "rise 1s .42s ease both" },
            children: [
              "desktop Chrome 120+",
              "no account",
              "no server",
              "plain .excalidraw files",
            ].map((r) =>
              c.jsxs(
                "span",
                {
                  className: "inline-flex items-center gap-2",
                  children: [
                    c.jsx("span", { className: "h-1 w-1 rounded-full bg-acc" }),
                    r,
                  ],
                },
                r,
              ),
            ),
          }),
        ],
      }),
      c.jsxs("div", {
        className: "relative mx-auto mt-20 max-w-[1180px] sm:mt-24",
        style: { animation: "rise 1.1s .5s ease both" },
        children: [
          c.jsxs("div", {
            className:
              "pointer-events-none absolute -top-14 left-2 z-10 hidden items-end gap-2 lg:flex",
            children: [
              c.jsxs("span", {
                className:
                  "rotate-[-5deg] font-hand text-[26px] leading-none text-acc",
                children: [
                  "a working miniature —",
                  c.jsx("br", {}),
                  "hold ⌥ and arrow around",
                ],
              }),
              c.jsxs("svg", {
                width: "90",
                height: "64",
                viewBox: "0 0 90 64",
                fill: "none",
                className: "mb-[-26px] scribble in",
                children: [
                  c.jsx(Dt, {
                    d: "M4 8 C 30 4, 62 14, 74 48",
                    stroke: "var(--a)",
                    strokeWidth: 2,
                    seed: 2,
                    draw: !0,
                  }),
                  c.jsx(Dt, {
                    d: "M74 48 l-10 -8 M74 48 l-12 -2",
                    stroke: "var(--a)",
                    strokeWidth: 2,
                    seed: 5,
                    draw: !0,
                  }),
                ],
              }),
            ],
          }),
          c.jsx(K1, {}),
        ],
      }),
    ],
  });
}
function px() {
  const r = [
      "keyboard-first",
      "local-first",
      ".excalidraw",
      "no account",
      "organize in one undo",
      "fit shape to text",
      "PDF → canvas",
      "svg · png · pdf",
      "manifest v3",
      "172 checks passed",
      "split view",
      "files you own",
    ],
    A = [...r, ...r];
  return c.jsxs("div", {
    className: "relative mt-28 overflow-hidden border-y border-line py-5",
    "aria-hidden": !0,
    children: [
      c.jsx("div", {
        className:
          "pointer-events-none absolute inset-y-0 left-0 z-10 w-32 bg-gradient-to-r from-void to-transparent",
      }),
      c.jsx("div", {
        className:
          "pointer-events-none absolute inset-y-0 right-0 z-10 w-32 bg-gradient-to-l from-void to-transparent",
      }),
      c.jsx("div", {
        className:
          "flex w-max animate-marquee gap-10 whitespace-nowrap font-serif text-3xl italic text-mute/80 sm:text-4xl",
        children: A.map((i, s) =>
          c.jsxs(
            "span",
            {
              className: "flex items-center gap-10",
              children: [
                i,
                c.jsx("span", {
                  className: "font-sans text-lg not-italic text-acc",
                  children: "✦",
                }),
              ],
            },
            s,
          ),
        ),
      }),
    ],
  });
}
function mx() {
  const r = [
    {
      n: "01",
      icon: "keys",
      t: "Keyboard-first",
      d: "Create, connect and travel through a diagram without leaving the keys. Hold Alt, arrow through your ideas, press Ctrl + → to branch.",
    },
    {
      n: "02",
      icon: "folder",
      t: "Local-first",
      d: "A real explorer over a real folder — tabs, split view, favorites, templates, recovery. Nothing that needs an account or a server.",
    },
    {
      n: "03",
      icon: "files",
      t: "Files you own",
      d: "Boards are standard .excalidraw files. Rename them, sync them, version them — or open them in plain Excalidraw tomorrow.",
    },
  ];
  return c.jsxs("section", {
    id: "what",
    className: "relative mx-auto max-w-6xl px-5 py-36 sm:px-8",
    children: [
      c.jsx(Zn, { n: "01", children: "what it is" }),
      c.jsxs("p", {
        className:
          "reveal font-serif text-[clamp(1.9rem,5vw,4.2rem)] leading-[1.12] tracking-[-0.02em] text-ink/95",
        style: { "--d": "80ms" },
        children: [
          "Revamped adds a ",
          c.jsx("span", { className: "mk", children: "local file explorer" }),
          " and ",
          c.jsx("span", { className: "mk", children: "keyboard navigation" }),
          " to excalidraw.com. Your drawings are ",
          c.jsx("em", {
            className: "text-aurora pr-1",
            children: "ordinary files",
          }),
          ", so you can open them in the original editor — with or without us.",
        ],
      }),
      c.jsx("div", {
        className: "mt-20 grid gap-5 md:grid-cols-3",
        children: r.map((A, i) =>
          c.jsxs(
            "div",
            {
              className:
                "reveal glass group relative overflow-hidden rounded-[28px] p-7 transition duration-500 hover:-translate-y-1.5 hover:border-acc/40",
              style: { "--d": `${i * 110}ms` },
              children: [
                c.jsx("div", {
                  className:
                    "absolute -right-6 -top-8 font-serif text-[9rem] italic leading-none text-white/[0.03] transition duration-700 group-hover:text-acc/10",
                  children: A.n,
                }),
                c.jsx("span", {
                  className:
                    "relative mb-12 grid h-12 w-12 place-items-center rounded-2xl bg-acc/10 text-acc ring-1 ring-acc/30 transition group-hover:bg-acc/20 group-hover:shadow-[0_0_30px_-4px_var(--a)]",
                  children: c.jsx(de, { name: A.icon, size: 22 }),
                }),
                c.jsx("h3", {
                  className: "relative mb-3 font-serif text-3xl tracking-tight",
                  children: A.t,
                }),
                c.jsx("p", {
                  className: "relative text-[15px] leading-relaxed text-mute",
                  children: A.d,
                }),
              ],
            },
            A.n,
          ),
        ),
      }),
    ],
  });
}
function Va({
  className: r = "",
  title: A,
  tag: i,
  text: s,
  href: u,
  children: d,
  minH: h = 190,
}) {
  const f = L.useRef(null);
  return c.jsxs("div", {
    ref: f,
    onMouseMove: (m) => {
      const g = f.current.getBoundingClientRect();
      (f.current.style.setProperty("--x", `${m.clientX - g.left}px`),
        f.current.style.setProperty("--y", `${m.clientY - g.top}px`));
    },
    className: `reveal glass group relative flex flex-col overflow-hidden rounded-[28px] p-5 transition-colors duration-500 hover:border-acc/35 sm:p-6 ${r}`,
    children: [
      c.jsx("div", {
        className:
          "pointer-events-none absolute inset-0 opacity-0 transition duration-500 group-hover:opacity-100",
        style: {
          background:
            "radial-gradient(420px circle at var(--x, 50%) var(--y, 50%), color-mix(in srgb, var(--a) 13%, transparent), transparent 55%)",
        },
      }),
      c.jsx("div", {
        className: "relative flex flex-1 items-center",
        style: { minHeight: h },
        children: c.jsx("div", { className: "w-full", children: d }),
      }),
      c.jsxs("div", {
        className: "relative mt-4",
        children: [
          c.jsx("div", {
            className:
              "mb-2 font-mono text-[10px] uppercase tracking-[0.22em] text-acc",
            children: i,
          }),
          c.jsx("h3", {
            className:
              "mb-2 font-serif text-[1.75rem] leading-[1.1] tracking-tight",
            children: A,
          }),
          c.jsx("p", {
            className: "text-sm leading-relaxed text-mute",
            children: s,
          }),
          c.jsxs("a", {
            href: u,
            className:
              "mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-acc/90 transition hover:gap-2.5 hover:text-acc",
            children: [
              "Read the docs ",
              c.jsx(de, { name: "arrow", size: 14 }),
            ],
          }),
        ],
      }),
    ],
  });
}
function gx() {
  return c.jsxs("section", {
    id: "features",
    className: "relative mx-auto max-w-7xl px-4 py-24 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "mb-16 max-w-3xl",
        children: [
          c.jsx(Zn, { n: "03", children: "what changes" }),
          c.jsxs("h2", {
            className:
              "reveal font-serif text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.98] tracking-[-0.03em]",
            style: { "--d": "80ms" },
            children: [
              "Small tools for the ",
              c.jsx("em", {
                className: "text-aurora pr-1",
                children: "repeated chores",
              }),
              " of diagramming.",
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className: "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6",
        children: [
          c.jsx(Va, {
            className: "md:col-span-2 lg:col-span-3 lg:row-span-2",
            title: "A folder, not a pile of tabs",
            tag: "local workspace",
            text: "A collapsible explorer over a real folder you pick once. Nested boards, tabs that remember their place, favorites, templates, trash — and a reload that reopens exactly where you were.",
            href: "#/docs/explorer",
            minH: 300,
            children: c.jsx(W1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-3",
            title: "Never touch the mouse",
            tag: "keyboard-first",
            text: "Create a shape, branch a connected one, hop along arrows. Alt-arrows navigate; Ctrl-arrows grow the diagram.",
            href: "#/docs/keyboard",
            children: c.jsx(Z1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-3",
            title: "Organize, then Undo",
            tag: "mind-map planner",
            text: "One click lays out connected boxes — spokes, spacing, straighter arrows. Deterministic. Always a single undo step.",
            href: "#/docs/organize",
            children: c.jsx(G1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "Fit shape to text",
            tag: "Alt + Shift + E",
            text: "The box shrink-wraps its label. The font size never changes.",
            href: "#/docs/fit",
            children: c.jsx(Y1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "PDF → canvas",
            tag: "read-only pane",
            text: "Box a figure on a PDF, drag it onto the board as a plain PNG.",
            href: "#/docs/pdf",
            children: c.jsx(J1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "SVG, PNG, PDF",
            tag: "export drawing",
            text: "Pick the resolution, the padding and the background. Rendered locally.",
            href: "#/docs/export",
            children: c.jsx(I1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "Your palette",
            tag: "five + custom",
            text: "Re-tint the interface without touching one color in your drawing. Try it — it re-tints this page.",
            href: "#/docs/appearance",
            children: c.jsx(_1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "Split view",
            tag: "two panes, two files",
            text: "Drag the divider; each pane edits and saves its own board.",
            href: "#/docs/explorer",
            children: c.jsx($1, {}),
          }),
          c.jsx(Va, {
            className: "lg:col-span-2",
            title: "Never silently overwrites",
            tag: "safe saves",
            text: "Conflicts, permission loss and moved files all stop and ask — your canvas stays on screen.",
            href: "#/docs/recovery",
            children: c.jsx(ex, {}),
          }),
        ],
      }),
    ],
  });
}
function vx() {
  return c.jsxs(c.Fragment, {
    children: [
      c.jsx(hx, {}),
      c.jsx(px, {}),
      c.jsx(mx, {}),
      c.jsx(sx, {}),
      c.jsx(gx, {}),
      c.jsx(ix, {}),
      c.jsx(rx, {}),
      c.jsx(cx, {}),
      c.jsx(ux, {}),
      c.jsx(dx, {}),
    ],
  });
}
const xx = [
  { id: "all", label: "Everything" },
  { id: "canvas", label: "Canvas" },
  { id: "workspace", label: "Workspace" },
  { id: "native", label: "Native Excalidraw" },
];
function bx({ initialQuery: r = "" }) {
  const [A, i] = L.useState(r),
    [s, u] = L.useState("all");
  L.useEffect(() => i(r), [r]);
  const d = L.useMemo(() => {
      const f = A.toLowerCase().split(/\s+/).filter(Boolean);
      return Hl.filter(
        (m) =>
          (s === "all" || pi(m) === s) &&
          f.every((g) =>
            `${m.action} ${m.win ?? ""} ${m.mac ?? ""} ${m.sub ?? ""}`
              .toLowerCase()
              .includes(g),
          ),
      );
    }, [A, s]),
    h = L.useMemo(() => {
      const f = new Map();
      for (const m of d) {
        const g = m.sub ?? m.sec;
        f.set(g, [...(f.get(g) ?? []), m]);
      }
      return [...f.entries()];
    }, [d]);
  return c.jsxs("div", {
    children: [
      c.jsxs("div", {
        className: "prose-doc",
        children: [
          c.jsxs("p", {
            children: [
              "The defaults use ",
              c.jsx("b", { children: "Ctrl" }),
              " and ",
              c.jsx("b", { children: "Alt" }),
              " on Windows/Linux, and ",
              c.jsx("b", { children: "Command (⌘)" }),
              " and ",
              c.jsx("b", { children: "Option (⌥)" }),
              " on Mac. Everything below is parsed straight from the project's shortcut references — switch the platform in the top bar and every key re-labels itself.",
            ],
          }),
          c.jsxs("h2", {
            id: "layer-map",
            children: [
              c.jsx("a", {
                className: "anchor",
                href: "#/docs/shortcuts/layer-map",
                children: "#",
              }),
              "The layer map",
            ],
          }),
          c.jsxs("p", {
            children: [
              "Hold a modifier on your own keyboard — or click the chips — and every binding on that layer lights up. ",
              c.jsx("b", { children: "Canvas" }),
              " commands glow in the accent color, ",
              c.jsx("b", { children: "workspace" }),
              " commands in the secondary, and ",
              c.jsx("b", { children: "native Excalidraw" }),
              " keys in a cool white.",
            ],
          }),
        ],
      }),
      c.jsx("div", {
        className: "my-8 -mx-1 sm:mx-0",
        children: c.jsx(_p, { autoplay: !0 }),
      }),
      c.jsx("div", {
        className: "prose-doc",
        children: c.jsxs("h2", {
          id: "all-bindings",
          children: [
            c.jsx("a", {
              className: "anchor",
              href: "#/docs/shortcuts/all-bindings",
              children: "#",
            }),
            "All ",
            Hl.length,
            " commands",
          ],
        }),
      }),
      c.jsxs("div", {
        className:
          "sticky top-[84px] z-20 -mx-2 mb-6 flex flex-wrap items-center gap-3 rounded-2xl px-2 py-3 backdrop-blur-xl",
        style: { background: "color-mix(in srgb, var(--bg) 78%, transparent)" },
        children: [
          c.jsxs("label", {
            className:
              "glass flex min-w-[220px] flex-1 items-center gap-3 rounded-xl px-4 py-2.5 focus-within:border-acc/60",
            children: [
              c.jsx(de, { name: "search", size: 16, className: "text-mute" }),
              c.jsx("input", {
                value: A,
                onChange: (f) => i(f.target.value),
                placeholder: "Filter: “connect”, “alt k”, “⌘”, “zoom”…",
                className:
                  "w-full bg-transparent text-sm outline-none placeholder:text-mute/60",
                "aria-label": "Filter shortcuts",
              }),
              A &&
                c.jsx("button", {
                  onClick: () => i(""),
                  "aria-label": "Clear",
                  className: "text-mute hover:text-ink",
                  children: c.jsx(de, { name: "x", size: 14 }),
                }),
            ],
          }),
          c.jsx("div", {
            className: "flex flex-wrap gap-1.5",
            children: xx.map((f) =>
              c.jsx(
                "button",
                {
                  onClick: () => u(f.id),
                  className: `rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${s === f.id ? "border-acc/60 bg-acc/15 text-ink" : "border-line text-mute hover:text-ink"}`,
                  children: f.label,
                },
                f.id,
              ),
            ),
          }),
          c.jsxs("span", {
            className: "font-mono text-[11px] text-mute",
            children: [d.length, " shown"],
          }),
        ],
      }),
      h.length === 0 &&
        c.jsxs("p", {
          className: "py-16 text-center text-mute",
          children: [
            "No shortcut matches. The palette (",
            c.jsx(Rl, { win: "Ctrl + K" }),
            ") searches commands that have no default key, too.",
          ],
        }),
      c.jsx("div", {
        className: "space-y-8",
        children: h.map(([f, m]) =>
          c.jsxs(
            "section",
            {
              children: [
                c.jsxs("h3", {
                  className:
                    "mb-3 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.18em] text-acc",
                  children: [
                    f,
                    c.jsx("span", {
                      className:
                        "h-px flex-1 bg-gradient-to-r from-acc/30 to-transparent",
                    }),
                    c.jsx("span", {
                      className: "text-mute",
                      children: m.length,
                    }),
                  ],
                }),
                c.jsx("div", {
                  className:
                    "overflow-hidden rounded-2xl border border-line bg-white/[0.02]",
                  children: m.map((g, x) =>
                    c.jsxs(
                      "div",
                      {
                        className:
                          "flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-white/5 px-5 py-3 text-[15px] last:border-b-0 hover:bg-white/[0.03]",
                        children: [
                          c.jsxs("span", {
                            className: "flex items-center gap-2.5 text-ink/90",
                            children: [
                              c.jsx("i", {
                                className:
                                  "inline-block h-1.5 w-1.5 rounded-full",
                                style: {
                                  background:
                                    pi(g) === "canvas"
                                      ? "var(--a)"
                                      : pi(g) === "workspace"
                                        ? "var(--c)"
                                        : "color-mix(in srgb, var(--ink) 55%, var(--b))",
                                },
                              }),
                              g.action,
                              g.nat &&
                                c.jsx("span", {
                                  className:
                                    "rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-mute",
                                  children: "native only",
                                }),
                            ],
                          }),
                          c.jsx("span", {
                            className: "text-[15px]",
                            children: c.jsx(Rl, { win: g.win, mac: g.mac }),
                          }),
                        ],
                      },
                      x,
                    ),
                  ),
                }),
              ],
            },
            f,
          ),
        ),
      }),
      c.jsxs("div", {
        className: "prose-doc",
        children: [
          c.jsxs("blockquote", {
            children: [
              c.jsxs("p", {
                children: [
                  c.jsx("strong", { children: "Native only" }),
                  " marks eight protected defaults: the image picker and the clipboard actions. Use those original keys or the native editor controls — they can't be rebound or invoked through the Revamped palette.",
                ],
              }),
              c.jsxs("p", {
                children: [
                  "Some OS, browser or keyboard-layout shortcuts may never reach the page. Revamped refuses to assign ",
                  c.jsx("code", { children: "Ctrl + T" }),
                  ", ",
                  c.jsx("code", { children: "Ctrl + W" }),
                  ", ",
                  c.jsx("code", { children: "Ctrl + N" }),
                  ", ",
                  c.jsx("code", { children: "Ctrl + L" }),
                  ", ",
                  c.jsx("code", { children: "Ctrl + R" }),
                  ", ",
                  c.jsx("code", { children: "Alt + F4" }),
                  ", ",
                  c.jsx("code", { children: "F5" }),
                  ", ",
                  c.jsx("code", { children: "F11" }),
                  " and ",
                  c.jsx("code", { children: "F12" }),
                  "; that is the binder's list, not a complete list of system reservations.",
                ],
              }),
            ],
          }),
          c.jsxs("h2", {
            id: "customize",
            children: [
              c.jsx("a", {
                className: "anchor",
                href: "#/docs/shortcuts/customize",
                children: "#",
              }),
              "Customize keys",
            ],
          }),
          c.jsxs("p", {
            children: [
              "Open ",
              c.jsx("strong", { children: "Settings → Customize shortcuts" }),
              " or press ",
              c.jsx(Rl, { win: "Ctrl + /" }),
              ". Search for an action, activate its binding, then press a new chord, type it in the binding editor, or clear it. ",
              c.jsx("code", { children: "Esc" }),
              " cancels recording. The editor reports duplicate bindings and blocks known browser/system conflicts. ",
              c.jsx("strong", { children: "Restore all defaults" }),
              " resets the keymap, movement settings and text-fit settings together.",
            ],
          }),
          c.jsxs("p", {
            children: [
              "The ",
              Hl.length,
              " rows include both Revamped actions and commands delegated to the native editor — 12 of them with no default key, and eight native-only. Installed-release testing used headed Chromium on Linux; this list is not a claim that every shortcut was independently exercised on Windows or macOS.",
            ],
          }),
        ],
      }),
    ],
  });
}
function yp({ slug: r, onPick: A }) {
  return c.jsx("nav", {
    "aria-label": "Documentation",
    className: "space-y-7",
    children: qp.map((i) =>
      c.jsxs(
        "div",
        {
          children: [
            c.jsx("div", {
              className:
                "mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-mute/70",
              children: i,
            }),
            c.jsx("ul", {
              className: "space-y-0.5",
              children: Hn.filter((s) => s.group === i).map((s) => {
                const u = s.slug === r;
                return c.jsx(
                  "li",
                  {
                    children: c.jsxs("a", {
                      href: `#/docs/${s.slug}`,
                      onClick: A,
                      className: `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] transition ${u ? "bg-acc/12 text-ink" : "text-mute hover:bg-white/[0.04] hover:text-ink"}`,
                      "aria-current": u ? "page" : void 0,
                      children: [
                        u &&
                          c.jsx("span", {
                            className:
                              "absolute -left-px top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-acc shadow-[0_0_12px_var(--a)]",
                          }),
                        c.jsx(de, {
                          name: s.icon,
                          size: 16,
                          className: u
                            ? "text-acc"
                            : "opacity-60 group-hover:text-acc group-hover:opacity-100",
                        }),
                        s.title,
                      ],
                    }),
                  },
                  s.slug,
                );
              }),
            }),
          ],
        },
        i,
      ),
    ),
  });
}
function yx() {
  return c.jsxs("div", {
    className: "mx-auto max-w-6xl px-5 pb-32 pt-36 sm:px-8",
    children: [
      c.jsxs("div", {
        className: "relative mb-16 max-w-3xl",
        children: [
          c.jsxs("svg", {
            className:
              "pages-docs-orbit absolute -right-24 -top-8 -z-10 hidden h-72 w-72 opacity-40 md:block",
            viewBox: "0 0 200 200",
            fill: "none",
            style: { animation: "orbit 80s linear infinite" },
            children: [
              c.jsx(Dt, {
                d: "M100 20 A80 80 0 1 1 99.9 20",
                stroke: "var(--a)",
                strokeWidth: 1.2,
                roughness: 2,
                seed: 4,
              }),
              c.jsx(Dt, {
                d: "M100 50 A50 50 0 1 1 99.9 50",
                stroke: "var(--c)",
                strokeWidth: 1.2,
                roughness: 2,
                seed: 9,
              }),
            ],
          }),
          c.jsx("div", {
            className:
              "mb-5 font-mono text-[11px] uppercase tracking-[0.25em] text-acc",
            children: "Documentation · Field guide",
          }),
          c.jsxs("h1", {
            className:
              "font-serif text-6xl leading-[0.95] tracking-tight sm:text-8xl",
            children: [
              "Read the ",
              c.jsx("em", {
                className: "text-aurora pr-2",
                children: "manual",
              }),
            ],
          }),
          c.jsx("p", {
            className: "mt-6 max-w-xl text-lg leading-relaxed text-mute",
            children:
              "Everything the extension does, how to install it, what it will and won't touch, and every single key. Written from the project's own guides.",
          }),
          c.jsxs("div", {
            className: "mt-8 flex flex-wrap gap-3",
            children: [
              c.jsxs("a", {
                href: "#/docs/install",
                className:
                  "inline-flex items-center gap-2 rounded-xl bg-acc px-5 py-3 text-sm font-semibold text-void shadow-[0_0_40px_-8px_var(--a)] transition hover:brightness-110",
                children: [
                  "Quick start ",
                  c.jsx(de, { name: "arrow", size: 16 }),
                ],
              }),
              c.jsxs("a", {
                href: "#/docs/shortcuts",
                className:
                  "inline-flex items-center gap-2 rounded-xl border border-line px-5 py-3 text-sm font-medium text-ink transition hover:border-acc/50 hover:bg-white/5",
                children: [
                  c.jsx(de, { name: "map", size: 16, className: "text-acc" }),
                  " Shortcut map",
                ],
              }),
            ],
          }),
        ],
      }),
      c.jsx("div", {
        className: "space-y-14",
        children: qp.map((r) =>
          c.jsxs(
            "section",
            {
              children: [
                c.jsxs("h2", {
                  className:
                    "mb-5 flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.22em] text-mute",
                  children: [
                    r,
                    c.jsx("span", {
                      className:
                        "h-px flex-1 bg-gradient-to-r from-line to-transparent",
                    }),
                  ],
                }),
                c.jsx("div", {
                  className: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3",
                  children: Hn.filter((A) => A.group === r).map((A, i) =>
                    c.jsxs(
                      "a",
                      {
                        href: `#/docs/${A.slug}`,
                        className:
                          "reveal glass group relative overflow-hidden rounded-3xl p-6 transition duration-500 hover:-translate-y-1 hover:border-acc/40",
                        style: { "--d": `${i * 60}ms` },
                        children: [
                          c.jsx("div", {
                            className:
                              "pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-acc/10 blur-3xl transition duration-500 group-hover:bg-acc/25",
                          }),
                          c.jsx("span", {
                            className:
                              "mb-5 grid h-11 w-11 place-items-center rounded-2xl bg-acc/10 text-acc ring-1 ring-acc/25 transition group-hover:bg-acc/20",
                            children: c.jsx(de, { name: A.icon, size: 20 }),
                          }),
                          c.jsx("h3", {
                            className:
                              "mb-2 font-serif text-2xl tracking-tight",
                            children: A.title,
                          }),
                          c.jsx("p", {
                            className: "text-sm leading-relaxed text-mute",
                            children: A.blurb,
                          }),
                          c.jsx(de, {
                            name: "arrowUR",
                            size: 16,
                            className:
                              "absolute right-5 top-5 text-mute opacity-0 transition group-hover:text-acc group-hover:opacity-100",
                          }),
                        ],
                      },
                      A.slug,
                    ),
                  ),
                }),
              ],
            },
            r,
          ),
        ),
      }),
    ],
  });
}
function wx({ doc: r, route: A }) {
  const { platform: i, setPlatform: s } = QA(),
    u = r.slug === "shortcuts",
    d = L.useMemo(() => (r.md ? Yp(r.md, r.slug) : null), [r]),
    h = L.useMemo(
      () =>
        d?.headings ?? [
          { id: "layer-map", text: "The layer map", depth: 2 },
          { id: "all-bindings", text: "All bindings", depth: 2 },
          { id: "customize", text: "Customize keys", depth: 2 },
        ],
      [d],
    ),
    [f, m] = L.useState(""),
    [g, x] = L.useState(!1),
    k = L.useRef(null),
    y = Hn.findIndex((M) => M.slug === r.slug),
    w = Hn[y - 1],
    T = Hn[y + 1];
  return (
    L.useEffect(() => {
      const M = setTimeout(() => {
        A.anchor
          ? document.getElementById(A.anchor)?.scrollIntoView({
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
              block: "start",
            })
          : window.scrollTo({ top: 0 });
      }, 40);
      return () => clearTimeout(M);
    }, [r.slug, A.anchor]),
    L.useEffect(() => {
      const M = h.map((q) => document.getElementById(q.id)).filter(Boolean);
      if (!M.length || !("IntersectionObserver" in window)) return;
      const N = new IntersectionObserver(
        (q) => {
          const O = q
            .filter((Q) => Q.isIntersecting)
            .sort(
              (Q, F) => Q.boundingClientRect.top - F.boundingClientRect.top,
            );
          O[0] && m(O[0].target.id);
        },
        { rootMargin: "-90px 0px -65% 0px" },
      );
      return (M.forEach((q) => N.observe(q)), () => N.disconnect());
    }, [h, r.slug]),
    c.jsxs("div", {
      className:
        "mx-auto grid max-w-[88rem] gap-x-10 px-4 pb-32 pt-28 sm:px-8 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_220px]",
      children: [
        c.jsx("aside", {
          className:
            "sticky top-28 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto pb-10 pr-2 lg:block noscroll",
          children: c.jsx(yp, { slug: r.slug }),
        }),
        c.jsxs("article", {
          className: "min-w-0",
          children: [
            c.jsxs("button", {
              onClick: () => x((M) => !M),
              className:
                "glass mb-6 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm lg:hidden",
              children: [
                c.jsxs("span", {
                  className: "flex items-center gap-2",
                  children: [
                    c.jsx(de, {
                      name: "menu",
                      size: 16,
                      className: "text-acc",
                    }),
                    " Docs menu · ",
                    c.jsx("span", {
                      className: "text-mute",
                      children: r.title,
                    }),
                  ],
                }),
                c.jsx(de, { name: "chevronDown", size: 16 }),
              ],
            }),
            g &&
              c.jsx("div", {
                className: "glass mb-6 rounded-2xl p-3 lg:hidden",
                children: c.jsx(yp, { slug: r.slug, onPick: () => x(!1) }),
              }),
            c.jsxs("header", {
              className: "relative mb-10 border-b border-line pb-10",
              children: [
                c.jsxs("div", {
                  className:
                    "mb-5 flex flex-wrap items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-mute",
                  children: [
                    c.jsx("a", {
                      href: "#/docs",
                      className: "transition hover:text-acc",
                      children: "Docs",
                    }),
                    c.jsx(de, { name: "chevron", size: 12 }),
                    c.jsx("span", { className: "text-acc", children: r.group }),
                  ],
                }),
                c.jsx("h1", {
                  className:
                    "font-serif text-5xl leading-[1.02] tracking-tight sm:text-7xl",
                  children: r.title,
                }),
                c.jsx("p", {
                  className: "mt-5 max-w-2xl text-lg leading-relaxed text-mute",
                  children: r.blurb,
                }),
                c.jsxs("div", {
                  className: "mt-7 flex flex-wrap items-center gap-3 text-xs",
                  children: [
                    r.md &&
                      c.jsxs("span", {
                        className:
                          "inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 font-mono text-mute",
                        children: [
                          c.jsx(de, { name: "clock", size: 13 }),
                          " ",
                          u0(r.md),
                          " min read",
                        ],
                      }),
                    c.jsx("div", {
                      className:
                        "inline-flex rounded-full border border-line p-0.5 font-medium",
                      role: "group",
                      "aria-label": "Keyboard platform",
                      children: ["win", "mac"].map((M) =>
                        c.jsx(
                          "button",
                          {
                            onClick: () => s(M),
                            className: `rounded-full px-3 py-1 transition ${i === M ? "bg-acc/20 text-ink" : "text-mute hover:text-ink"}`,
                            children: M === "win" ? "Windows / Linux" : "Mac",
                          },
                          M,
                        ),
                      ),
                    }),
                    r.github &&
                      c.jsxs("a", {
                        href: r.github,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className:
                          "inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-mute transition hover:border-acc/40 hover:text-ink",
                        children: [
                          c.jsx(de, { name: "github", size: 13 }),
                          " Source on GitHub",
                        ],
                      }),
                  ],
                }),
              ],
            }),
            c.jsx(
              "div",
              {
                ref: k,
                style: { animation: "rise .5s ease both" },
                children: u
                  ? c.jsx(bx, { initialQuery: A.q })
                  : c.jsx("div", {
                      className: "prose-doc",
                      dangerouslySetInnerHTML: { __html: d.html },
                    }),
              },
              r.slug,
            ),
            c.jsxs("footer", {
              className: "mt-20 grid gap-4 sm:grid-cols-2",
              children: [
                w
                  ? c.jsxs("a", {
                      href: `#/docs/${w.slug}`,
                      className:
                        "glass group rounded-2xl p-5 transition hover:border-acc/40",
                      children: [
                        c.jsxs("div", {
                          className:
                            "mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-mute",
                          children: [
                            c.jsx(de, {
                              name: "arrow",
                              size: 12,
                              className: "rotate-180",
                            }),
                            " Previous",
                          ],
                        }),
                        c.jsx("div", {
                          className:
                            "font-serif text-2xl transition group-hover:text-acc",
                          children: w.title,
                        }),
                      ],
                    })
                  : c.jsx("span", {}),
                T &&
                  c.jsxs("a", {
                    href: `#/docs/${T.slug}`,
                    className:
                      "glass group rounded-2xl p-5 text-right transition hover:border-acc/40",
                    children: [
                      c.jsxs("div", {
                        className:
                          "mb-1 flex items-center justify-end gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-mute",
                        children: [
                          "Next ",
                          c.jsx(de, { name: "arrow", size: 12 }),
                        ],
                      }),
                      c.jsx("div", {
                        className:
                          "font-serif text-2xl transition group-hover:text-acc",
                        children: T.title,
                      }),
                    ],
                  }),
              ],
            }),
          ],
        }),
        c.jsxs("aside", {
          className:
            "sticky top-28 hidden max-h-[calc(100vh-8rem)] self-start xl:block",
          children: [
            c.jsx("div", {
              className:
                "mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-mute/70",
              children: "On this page",
            }),
            c.jsx("ul", {
              className: "relative space-y-1 border-l border-line",
              children: h.map((M) =>
                c.jsx(
                  "li",
                  {
                    children: c.jsx("a", {
                      href: `#/docs/${r.slug}/${M.id}`,
                      className: `-ml-px block border-l py-1 text-[13px] leading-snug transition ${M.depth === 3 ? "pl-7" : "pl-4"} ${f === M.id ? "border-acc text-ink" : "border-transparent text-mute hover:text-ink"}`,
                      children: M.text,
                    }),
                  },
                  M.id,
                ),
              ),
            }),
            c.jsxs("button", {
              onClick: () => EA(`#/docs/${r.slug}`),
              className:
                "mt-6 inline-flex items-center gap-1.5 font-mono text-[11px] text-mute transition hover:text-acc",
              children: [
                c.jsx(de, { name: "arrow", size: 12, className: "-rotate-90" }),
                " back to top",
              ],
            }),
          ],
        }),
      ],
    })
  );
}
function kx({ route: r }) {
  const A = c0(r.slug);
  return r.slug
    ? A
      ? c.jsx(wx, { doc: A, route: r })
      : c.jsxs("div", {
          className: "mx-auto max-w-xl px-6 pb-32 pt-48 text-center",
          children: [
            c.jsx("div", {
              className: "font-hand text-3xl text-acc",
              children: "lost in the margins…",
            }),
            c.jsx("h1", {
              className: "mt-4 font-serif text-6xl",
              children: "No such page",
            }),
            c.jsx("a", {
              href: "#/docs",
              className:
                "mt-8 inline-flex items-center gap-2 rounded-xl border border-line px-5 py-3 text-sm hover:border-acc/50",
              children: "Back to the docs",
            }),
          ],
        })
    : c.jsx(yx, {});
}
function Cx() {
  const r = Nv(),
    [A, i] = L.useState(!1);
  return (
    L.useEffect(() => {
      const s = (u) => {
        (u.ctrlKey || u.metaKey) &&
          !u.altKey &&
          u.key.toLowerCase() === "k" &&
          (u.preventDefault(), i((d) => !d));
      };
      return (
        window.addEventListener("keydown", s),
        () => window.removeEventListener("keydown", s)
      );
    }, []),
    L.useEffect(() => {
      if (r.name === "home") {
        const s = r.anchor,
          u = setTimeout(() => {
            s
              ? document.getElementById(s)?.scrollIntoView({
                  behavior: window.matchMedia(
                    "(prefers-reduced-motion: reduce)",
                  ).matches
                    ? "auto"
                    : "smooth",
                  block: "start",
                })
              : window.scrollTo({ top: 0 });
          }, 60);
        return () => clearTimeout(u);
      }
    }, [r]),
    L.useEffect(() => {
      const s = Array.from(document.querySelectorAll(".reveal:not(.in)"));
      if (!("IntersectionObserver" in window)) {
        s.forEach((d) => d.classList.add("in"));
        return;
      }
      const u = new IntersectionObserver(
        (d) => {
          for (const h of d)
            h.isIntersecting &&
              (h.target.classList.add("in"), u.unobserve(h.target));
        },
        { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
      );
      return (s.forEach((d) => u.observe(d)), () => u.disconnect());
    }, [r.name, r.name === "docs" ? r.slug : ""]),
    c.jsxs("div", {
      className: "relative min-h-screen",
      children: [
        c.jsx(Pv, {}),
        c.jsx("div", { className: "grain", "aria-hidden": !0 }),
        c.jsx(Gv, { route: r, openPalette: () => i(!0) }),
        c.jsxs("main", {
          id: "main-content",
          tabIndex: -1,
          className: "relative z-10",
          children: [
            r.name === "home" ? c.jsx(vx, {}) : c.jsx(kx, { route: r }),
            c.jsx(fx, {}),
          ],
        }),
        c.jsx(V1, { open: A, onClose: () => i(!1) }),
      ],
    })
  );
}
function zx() {
  return c.jsx(zv, { children: c.jsx(Cx, {}) });
}
bv.createRoot(document.getElementById("root")).render(
  c.jsx(L.StrictMode, { children: c.jsx(zx, {}) }),
);
