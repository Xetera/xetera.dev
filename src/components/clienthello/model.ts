export type FieldKind = "header" | "fixed" | "ext" | "sni" | "keyshare" | "grease";

export interface Link {
  title: string;
  href: string;
}

export interface Span {
  id: string;
  name: string;
  label: string;
  kind: FieldKind;
  start: number;
  end: number;
  code?: number;
  summary: string;
  link?: Link;
}

export interface ClientHelloOptions {
  host: string;
  mlkem: boolean;
  order: readonly ExtensionId[];
}

export interface ClientHelloLayout {
  bytes: Uint8Array;
  spans: Span[];
  extStart: number;
  total: number;
}

interface ExtensionDef {
  name: string;
  label: string;
  code: number;
  kind: FieldKind;
  summary: string | ((opts: ClientHelloOptions) => string);
  link?: Link;
  body: (opts: ClientHelloOptions) => number[];
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBytes(n: number, seed: number): number[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => Math.floor(r() * 256));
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

function vec16(items: number[]): number[] {
  return [...u16(items.length), ...items];
}

function vec8(items: number[]): number[] {
  return [...u8(items.length), ...items];
}

function rfc(num: number, section?: string): Link {
  return {
    title: section ? `RFC ${num} §${section}` : `RFC ${num}`,
    href: section
      ? `https://www.rfc-editor.org/rfc/rfc${num}#section-${section}`
      : `https://www.rfc-editor.org/rfc/rfc${num}`,
  };
}

export const MLKEM_GROUP = 0x11ec;
export const MLKEM_KEY_SHARE_BYTES = 1184 + 32;

export const EXTENSIONS = {
  grease_a: {
    name: "GREASE",
    label: "GREASE",
    code: 0x1a1a,
    kind: "grease",
    summary:
      "A reserved placeholder value with an empty body. Clients send these so that servers and middleboxes that choke on unknown extensions break early instead of blocking future deployments.",
    link: rfc(8701),
    body: () => [],
  },
  server_name: {
    name: "server_name",
    label: "SNI",
    code: 0x0000,
    kind: "sni",
    summary:
      "The hostname the client wants to reach, in plaintext, so one IP can serve many certificates. It is the only field in the handshake that names the site, which makes it the field DPI reads.",
    link: rfc(6066, "3"),
    body: ({ host }) => {
      const name = ascii(host);
      return vec16([...u8(0), ...vec16(name)]);
    },
  },
  extended_master_secret: {
    name: "extended_master_secret",
    label: "ems",
    code: 0x0017,
    kind: "ext",
    summary: "A TLS 1.2 hardening flag with no body. TLS 1.3 servers ignore it.",
    link: rfc(7627),
    body: () => [],
  },
  renegotiation_info: {
    name: "renegotiation_info",
    label: "reneg",
    code: 0xff01,
    kind: "ext",
    summary: "TLS 1.2 renegotiation protection. The body is a single zero-length field.",
    link: rfc(5746),
    body: () => vec8([]),
  },
  supported_groups: {
    name: "supported_groups",
    label: "groups",
    code: 0x000a,
    kind: "ext",
    summary:
      "The key exchange groups the client supports, in preference order. The hybrid X25519MLKEM768 group is what makes the handshake post-quantum.",
    link: rfc(8446, "4.2.7"),
    body: ({ mlkem }) =>
      vec16([
        ...u16(0x2a2a),
        ...(mlkem ? u16(MLKEM_GROUP) : []),
        ...u16(0x001d),
        ...u16(0x0017),
        ...u16(0x0018),
      ]),
  },
  ec_point_formats: {
    name: "ec_point_formats",
    label: "points",
    code: 0x000b,
    kind: "ext",
    summary: "A TLS 1.2 leftover declaring uncompressed elliptic curve points.",
    link: rfc(8422, "5.1.2"),
    body: () => vec8([0x00]),
  },
  session_ticket: {
    name: "session_ticket",
    label: "ticket",
    code: 0x0023,
    kind: "ext",
    summary: "An empty TLS 1.2 session ticket request. Unused in TLS 1.3.",
    link: rfc(5077),
    body: () => [],
  },
  alpn: {
    name: "application_layer_protocol_negotiation",
    label: "ALPN",
    code: 0x0010,
    kind: "ext",
    summary: "The application protocols the client can speak once the handshake finishes, here h2 and http/1.1.",
    link: rfc(7301),
    body: () => vec16([...vec8(ascii("h2")), ...vec8(ascii("http/1.1"))]),
  },
  status_request: {
    name: "status_request",
    label: "OCSP",
    code: 0x0005,
    kind: "ext",
    summary: "Asks the server to staple an OCSP revocation response to its certificate.",
    link: rfc(6066, "8"),
    body: () => [0x01, ...u16(0), ...u16(0)],
  },
  signature_algorithms: {
    name: "signature_algorithms",
    label: "sigalgs",
    code: 0x000d,
    kind: "ext",
    summary: "The signature schemes the client accepts in the server's certificate chain and handshake signature.",
    link: rfc(8446, "4.2.3"),
    body: () =>
      vec16(
        [0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601].flatMap(u16),
      ),
  },
  sct: {
    name: "signed_certificate_timestamp",
    label: "SCT",
    code: 0x0012,
    kind: "ext",
    summary: "Requests Certificate Transparency timestamps alongside the certificate.",
    link: rfc(6962, "3.3.1"),
    body: () => [],
  },
  key_share: {
    name: "key_share",
    label: "key_share",
    code: 0x0033,
    kind: "keyshare",
    summary: ({ mlkem }) =>
      "The client's public key for each group it is willing to use, sent up front so the handshake completes in one round trip." +
      (mlkem ? " An ML-KEM-768 encapsulation key alone is 1,184 bytes." : ""),
    link: rfc(8446, "4.2.8"),
    body: ({ mlkem }) =>
      vec16([
        ...u16(0x3a3a),
        ...vec16([0x00]),
        ...(mlkem ? [...u16(MLKEM_GROUP), ...vec16(randomBytes(MLKEM_KEY_SHARE_BYTES, 11))] : []),
        ...u16(0x001d),
        ...vec16(randomBytes(32, 12)),
      ]),
  },
  psk_key_exchange_modes: {
    name: "psk_key_exchange_modes",
    label: "psk_modes",
    code: 0x002d,
    kind: "ext",
    summary: "How a pre-shared key may be combined with a fresh key exchange on resumption.",
    link: rfc(8446, "4.2.9"),
    body: () => vec8([0x01]),
  },
  supported_versions: {
    name: "supported_versions",
    label: "versions",
    code: 0x002b,
    kind: "ext",
    summary: "The protocol versions the client really supports. This is where TLS 1.3 is announced, since the version field in the body is frozen at 1.2.",
    link: rfc(8446, "4.2.1"),
    body: () => vec8([...u16(0x4a4a), ...u16(0x0304), ...u16(0x0303)]),
  },
  compress_certificate: {
    name: "compress_certificate",
    label: "cert_compress",
    code: 0x001b,
    kind: "ext",
    summary: "Offers to receive the server's certificate chain Brotli-compressed.",
    link: rfc(8879),
    body: () => vec8([...u16(0x0002)]),
  },
  application_settings: {
    name: "application_settings",
    label: "ALPS",
    code: 0x44cd,
    kind: "ext",
    summary: "Lets the server deliver HTTP/2 settings inside the handshake instead of after it.",
    link: {
      title: "draft-vvv-tls-alps",
      href: "https://datatracker.ietf.org/doc/html/draft-vvv-tls-alps",
    },
    body: () => vec16([...vec8(ascii("h2"))]),
  },
  encrypted_client_hello: {
    name: "encrypted_client_hello",
    label: "ECH",
    code: 0xfe0d,
    kind: "ext",
    summary:
      "A decoy Encrypted ClientHello payload. Chrome sends random bytes shaped like a real ECH even when the server has no ECH config, so real ones do not stand out.",
    link: {
      title: "draft-ietf-tls-esni",
      href: "https://datatracker.ietf.org/doc/html/draft-ietf-tls-esni",
    },
    body: () => [
      0x00,
      ...u16(0x0001),
      ...u16(0x0001),
      ...randomBytes(1, 21),
      ...vec16(randomBytes(32, 22)),
      ...vec16(randomBytes(144, 23)),
    ],
  },
  grease_b: {
    name: "GREASE",
    label: "GREASE",
    code: 0x7a7a,
    kind: "grease",
    summary:
      "A second reserved placeholder, this one carrying a single zero byte so that both empty and non-empty unknown extensions get exercised.",
    link: rfc(8701),
    body: () => [0x00],
  },
} satisfies Record<string, ExtensionDef>;

export type ExtensionId = keyof typeof EXTENSIONS;

export const DEFAULT_ORDER: readonly ExtensionId[] = [
  "grease_a",
  "server_name",
  "extended_master_secret",
  "renegotiation_info",
  "supported_groups",
  "ec_point_formats",
  "session_ticket",
  "alpn",
  "status_request",
  "signature_algorithms",
  "sct",
  "key_share",
  "psk_key_exchange_modes",
  "supported_versions",
  "compress_certificate",
  "application_settings",
  "encrypted_client_hello",
  "grease_b",
];

export const DEFAULT_OPTIONS: ClientHelloOptions = {
  host: "discord.com",
  mlkem: true,
  order: DEFAULT_ORDER,
};

export function shuffledOrder(
  order: readonly ExtensionId[],
  random: () => number = Math.random,
): ExtensionId[] {
  const next = [...order];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = next[i]!;
    next[i] = next[j]!;
    next[j] = a;
  }
  return next;
}

const CIPHER_SUITES = [
  0x5a5a, 0x1301, 0x1302, 0x1303, 0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc013, 0xc014,
  0x009c, 0x009d, 0x002f, 0x0035,
];

export function buildClientHello(opts: ClientHelloOptions): ClientHelloLayout {
  const extParts = opts.order.map((id) => {
    const def: ExtensionDef = EXTENSIONS[id];
    const body = def.body(opts);
    return { id, def, bytes: [...u16(def.code), ...u16(body.length), ...body] };
  });
  const extBytes = extParts.flatMap((p) => p.bytes);

  const random = randomBytes(32, 1);
  const sessionId = randomBytes(32, 2);
  const cipherBytes = CIPHER_SUITES.flatMap(u16);

  const fixed: Array<Omit<Span, "start" | "end">> = [];
  const body: number[] = [];
  const push = (span: Omit<Span, "start" | "end">, bytes: number[]) => {
    fixed.push(span);
    body.push(...bytes);
    return bytes.length;
  };

  const lengths = [
    push(
      {
        id: "legacy_version",
        name: "legacy_version",
        label: "ver",
        kind: "fixed",
        summary: "Frozen at 0x0303, which means TLS 1.2. The real version is negotiated in the supported_versions extension so that old middleboxes keep passing the handshake.",
        link: rfc(8446, "4.1.2"),
      },
      u16(0x0303),
    ),
    push(
      {
        id: "random",
        name: "random",
        label: "random",
        kind: "fixed",
        summary: "32 bytes of client randomness mixed into every key derived from the handshake.",
        link: rfc(8446, "4.1.2"),
      },
      random,
    ),
    push(
      {
        id: "legacy_session_id",
        name: "legacy_session_id",
        label: "session_id",
        kind: "fixed",
        summary: "32 random bytes that TLS 1.3 never uses. Clients still send them so the handshake looks like a TLS 1.2 resumption to middleboxes.",
        link: rfc(8446, "D.4"),
      },
      vec8(sessionId),
    ),
    push(
      {
        id: "cipher_suites",
        name: "cipher_suites",
        label: "cipher_suites",
        kind: "fixed",
        summary: "The symmetric cipher and hash combinations the client supports, in preference order. The first entry is a GREASE placeholder.",
        link: rfc(8446, "4.1.2"),
      },
      vec16(cipherBytes),
    ),
    push(
      {
        id: "compression_methods",
        name: "legacy_compression_methods",
        label: "comp",
        kind: "fixed",
        summary: "A list containing only the null method. TLS 1.3 removed compression.",
        link: rfc(8446, "4.1.2"),
      },
      vec8([0x00]),
    ),
    push(
      {
        id: "extensions_length",
        name: "extensions length",
        label: "ext_len",
        kind: "fixed",
        summary: "The total length of the extension list that follows.",
        link: rfc(8446, "4.1.2"),
      },
      u16(extBytes.length),
    ),
  ];

  const handshakeBody = [...body, ...extBytes];
  const handshake = [0x01, ...u24(handshakeBody.length), ...handshakeBody];
  const record = [0x16, 0x03, 0x01, ...u16(handshake.length), ...handshake];

  const spans: Span[] = [];
  let cursor = 0;
  const emit = (span: Omit<Span, "start" | "end">, length: number) => {
    spans.push({ ...span, start: cursor, end: cursor + length });
    cursor += length;
  };

  emit(
    {
      id: "record_header",
      name: "TLS record header",
      label: "record",
      kind: "header",
      summary: "Record layer framing: content type 0x16 for handshake, a legacy version, and the length of the record payload. A ClientHello can be split across several records.",
      link: rfc(8446, "5.1"),
    },
    5,
  );
  emit(
    {
      id: "handshake_header",
      name: "Handshake header",
      label: "hs",
      kind: "header",
      summary: "Handshake message type 0x01 for ClientHello followed by a 3-byte length of everything after it.",
      link: rfc(8446, "4"),
    },
    4,
  );
  fixed.forEach((span, i) => emit(span, lengths[i]!));
  const extStart = cursor;
  extParts.forEach(({ id, def, bytes }) =>
    emit(
      {
        id,
        name: def.name,
        label: def.label,
        kind: def.kind,
        code: def.code,
        summary: typeof def.summary === "function" ? def.summary(opts) : def.summary,
        link: def.link,
      },
      bytes.length,
    ),
  );

  return { bytes: Uint8Array.from(record), spans, extStart, total: record.length };
}
