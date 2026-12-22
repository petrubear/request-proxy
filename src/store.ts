import { randomBytes } from "node:crypto";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Episode } from "./burst.ts";

export interface CaptureFiles {
  startedAt: Date;
  session?: string;
  request: string;
  response: string;
  document: (id: string) => Promise<string>;
}

export async function appendOmitted(dir: string, episode: Episode): Promise<void> {
  const { first, last, method, path: shownPath, status, session, omitted } = episode;
  const times = `${new Date(first).toISOString()} ${new Date(last).toISOString()}`;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await appendFile(
    path.join(dir, "omitted.log"),
    `${times} ${method} ${shownPath} ${status} ${session ? `sesion=${session} ` : ""}omitidas=${omitted}\n`,
    { mode: 0o600 },
  );
}

const issued = new Set<string>();
let issuedStamp = "";

/** Hora de inicio ordenable mas sufijo al azar, sin repetir dentro del proceso. */
export function newId(startedAt: Date): string {
  const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
  if (stamp !== issuedStamp) {
    issued.clear();
    issuedStamp = stamp;
  }
  let id: string;
  do id = `${stamp}-${randomBytes(3).toString("hex")}`;
  while (issued.has(id));
  issued.add(id);
  return id;
}

const PRIVATE = { flag: "wx", mode: 0o600 } as const;

export async function writeCapture(
  dir: string,
  capture: CaptureFiles,
  makeId: (startedAt: Date) => string = newId,
): Promise<string> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  for (;;) {
    // Viene del cliente y acaba en una ruta: solo letras, números y guiones.
    const session = capture.session?.replace(/[^A-Za-z0-9-]/g, "").slice(0, 8) || "sin-sesion";
    const id = `${makeId(capture.startedAt)}_${session}`;
    const base = path.join(dir, id);
    try {
      // El primer archivo reserva el id frente a otros procesos.
      await writeFile(`${base}.request.json`, capture.request, PRIVATE);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    await writeFile(`${base}.response.json`, capture.response, PRIVATE);
    await writeFile(`${base}.md`, await capture.document(id), PRIVATE);
    return id;
  }
}
