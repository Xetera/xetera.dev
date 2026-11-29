import React, { useState } from "react";
import clsx from "clsx";

type Layer = 0 | 1 | 2;
type FieldKind = "rec" | "rest" | "keyshare" | "sni";
type Kind = "ip" | "tcp" | "payload" | FieldKind;

interface Field {
  kind: FieldKind;
  len: number;
  label: string;
  short?: string;
}

interface Block {
  kind: Kind;
  len: number;
  label: string;
  name: string;
  short: string;
  layer: Layer;
}

const MTU = 1500;
const IP_HDR = 20;
const TCP_HDR = 20;
const MSS = MTU - IP_HDR - TCP_HDR;
const FULL_PCT = 20;
const NAME_PCT = 5;

const LAYERS: { name: string; unit: string }[] = [
  { name: "IP", unit: "packet" },
  { name: "TCP", unit: "segment" },
  { name: "TLS", unit: "record" },
];

type Split = "field" | "extension";

interface Props {
  mlkem?: boolean;
  split?: Split;
}

function fieldsFor(mlkem: boolean, split: Split): Field[] {
  const keyshare: Field = mlkem
    ? { kind: "keyshare", len: 1267, label: "ML-KEM key share", short: "key" }
    : { kind: "keyshare", len: 42, label: "X25519 key share", short: "key" };
  const before = split === "extension" ? MSS - 5 - keyshare.len : 280;
  const after = 525 - before;
  return [
    { kind: "rec", len: 5, label: "TLS record header", short: "TLS" },
    { kind: "rest", len: before, label: "ClientHello fields", short: "fields" },
    keyshare,
    { kind: "sni", len: 25, label: "SNI" },
    { kind: "rest", len: after, label: "more fields", short: "fields" },
  ];
}

function cutAt(fields: Field[], at: number): string {
  let off = 0;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]!;
    const end = off + f.len;
    if (at === end) {
      const next = fields[i + 1];
      return next
        ? `cut between ${f.label} and ${next.label}`
        : `cut after ${f.label}`;
    }
    if (at > off && at < end) {
      return `cut inside ${f.label} · ${at - off} of ${f.len} B`;
    }
    off = end;
  }
  return "";
}

const STYLE = `
.pl-root {
  --pl-ip: oklch(0.62 0.02 250 / 0.55);
  --pl-tcp: oklch(0.62 0.02 250 / 0.4);
  --pl-rec: oklch(0.62 0.02 250 / 0.3);
  --pl-payload: oklch(0.72 0.12 240 / 0.14);
  --pl-rest: oklch(0.72 0.12 240 / 0.32);
  --pl-keyshare: oklch(0.82 0.15 80 / 0.62);
  --pl-sni: rgb(var(--brand-rgb-900) / 0.82);
  font-family: var(--font-family-sans);
}
html.dark .pl-root {
  --pl-ip: oklch(0.5 0.02 250);
  --pl-tcp: oklch(0.42 0.02 250);
  --pl-rec: oklch(0.36 0.02 250);
  --pl-payload: oklch(0.34 0.05 240);
  --pl-rest: oklch(0.46 0.1 240);
  --pl-keyshare: oklch(0.58 0.12 75);
  --pl-sni: rgb(var(--brand-rgb-900) / 0.95);
}
.pl-ip { background: var(--pl-ip); }
.pl-tcp { background: var(--pl-tcp); }
.pl-rec { background: var(--pl-rec); }
.pl-payload { background: var(--pl-payload); }
.pl-rest { background: var(--pl-rest); }
.pl-keyshare { background: var(--pl-keyshare); }
.pl-sni { background: var(--pl-sni); }
.pl-payload {
  background-image: repeating-linear-gradient(
    -45deg,
    transparent 0 6px,
    rgb(var(--brand-rgb-900) / 0.06) 6px 7px
  );
}
`;

function buildRows(fields: Field[], depth: Layer): Block[][] {
  const tlsLen = fields.reduce((n, f) => n + f.len, 0);
  const segs: { start: number; len: number }[] = [];
  for (let off = 0; off < tlsLen; off += MSS) {
    segs.push({ start: off, len: Math.min(MSS, tlsLen - off) });
  }

  return segs.map((seg) => {
    const blocks: Block[] = [
      {
        kind: "ip",
        len: IP_HDR,
        label: "IP header · 20 B",
        name: "IP",
        short: "IP",
        layer: 0,
      },
    ];
    if (depth === 0) {
      const len = TCP_HDR + seg.len;
      blocks.push({
        kind: "payload",
        len,
        label: "IP payload",
        name: "payload",
        short: "payload",
        layer: 0,
      });
      return blocks;
    }
    blocks.push({
      kind: "tcp",
      len: TCP_HDR,
      label: "TCP header · 20 B",
      name: "TCP",
      short: "TCP",
      layer: 1,
    });
    if (depth === 1) {
      blocks.push({
        kind: "payload",
        len: seg.len,
        label: "TCP payload",
        name: "payload",
        short: "payload",
        layer: 1,
      });
      return blocks;
    }
    let off = 0;
    for (const f of fields) {
      const a = Math.max(off, seg.start);
      const b = Math.min(off + f.len, seg.start + seg.len);
      if (a < b) {
        const startsHere = a === off;
        const endsHere = b === off + f.len;
        const prefix = startsHere ? "" : "… ";
        const suffix = endsHere ? "" : " …";
        const bytes =
          startsHere && endsHere
            ? ` · ${f.len} B`
            : ` · ${b - a} of ${f.len} B`;
        blocks.push({
          kind: f.kind,
          len: b - a,
          label:
            f.kind === "rec"
              ? `${f.label} · ${f.len} B`
              : `${prefix}${f.label}${bytes}${suffix}`,
          name: f.kind === "rec" ? f.short! : `${prefix}${f.label}${suffix}`,
          short: f.short ?? f.label,
          layer: 2,
        });
      }
      off += f.len;
    }
    return blocks;
  });
}

function minWidth(b: Block): string | undefined {
  if (b.kind === "ip" || b.kind === "tcp" || b.kind === "rec") return "2.25rem";
  if (b.kind === "sni" || b.kind === "keyshare") return "2.25rem";
  return undefined;
}

export function PacketLayers({ mlkem = false, split = "field" }: Props) {
  const [depth, setDepth] = useState<Layer>(split === "extension" ? 2 : 0);
  const fields = fieldsFor(mlkem, split);
  const rows = buildRows(fields, depth);

  const onBlockClick = (b: Block) => {
    if (b.kind === "payload") setDepth(Math.min(2, depth + 1) as Layer);
    else setDepth(b.layer);
  };

  return (
    <div className="pl-root not-prose flex flex-col gap-4 py-2 color-text-900">
      <style>{STYLE}</style>

      <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
        <div className="flex items-center gap-1 text-xs">
          {LAYERS.map((l, i) => (
            <React.Fragment key={l.name}>
              {i > 0 && <span className="color-text-300">›</span>}
              <button
                type="button"
                onClick={() => setDepth(i as Layer)}
                className={clsx(
                  "px-2 py-0.5 rounded",
                  i === depth
                    ? "bg-body-700 color-text-900 font-medium"
                    : "bg-transparent color-text-400 hover:bg-body-800",
                )}
              >
                {l.name} {l.unit}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {rows.map((blocks, i) => {
          const total = blocks.reduce((n, b) => n + b.len, 0);
          const payload = blocks.find((b) => b.kind === "payload");
          const cut = depth === 2 && i > 0 ? cutAt(fields, i * MSS) : "";
          return (
            <div key={i} className="flex flex-col gap-1">
              <div className="flex justify-between text-xs color-text-400 tabular-nums">
                <span>
                  packet {i + 1} · {total} B
                  {payload && ` · ${payload.name} ${payload.len} B`}
                </span>
                {i === 0 ? (
                  <span>MTU · {MTU} B</span>
                ) : (
                  cut && <span>{cut}</span>
                )}
              </div>
              <div className="w-full border-r border-dashed border-brand-900/60">
                <div
                  className="flex h-12 text-[13px] leading-none"
                  style={{ width: `${(total / MTU) * 100}%` }}
                >
                  {blocks.map((b, j) => {
                    const clickable = b.kind === "payload" || b.layer < depth;
                    const pct = (b.len / MTU) * 100;
                    return (
                      <button
                        key={j}
                        type="button"
                        title={b.label}
                        onClick={() => onBlockClick(b)}
                        disabled={!clickable}
                        className={clsx(
                          "pl-block relative flex items-center justify-center overflow-hidden border border-body-900/70 px-1 color-text-900 transition-[filter]",
                          `pl-${b.kind}`,
                          clickable
                            ? "cursor-pointer hover:brightness-110 dark:hover:brightness-125"
                            : "cursor-default",
                          j === 0 && "rounded-l",
                          j === blocks.length - 1 && "rounded-r",
                        )}
                        style={{
                          flexGrow: b.len,
                          flexBasis: 0,
                          minWidth: minWidth(b),
                        }}
                      >
                        <span className="truncate">
                          {pct >= FULL_PCT
                            ? b.label
                            : pct >= NAME_PCT
                              ? b.name
                              : b.short}
                        </span>
                        {b.kind === "payload" && b.len >= 400 && (
                          <span className="absolute right-2 text-[11px] color-text-400">
                            click to unwrap
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs color-text-400 m-0">
        Click a payload to expand its contents.
      </p>
    </div>
  );
}
