export interface Target {
  name: string;
  format: "anthropic" | "openai";
  /** Cabecera con la que el agente identifica su sesión. */
  sessionHeader: string;
  upstream: URL;
  /** Principio de la ruta que identifica al agente cuando el proxy atiende a varios. */
  route?: string;
  /** Parte de la ruta que es solo para el proxy y no se reenvía. */
  strip?: string;
  launchCommand: (baseUrl: string) => string;
  isCapturable: (method: string, path: string) => boolean;
}

const pathname = (path: string) => path.split("?", 1)[0]!;

export const claude: Target = {
  name: "claude",
  format: "anthropic",
  sessionHeader: "x-claude-code-session-id",
  upstream: new URL("https://api.anthropic.com"),
  // ENABLE_TOOL_SEARCH: Claude Code la desactiva si la URL base no es la de Anthropic.
  launchCommand: (baseUrl) => `ANTHROPIC_BASE_URL=${baseUrl} ENABLE_TOOL_SEARCH=true claude`,
  isCapturable: (method, path) => method === "POST" && pathname(path).endsWith("/v1/messages"),
};

function codexTarget(name: string, host: string, base: string, routing: Pick<Target, "route" | "strip">): Target {
  return {
    ...routing,
    name,
    format: "openai",
    sessionHeader: "session-id",
    upstream: new URL(`https://${host}`),
    // -c vale para una sola ejecución: no cambia ~/.codex/config.toml.
    launchCommand: (baseUrl) => `codex -c openai_base_url='${baseUrl}${base}'`,
    isCapturable: (method, path) => method === "POST" && /\/responses(\/compact)?$/.test(pathname(path)),
  };
}

/** Con suscripción de ChatGPT. */
export const codex = codexTarget("codex", "chatgpt.com", "/backend-api/codex", { route: "/backend-api/" });
/** Con clave API. */
// Su /v1 chocaría con el de Anthropic: lleva un prefijo propio.
export const codexApi = codexTarget("codex-api", "api.openai.com", "/openai/v1", { route: "/openai/", strip: "/openai" });

export const TARGETS: Record<string, Target> = { claude, codex, "codex-api": codexApi };

/** Solo decide la ruta: adivinar podría enviar credenciales al proveedor equivocado. */
export const routeTarget = (path: string): Target =>
  Object.values(TARGETS).find((t) => t.route && path.startsWith(t.route)) ?? claude;
