// @ts-check
/** Textos de la interfaz. El contenido capturado no se traduce. */

/** @type {Record<string, string>} */
const en = {
  sessions: "Sessions", turns: "Turns", turn: "Turn {n}", unclassified: "Unclassified",
  request: "request", requests: "requests", problemsCount: "{n} with problems", problems: "with problems",
  aux: "auxiliary", sent: "Request (sent)", received: "Response (received)", showAll: "Show all",
  noSession: "No session", loading: "Loading...", pickRequest: "Select a request.",
  emptySessions: "No captures yet.", emptyTurns: "Start the proxy with: npm start -- claude",
  emptyDetail: "Then use Claude Code and refresh this page.",
  lightTheme: "Light theme", darkTheme: "Dark theme", language: "Language: EN",
  autoOff: "Auto refresh: off", autoOn: "Auto refresh: {n}s", refreshFailed: "Refresh failed: {error}",
  captured: "Captured request", noStatus: "No status",
  "kind.system": "System", "kind.tools": "Tools", "kind.history": "History", "kind.user": "User",
  "kind.tool_use": "Tool call", "kind.tool_result": "Result", "kind.thinking": "Thinking", "kind.text": "Text",
  "kind.error": "Error", "kind.other": "Other",
  "outcome.complete": "Complete", "outcome.client-cut": "Cancelled", "outcome.upstream-cut": "Cut by provider",
  "outcome.shutdown": "Proxy closed", "outcome.upstream-error": "No response from provider",
  "outcome.failed": "Provider error",
  "label.system": "System instructions", "label.tools": "Tools ({n})", "label.history": "Earlier history ({n} messages)",
  "label.reply": "Response", "label.previousReply": "Previous response", "label.user": "User",
  "label.agentInstruction": "Agent instruction", "label.localCommand": "Local command",
  "label.reminder": "Agent reminder", "label.systemNotice": "System notice", "label.thinking": "Thinking",
  "label.call": "Call · {name}", "label.result": "Result · {name}", "label.resultUnknown": "Result",
  "label.providerError": "Provider error", "label.incomplete": "Incomplete", "label.unhandled": "Unhandled events",
  "label.raw": "Not interpreted", "label.encoded": "Not decompressed", "label.block": "{name}",
  "note.noResponse": "(No response)",
  "note.thinkingHidden": "The API hid the reasoning: it only sent an encrypted signature.\nTo ask for summaries, add \"showThinkingSummaries\": true to ~/.claude/settings.json and restart Claude Code. It applies to new requests only.",
  "note.thinkingHiddenTokens": "The API hid the reasoning ({n} thinking tokens in this response): it only sent an encrypted signature.\nTo ask for summaries, add \"showThinkingSummaries\": true to ~/.claude/settings.json and restart Claude Code. It applies to new requests only.",
  "label.thinkingHidden": "Hidden by the API",
  "note.truncated": "Truncated response: the stream did not finish.",
  "note.encoded": "Encoding {name}: the content is in response.json",
  "title.title": "Session title", "title.suggestion": "Automatic suggestion", "title.probe": "Agent check",
  "title.resultOf": "Result of {name}", "title.callTo": "Call to {name}", "title.response": "Response",
  "title.noContent": "No content",
  "issue.missingMd": "Missing .md document: incomplete capture", "issue.badMd": "Incomplete .md document",
  "issue.oldFormat": "Old format (.bin): cannot be shown", "issue.badRequest": "request.json damaged or missing",
  "issue.badResponse": "response.json damaged or missing",
};

/** @type {Record<string, string>} */
const es = {
  sessions: "Sesiones", turns: "Turnos", turn: "Turno {n}", unclassified: "Sin clasificar",
  request: "petición", requests: "peticiones", problemsCount: "{n} con problemas", problems: "con problemas",
  aux: "auxiliar", sent: "Petición (enviado)", received: "Respuesta (recibido)", showAll: "Ver completo",
  noSession: "Sin sesión", loading: "Cargando...", pickRequest: "Elige una petición.",
  emptySessions: "No hay capturas todavía.", emptyTurns: "Arranca el proxy con: npm start -- claude",
  emptyDetail: "Después usa Claude Code y actualiza esta página.",
  lightTheme: "Tema claro", darkTheme: "Tema oscuro", language: "Idioma: ES",
  autoOff: "Auto refresh: apagado", autoOn: "Auto refresh: {n}s", refreshFailed: "No se pudo actualizar: {error}",
  captured: "Petición capturada", noStatus: "Sin estado",
  "kind.system": "Sistema", "kind.tools": "Herramientas", "kind.history": "Historial", "kind.user": "Usuario",
  "kind.tool_use": "Llamada", "kind.tool_result": "Resultado", "kind.thinking": "Razonamiento", "kind.text": "Texto",
  "kind.error": "Error", "kind.other": "Otro",
  "outcome.complete": "Completa", "outcome.client-cut": "Cancelada", "outcome.upstream-cut": "Cortada por el proveedor",
  "outcome.shutdown": "Cierre del proxy", "outcome.upstream-error": "Sin respuesta del proveedor",
  "outcome.failed": "Error del proveedor",
  "label.system": "Instrucciones de sistema", "label.tools": "Herramientas ({n})",
  "label.history": "Historial anterior ({n} mensajes)", "label.reply": "Respuesta",
  "label.previousReply": "Respuesta anterior", "label.user": "Usuario",
  "label.agentInstruction": "Instrucción del agente", "label.localCommand": "Comando local",
  "label.reminder": "Recordatorio del agente", "label.systemNotice": "Aviso del sistema",
  "label.thinking": "Razonamiento", "label.call": "Llamada · {name}", "label.result": "Resultado · {name}",
  "label.resultUnknown": "Resultado", "label.providerError": "Error del proveedor", "label.incomplete": "Incompleta",
  "label.unhandled": "Eventos sin interpretar", "label.raw": "Sin interpretar", "label.encoded": "Sin descomprimir",
  "label.block": "{name}",
  "note.noResponse": "(Sin respuesta)",
  "note.thinkingHidden": "La API ocultó el razonamiento: solo envió una firma cifrada.\nPara pedir resúmenes, agrega \"showThinkingSummaries\": true en ~/.claude/settings.json y reinicia Claude Code. Solo afecta a las peticiones nuevas.",
  "note.thinkingHiddenTokens": "La API ocultó el razonamiento ({n} tokens de razonamiento en esta respuesta): solo envió una firma cifrada.\nPara pedir resúmenes, agrega \"showThinkingSummaries\": true en ~/.claude/settings.json y reinicia Claude Code. Solo afecta a las peticiones nuevas.",
  "label.thinkingHidden": "Oculto por la API",
  "note.truncated": "Respuesta truncada: el stream no llegó a su final.",
  "note.encoded": "Codificación {name}: el contenido está en response.json",
  "title.title": "Título de la sesión", "title.suggestion": "Sugerencia automática",
  "title.probe": "Comprobación del agente", "title.resultOf": "Resultado de {name}",
  "title.callTo": "Llamada a {name}", "title.response": "Respuesta", "title.noContent": "Sin contenido",
  "issue.missingMd": "Falta el documento .md: captura incompleta", "issue.badMd": "Documento .md incompleto",
  "issue.oldFormat": "Formato anterior (.bin): no se puede mostrar",
  "issue.badRequest": "request.json dañado o ausente", "issue.badResponse": "response.json dañado o ausente",
};

export const MESSAGES = { en, es };
/** @typedef {keyof typeof MESSAGES} Lang */

/** @param {Lang} lang @param {string} key @param {Record<string, unknown>} [vars] */
export function t(lang, key, vars = {}) {
  return (MESSAGES[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ""));
}
