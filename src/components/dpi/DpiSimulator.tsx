import React, { useMemo, useState } from "react";
import clsx from "clsx";
import {
  buildDemoClientHello,
  simulateIsp1,
  simulateIsp2,
  type BlockSpan,
  type IspId,
  type SplitMode,
  type VerdictKind,
} from "./parsers";

const DEMO_CH = buildDemoClientHello("discord.com");

function findBlockOffset(id: string): number {
  return DEMO_CH.blocks.find((b) => b.id === id)?.start ?? DEMO_CH.extStart;
}

interface Preset {
  label: string;
  mode: SplitMode;
  cut: number;
  note: string;
}

const PRESETS: Preset[] = [
  { label: "Clean cut (+0)", mode: "tcp", cut: findBlockOffset("sigalg"), note: "Bug #1: exact extension boundary" },
  { label: "sigalg +1 (desync)", mode: "tcp", cut: findBlockOffset("sigalg") + 1, note: "Bug #3: 2B shift self-resyncs onto SNI" },
  { label: "Stream 117 (psk +3)", mode: "tcp", cut: findBlockOffset("psk") + 3, note: "Bug #2: generic ext bails at +3" },
  { label: "ALPN +6 (entry)", mode: "tcp", cut: findBlockOffset("alpn") + 6, note: "ALPN inner loop exits on entry boundary -> PASS" },
  { label: "ALPN +7 (mid 'h2')", mode: "tcp", cut: findBlockOffset("alpn") + 7, note: "Mid-ALPN protocol string reassembles -> RST" },
  { label: "GREASE +2", mode: "tcp", cut: findBlockOffset("grease") + 2, note: "GREASE uses streaming handler -> RST" },
  { label: "Tiny seg1 (5B)", mode: "tcp", cut: 5, note: "Bypasses ISP #2 (<10B classifier)" },
  { label: "2 TLS Records", mode: "tls_record", cut: findBlockOffset("sni"), note: "Bypasses both ISPs (Record 1 only)" },
];

const BLOCK_COLORS: Record<BlockSpan["kind"], string> = {
  header: "bg-body-700 border-body-500 text-text-300",
  special: "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300",
  generic: "bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300",
  sni: "bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-300",
};

function verdictBadgeClass(v: VerdictKind): string {
  if (v === "PASS") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40";
  if (v === "TIMEOUT") return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40";
  return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40";
}

export function DpiSimulator() {
  const [isp, setIsp] = useState<IspId>("isp1");
  const [mode, setMode] = useState<SplitMode>("tcp");
  const [cutPos, setCutPos] = useState<number>(() => findBlockOffset("psk") + 3);

  const minCut = mode === "tls_record" ? 6 : 1;
  const maxCut = DEMO_CH.bytes.length - 1;
  const clampedCut = Math.max(minCut, Math.min(maxCut, cutPos));

  const resIsp1 = useMemo(() => simulateIsp1(DEMO_CH, mode, clampedCut), [mode, clampedCut]);
  const resIsp2 = useMemo(() => simulateIsp2(DEMO_CH, mode, clampedCut), [mode, clampedCut]);
  const activeRes = isp === "isp1" ? resIsp1 : resIsp2;

  const activeBlock = useMemo(
    () => DEMO_CH.blocks.find((b) => clampedCut >= b.start && clampedCut < b.end) ?? DEMO_CH.blocks[DEMO_CH.blocks.length - 1]!,
    [clampedCut],
  );
  const offsetInBlock = clampedCut - activeBlock.start;

  // Compact zoomed hex window around the cut point
  const hexStart = Math.max(0, clampedCut - 8);
  const hexEnd = Math.min(DEMO_CH.bytes.length, clampedCut + 14);
  const hexSlice = Array.from(DEMO_CH.bytes.subarray(hexStart, hexEnd));

  return (
    <div className="not-prose w-full rounded-xl border border-body-600 bg-body-800/80 p-4 md:p-6 flex flex-col gap-5 text-text-800">
      {/* Header + ISP & Mode toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-body-700 p-1 border border-body-600">
          {(
            [
              ["isp1", "ISP #1 (Superonline)", resIsp1.verdict],
              ["isp2", "ISP #2 (New ISP)", resIsp2.verdict],
            ] as const
          ).map(([id, label, v]) => (
            <button
              key={id}
              type="button"
              onClick={() => setIsp(id)}
              className={clsx(
                "px-3 py-1.5 rounded-md text-xs md:text-sm font-medium transition-colors flex items-center gap-2 cursor-pointer",
                isp === id
                  ? "bg-body-900 text-text-900 shadow-sm"
                  : "text-text-300 hover:text-text-800",
              )}
            >
              <span>{label}</span>
              <span className={clsx("text-[10px] font-mono px-1.5 py-0.5 rounded border", verdictBadgeClass(v))}>
                {v}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-body-700 p-1 border border-body-600">
          {(
            [
              ["tcp", "TCP Split"],
              ["tls_record", "TLS Record Split"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={clsx(
                "px-3 py-1.5 rounded-md text-xs md:text-sm font-medium transition-colors cursor-pointer",
                mode === m
                  ? "bg-body-900 text-text-900 shadow-sm"
                  : "text-text-300 hover:text-text-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => {
          const isActive = mode === p.mode && clampedCut === p.cut;
          return (
            <button
              key={p.label}
              type="button"
              title={p.note}
              onClick={() => {
                setMode(p.mode);
                setCutPos(p.cut);
              }}
              className={clsx(
                "px-2.5 py-1 rounded-md text-xs font-mono border transition-colors cursor-pointer",
                isActive
                  ? "border-brand-900 bg-brand-100 text-text-900"
                  : "border-body-600 bg-body-900/60 text-text-300 hover:text-text-800 hover:border-body-400",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Visual ClientHello Block Bar */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-mono text-text-300">
          <span>
            Cut at byte <strong className="text-text-900">{clampedCut}</strong> / {DEMO_CH.bytes.length}
            {" · "}
            <span className="text-text-600">
              {activeBlock.shortLabel} +{offsetInBlock}
            </span>
          </span>
          <div className="hidden sm:flex items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/40 inline-block" /> Parsed (GREASE / groups)
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/40 inline-block" /> Generic ext
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/40 inline-block" /> SNI
            </span>
          </div>
        </div>

        <div className="relative flex w-full h-11 rounded-lg overflow-hidden border border-body-600 select-none">
          {DEMO_CH.blocks.map((block) => {
            const widthPct = ((block.end - block.start) / DEMO_CH.bytes.length) * 100;
            return (
              <button
                key={block.id}
                type="button"
                title={`${block.label} (bytes ${block.start}..${block.end - 1})`}
                onClick={() => setCutPos(Math.max(minCut, block.start))}
                style={{ width: `${widthPct}%` }}
                className={clsx(
                  "h-full border-r last:border-r-0 flex items-center justify-center px-1 text-[10px] md:text-xs font-mono truncate transition-opacity hover:opacity-85 cursor-pointer",
                  BLOCK_COLORS[block.kind],
                )}
              >
                <span className="truncate">{block.shortLabel}</span>
              </button>
            );
          })}

          {/* Vertical cut indicator */}
          <div
            style={{ left: `${(clampedCut / DEMO_CH.bytes.length) * 100}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-brand-900 shadow-[0_0_8px_var(--brand-900)]"
          />
        </div>

        {/* Fine-grained byte slider + +/- 1B nudge buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCutPos(Math.max(minCut, clampedCut - 1))}
            className="px-2 py-0.5 rounded border border-body-600 bg-body-900 text-xs font-mono hover:border-body-400 cursor-pointer"
          >
            -1B
          </button>
          <input
            type="range"
            min={minCut}
            max={maxCut}
            value={clampedCut}
            onChange={(e) => setCutPos(Number(e.target.value))}
            className="w-full accent-[var(--brand-900)] cursor-pointer"
            aria-label="Split byte offset"
          />
          <button
            type="button"
            onClick={() => setCutPos(Math.min(maxCut, clampedCut + 1))}
            className="px-2 py-0.5 rounded border border-body-600 bg-body-900 text-xs font-mono hover:border-body-400 cursor-pointer"
          >
            +1B
          </button>
        </div>
      </div>

      {/* Zoomed Hex View around the cut */}
      <div className="rounded-lg border border-body-600 bg-body-900/70 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-text-300">
          <span>
            {mode === "tcp" ? "TCP Boundary (seg1 | seg2)" : "TLS Record Boundary (Rec 1 | Rec 2)"}
          </span>
          <span>bytes {hexStart}..{hexEnd - 1}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1 font-mono text-xs">
          {hexSlice.map((byte, idx) => {
            const absIdx = hexStart + idx;
            const isCutHere = absIdx === clampedCut;
            const desync = isp === "isp1" ? activeRes.desyncHighlight : undefined;
            const isFakeType = desync && absIdx >= desync.fakeTypeStart && absIdx < desync.fakeTypeStart + 2;
            const isFakeLen = desync && absIdx >= desync.fakeLenStart && absIdx < desync.fakeLenStart + 2;

            return (
              <React.Fragment key={absIdx}>
                {isCutHere && (
                  <span
                    className="mx-1 px-1 py-0.5 rounded bg-brand-900 text-white text-[10px] font-bold"
                    title="Split boundary"
                  >
                    CUT
                  </span>
                )}
                <span
                  title={`byte ${absIdx}`}
                  className={clsx(
                    "px-1.5 py-0.5 rounded border text-xs",
                    isFakeType
                      ? "bg-amber-500/25 border-amber-500 text-amber-800 dark:text-amber-200"
                      : isFakeLen
                        ? "bg-purple-500/25 border-purple-500 text-purple-800 dark:text-purple-200"
                        : absIdx < clampedCut
                          ? "bg-body-800 border-body-600 text-text-600"
                          : "bg-body-700/60 border-body-600 text-text-900",
                  )}
                >
                  {byte.toString(16).padStart(2, "0")}
                </span>
              </React.Fragment>
            );
          })}
        </div>
        {isp === "isp1" && activeRes.desyncHighlight && (
          <div className="text-[11px] font-mono text-text-300 flex flex-wrap gap-3 pt-1">
            <span className="text-amber-700 dark:text-amber-300">■ fake_type (real ext_len)</span>
            <span className="text-purple-700 dark:text-purple-300">
              ■ fake_len ({activeRes.desyncHighlight.fakeLen}B → jumps to byte {activeRes.desyncHighlight.resyncedAt}
              {activeRes.desyncHighlight.resyncedAt === DEMO_CH.sniStart ? " = exact SNI start!" : ""})
            </span>
          </div>
        )}
      </div>

      {/* Verdict + Trace */}
      <div className="rounded-lg border border-body-600 bg-body-900/70 p-3.5 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={clsx(
                "px-2.5 py-0.5 rounded-md font-mono text-sm font-bold border",
                verdictBadgeClass(activeRes.verdict),
              )}
            >
              {activeRes.verdict}
            </span>
            <span className="text-sm font-medium text-text-900">{activeRes.reason}</span>
          </div>
          {activeRes.extractedSni && (
            <span className="text-xs font-mono text-text-300">
              SNI: <strong className="text-rose-600 dark:text-rose-400">{activeRes.extractedSni}</strong>
            </span>
          )}
        </div>

        <ol className="flex flex-col gap-1.5 text-xs md:text-sm font-mono pl-0 m-0 list-none">
          {activeRes.steps.map((step, i) => (
            <li
              key={i}
              className={clsx(
                "px-2.5 py-1.5 rounded border-l-2",
                step.tone === "pass" && "bg-emerald-500/10 border-emerald-500 text-emerald-800 dark:text-emerald-200",
                step.tone === "block" && "bg-rose-500/10 border-rose-500 text-rose-800 dark:text-rose-200",
                step.tone === "warn" && "bg-amber-500/10 border-amber-500 text-amber-800 dark:text-amber-200",
                step.tone === "info" && "bg-body-800/70 border-body-500 text-text-400",
              )}
            >
              {step.text}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
