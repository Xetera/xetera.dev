import { useState } from "react";

type PartId =
  "header" | "grease" | "mlkem_hdr" | "mlkem" | "hybrid_x25519" | "x25519";

interface Part {
  id: PartId;
  label: string;
  short: string;
  bytes: number;
  classic?: boolean;
}

const PARTS: Part[] = [
  {
    id: "header",
    label: "Extension & list header",
    short: "hdr",
    bytes: 6,
    classic: true,
  },
  {
    id: "grease",
    label: "GREASE entry",
    short: "GREASE",
    bytes: 5,
    classic: true,
  },
  {
    id: "mlkem_hdr",
    label: "X25519MLKEM768 header",
    short: "hdr",
    bytes: 4,
  },
  {
    id: "mlkem",
    label: "ML-KEM-768 public key",
    short: "ML-KEM-768 · 1,184 B",
    bytes: 1184,
  },
  {
    id: "hybrid_x25519",
    label: "Hybrid X25519 key",
    short: "X25519",
    bytes: 32,
  },
  {
    id: "x25519",
    label: "Fallback X25519 entry",
    short: "X25519",
    bytes: 36,
    classic: true,
  },
];

const PQ_TOTAL = PARTS.reduce((sum, p) => sum + p.bytes, 0); // 1267
const CLASSIC_PARTS = PARTS.filter((p) => p.classic);
const CLASSIC_TOTAL = CLASSIC_PARTS.reduce((sum, p) => sum + p.bytes, 0); // 47

const STYLE = `
.ksb-root {
  --ksb-header: oklch(0.62 0.02 250 / 0.5);
  --ksb-grease: oklch(0.76 0.06 290 / 0.55);
  --ksb-mlkem-hdr: oklch(0.76 0.14 80 / 0.85);
  --ksb-mlkem: oklch(0.82 0.15 80 / 0.62);
  --ksb-hybrid-x25519: oklch(0.74 0.13 195 / 0.65);
  --ksb-x25519: oklch(0.72 0.12 240 / 0.58);
  --ksb-ring: var(--text-900);
  font-family: var(--font-family-sans);
}
html.dark .ksb-root {
  --ksb-header: oklch(0.46 0.02 250);
  --ksb-grease: oklch(0.5 0.07 290);
  --ksb-mlkem-hdr: oklch(0.66 0.13 75);
  --ksb-mlkem: oklch(0.58 0.12 75);
  --ksb-hybrid-x25519: oklch(0.54 0.1 195);
  --ksb-x25519: oklch(0.56 0.12 240);
}
.ksb-seg[data-part="header"] { background: var(--ksb-header); }
.ksb-seg[data-part="grease"] { background: var(--ksb-grease); }
.ksb-seg[data-part="mlkem_hdr"] { background: var(--ksb-mlkem-hdr); }
.ksb-seg[data-part="mlkem"] { background: var(--ksb-mlkem); }
.ksb-seg[data-part="hybrid_x25519"] { background: var(--ksb-hybrid-x25519); }
.ksb-seg[data-part="x25519"] { background: var(--ksb-x25519); }
.ksb-seg {
  transition: opacity 120ms ease, filter 120ms ease;
}
.ksb-root[data-active] .ksb-seg:not([data-highlighted]) {
  opacity: 0.35;
}
.ksb-seg[data-highlighted] {
  box-shadow: inset 0 0 0 1.5px var(--ksb-ring);
}
.ksb-row {
  transition: background-color 120ms ease, opacity 120ms ease;
}
.ksb-root[data-active] .ksb-row:not([data-highlighted]) {
  opacity: 0.55;
}
.ksb-row[data-highlighted] {
  background: var(--body-700, rgb(127 127 127 / 0.1));
}
`;

export function KeyShareBreakdown() {
  const [hovered, setHovered] = useState<PartId | null>(null);
  const [selected, setSelected] = useState<PartId | null>(null);
  const active = hovered ?? selected;

  const toggle = (id: PartId) => setSelected((cur) => (cur === id ? null : id));

  return (
    <div
      className="ksb-root not-prose flex flex-col gap-4 py-2 color-text-900"
      data-active={active ? "" : undefined}
    >
      <style>{STYLE}</style>

      {/* Proportional comparison bars (same 1,267 B scale) */}
      <div className="flex flex-col gap-3">
        {/* Classic bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between text-xs color-text-400 tabular-nums">
            <span className="font-medium color-text-700">
              Classic key_share (X25519)
            </span>
            <span>{CLASSIC_TOTAL} B</span>
          </div>
          <div className="flex h-7 w-full items-stretch rounded overflow-hidden bg-body-800/40">
            {CLASSIC_PARTS.map((part) => (
              <button
                key={part.id}
                type="button"
                className="ksb-seg h-full border-0 p-0 cursor-pointer shrink-0"
                data-part={part.id}
                data-highlighted={active === part.id ? "" : undefined}
                style={{
                  width: `${(part.bytes / PQ_TOTAL) * 100}%`,
                  minWidth: "2px",
                }}
                title={`${part.label} · ${part.bytes} B`}
                aria-label={`${part.label}: ${part.bytes} bytes`}
                onMouseEnter={() => setHovered(part.id)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => toggle(part.id)}
              />
            ))}
          </div>
        </div>

        {/* Post-quantum bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between text-xs color-text-400 tabular-nums">
            <span className="font-medium color-text-700">
              Post-quantum key_share (X25519MLKEM768)
            </span>
            <span>
              {PQ_TOTAL.toLocaleString("en-US")} B ·{" "}
              {(PQ_TOTAL / CLASSIC_TOTAL).toFixed(0)}× larger
            </span>
          </div>
          <div className="flex h-9 w-full items-stretch rounded overflow-hidden">
            {PARTS.map((part) => {
              const pct = (part.bytes / PQ_TOTAL) * 100;
              return (
                <button
                  key={part.id}
                  type="button"
                  className="ksb-seg h-full border-0 p-0 cursor-pointer flex items-center justify-center overflow-hidden text-xs font-medium color-text-900"
                  data-part={part.id}
                  data-highlighted={active === part.id ? "" : undefined}
                  style={{
                    width: `${pct}%`,
                    minWidth: part.bytes < 10 ? "3px" : undefined,
                  }}
                  title={`${part.label} · ${part.bytes.toLocaleString("en-US")} B`}
                  aria-label={`${part.label}: ${part.bytes} bytes`}
                  onMouseEnter={() => setHovered(part.id)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => toggle(part.id)}
                >
                  {pct > 25 && (
                    <span className="px-2 truncate tabular-nums">
                      {part.short}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Interactive breakdown list */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
        {PARTS.map((part) => {
          const pct = ((part.bytes / PQ_TOTAL) * 100).toFixed(1);
          return (
            <button
              key={part.id}
              type="button"
              className="ksb-row flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left border-0 bg-transparent cursor-pointer"
              data-highlighted={active === part.id ? "" : undefined}
              onMouseEnter={() => setHovered(part.id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => toggle(part.id)}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="ksb-seg w-2.5 h-2.5 rounded-xs shrink-0"
                  data-part={part.id}
                  data-highlighted={active === part.id ? "" : undefined}
                />
                <span className="truncate color-text-800 font-medium">
                  {part.label}
                </span>
              </span>
              <span className="shrink-0 font-mono tabular-nums color-text-500">
                {part.bytes.toLocaleString("en-US")} B
                <span className="color-text-400"> ({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
