import React, { useMemo } from "react";
import { buildClientHello, DEFAULT_OPTIONS, EXTENSIONS, type ExtensionId, type Span } from "./model";

const STYLE = `
.sb-root {
  --sb-a: oklch(0.82 0.15 80 / 0.62);
  --sb-b: oklch(0.72 0.12 240 / 0.58);
  --sb-c: oklch(0.8 0.12 190 / 0.6);
  --sb-d: oklch(0.78 0.12 320 / 0.6);
  --sb-a-ink: oklch(0.5 0.12 75);
  --sb-b-ink: oklch(0.48 0.12 245);
  --sb-c-ink: oklch(0.46 0.1 195);
  --sb-d-ink: oklch(0.5 0.13 320);
  --sb-cut: var(--brand-900);
  --sb-pass: oklch(0.62 0.17 150);
  --sb-block: oklch(0.6 0.2 25);
  font-family: var(--font-family-sans);
  overflow-x: auto;
}
html.dark .sb-root {
  --sb-a: oklch(0.58 0.12 75);
  --sb-b: oklch(0.56 0.12 240);
  --sb-c: oklch(0.54 0.1 195);
  --sb-d: oklch(0.54 0.11 320);
  --sb-a-ink: oklch(0.85 0.11 82);
  --sb-b-ink: oklch(0.82 0.09 240);
  --sb-c-ink: oklch(0.84 0.09 195);
  --sb-d-ink: oklch(0.84 0.1 320);
  --sb-pass: oklch(0.78 0.16 150);
  --sb-block: oklch(0.72 0.18 25);
}
.sb-grid {
  display: grid;
  column-gap: 0.25rem;
  row-gap: 0.5rem;
  align-items: center;
  grid-auto-rows: min-content;
  padding: 0.25rem 0;
}
.sb-grid[data-continued] {
  padding-top: 0;
}
.sb-grid {
  grid-template-columns: var(--sb-cols);
}
.sb-grid > * {
  grid-column: var(--sb-col);
}
@media (max-width: 640px) {
  .sb-grid {
    grid-template-columns: var(--sb-cols-narrow);
  }
  .sb-grid > * {
    grid-column: var(--sb-col-narrow);
  }
  .sb-grid > [data-narrow-hidden] {
    display: none;
  }
}
.sb-byte {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1;
  height: 1.9rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 2px;
  color: var(--text-900);
}
.sb-byte[data-ext="a"] { background: var(--sb-a); --sb-edge: var(--sb-a-ink); }
.sb-byte[data-ext="b"] { background: var(--sb-b); --sb-edge: var(--sb-b-ink); }
.sb-byte[data-ext="c"] { background: var(--sb-c); --sb-edge: var(--sb-c-ink); }
.sb-byte[data-ext="d"] { background: var(--sb-d); --sb-edge: var(--sb-d-ink); }
.sb-byte[data-seg="2"] { opacity: 0.45; }
.sb-byte[data-field="length"] {
  box-shadow: inset 0 0 0 2px var(--sb-edge, var(--text-900));
  font-weight: 600;
}
.sb-byte[data-field="type"] {
  outline: 2px dashed var(--sb-edge, var(--text-900));
  outline-offset: -2px;
  font-weight: 600;
}
.sb-byte[data-field="string"] {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}
.sb-byte[data-invalid] {
  background: var(--sb-block);
  box-shadow: none;
  color: white;
}
.sb-name {
  position: relative;
  min-width: 0;
  margin-bottom: 0.5rem;
  padding: 0 0.25rem 5px;
  text-align: center;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.01em;
}
.sb-name > span {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sb-name[data-ext="a"] { color: var(--sb-a-ink); }
.sb-name[data-ext="b"] { color: var(--sb-b-ink); }
.sb-name[data-ext="c"] { color: var(--sb-c-ink); }
.sb-name[data-ext="d"] { color: var(--sb-d-ink); }
.sb-name::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 4px;
  border: 1.5px solid currentColor;
  border-bottom: 0;
  opacity: 0.55;
}
.sb-name[data-corner="end"]::after { border-top-right-radius: 3px; }
.sb-name[data-corner="start"]::after { border-top-left-radius: 3px; }
.sb-name[data-corner="both"]::after { border-top-left-radius: 3px; border-top-right-radius: 3px; }
.sb-name[data-trim="start"]::after { left: -6px; border-left: 0; }
.sb-name[data-trim="end"]::after { right: -6px; border-right: 0; }
.sb-label {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  margin-top: 0.25rem;
  padding-top: 4px;
  border-top: 1px solid var(--text-300);
  text-align: center;
  white-space: nowrap;
  font-size: 12px;
  line-height: 1.25;
}
.sb-label > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sb-label > span:last-child {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--text-900);
}
.sb-label[data-invalid] > span:last-child {
  font-weight: 600;
}
.sb-ellipsis {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 0 0.25rem;
}
.sb-cut {
  align-self: stretch;
  width: 100%;
  height: auto;
  margin: -6px 0;
  color: var(--sb-cut);
  overflow: visible;
}
.sb-verdict {
  justify-self: center;
  margin-right: 0.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 9999px;
  color: white;
}
.sb-verdict[data-verdict="pass"] { background: var(--sb-pass); }
.sb-verdict[data-verdict="block"] { background: var(--sb-block); }
.sb-verdict svg { width: 12px; height: 12px; display: block; }
`;

type FieldKind = "type" | "length" | "string";

interface Field {
  start: number;
  end: number;
  kind: FieldKind;
  name: string;
  value: string;
  owner: string;
  invalid?: boolean;
}

type Tone = "a" | "b" | "c" | "d";
const TONES: Tone[] = ["a", "b", "c", "d"];

export interface CustomField {
  name: string;
  start: number;
  end: number;
  kind: FieldKind;
  value?: string;
}

export interface CustomExtension {
  name?: string;
  type: number | ExtensionId;
  body?: number[];
  fields?: CustomField[];
  tone?: Tone;
  host?: string;
  length?: boolean;
}

interface Part extends Span {
  custom?: CustomExtension;
}

function describe(kind: FieldKind, bytes: Uint8Array, start: number, end: number): string {
  const slice = bytes.subarray(start, end);
  const n = slice.reduce((acc, b) => (acc << 8) | b, 0);
  switch (kind) {
    case "length":
      return `${n} B`;
    case "type":
      return `0x${n.toString(16).padStart(slice.length * 2, "0")}`;
    case "string":
      return slice.every((b) => b >= 0x20 && b < 0x7f)
        ? String.fromCharCode(...slice)
        : `0x${n.toString(16).padStart(slice.length * 2, "0")}`;
  }
}

function buildCustom(exts: CustomExtension[], host: string): { bytes: Uint8Array; spans: Part[] } {
  const bytes: number[] = [];
  const spans: Part[] = [];
  for (const ext of exts) {
    const def = typeof ext.type === "string" ? EXTENSIONS[ext.type] : undefined;
    const code = def ? def.code : (ext.type as number);
    const name = ext.name ?? def?.name ?? `0x${code.toString(16).padStart(4, "0")}`;
    const body = ext.body ?? def?.body({ ...DEFAULT_OPTIONS, host: ext.host ?? host }) ?? [];
    const header = [(code >> 8) & 0xff, code & 0xff];
    if (ext.length !== false) header.push((body.length >> 8) & 0xff, body.length & 0xff);
    const start = bytes.length;
    bytes.push(...header, ...body);
    spans.push({
      id: ext.body === undefined && typeof ext.type === "string" ? ext.type : "custom",
      name,
      label: name,
      kind: "ext",
      start,
      end: bytes.length,
      code,
      summary: "",
      custom: ext,
    });
  }
  return { bytes: Uint8Array.from(bytes), spans };
}

const WITHIN_TONE: Partial<Record<ExtensionId, string>> = {
  supported_groups: "c",
  alpn: "d",
};

const GROUP_NAMES: Record<number, string> = {
  0x2a2a: "GREASE",
  0x11ec: "X25519MLKEM768",
  0x001d: "x25519",
  0x0017: "secp256r1",
  0x0018: "secp384r1",
};

const SCHEME_NAMES: Record<number, string> = {
  0x0403: "ecdsa_secp256r1_sha256",
  0x0804: "rsa_pss_rsae_sha256",
  0x0401: "rsa_pkcs1_sha256",
  0x0503: "ecdsa_secp384r1_sha384",
  0x0805: "rsa_pss_rsae_sha384",
  0x0501: "rsa_pkcs1_sha384",
  0x0806: "rsa_pss_rsae_sha512",
  0x0601: "rsa_pkcs1_sha512",
};

function extensionFields(span: Span, bytes: Uint8Array, custom?: CustomExtension): Field[] {
  const u16 = (i: number) => (bytes[i]! << 8) | bytes[i + 1]!;
  const owner = span.name;
  const hasLength = custom?.length !== false;
  const raw: Omit<Field, "owner">[] = [
    {
      start: span.start,
      end: span.start + 2,
      kind: "type",
      name: "type",
      value: `0x${u16(span.start).toString(16).padStart(4, "0")}`,
    },
  ];
  if (hasLength) {
    raw.push({
      start: span.start + 2,
      end: span.start + 4,
      kind: "length",
      name: "length",
      value: `${u16(span.start + 2)} B`,
    });
  }
  const fields = raw.map((f) => ({ ...f, owner }));
  let p = span.start + (hasLength ? 4 : 2);
  for (const f of custom?.fields ?? []) {
    const start = p + f.start;
    const end = p + f.end;
    fields.push({ start, end, kind: f.kind, name: f.name, owner, value: f.value ?? describe(f.kind, bytes, start, end) });
  }
  switch (span.id) {
    case "server_name":
      fields.push({ start: p, end: p + 2, kind: "length", name: "list_len", owner, value: `${u16(p)} B` });
      fields.push({ start: p + 2, end: p + 3, kind: "type", name: "name_type", owner, value: `0x${bytes[p + 2]!.toString(16).padStart(2, "0")}` });
      fields.push({ start: p + 3, end: p + 5, kind: "length", name: "name_len", owner, value: `${u16(p + 3)} B` });
      fields.push({
        start: p + 5,
        end: span.end,
        kind: "string",
        name: "host_name",
        owner,
        value: String.fromCharCode(...bytes.subarray(p + 5, span.end)),
      });
      break;
    case "alpn":
      fields.push({ start: p, end: p + 2, kind: "length", name: "list_len", owner, value: `${u16(p)} B` });
      p += 2;
      while (p < span.end) {
        const len = bytes[p]!;
        const name = String.fromCharCode(...bytes.subarray(p + 1, p + 1 + len));
        fields.push({ start: p, end: p + 1, kind: "length", name: "len", owner, value: `${len} B` });
        fields.push({ start: p + 1, end: p + 1 + len, kind: "string", name: "protocol", owner, value: name });
        p += 1 + len;
      }
      break;
    case "supported_groups":
      fields.push({ start: p, end: p + 2, kind: "length", name: "list_len", owner, value: `${u16(p)} B` });
      p += 2;
      while (p < span.end) {
        const group = u16(p);
        fields.push({
          start: p,
          end: p + 2,
          kind: "string",
          name: "group",
          owner,
          value: GROUP_NAMES[group] ?? `0x${group.toString(16).padStart(4, "0")}`,
        });
        p += 2;
      }
      break;
    case "signature_algorithms":
      fields.push({ start: p, end: p + 2, kind: "length", name: "list_len", owner, value: `${u16(p)} B` });
      p += 2;
      while (p < span.end) {
        const scheme = u16(p);
        fields.push({
          start: p,
          end: p + 2,
          kind: "string",
          name: "scheme",
          owner,
          value: SCHEME_NAMES[scheme] ?? `0x${scheme.toString(16).padStart(4, "0")}`,
        });
        p += 2;
      }
      break;
  }
  return fields;
}

function applyTamper(
  bytes: Uint8Array,
  fields: Field[],
  tamper: Record<string, number> | undefined,
): { bytes: Uint8Array; fields: Field[] } {
  if (!tamper) return { bytes, fields };
  const next = Uint8Array.from(bytes);
  const patched = fields.map((f) => {
    const value = tamper[`${f.owner}.${f.name}`] ?? tamper[f.name];
    if (value === undefined) return f;
    const width = f.end - f.start;
    for (let i = 0; i < width; i++) {
      next[f.start + i] = (value >> (8 * (width - 1 - i))) & 0xff;
    }
    return {
      ...f,
      invalid: true,
      value: f.kind === "length" ? `${value} B` : `0x${value.toString(16).padStart(width * 2, "0")}`,
    };
  });
  return { bytes: next, fields: patched };
}

interface Props {
  before?: ExtensionId;
  after?: ExtensionId;
  within?: ExtensionId | CustomExtension | CustomExtension[];
  offset?: number;
  context?: number;
  narrowContext?: number;
  host?: string;
  passes?: boolean;
  split?: boolean | number;
  tamper?: Record<string, number>;
}

function Grid({
  before = "key_share",
  after = "psk_key_exchange_modes",
  within,
  offset = 0,
  context = 6,
  narrowContext = 2,
  host = DEFAULT_OPTIONS.host,
  passes,
  split = true,
  tamper,
  showNames = true,
  showLabels = true,
}: Props & { showNames?: boolean; showLabels?: boolean }) {
  const custom = Array.isArray(within) ? within : typeof within === "object" ? [within] : undefined;
  const built = useMemo((): { bytes: Uint8Array; spans: Part[] } => {
    const opts = { ...DEFAULT_OPTIONS, host };
    if (custom) return buildCustom(custom, host);
    if (within) return buildClientHello(opts);
    const order = opts.order.filter((id) => id !== after);
    order.splice(order.indexOf(before) + 1, 0, after);
    return buildClientHello({ ...opts, order });
  }, [before, after, within, host]);
  const find = (id: string) => built.spans.find((s) => s.id === id)!;
  const parts: Part[] = custom ? built.spans : within ? [find(within as ExtensionId)] : [find(before), find(after)];
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  const boundary = within ? first.start : first.end;
  const start = within ? first.start : Math.max(first.start, boundary - context);
  const end = within ? last.end : Math.min(last.end, boundary + context);
  const cut = split === false ? end : boundary + (typeof split === "number" ? split : offset);
  const narrowStart = within ? start : Math.min(cut, Math.max(start, boundary - narrowContext));
  const { bytes, fields } = applyTamper(
    built.bytes,
    custom ? parts.flatMap((p) => extensionFields(p, built.bytes, p.custom)) : extensionFields(within ? first : last, built.bytes),
    tamper,
  );

  const shown = Array.from({ length: end - start }, (_, i) => start + i);
  const lead = passes === undefined ? 2 : 3;
  const cell = "minmax(1.6rem, 1fr)";
  const col = (i: number, s: number) => lead + (i - s) + (split && i >= cut ? 1 : 0);
  const columns = (s: number) =>
    [
      ...(passes === undefined ? [] : ["auto"]),
      "auto",
      ...Array<string>(cut - s).fill(cell),
      ...(split ? ["10px"] : []),
      ...Array<string>(end - cut).fill(cell),
      "auto",
    ].join(" ");
  const byteRow = showNames ? 2 : 1;

  const extOf = (i: number) => parts.findIndex((p) => i >= p.start && i < p.end);
  const corner = (idx: number) => {
    if (parts.length === 1) return undefined;
    if (idx === 0) return "end";
    return idx === parts.length - 1 ? "start" : "both";
  };
  const tone = (idx: number): Tone => {
    const p = parts[idx]!;
    if (custom) return p.custom?.tone ?? TONES[idx % TONES.length]!;
    if (within) return (WITHIN_TONE[within as ExtensionId] as Tone | undefined) ?? "a";
    return idx === 0 ? "a" : "b";
  };
  const fieldAt = (i: number) => fields.find((f) => i >= f.start && i < f.end);
  const place = (wide: string | number, narrow: string | number = wide) =>
    ({ "--sb-col": String(wide), "--sb-col-narrow": String(narrow) }) as React.CSSProperties;
  const spanOf = (from: number, to: number, s: number) => `${col(from, s)} / ${col(to - 1, s) + 1}`;
  const placeRange = (from: number, to: number) => {
    const narrowFrom = Math.max(from, narrowStart);
    return {
      hidden: narrowFrom >= to,
      style: place(spanOf(from, to, start), narrowFrom >= to ? spanOf(from, to, start) : spanOf(narrowFrom, to, narrowStart)),
    };
  };

  return (
    <div
      className="sb-grid"
      data-continued={showNames ? undefined : ""}
      style={{ "--sb-cols": columns(start), "--sb-cols-narrow": columns(narrowStart) } as React.CSSProperties}
    >
      {showNames &&
        parts.map((p, idx) => {
          const from = Math.max(p.start, start);
          const to = Math.min(p.end, end);
          const trim = from > p.start ? "start" : to < p.end ? "end" : undefined;
          const { hidden, style } = placeRange(from, to);
          return (
            <span
              key={idx}
              className="sb-name"
              data-ext={tone(idx)}
              data-trim={trim}
              data-corner={corner(idx)}
              data-narrow-hidden={hidden ? "" : undefined}
              title={p.name}
              style={{ gridRow: 1, ...style }}
            >
              <span>{p.name}</span>
            </span>
          );
        })}
      {passes !== undefined && (
        <span
          className="sb-verdict"
          data-verdict={passes ? "pass" : "block"}
          style={{ gridRow: byteRow, ...place(1) }}
          title={passes ? "this split gets through the censor" : "this split gets blocked"}
          role="img"
          aria-label={passes ? "passes" : "blocked"}
        >
          {passes ? (
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8.5l3.2 3.2L13 4.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          )}
        </span>
      )}

      <span
        className="sb-ellipsis color-text-300"
        style={{ gridRow: byteRow, ...place(lead - 1) }}
        title={
          within
            ? undefined
            : `${first.name} length prefix is ${(boundary - first.start - 4).toLocaleString("en-US")} bytes back at byte ${first.start + 2}`
        }
      >
        ⋯
      </span>
      {shown.map((i) => {
        const f = fieldAt(i);
        const ext = extOf(i);
        const owner = parts[ext]!;
        return (
          <span
            key={i}
            className="sb-byte"
            data-ext={tone(ext)}
            data-seg={i < cut ? 1 : 2}
            data-field={f?.kind}
            data-invalid={f?.invalid ? "" : undefined}
            data-narrow-hidden={i < narrowStart ? "" : undefined}
            style={{ gridRow: byteRow, ...place(col(i, start), col(Math.max(i, narrowStart), narrowStart)) }}
            title={`byte ${i} · ${owner.name}${f ? ` · ${f.name} (${f.value})` : ""}`}
          >
            {bytes[i]!.toString(16).padStart(2, "0")}
          </span>
        );
      })}
      {split && (
        <svg
          className="sb-cut"
          style={{ gridRow: byteRow, ...place(lead + (cut - start), lead + (cut - narrowStart)) }}
          viewBox="0 0 10 48"
          preserveAspectRatio="none"
          role="img"
          aria-label={`TCP segment boundary at byte ${cut}`}
        >
          <path
            d="M5 0 Q9 3 5 6 T5 12 T5 18 T5 24 T5 30 T5 36 T5 42 T5 48"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <span
        className="sb-ellipsis color-text-300"
        style={{ gridRow: byteRow, ...place(col(end - 1, start) + 1, col(end - 1, narrowStart) + 1) }}
      >
        ⋯
      </span>

      {showLabels &&
        fields.map((f) => {
          const from = Math.max(f.start, start);
          const to = Math.min(f.end, end);
          if (from >= to) return null;
          const { hidden, style } = placeRange(from, to);
          return (
            <span
              key={f.start}
              className="sb-label color-text-400"
              data-invalid={f.invalid ? "" : undefined}
              data-narrow-hidden={hidden ? "" : undefined}
              title={`${f.name} (${f.value})`}
              style={{ gridRow: byteRow + 1, ...style }}
            >
              <span>{f.name}</span>
              <span>{f.value}</span>
            </span>
          );
        })}
    </div>
  );
}

function Root({ children }: { children: React.ReactNode }) {
  return (
    <div className="sb-root not-prose w-full color-text-700">
      <style>{STYLE}</style>
      {children}
    </div>
  );
}

export function SegmentBoundary(props: Props) {
  return (
    <Root>
      <Grid {...props} />
    </Root>
  );
}

export function SegmentBoundaryGroup({ items }: { items: Props[] }) {
  return (
    <Root>
      {items.map((item, idx) => (
        <Grid key={idx} {...item} showNames={idx === 0} showLabels={idx === items.length - 1} />
      ))}
    </Root>
  );
}
