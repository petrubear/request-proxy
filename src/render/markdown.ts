export interface View {
  parameters?: string;
  system?: string;
  tools?: string;
  messages: string;
  response: string;
}

/** Bloque de codigo con una valla mas larga que cualquiera del contenido. */
export function fence(content: string, language = ""): string {
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${language}\n${content}\n${ticks}`;
}

export const json = (value: unknown) => fence(JSON.stringify(value, null, 2), "json");
