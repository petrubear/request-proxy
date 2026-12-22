export interface Target {
  name: string;
  format: "anthropic";
  /** Cabecera con la que el agente identifica su sesión. */
  sessionHeader: string;
  upstream: URL;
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
