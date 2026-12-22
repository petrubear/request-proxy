export const HIDDEN = "[oculto]";

const SECRET_NAMES = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "chatgpt-account-id",
  // Estado opaco que emite el servidor y el agente devuelve.
  "x-codex-turn-state",
]);
// Anclado al final: "anthropic-ratelimit-tokens-remaining" no es una credencial.
const SECRET_SUFFIX = /-(token|key|secret)$/;
const VISIBLE_QUERY = new Set(["beta"]);

/** Recibe la forma rawHeaders de Node: [nombre, valor, nombre, valor, ...]. */
export function redactHeaders(raw: readonly string[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i]!;
    const lower = name.toLowerCase();
    const secret = SECRET_NAMES.has(lower) || SECRET_SUFFIX.test(lower);
    out.push([name, secret ? HIDDEN : raw[i + 1]!]);
  }
  return out;
}

export function redactPath(path: string): string {
  const at = path.indexOf("?");
  if (at < 0) return path;
  const query = path
    .slice(at + 1)
    .split("&")
    .map((pair) => {
      const eq = pair.indexOf("=");
      // Sin "=", el par entero puede ser el secreto.
      if (eq < 0) return pair === "" ? "" : HIDDEN;
      const name = pair.slice(0, eq);
      return VISIBLE_QUERY.has(name) ? pair : `${name}=${HIDDEN}`;
    });
  return `${path.slice(0, at)}?${query.join("&")}`;
}
