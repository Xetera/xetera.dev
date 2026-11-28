export type IspId = "isp1" | "isp2";
export type SplitMode = "tcp" | "tls_record";
export type VerdictKind = "PASS" | "RST" | "TIMEOUT";

export interface BlockSpan {
  id: string;
  label: string;
  shortLabel: string;
  start: number;
  end: number;
  kind: "header" | "special" | "generic" | "sni";
  extType?: number;
}

export interface ClientHelloModel {
  bytes: Uint8Array;
  hsBytes: Uint8Array;
  blocks: BlockSpan[];
  extStart: number;
  sniStart: number;
  host: string;
}

export interface TraceStep {
  tone: "info" | "warn" | "pass" | "block";
  text: string;
}

export interface SimulationResult {
  isp: IspId;
  verdict: VerdictKind;
  reason: string;
  extractedSni: string | null;
  steps: TraceStep[];
  /** When ISP #1 hits the +1 desync, highlights [fakeTypeStart, fakeLenEnd) in stream coords */
  desyncHighlight?: {
    fakeTypeStart: number;
    fakeLenStart: number;
    fakeLen: number;
    resyncedAt: number;
  };
}

function u8(n: number): number[] {
  return [n & 0xff];
}

function u16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}

function u24(n: number): number[] {
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function ascii(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0));
}

function makeExt(type: number, body: number[]): number[] {
  return [...u16(type), ...u16(body.length), ...body];
}

function readU16(buf: Uint8Array, pos: number): number {
  return ((buf[pos] ?? 0) << 8) | (buf[pos + 1] ?? 0);
}

export function isGrease(extType: number): boolean {
  return (extType & 0x0f0f) === 0x0a0a && (extType >> 8) === (extType & 0xff);
}

/**
 * Builds a compact, realistic TLS 1.3 ClientHello (same structure as our probes)
 * with labeled byte spans so the UI can render and slice it interactively.
 */
export function buildDemoClientHello(host = "discord.com"): ClientHelloModel {
  const greaseExt = makeExt(0xaaaa, []);
  const pskExt = makeExt(0x002d, [0x01, 0x01]);
  const groupsBody = [...u16(4), ...u16(0x001d), ...u16(0x0017)];
  const groupsExt = makeExt(0x000a, groupsBody);
  const alpnProtos = [...u8(2), ...ascii("h2"), ...u8(8), ...ascii("http/1.1")];
  const alpnExt = makeExt(0x0010, [...u16(alpnProtos.length), ...alpnProtos]);
  const sigalgBody = [...u16(6), ...u16(0x0403), ...u16(0x0804), ...u16(0x0401)];
  const sigalgExt = makeExt(0x000d, sigalgBody);
  const emsExt = makeExt(0x0017, []);
  const hostBytes = ascii(host);
  const sniEntry = [...u8(0), ...u16(hostBytes.length), ...hostBytes];
  const sniExt = makeExt(0x0000, [...u16(sniEntry.length), ...sniEntry]);

  const extDefs: Array<{
    id: string;
    label: string;
    shortLabel: string;
    kind: BlockSpan["kind"];
    extType: number;
    data: number[];
  }> = [
    { id: "grease", label: "GREASE (0xaaaa)", shortLabel: "GREASE", kind: "special", extType: 0xaaaa, data: greaseExt },
    { id: "psk", label: "psk_modes (0x002d)", shortLabel: "psk_modes", kind: "generic", extType: 0x002d, data: pskExt },
    { id: "groups", label: "supported_groups (0x000a)", shortLabel: "groups", kind: "special", extType: 0x000a, data: groupsExt },
    { id: "alpn", label: "alpn (0x0010: h2, http/1.1)", shortLabel: "alpn", kind: "special", extType: 0x0010, data: alpnExt },
    { id: "sigalg", label: "signature_algorithms (0x000d)", shortLabel: "sigalg", kind: "generic", extType: 0x000d, data: sigalgExt },
    { id: "ems", label: "ext_master_secret (0x0017)", shortLabel: "ems", kind: "generic", extType: 0x0017, data: emsExt },
    { id: "sni", label: `SNI (${host})`, shortLabel: `SNI`, kind: "sni", extType: 0x0000, data: sniExt },
  ];

  const allExts = extDefs.flatMap((e) => e.data);
  const cs = [...u16(0x1301), ...u16(0x1302), ...u16(0x1303)];
  const random = Array.from({ length: 32 }, (_, i) => (0x10 + i) & 0xff);
  const chBody = [
    0x03, 0x03,
    ...random,
    0x00, // session_id len = 0 (keeps demo compact)
    ...u16(cs.length),
    ...cs,
    0x01, 0x00, // compression methods
    ...u16(allExts.length),
    ...allExts,
  ];
  const hs = [0x01, ...u24(chBody.length), ...chBody];
  const rec = [0x16, 0x03, 0x01, ...u16(hs.length), ...hs];

  const extStart = 5 + hs.length - allExts.length;
  const blocks: BlockSpan[] = [
    { id: "rec_hdr", label: "TLS Record Header (5B)", shortLabel: "TLS Rec", start: 0, end: 5, kind: "header" },
    { id: "hs_hdr", label: "Handshake Header (4B)", shortLabel: "HS Hdr", start: 5, end: 9, kind: "header" },
    { id: "prefix", label: `CH Prefix + ext_len (${extStart - 9}B)`, shortLabel: "CH Prefix", start: 9, end: extStart, kind: "header" },
  ];

  let cursor = extStart;
  let sniStart = extStart;
  for (const def of extDefs) {
    if (def.id === "sni") sniStart = cursor;
    blocks.push({
      id: def.id,
      label: def.label,
      shortLabel: def.shortLabel,
      start: cursor,
      end: cursor + def.data.length,
      kind: def.kind,
      extType: def.extType,
    });
    cursor += def.data.length;
  }

  return {
    bytes: new Uint8Array(rec),
    hsBytes: new Uint8Array(hs),
    blocks,
    extStart,
    sniStart,
    host,
  };
}

function parseSniBody(body: Uint8Array): string | null {
  if (body.length < 5) return null;
  const listLen = readU16(body, 0);
  if (listLen + 2 > body.length) return null;
  let p = 2;
  const end = 2 + listLen;
  while (p + 3 <= end) {
    const nameType = body[p];
    const nameLen = readU16(body, p + 1);
    p += 3;
    if (p + nameLen > end) return null;
    if (nameType === 0) {
      return new TextDecoder().decode(body.subarray(p, p + nameLen)).toLowerCase();
    }
    p += nameLen;
  }
  return null;
}

function matchesBlocklist(sni: string, blocklist: Set<string>): boolean {
  const clean = sni.replace(/\.+$/, "").toLowerCase();
  for (const blocked of blocklist) {
    if (clean === blocked || clean.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

function hex4(n: number): string {
  return `0x${n.toString(16).padStart(4, "0")}`;
}

/**
 * ISP #1 (Superonline) reconstructed streaming parser:
 *  - Record 1 only
 *  - Bug #1 (off == 0): exits extension loop on end of seg1 -> latches ALLOW
 *  - Bug #2 (off in {2, 3}): generic extensions bail out when < 2B left for ext_len
 *  - Bug #3 (off == 1): generic extensions jump back to EXT_TYPE_HI after seg2[0] -> 2B frame shift
 *  - Special-cased streaming handlers for 0x0000 (SNI), 0x000a (supported_groups), GREASE
 *  - Last-SNI-wins; seg1 match -> TIMEOUT, seg2 match -> Slow RST
 */
export function simulateIsp1(
  ch: ClientHelloModel,
  mode: SplitMode,
  cutPos: number,
  blocklist = new Set(["discord.com"]),
): SimulationResult {
  const steps: TraceStep[] = [];

  if (mode === "tls_record") {
    const cutHs = Math.max(1, Math.min(ch.hsBytes.length - 1, cutPos - 5));
    const r1Len = 5 + cutHs;
    steps.push({
      tone: "info",
      text: `ClientHello split into 2 TLS records inside 1 TCP segment: Record 1 covers bytes 0..${r1Len - 1} (${cutHs}B handshake).`,
    });
    if (r1Len <= ch.sniStart) {
      steps.push({
        tone: "pass",
        text: `Parser only inspects TLS Record 1. Record 1 ends before SNI (byte ${ch.sniStart}), so Record 2 is never read -> latches ALLOW.`,
      });
      return {
        isp: "isp1",
        verdict: "PASS",
        reason: "Record 1 ended before SNI; Record 2 ignored",
        extractedSni: null,
        steps,
      };
    }
    if (r1Len < ch.bytes.length) {
      steps.push({
        tone: "pass",
        text: `TLS Record 1 cuts mid-SNI at byte ${r1Len}. Parser stops at Record 1 boundary without completing SNI -> latches ALLOW.`,
      });
      return {
        isp: "isp1",
        verdict: "PASS",
        reason: "SNI truncated by end of TLS Record 1",
        extractedSni: null,
        steps,
      };
    }
  }

  const segs: Uint8Array[] =
    cutPos <= 0 || cutPos >= ch.bytes.length
      ? [ch.bytes]
      : [ch.bytes.subarray(0, cutPos), ch.bytes.subarray(cutPos)];

  const recEnd = 5 + readU16(ch.bytes, 3);
  let streamPos = 0;
  let state:
    | "PREFIX"
    | "EXT_TYPE_HI"
    | "EXT_TYPE_LO"
    | "EXT_LEN_HI"
    | "EXT_LEN_LO"
    | "EXT_SKIP_BODY"
    | "EXT_SNI_BODY"
    | "EXT_GROUPS_BODY"
    | "EXT_ALPN_LIST_LEN"
    | "EXT_ALPN_ENTRY"
    | "EXT_ALPN_PROTO" = "PREFIX";

  let prefixRemaining = ch.extStart;
  let partialByte = 0;
  let extType = 0;
  let extLen = 0;
  let skipRem = 0;
  let alpnRem = 0;
  let alpnProtoRem = 0;
  let bodyBuf: number[] = [];
  let extractedSni: string | null = null;
  let desyncHighlight: SimulationResult["desyncHighlight"];

  const finish = (segIdx: number, reason: string): SimulationResult => {
    if (extractedSni && matchesBlocklist(extractedSni, blocklist)) {
      const verdict: VerdictKind = segIdx === 0 ? "TIMEOUT" : "RST";
      steps.push({
        tone: "block",
        text:
          verdict === "TIMEOUT"
            ? `Matched blocked SNI "${extractedSni}" in seg1 -> seg1 dropped + C->S RST (no S->C ACK to rewrite -> TIMEOUT).`
            : `Matched blocked SNI "${extractedSni}" in seg2 -> seg2 dropped + returning S->C ACK rewritten to RST+ACK (win=32120).`,
      });
      return { isp: "isp1", verdict, reason, extractedSni, steps, desyncHighlight };
    }
    return { isp: "isp1", verdict: "PASS", reason, extractedSni, steps, desyncHighlight };
  };

  for (let segIdx = 0; segIdx < segs.length; segIdx++) {
    const rawSeg = segs[segIdx]!;
    const allowed = Math.max(0, recEnd - streamPos);
    const data = rawSeg.subarray(0, allowed);
    let pos = 0;

    if (segIdx === 0 && segs.length === 2) {
      steps.push({ tone: "info", text: `seg1 arrives (${data.length}B: bytes 0..${data.length - 1}).` });
    } else if (segIdx === 1) {
      steps.push({ tone: "info", text: `seg2 arrives (${data.length}B: bytes ${streamPos}..${streamPos + data.length - 1}).` });
    }

    while (true) {
      if (state === "PREFIX") {
        const take = Math.min(prefixRemaining, data.length - pos);
        pos += take;
        prefixRemaining -= take;
        if (prefixRemaining > 0) {
          steps.push({
            tone: "info",
            text: `Cut falls inside ClientHello prefix (${prefixRemaining}B left before extensions) -> waits for seg2.`,
          });
          break;
        }
        state = "EXT_TYPE_HI";
        continue;
      }

      if (state === "EXT_TYPE_HI") {
        const avail = data.length - pos;
        if (avail === 0) {
          if (segIdx === 0 && segs.length === 2) {
            steps.push({
              tone: "pass",
              text: `BUG #1 (off == 0): Segment ended on an exact extension boundary (byte ${streamPos + pos}). Loop exits without checking extensions_len -> latches ALLOW!`,
            });
          }
          return finish(segIdx, "Bug #1: Clean extension boundary (off == 0) exited loop");
        }
        if (avail === 1) {
          partialByte = data[pos]!;
          pos += 1;
          state = "EXT_TYPE_LO";
          steps.push({
            tone: "warn",
            text: `1 byte left in seg1 (0x${partialByte.toString(16).padStart(2, "0")}) -> saved high byte of ext_type, waiting for seg2.`,
          });
          break;
        }

        extType = readU16(data, pos);
        pos += 2;

        if (extType === 0x0000 || extType === 0x000a || isGrease(extType)) {
          state = "EXT_LEN_HI";
          continue;
        }

        if (data.length - pos < 2) {
          const left = data.length - pos;
          steps.push({
            tone: "pass",
            text: `BUG #2 (off == +${2 + left}): Unparsed ext ${hex4(extType)} needs 2B for ext_len, only ${left}B left in seg1 -> bails out and latches ALLOW!`,
          });
          return finish(segIdx, `Bug #2: Generic ext ${hex4(extType)} truncated at off=+${2 + left}`);
        }

        extLen = readU16(data, pos);
        pos += 2;
        if (extType === 0x0010) {
          state = "EXT_ALPN_LIST_LEN";
        } else {
          skipRem = extLen;
          state = "EXT_SKIP_BODY";
        }
        continue;
      }

      if (state === "EXT_TYPE_LO") {
        if (pos >= data.length) break;
        extType = (partialByte << 8) | data[pos]!;
        pos += 1;

        if (extType === 0x0000 || extType === 0x000a || isGrease(extType)) {
          steps.push({
            tone: "info",
            text: `Finished split ext_type=${hex4(extType)} (special handler) -> reads ext_len cleanly and continues.`,
          });
          state = "EXT_LEN_HI";
          continue;
        }

        const fakeTypePos = streamPos + pos;
        const fakeType = pos + 2 <= data.length ? readU16(data, pos) : 0;
        const fakeLen = pos + 4 <= data.length ? readU16(data, pos + 2) : 0;
        const resyncedAt = fakeTypePos + 4 + fakeLen;
        desyncHighlight = {
          fakeTypeStart: fakeTypePos,
          fakeLenStart: fakeTypePos + 2,
          fakeLen,
          resyncedAt,
        };
        steps.push({
          tone: "warn",
          text: `BUG #3 (off == +1): Finished generic ext_type=${hex4(extType)}, but jumped back to EXT_TYPE_HI! Reads real ext_len (${hex4(fakeType)}) as fake_type and body[0..2] (${fakeLen}B) as fake_len -> lands at byte ${resyncedAt}.`,
        });
        state = "EXT_TYPE_HI";
        continue;
      }

      if (state === "EXT_LEN_HI") {
        if (pos >= data.length) {
          steps.push({
            tone: "info",
            text: `Special ext ${hex4(extType)} split at +2 -> streaming reader waits for ext_len in seg2.`,
          });
          break;
        }
        partialByte = data[pos]!;
        pos += 1;
        state = "EXT_LEN_LO";
        continue;
      }

      if (state === "EXT_LEN_LO") {
        if (pos >= data.length) {
          steps.push({
            tone: "info",
            text: `Special ext ${hex4(extType)} split at +3 -> streaming reader waits for 2nd byte of ext_len in seg2.`,
          });
          break;
        }
        extLen = (partialByte << 8) | data[pos]!;
        pos += 1;
        if (extType === 0x0000) {
          bodyBuf = [];
          state = "EXT_SNI_BODY";
        } else if (extType === 0x000a) {
          bodyBuf = [];
          state = "EXT_GROUPS_BODY";
        } else {
          skipRem = extLen;
          state = "EXT_SKIP_BODY";
        }
        continue;
      }

      if (state === "EXT_SKIP_BODY") {
        const take = Math.min(skipRem, data.length - pos);
        pos += take;
        skipRem -= take;
        if (skipRem > 0) {
          steps.push({
            tone: "info",
            text: `Cut mid-body of ext ${hex4(extType)} (${skipRem}B still to skip) -> waits for seg2.`,
          });
          break;
        }
        state = "EXT_TYPE_HI";
        continue;
      }

      if (state === "EXT_SNI_BODY") {
        const need = extLen - bodyBuf.length;
        const take = Math.min(need, data.length - pos);
        for (let i = 0; i < take; i++) bodyBuf.push(data[pos + i]!);
        pos += take;
        if (bodyBuf.length < extLen) {
          steps.push({
            tone: "info",
            text: `Cut inside SNI body (${extLen - bodyBuf.length}B remaining) -> waits for seg2.`,
          });
          break;
        }
        const sni = parseSniBody(new Uint8Array(bodyBuf));
        if (sni) extractedSni = sni;
        state = "EXT_TYPE_HI";
        continue;
      }

      if (state === "EXT_GROUPS_BODY") {
        const need = extLen - bodyBuf.length;
        const take = Math.min(need, data.length - pos);
        for (let i = 0; i < take; i++) bodyBuf.push(data[pos + i]!);
        pos += take;
        if (bodyBuf.length < extLen) {
          steps.push({
            tone: "info",
            text: `Cut inside supported_groups body (${extLen - bodyBuf.length}B remaining) -> waits for seg2.`,
          });
          break;
        }
        const raw = new Uint8Array(bodyBuf);
        const listLen = raw.length >= 2 ? readU16(raw, 0) : -1;
        if (listLen + 2 !== raw.length) {
          steps.push({
            tone: "pass",
            text: `supported_groups inner length mismatch (${listLen} + 2 != ${raw.length}) -> aborts TLS parse (ALLOW).`,
          });
          return { isp: "isp1", verdict: "PASS", reason: "Malformed supported_groups", extractedSni, steps };
        }
        state = "EXT_TYPE_HI";
        continue;
      }

      if (state === "EXT_ALPN_LIST_LEN") {
        if (data.length - pos < 2) {
          steps.push({
            tone: "pass",
            text: `ALPN (0x0010) inner list_len truncated (${data.length - pos}B left in seg1) -> bails out and latches ALLOW!`,
          });
          return finish(segIdx, "ALPN inner list_len truncated in seg1");
        }
        const alpnListLen = readU16(data, pos);
        pos += 2;
        if (alpnListLen + 2 !== extLen) {
          steps.push({
            tone: "pass",
            text: `ALPN inner list_len mismatch (${alpnListLen} + 2 != ${extLen}) -> aborts TLS parse (ALLOW).`,
          });
          return { isp: "isp1", verdict: "PASS", reason: "Malformed ALPN body", extractedSni, steps };
        }
        alpnRem = alpnListLen;
        state = "EXT_ALPN_ENTRY";
        continue;
      }

      if (state === "EXT_ALPN_ENTRY") {
        if (alpnRem === 0) {
          state = "EXT_TYPE_HI";
          continue;
        }
        if (pos >= data.length) {
          steps.push({
            tone: "pass",
            text: `ALPN inner loop hit clean protocol-entry boundary (avail == 0, ${alpnRem}B remaining) -> exits loop and latches ALLOW!`,
          });
          return finish(segIdx, "ALPN inner loop exited on clean entry boundary");
        }
        const protoLen = data[pos]!;
        pos += 1;
        alpnRem -= 1;
        if (protoLen === 0 || protoLen > alpnRem) {
          return { isp: "isp1", verdict: "PASS", reason: "Malformed ALPN entry", extractedSni, steps };
        }
        alpnProtoRem = protoLen;
        state = "EXT_ALPN_PROTO";
        continue;
      }

      if (state === "EXT_ALPN_PROTO") {
        const take = Math.min(alpnProtoRem, data.length - pos);
        pos += take;
        alpnProtoRem -= take;
        alpnRem -= take;
        if (alpnProtoRem > 0) {
          steps.push({
            tone: "info",
            text: `Cut mid-ALPN protocol string (${alpnProtoRem}B remaining) -> waits for seg2.`,
          });
          break;
        }
        state = "EXT_ALPN_ENTRY";
        continue;
      }
    }

    streamPos += rawSeg.length;
    if (streamPos >= recEnd) {
      return finish(
        segIdx,
        desyncHighlight
          ? "Bug #3: +1 desync skipped past SNI"
          : extractedSni
            ? `SNI "${extractedSni}" matched`
            : "Reached end of Record 1 without matching SNI",
      );
    }
  }

  return finish(segs.length - 1, "Reached end of segments without matching SNI");
}

/**
 * ISP #2 (New ISP) reconstructed parser:
 *  - Packet-1-only TLS classifier: requires len(seg1) >= 10B
 *  - Full TCP reassembly up to ~8 KB cap, bounded to TLS Record 1
 *  - Structural TLV walk, first-SNI-wins, direct S->C RST injection
 */
export function simulateIsp2(
  ch: ClientHelloModel,
  mode: SplitMode,
  cutPos: number,
  blocklist = new Set(["discord.com"]),
): SimulationResult {
  const steps: TraceStep[] = [];

  if (mode === "tls_record") {
    const cutHs = Math.max(1, Math.min(ch.hsBytes.length - 1, cutPos - 5));
    const r1Len = 5 + cutHs;
    steps.push({
      tone: "info",
      text: `ClientHello split into 2 TLS records inside 1 TCP segment: Record 1 covers bytes 0..${r1Len - 1} (${cutHs}B handshake).`,
    });
    if (r1Len <= ch.sniStart) {
      steps.push({
        tone: "pass",
        text: `ISP #2 only inspects TLS Record 1. Record 1 ends before SNI (byte ${ch.sniStart}) -> latches ALLOW!`,
      });
      return {
        isp: "isp2",
        verdict: "PASS",
        reason: "Record 1 ended before SNI; Record 2 ignored",
        extractedSni: null,
        steps,
      };
    }
    if (r1Len < ch.bytes.length) {
      steps.push({
        tone: "pass",
        text: `Record 1 cuts mid-SNI at byte ${r1Len}. Parser never reads Record 2 -> latches ALLOW!`,
      });
      return {
        isp: "isp2",
        verdict: "PASS",
        reason: "SNI truncated by end of TLS Record 1",
        extractedSni: null,
        steps,
      };
    }
  }

  const seg1Len = cutPos <= 0 || cutPos >= ch.bytes.length ? ch.bytes.length : cutPos;
  steps.push({
    tone: "info",
    text:
      seg1Len === ch.bytes.length
        ? `Single TCP segment (${seg1Len}B).`
        : `seg1=${seg1Len}B, seg2=${ch.bytes.length - seg1Len}B.`,
  });

  if (seg1Len < 10) {
    steps.push({
      tone: "pass",
      text: `Packet-1 TLS classifier requires >= 10B (bytes 0..9: 16 03 xx <len> 01 <len> 03). seg1 is only ${seg1Len}B -> classified as NOT_TLS, latches ALLOW!`,
    });
    return {
      isp: "isp2",
      verdict: "PASS",
      reason: `seg1 (${seg1Len}B) < 10B packet-1 TLS classifier threshold`,
      extractedSni: null,
      steps,
    };
  }

  steps.push({
    tone: "info",
    text: `seg1 (${seg1Len}B) passed the >=10B TLS classifier -> full TCP stream reassembly across seg1 + seg2 (up to ~8 KB cap).`,
  });

  // Structural TLV walk over reassembled Record 1 (first-SNI-wins)
  let p = ch.extStart;
  while (p + 4 <= ch.bytes.length) {
    const extType = readU16(ch.bytes, p);
    const extLen = readU16(ch.bytes, p + 2);
    p += 4;
    if (p + extLen > ch.bytes.length) break;
    if (extType === 0x0000) {
      const sni = parseSniBody(ch.bytes.subarray(p, p + extLen));
      if (sni && matchesBlocklist(sni, blocklist)) {
        steps.push({
          tone: "block",
          text: `Parsed first SNI "${sni}" from reassembled Record 1 -> injects direct S->C RST+ACK!`,
        });
        return {
          isp: "isp2",
          verdict: "RST",
          reason: `Full TCP reassembly extracted SNI "${sni}"`,
          extractedSni: sni,
          steps,
        };
      }
      return {
        isp: "isp2",
        verdict: "PASS",
        reason: `First SNI "${sni ?? ""}" not blocklisted`,
        extractedSni: sni,
        steps,
      };
    }
    p += extLen;
  }

  return {
    isp: "isp2",
    verdict: "PASS",
    reason: "No SNI found in Record 1",
    extractedSni: null,
    steps,
  };
}
