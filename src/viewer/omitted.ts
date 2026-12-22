/** Lee las líneas de omitted.log; las anteriores a la sesión no la traen. */
export interface Omission {
  from: string;
  to: string;
  method: string;
  path: string;
  status: string;
  session?: string;
  count: number;
}

const LINE = /^(\S+Z) (\S+Z) (\S+) (\S+) (\d{3} \S+|sin respuesta \S+)(?: sesion=([A-Za-z0-9-]+))? omitidas=(\d+)$/;

export function parseOmitted(text: string): Omission[] {
  return text.split("\n").flatMap((line) => {
    const match = LINE.exec(line);
    if (!match) return [];
    const [, from, to, method, path, status, session, count] = match;
    return [{ from: from!, to: to!, method: method!, path: path!, status: status!, session, count: Number(count) }];
  });
}
