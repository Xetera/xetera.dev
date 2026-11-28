import React, { useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import {
  buildClientHello,
  DEFAULT_OPTIONS,
  DEFAULT_ORDER,
  shuffledOrder,
  type ExtensionId,
  type FieldKind,
  type Span,
} from "./model";

const COLS = 40;
const SNI_PREFIX = 9;
const LABEL_FONT = 0.8;
const CHAR_WIDTH = 0.46;

const KIND_LABEL: Record<FieldKind, string> = {
  header: "header",
  fixed: "fixed field",
  ext: "extension",
  sni: "extension",
  keyshare: "extension",
  grease: "extension",
};

const STYLE = `
.ch-explorer {
  --ch-header: oklch(0.62 0.02 250 / 0.5);
  --ch-fixed: oklch(0.62 0.02 250 / 0.24);
  --ch-ext: oklch(0.72 0.12 240 / 0.32);
  --ch-ext-alt: oklch(0.72 0.12 240 / 0.58);
  --ch-sni: rgb(var(--brand-rgb-900) / 0.82);
  --ch-keyshare: oklch(0.82 0.15 80 / 0.62);
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: 1fr min(50rem, 100%) 1fr;
  gap: 1.5rem 0;
  font-family: var(--font-family-sans);
}
.ch-main,
.ch-aside {
  grid-column: 2;
}
html.dark .ch-explorer {
  --ch-header: oklch(0.5 0.02 250);
  --ch-fixed: oklch(0.36 0.02 250);
  --ch-ext: oklch(0.46 0.1 240);
  --ch-ext-alt: oklch(0.56 0.12 240);
  --ch-sni: rgb(var(--brand-rgb-900) / 0.95);
  --ch-keyshare: oklch(0.58 0.12 75);
}
@media (min-width: 80rem) {
  .ch-explorer {
    gap: 0;
  }
  .ch-aside {
    grid-column: 3;
    padding-left: 2rem;
  }
}
.ch-grid text {
  font-size: ${LABEL_FONT}px;
  fill: var(--text-900);
  pointer-events: none;
  user-select: none;
}
.ch-grid text.ch-char {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.74px;
  font-weight: 500;
}
@media (max-width: 640px) {
  .ch-grid text { display: none; }
}
.ch-chip {
  touch-action: none;
}
.ch-grip {
  fill: currentColor;
}
.ch-chip:hover .ch-grip,
.ch-chip:focus-visible .ch-grip {
  color: var(--text-700);
}
.ch-chip[data-dragging="true"] {
  transform: scale(1.04);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.18);
  z-index: 10;
}
.ch-switch[aria-checked="true"] {
  background: var(--brand-900);
}
.ch-switch[aria-checked="true"] .ch-knob {
  transform: translateX(1rem);
}
`;

interface Run {
  x: number;
  y: number;
  w: number;
}

function spanPath(start: number, end: number): string {
  const r0 = Math.floor(start / COLS);
  const r1 = Math.floor((end - 1) / COLS);
  const x0 = start % COLS;
  const x1 = ((end - 1) % COLS) + 1;
  if (r0 === r1) {
    return `M${x0} ${r0}h${x1 - x0}v1h${x0 - x1}z`;
  }
  return `M${x0} ${r0}H${COLS}V${r1}H${x1}V${r1 + 1}H0V${r0 + 1}H${x0}z`;
}

function widestRun(start: number, end: number): Run {
  const r0 = Math.floor(start / COLS);
  const r1 = Math.floor((end - 1) / COLS);
  const x0 = start % COLS;
  const x1 = ((end - 1) % COLS) + 1;
  if (r0 === r1) {
    return { x: x0, y: r0 + 0.5, w: x1 - x0 };
  }
  const runs: Run[] = [
    { x: x0, y: r0 + 0.5, w: COLS - x0 },
    { x: 0, y: r1 + 0.5, w: x1 },
  ];
  if (r1 - r0 >= 2) {
    runs.push({ x: 0, y: (r0 + 1 + r1) / 2, w: COLS });
  }
  return runs.reduce((a, b) => (b.w > a.w ? b : a));
}

function chipTextClass(kind: FieldKind): string {
  if (kind === "sni") return "color-brand-900";
  if (kind === "keyshare") return "text-amber-700 dark:text-amber-300";
  return "color-text-900";
}

function fillFor(span: Span, extIndex: number): string {
  switch (span.kind) {
    case "header":
      return "var(--ch-header)";
    case "fixed":
      return "var(--ch-fixed)";
    case "sni":
      return "var(--ch-sni)";
    case "keyshare":
      return "var(--ch-keyshare)";
    default:
      return extIndex % 2 === 0 ? "var(--ch-ext)" : "var(--ch-ext-alt)";
  }
}

function hex4(n: number): string {
  return `0x${n.toString(16).padStart(4, "0")}`;
}

function sanitizeHost(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 63);
}

interface Props {
  mlkem?: boolean;
  controls?: boolean;
  extensions?: boolean;
}

export function ClientHelloExplorer({ mlkem: fixedMlkem, controls = false, extensions = false }: Props) {
  const uid = useId().replace(/:/g, "");
  const [host, setHost] = useState(DEFAULT_OPTIONS.host);
  const [mlkemState, setMlkem] = useState(DEFAULT_OPTIONS.mlkem);
  const mlkem = fixedMlkem ?? mlkemState;
  const [order, setOrder] = useState<readonly ExtensionId[]>(DEFAULT_ORDER);
  const [selected, setSelected] = useState<string>("server_name");
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState<ExtensionId | null>(null);

  const chipRefs = useRef(new Map<ExtensionId, HTMLButtonElement>());
  const dragRef = useRef<{ id: ExtensionId; x: number; y: number; moved: boolean } | null>(null);

  const layout = useMemo(() => buildClientHello({ host, mlkem, order }), [host, mlkem, order]);
  const rows = Math.ceil(layout.total / COLS);
  const activeId = hovered ?? selected;
  const active = layout.spans.find((s) => s.id === activeId) ?? null;

  let extIndex = -1;
  const drawn = layout.spans.map((span) => {
    if (span.start >= layout.extStart) extIndex += 1;
    const run = widestRun(span.start, span.end);
    const fits = span.kind !== "sni" && run.w >= 3 && span.label.length * CHAR_WIDTH <= run.w - 0.6;
    return { span, fill: fillFor(span, extIndex), run, fits };
  });

  function moveExtension(id: ExtensionId, delta: number) {
    setOrder((prev) => {
      const from = prev.indexOf(id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      next.splice(from, 1);
      next.splice(to, 0, id);
      return next;
    });
  }

  function onChipPointerDown(e: React.PointerEvent<HTMLButtonElement>, id: ExtensionId) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { id, x: e.clientX, y: e.clientY, moved: false };
  }

  function onChipPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const d = dragRef.current;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      d.moved = true;
      setDragging(d.id);
    }
    const px = e.clientX;
    const py = e.clientY;
    for (const [tid, el] of chipRefs.current) {
      if (tid === d.id) continue;
      const r = el.getBoundingClientRect();
      if (py < r.top || py > r.bottom || px < r.left || px > r.right) continue;
      const cx = (r.left + r.right) / 2;
      setOrder((prev) => {
        const from = prev.indexOf(d.id);
        const to = prev.indexOf(tid);
        if (from < 0 || to < 0 || from === to) return prev;
        if (from < to && px < cx) return prev;
        if (from > to && px > cx) return prev;
        const next = [...prev];
        next.splice(from, 1);
        next.splice(to, 0, d.id);
        return next;
      });
      break;
    }
  }

  function onChipPointerUp(id: ExtensionId) {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(null);
    if (d && !d.moved) setSelected(id);
  }

  function onChipKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, id: ExtensionId) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      moveExtension(id, -1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      moveExtension(id, 1);
    }
  }

  function reset() {
    setHost(DEFAULT_OPTIONS.host);
    setMlkem(DEFAULT_OPTIONS.mlkem);
    setOrder(DEFAULT_ORDER);
    setSelected("server_name");
  }

  const extensionSpans = drawn.filter((d) => d.span.start >= layout.extStart);

  return (
    <div className="ch-explorer not-prose w-full color-text-700">
      <style>{STYLE}</style>
      <div className="ch-main flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
          <label className="flex items-center gap-2">
            <span className="color-text-300">SNI</span>
            <input
              className="font-mono text-sm bg-body-800 border border-body-600 rounded px-2 py-1 w-44 color-text-900 outline-none focus:border-brand-900"
              value={host}
              onChange={(e) => setHost(sanitizeHost(e.target.value))}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          {fixedMlkem === undefined && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={mlkem}
                onClick={() => setMlkem((v) => !v)}
                className="ch-switch relative inline-flex h-5 w-9 shrink-0 rounded-full bg-body-500 transition-colors"
              >
                <span className="ch-knob absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-body-900 shadow transition-transform" />
              </button>
              <span className="color-text-300">ML-KEM key share</span>
            </label>
          )}
          {controls && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOrder((o) => shuffledOrder(o))}
                className="px-2.5 py-1 rounded border border-body-600 bg-body-800 hover:bg-body-700 color-text-700"
              >
                Shuffle
              </button>
              <button
                type="button"
                onClick={reset}
                className="px-2.5 py-1 rounded border border-body-600 bg-body-800 hover:bg-body-700 color-text-700"
              >
                Reset
              </button>
            </div>
          )}
          <span className="ml-auto font-mono tabular-nums color-text-300">
            {layout.total.toLocaleString("en-US")} bytes
          </span>
        </div>

        {extensions && (
          <>
            <div className="flex items-baseline justify-between gap-3 text-xs color-text-200">
              <span>Extensions</span>
              <span>drag to reorder</span>
            </div>
            <ol className="flex flex-wrap gap-1.5 list-none m-0 p-0 -mt-2" aria-label="Extensions, drag or use arrow keys to reorder">
              {extensionSpans.map(({ span }) => {
                const id = span.id as ExtensionId;
                const isActive = activeId === span.id;
                return (
                  <li key={id} className="m-0 p-0">
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) chipRefs.current.set(id, el);
                        else chipRefs.current.delete(id);
                      }}
                      data-dragging={dragging === id}
                      className={[
                        "ch-chip relative flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded border text-xs cursor-grab active:cursor-grabbing transition-shadow select-none",
                        isActive ? "border-text-900 bg-body-700" : "border-body-600 bg-body-800 hover:border-body-400",
                      ].join(" ")}
                      onPointerDown={(e) => onChipPointerDown(e, id)}
                      onPointerMove={onChipPointerMove}
                      onPointerUp={() => onChipPointerUp(id)}
                      onPointerCancel={() => onChipPointerUp(id)}
                      onClick={(e) => {
                        if (e.detail === 0) setSelected(id);
                      }}
                      onKeyDown={(e) => onChipKeyDown(e, id)}
                      onMouseEnter={() => setHovered(id)}
                      onMouseLeave={() => setHovered(null)}
                      aria-pressed={selected === id}
                    >
                      <svg className="ch-grip w-2.5 h-3 shrink-0 color-text-100" viewBox="0 0 10 12" aria-hidden="true">
                        <circle cx="3" cy="2" r="1.2" />
                        <circle cx="7" cy="2" r="1.2" />
                        <circle cx="3" cy="6" r="1.2" />
                        <circle cx="7" cy="6" r="1.2" />
                        <circle cx="3" cy="10" r="1.2" />
                        <circle cx="7" cy="10" r="1.2" />
                      </svg>
                      <span className={clsx("font-mono", chipTextClass(span.kind))}>{span.label}</span>
                      <span className="font-mono tabular-nums color-text-100">{span.end - span.start}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </>
        )}

        <svg
          className="ch-grid w-full h-auto block"
          viewBox={`0 0 ${COLS} ${rows}`}
          role="img"
          aria-label={`ClientHello of ${layout.total} bytes drawn as ${rows} rows of ${COLS} bytes`}
        >
          <defs>
            <pattern id={`${uid}-bytes`} width="1" height="1" patternUnits="userSpaceOnUse">
              <path d="M1 0V1H0" fill="none" stroke="var(--body-900)" strokeWidth="0.08" strokeOpacity="0.7" />
            </pattern>
            <pattern
              id={`${uid}-hatch`}
              width="0.5"
              height="0.5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="0.5" stroke="var(--text-900)" strokeWidth="0.12" strokeOpacity="0.35" />
            </pattern>
          </defs>
          {drawn.map(({ span, fill, run, fits }) => {
            const d = spanPath(span.start, span.end);
            return (
              <g
                key={span.id}
                onMouseEnter={() => setHovered(span.id)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setSelected(span.id)}
                className="cursor-pointer"
              >
                <title>{`${span.name} · ${span.end - span.start} B`}</title>
                <path d={d} fill={fill} stroke="var(--body-900)" strokeWidth="0.16" strokeLinejoin="round" />
                <path d={d} fill={`url(#${uid}-bytes)`} />
                {span.kind === "grease" && <path d={d} fill={`url(#${uid}-hatch)`} />}
                {fits && (
                  <text x={run.x + run.w / 2} y={run.y} textAnchor="middle" dominantBaseline="central">
                    {span.label}
                  </text>
                )}
                {span.kind === "sni" &&
                  Array.from(host, (ch, i) => {
                    const pos = span.start + SNI_PREFIX + i;
                    return (
                      <text
                        key={i}
                        className="ch-char"
                        x={(pos % COLS) + 0.5}
                        y={Math.floor(pos / COLS) + 0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {ch}
                      </text>
                    );
                  })}
              </g>
            );
          })}
          {active && (
            <path
              d={spanPath(active.start, active.end)}
              fill="none"
              stroke="var(--text-900)"
              strokeWidth="0.22"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}
        </svg>

        <ul className="flex flex-wrap gap-x-4 gap-y-1 list-none m-0 p-0 text-xs color-text-300">
          {(
            [
              ["header", "headers"],
              ["fixed", "fixed fields"],
              ["ext", "extensions"],
              ["sni", "server_name"],
              ["keyshare", "key_share"],
            ] as Array<[FieldKind, string]>
          ).map(([kind, label]) => (
            <li key={kind} className="flex items-center gap-1.5 m-0 p-0">
              <span
                className="inline-block w-3 h-3 rounded-sm"
                style={{ background: fillFor({ kind } as Span, 1) }}
                aria-hidden="true"
              />
              {label}
            </li>
          ))}
          <li className="flex items-center gap-1.5 m-0 p-0">
            <span
              className="inline-block w-3 h-3 rounded-sm"
              style={{
                background:
                  "repeating-linear-gradient(45deg, var(--ch-ext) 0 2px, var(--text-300) 2px 3px)",
              }}
              aria-hidden="true"
            />
            GREASE
          </li>
        </ul>
      </div>

      <aside className="ch-aside min-w-0 xl:max-w-[18rem] text-sm" aria-live="polite">
        {active && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-body-600 bg-body-800 p-4 xl:border-0 xl:bg-transparent xl:p-0">
            <div className="flex items-center justify-between gap-3">
              <span
                className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide color-text-900"
                style={{ background: fillFor(active, 1) }}
              >
                {KIND_LABEL[active.kind]}
              </span>
              {active.code !== undefined && (
                <span className="font-mono text-xs color-text-200">{hex4(active.code)}</span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h3 className="m-0 font-mono text-base font-medium color-text-900 break-words">{active.name}</h3>
              <span className="font-mono tabular-nums text-xs color-text-300">{active.end - active.start} B</span>
            </div>
            <p className="m-0 leading-relaxed color-text-500">{active.summary}</p>
            {active.link && (
              <a
                className="text-xs color-brand-500 hover:underline"
                href={active.link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {active.link.title}
              </a>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
