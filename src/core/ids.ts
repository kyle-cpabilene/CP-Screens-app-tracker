export function newId(): string {
  // globalThis.crypto exists in Electron (main and renderer) and Node 19+.
  return globalThis.crypto.randomUUID().toUpperCase();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** For matching song titles across systems: "The Joy / Joy To The World" ~ "the joy joy to the world". */
export function normalizeTitle(s: string): string {
  return slugify(s).replace(/-/g, ' ');
}
