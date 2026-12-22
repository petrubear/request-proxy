// @ts-check
export const INTERVALS = [0, 5, 10, 30];

/**
 * Repite `task` cada N segundos. La siguiente espera empieza cuando termina la
 * anterior, así que nunca se solapan.
 * @param {() => Promise<void>} task
 * @param {(fn: () => void, ms: number) => any} [schedule]
 * @param {(timer: any) => void} [cancel]
 */
export function createRefresher(task, schedule = setTimeout.bind(globalThis), cancel = clearTimeout.bind(globalThis)) {
  /** @type {any} */
  let timer;
  let seconds = 0;
  let generation = 0;
  const wait = () => {
    const mine = generation;
    timer = schedule(async () => {
      try {
        await task();
      } finally {
        if (mine === generation) wait();
      }
    }, seconds * 1000);
  };
  return {
    /** @param {number} next 0 lo apaga */
    set(next) {
      generation++;
      cancel(timer);
      seconds = next;
      if (seconds > 0) wait();
    },
  };
}
