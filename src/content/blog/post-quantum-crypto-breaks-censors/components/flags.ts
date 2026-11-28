import twemoji from "@iconify-json/twemoji/icons.json";

type IconSet = {
  icons: Record<string, { body: string }>;
  aliases?: Record<string, { parent: string }>;
};

const set = twemoji as IconSet;

export function resolveFlag(name: string) {
  const icon = set.icons[name] ?? set.icons[set.aliases?.[name]?.parent ?? ""];
  if (!icon) {
    throw new Error(`Unknown twemoji icon "${name}"`);
  }
  return icon.body;
}
