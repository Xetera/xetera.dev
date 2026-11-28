import { useState } from "react";
import clsx from "clsx";
import { SiWattpad } from "react-icons/si";

type Scenario = "seg1" | "seg2";
type Lane = "client" | "dpi" | "server";
type Tone = "normal" | "forged";

interface ArrowStep {
  y: number;
  from: Lane;
  to: Lane;
  label: string;
  sublabel?: string;
  tone: Tone;
  droppedAtTarget?: boolean;
}

const LANE_X: Record<Lane, number> = {
  client: 90,
  dpi: 320,
  server: 550,
};

const STYLE = `
.irf-root {
  --irf-query: var(--text-200);
  --irf-forged: var(--brand-900);
  --irf-node: var(--body-800);
  --irf-node-border: var(--body-400);
  --irf-wire: var(--body-500);
  font-family: var(--font-family-sans);
}
.irf-root .mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
`;

const SCENARIOS: Record<
  Scenario,
  {
    tab: string;
    height: number;
    dpiSub: string;
    clientOutcome: string;
    clientOutcomeY: number;
    rewriteY?: number;
    arrows: ArrowStep[];
  }
> = {
  seg1: {
    tab: "SNI in seg 1 · TIMEOUT",
    height: 245,
    dpiSub: "drops on match",
    clientOutcome: "hangs → TIMEOUT",
    clientOutcomeY: 196,
    arrows: [
      {
        y: 96,
        from: "client",
        to: "dpi",
        label: "seg 1 (SNI)",
        tone: "normal",
        droppedAtTarget: true,
      },
      {
        y: 146,
        from: "dpi",
        to: "server",
        label: "RST+ACK · win=32120",
        sublabel: "spoofed C→S (client TTL)",
        tone: "forged",
      },
    ],
  },
  seg2: {
    tab: "SNI in seg 2 · Slow RST",
    height: 325,
    dpiSub: "no packet buffer",
    clientOutcome: "reset (~1 server RTT)",
    clientOutcomeY: 282,
    rewriteY: 230,
    arrows: [
      {
        y: 92,
        from: "client",
        to: "dpi",
        label: "seg 1 (no SNI)",
        tone: "normal",
      },
      {
        y: 112,
        from: "dpi",
        to: "server",
        label: "forwarded immediately",
        tone: "normal",
      },
      {
        y: 160,
        from: "client",
        to: "dpi",
        label: "seg 2 (SNI)",
        tone: "normal",
        droppedAtTarget: true,
      },
      {
        y: 184,
        from: "dpi",
        to: "server",
        label: "RST+ACK · win=32120",
        tone: "forged",
      },
      {
        y: 230,
        from: "server",
        to: "dpi",
        label: "ACK (seg 1)",
        tone: "normal",
      },
      {
        y: 230,
        from: "dpi",
        to: "client",
        label: "RST+ACK · win=32120",
        sublabel: "rewritten in-place (server TTL)",
        tone: "forged",
      },
    ],
  },
};

export function InlineResetFlow() {
  const [scenario, setScenario] = useState<Scenario>("seg2");
  const cur = SCENARIOS[scenario];

  return (
    <div className="irf-root not-prose flex flex-col gap-3 py-2 color-text-900">
      <style>{STYLE}</style>

      {/* Minimal PacketLayers-style toggle */}
      <div className="flex flex-wrap items-center justify-end gap-1 text-xs">
        {(["seg1", "seg2"] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setScenario(id)}
            className={clsx(
              "px-2.5 py-1 rounded transition-colors cursor-pointer",
              scenario === id
                ? "bg-body-700 color-text-900 font-medium"
                : "bg-transparent color-text-400 hover:bg-body-800",
            )}
          >
            {SCENARIOS[id].tab}
          </button>
        ))}
      </div>

      {/* Sequence Diagram */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 640 ${cur.height}`}
          className="w-full h-auto min-w-[460px]"
          role="img"
          aria-label={`Packet sequence diagram for ${cur.tab}`}
        >
          <defs>
            {(
              [
                ["normal", "var(--irf-query)"],
                ["forged", "var(--irf-forged)"],
              ] as const
            ).map(([tone, fill]) => (
              <marker
                key={tone}
                id={`irf-arrow-${tone}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={fill} />
              </marker>
            ))}
          </defs>

          {/* Lifelines */}
          {(["client", "dpi", "server"] as const).map((lane) => (
            <line
              key={lane}
              x1={LANE_X[lane]}
              y1={56}
              x2={LANE_X[lane]}
              y2={cur.height - 14}
              stroke="var(--irf-wire)"
              strokeWidth={1.5}
              strokeDasharray="3 6"
            />
          ))}

          {/* Header Nodes (matching DnsPoisoning Node style) */}
          {(
            [
              ["client", "Client", "browser", 128, false],
              ["dpi", "PacketLogic DPI", cur.dpiSub, 168, true],
              ["server", "Wattpad", "Yes, even wattpad 😭", 142, false],
            ] as const
          ).map(([lane, title, sub, width, isDpi]) => {
            const x = LANE_X[lane];
            const isWattpad = lane === "server";
            return (
              <g key={lane}>
                <rect
                  x={x - width / 2}
                  y={6}
                  width={width}
                  height={50}
                  rx={10}
                  fill="var(--irf-node)"
                  stroke={
                    isDpi ? "var(--irf-forged)" : "var(--irf-node-border)"
                  }
                  strokeWidth={isDpi ? 1.75 : 1.25}
                />
                {isWattpad && (
                  <SiWattpad
                    size={15}
                    x={x - 44}
                    y={15}
                    color="var(--text-900)"
                  />
                )}
                <text
                  x={isWattpad ? x + 10 : x}
                  y={23}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={14}
                  fontWeight={600}
                  fill="var(--text-900)"
                >
                  {title}
                </text>
                <text
                  x={x}
                  y={42}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={10.5}
                  className="mono"
                  fill="var(--text-300)"
                >
                  {sub}
                </text>
              </g>
            );
          })}

          {/* Message Arrows */}
          {cur.arrows.map((a, idx) => {
            const x1 = LANE_X[a.from];
            const x2 = LANE_X[a.to];
            const dir = x2 > x1 ? 1 : -1;
            const startX = x1 + dir * 6;
            const endX = x2 - dir * (a.droppedAtTarget ? 14 : 8);
            const midX = (x1 + x2) / 2;
            const forged = a.tone === "forged";
            const color = forged ? "var(--irf-forged)" : "var(--irf-query)";

            return (
              <g key={idx}>
                <line
                  x1={startX}
                  y1={a.y}
                  x2={endX}
                  y2={a.y}
                  stroke={color}
                  strokeWidth={1.75}
                  strokeDasharray={forged ? "5 4" : undefined}
                  markerEnd={
                    a.droppedAtTarget ? undefined : `url(#irf-arrow-${a.tone})`
                  }
                />
                {a.droppedAtTarget && (
                  <g transform={`translate(${x2 - dir * 10}, ${a.y})`}>
                    <circle
                      r={8}
                      fill="var(--irf-node)"
                      stroke="var(--irf-forged)"
                      strokeWidth={1.5}
                    />
                    <path
                      d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5"
                      stroke="var(--irf-forged)"
                      strokeWidth={1.75}
                      strokeLinecap="round"
                    />
                  </g>
                )}
                <text
                  x={midX}
                  y={a.y - 8}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={forged ? 600 : 500}
                  className="mono"
                  fill={forged ? "var(--irf-forged)" : "var(--text-800)"}
                >
                  {a.label}
                </text>
                {a.sublabel && (
                  <text
                    x={midX}
                    y={a.y + 14}
                    textAnchor="middle"
                    fontSize={10}
                    className="mono"
                    fill="var(--text-300)"
                  >
                    {a.sublabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* In-place ACK -> RST rewrite chip on DPI lifeline */}
          {cur.rewriteY && (
            <g transform={`translate(${LANE_X.dpi}, ${cur.rewriteY})`}>
              <rect
                x={-38}
                y={-12}
                width={76}
                height={24}
                rx={12}
                fill="var(--irf-forged)"
              />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={10.5}
                fontWeight={600}
                className="mono"
                fill="#fff"
              >
                rewrite
              </text>
            </g>
          )}

          {/* Client outcome chip */}
          <g transform={`translate(${LANE_X.client}, ${cur.clientOutcomeY})`}>
            <rect
              x={-84}
              y={-13}
              width={196}
              height={26}
              rx={13}
              fill={
                scenario === "seg2" ? "var(--irf-forged)" : "var(--irf-node)"
              }
              stroke={scenario === "seg2" ? "none" : "var(--irf-forged)"}
              strokeWidth={1.25}
            />
            <text
              x={14}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={11}
              fontWeight={600}
              className="mono"
              fill={scenario === "seg2" ? "#fff" : "var(--irf-forged)"}
            >
              {cur.clientOutcome}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
