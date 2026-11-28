import React, { useEffect, useRef, useState } from "react";
import { FaDiscord } from "react-icons/fa";

const HOLD = 1.3;
const NODE_W = 120;
const NODE_H = 56;

const HOST = "discord.com";
const REAL_IP = "162.159.135.232";
const FAKE_IP = "195.175.254.2";
const RESOLVER_IP = "8.8.8.8";

export type Mode = "resolver" | "hijack";
type Tone = "query" | "forged" | "request" | "note";
type NodeId = "client" | "isp" | "resolver" | "discord" | "blockpage";

interface Point {
  x: number;
  y: number;
}

interface Layout {
  w: Record<Mode, number>;
  h: number;
  wideNode: number;
  nodes: Record<NodeId, Point>;
}

const WIDE: Layout = {
  w: { resolver: 520, hijack: 760 },
  h: 300,
  wideNode: 150,
  nodes: {
    client: { x: 100, y: 100 },
    isp: { x: 380, y: 100 },
    resolver: { x: 660, y: 100 },
    discord: { x: 100, y: 245 },
    blockpage: { x: 380, y: 245 },
  },
};

const TALL: Layout = {
  w: { resolver: 360, hijack: 360 },
  h: 560,
  wideNode: 140,
  nodes: {
    client: { x: 180, y: 64 },
    isp: { x: 180, y: 214 },
    resolver: { x: 82, y: 364 },
    discord: { x: 278, y: 364 },
    blockpage: { x: 180, y: 504 },
  },
};

interface Packet {
  label: string;
  tone: Tone;
  path: NodeId[];
}

interface Step {
  id: string;
  duration: number;
  packets?: Packet[];
  highlight?: "isp" | "blockpage";
  answered?: boolean;
  blocked?: boolean;
  log: { from: string; to?: string; via?: string; msg: string; tone: Tone };
}

const QUERY: Packet = { label: `A? ${HOST}`, tone: "query", path: ["client", "isp"] };
const FORGED: Packet = { label: `A ${FAKE_IP}`, tone: "forged", path: ["isp", "client"] };
const CONNECT: Packet = { label: `SYN ${FAKE_IP}`, tone: "request", path: ["client", "isp", "blockpage"] };

const ACCEPT: Step = {
  id: "accept",
  duration: 0,
  answered: true,
  log: { from: "Client", msg: `${HOST} = ${FAKE_IP}`, tone: "note" },
};

const CONNECT_STEP: Step = {
  id: "connect",
  duration: 1.2,
  highlight: "blockpage",
  blocked: true,
  packets: [CONNECT],
  log: { from: "Client", to: FAKE_IP, msg: "SYN :443", tone: "request" },
};

const STEPS: Record<Mode, Step[]> = {
  resolver: [
    {
      id: "query",
      duration: 0.9,
      packets: [QUERY],
      log: { from: "Client", to: "ISP DNS", msg: `A? ${HOST}`, tone: "query" },
    },
    {
      id: "match",
      duration: 0.4,
      highlight: "isp",
      log: { from: "ISP DNS", msg: `${HOST} ∈ blocklist`, tone: "note" },
    },
    {
      id: "answer",
      duration: 0.9,
      highlight: "isp",
      packets: [FORGED],
      log: { from: "ISP DNS", to: "Client", msg: `A ${FAKE_IP}`, tone: "forged" },
    },
    ACCEPT,
    CONNECT_STEP,
  ],
  hijack: [
    {
      id: "query",
      duration: 0.9,
      packets: [QUERY],
      log: { from: "Client", to: RESOLVER_IP, msg: `A? ${HOST}`, tone: "query" },
    },
    {
      id: "hijack",
      duration: 0.4,
      highlight: "isp",
      log: { from: "ISP", msg: `intercepts ${RESOLVER_IP}:53`, tone: "note" },
    },
    {
      id: "answer",
      duration: 0.9,
      highlight: "isp",
      packets: [FORGED],
      log: { from: "ISP", to: "Client", via: `src ${RESOLVER_IP}`, msg: `A ${FAKE_IP}`, tone: "forged" },
    },
    ACCEPT,
    CONNECT_STEP,
  ],
};

const STYLE = `
.dns-poison {
  --dns-query: var(--text-200);
  --dns-forged: var(--brand-900);
  --dns-node: var(--body-800);
  --dns-node-border: var(--body-400);
  --dns-wire: var(--body-500);
  font-family: var(--font-family-sans);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}
.dns-poison .dns-wide { display: none; }
.dns-poison .dns-tall { display: block; max-width: 24rem; margin: 0 auto; }
@media (min-width: 40rem) {
  .dns-poison .dns-wide { display: block; }
  .dns-poison .dns-tall { display: none; }
}
@media (min-width: 64rem) {
  .dns-poison {
    grid-template-columns: minmax(0, 1fr) 22rem;
    grid-template-rows: auto 1fr;
    column-gap: 1.5rem;
    align-items: start;
  }
  .dns-poison > .dns-controls {
    grid-column: 2;
    grid-row: 1;
    justify-content: flex-start;
  }
  .dns-poison > svg {
    grid-column: 1;
    grid-row: 1 / 3;
  }
  .dns-poison > .dns-log {
    grid-column: 2;
    grid-row: 2;
  }
}
.dns-poison .mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.dns-poison .log-row[aria-current="step"] {
  background: var(--body-700);
}
.dns-poison .log-row[data-future="true"] {
  opacity: 0.35;
}
`;

function pointAlong(path: Point[], k: number): Point {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y));
  const total = lengths.reduce((a, b) => a + b, 0);
  let remaining = k * total;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i]!;
    if (remaining <= len || i === lengths.length - 1) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const f = len === 0 ? 1 : Math.min(1, remaining / len);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    remaining -= len;
  }
  return path[path.length - 1]!;
}

function ease(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

function Node({
  at,
  label,
  sub,
  active,
  dim,
  width = NODE_W,
  height = NODE_H,
  tone,
  icon,
}: {
  at: Point;
  label: string;
  sub?: string;
  active?: boolean;
  dim?: boolean;
  width?: number;
  height?: number;
  tone?: "forged";
  icon?: React.ReactNode;
}) {
  const stroke = active ? (tone === "forged" ? "var(--dns-forged)" : "var(--text-900)") : "var(--dns-node-border)";
  const labelY = sub ? at.y - 8 : at.y;
  const labelX = icon ? at.x + 11 : at.x;
  return (
    <g opacity={dim ? 0.4 : 1}>
      <rect
        x={at.x - width / 2}
        y={at.y - height / 2}
        width={width}
        height={height}
        rx={10}
        fill="var(--dns-node)"
        stroke={stroke}
        strokeWidth={active ? 2 : 1.25}
      />
      {icon && (
        <g transform={`translate(${at.x - 46} ${labelY - 9})`} fill="var(--text-900)">
          {icon}
        </g>
      )}
      <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={600} fill="var(--text-900)">
        {label}
      </text>
      {sub && (
        <text x={at.x} y={at.y + 12} textAnchor="middle" dominantBaseline="central" fontSize={11.5} className="mono" fill="var(--text-300)">
          {sub}
        </text>
      )}
    </g>
  );
}

function Chip({ at, label, tone, opacity }: { at: Point; label: string; tone: Tone; opacity: number }) {
  const width = label.length * 7.3 + 20;
  const fill = tone === "forged" ? "var(--dns-forged)" : "var(--dns-node)";
  const stroke = tone === "forged" ? "none" : "var(--dns-query)";
  const color = tone === "forged" ? "#fff" : "var(--text-900)";
  return (
    <g transform={`translate(${at.x} ${at.y})`} opacity={opacity}>
      <rect x={-width / 2} y={-13} width={width} height={26} rx={13} fill={fill} stroke={stroke} strokeWidth={1.25} />
      <text textAnchor="middle" dominantBaseline="central" fontSize={12} className="mono" fill={color}>
        {label}
      </text>
    </g>
  );
}

function toneColor(tone: Tone): string {
  switch (tone) {
    case "forged":
      return "var(--dns-forged)";
    case "note":
      return "var(--text-100)";
    default:
      return "var(--text-300)";
  }
}

interface Scene {
  mode: Mode;
  step: Step;
  k: number;
  done: boolean;
  answered: boolean;
  blocked: boolean;
  requesting: boolean;
}

function Diagram({ layout, scene, className }: { layout: Layout; scene: Scene; className: string }) {
  const n = layout.nodes;
  const hijacked = scene.mode === "hijack";
  const highlight = scene.step.highlight;
  const wire = (a: Point, b: Point, dashed: boolean, opacity = 1) => (
    <line
      x1={a.x}
      y1={a.y}
      x2={b.x}
      y2={b.y}
      stroke="var(--dns-wire)"
      strokeWidth={2}
      strokeDasharray={dashed ? "3 7" : undefined}
      opacity={opacity}
    />
  );
  return (
    <svg
      viewBox={`0 0 ${layout.w[scene.mode]} ${layout.h}`}
      className={`${className} w-full h-auto`}
      role="img"
      aria-label={
        hijacked
          ? "A DNS query addressed to 8.8.8.8 is intercepted by the ISP, which answers in the resolver's name with the block page address. Discord's real address is never reached."
          : "A DNS query to the ISP's own resolver is answered with the block page address, and the client connects to it instead of Discord."
      }
    >
      {wire(n.client, n.isp, false)}
      {hijacked && wire(n.isp, n.resolver, true, 0.6)}
      {wire(n.isp, n.discord, true, 0.6)}
      {wire(n.isp, n.blockpage, !scene.requesting)}

      {!scene.done &&
        scene.step.packets?.map((p, i) => (
          <Chip
            key={i}
            at={pointAlong(p.path.map((id) => n[id]), scene.k)}
            label={p.label}
            tone={p.tone}
            opacity={Math.max(0, Math.min(1, Math.min(scene.k, 1 - scene.k) / 0.12))}
          />
        ))}

      <Node at={n.client} label="Client" />
      <Node
        at={n.isp}
        label={hijacked ? "ISP" : "ISP DNS"}
        sub={hijacked ? undefined : "from DHCP"}
        active={highlight === "isp"}
        tone="forged"
      />
      {hijacked && <Node at={n.resolver} label="Resolver" sub={RESOLVER_IP} dim />}
      <Node at={n.discord} label="Discord" sub={REAL_IP} width={layout.wideNode} icon={<FaDiscord width={18} height={18} />} />
      <Node
        at={n.blockpage}
        label="Block page"
        sub={FAKE_IP}
        width={layout.wideNode}
        height={52}
        active={highlight === "blockpage" || scene.blocked}
        tone="forged"
      />

      <text
        x={n.client.x}
        y={n.client.y - NODE_H / 2 - 18}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={12}
        className="mono"
        fill={scene.answered ? "var(--dns-forged)" : "var(--text-300)"}
      >
        {HOST} = {scene.answered ? FAKE_IP : "?"}
      </text>
    </svg>
  );
}

interface Playhead {
  step: number;
  t: number;
  playing: boolean;
  hold: number;
  single: boolean;
}

export function DnsPoisoning({ mode }: { mode: Mode }) {
  const [head, setHead] = useState<Playhead>({ step: 0, t: 0, playing: false, hold: HOLD, single: false });
  const frame = useRef<number | null>(null);
  const last = useRef<number | null>(null);
  const reduced = useRef(false);

  const steps = STEPS[mode];
  const current = steps[head.step]!;
  const done = head.t >= current.duration;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    if (!head.playing) {
      last.current = null;
      return;
    }
    const tick = (now: number) => {
      if (last.current !== null) {
        const dt = Math.min(0.1, (now - last.current) / 1000);
        setHead((h) => {
          const step = STEPS[mode][h.step]!;
          if (h.t < step.duration) {
            return { ...h, t: Math.min(step.duration, h.t + dt) };
          }
          if (h.single) {
            return { ...h, playing: false };
          }
          if (h.hold > 0) {
            return { ...h, hold: h.hold - dt };
          }
          if (h.step + 1 >= STEPS[mode].length) {
            return { ...h, playing: false };
          }
          return { step: h.step + 1, t: 0, playing: true, hold: HOLD, single: false };
        });
      }
      last.current = now;
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [head.playing, mode]);

  function jump(step: number) {
    const target = STEPS[mode][step]!;
    setHead({ step, t: target.duration, playing: false, hold: HOLD, single: false });
  }

  function next() {
    if (!done) {
      if (head.t === 0 && !head.playing && !reduced.current) {
        setHead({ step: head.step, t: 0, playing: true, hold: HOLD, single: true });
      } else {
        jump(head.step);
      }
      return;
    }
    if (head.step + 1 >= steps.length) return;
    if (reduced.current) {
      jump(head.step + 1);
      return;
    }
    setHead({ step: head.step + 1, t: 0, playing: true, hold: HOLD, single: true });
  }

  function prev() {
    if (head.step === 0) {
      setHead({ step: 0, t: 0, playing: false, hold: HOLD, single: false });
      return;
    }
    jump(head.step - 1);
  }

  function togglePlay() {
    if (head.playing) {
      setHead((h) => ({ ...h, playing: false }));
      return;
    }
    const atEnd = head.step + 1 >= steps.length && done;
    if (atEnd) {
      setHead({ step: 0, t: 0, playing: true, hold: HOLD, single: false });
    } else {
      setHead((h) => ({ ...h, playing: true, single: false }));
    }
  }

  const reached = (flag: "answered" | "blocked") =>
    steps.some((s, i) => s[flag] && (i < head.step || (i === head.step && done)));

  const scene: Scene = {
    mode,
    step: current,
    k: current.duration === 0 ? 1 : ease(Math.min(1, head.t / current.duration)),
    done,
    answered: reached("answered"),
    blocked: reached("blocked"),
    requesting: steps.findIndex((s) => s.id === "connect") <= head.step,
  };

  return (
    <div className="dns-poison not-prose w-full color-text-700">
      <style>{STYLE}</style>

      <div className="dns-controls flex flex-wrap items-center justify-end gap-3 text-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={head.step === 0 && head.t === 0}
            className="px-2.5 py-1 rounded border border-body-600 bg-body-800 hover:bg-body-700 color-text-700 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={togglePlay}
            className="px-2.5 py-1 rounded border border-body-600 bg-body-800 hover:bg-body-700 color-text-700 w-16"
          >
            {head.playing && !head.single ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={head.step + 1 >= steps.length && done}
            className="px-2.5 py-1 rounded border border-body-600 bg-body-800 hover:bg-body-700 color-text-700 disabled:opacity-40"
          >
            Next
          </button>
          <span className="mono tabular-nums color-text-300 w-12 text-right">
            {head.step + 1}/{steps.length}
          </span>
        </div>
      </div>

      <Diagram layout={WIDE} scene={scene} className="dns-wide" />
      <Diagram layout={TALL} scene={scene} className="dns-tall" />

      <ol className="dns-log flex flex-col gap-0.5 list-none m-0 p-0 text-sm min-w-0" aria-label="Events">
        {steps.map((s, i) => {
          const future = i > head.step || (i === head.step && !done);
          return (
            <li key={s.id} className="m-0 p-0">
              <button
                type="button"
                onClick={() => jump(i)}
                aria-current={i === head.step ? "step" : undefined}
                data-future={future}
                className="log-row w-full flex items-baseline gap-2 px-2 py-1 rounded border-0 bg-transparent text-left hover:bg-body-800 transition-opacity min-w-0"
              >
                <span className="mono tabular-nums color-text-100 w-5 shrink-0 text-right">{i + 1}</span>
                <span
                  className="inline-block w-2 h-2 rounded-full shrink-0 translate-y-[-1px]"
                  style={{ background: toneColor(s.log.tone) }}
                  aria-hidden="true"
                />
                <span className="color-text-300">
                  {s.log.from}
                  {s.log.to && <> → {s.log.to}</>}
                  {s.log.via && <span className="color-text-100"> · {s.log.via}</span>}
                </span>
                <span className="mono color-text-900 break-words min-w-0">{s.log.msg}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
