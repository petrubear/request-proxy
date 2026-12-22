// @ts-check
import { t } from "./i18n.js";
import { createRefresher, INTERVALS } from "./refresh.js";
import { renderDetail, renderSessions, renderTurns } from "./render.js";

/** @typedef {import("./i18n.js").Lang} Lang */

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const panes = { sessions: byId("sessions"), turns: byId("turns"), detail: byId("detail") };
const themeButton = byId("theme");
const languageButton = byId("language");
const autoButton = byId("auto");
const status = byId("status");

/** @param {string} name */
const stored = (name) => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};
/** @param {string} name @param {string} value */
const remember = (name, value) => {
  try {
    localStorage.setItem(name, value);
  } catch {
    // La elección no se recordará.
  }
};

let lang = /** @type {Lang} */ (stored("lang") === "es" ? "es" : "en");
let theme = stored("theme") === "light" ? "light" : "dark";
let seconds = INTERVALS.includes(Number(stored("refresh"))) ? Number(stored("refresh")) : 0;

const state = {
  /** @type {any[]} */ sessions: [],
  /** @type {any[]} */ omissions: [],
  /** @type {string | undefined} */ session: undefined,
  /** @type {any} */ data: undefined,
  /** @type {string | undefined} */ request: undefined,
  /** @type {any} */ capture: undefined,
  /** @type {Set<string>} */ shut: new Set(),
  /** @type {Map<number, boolean>} */ opened: new Map(),
  /** @type {Map<number, string>} */ full: new Map(),
  view: "visual",
  /** @type {import("./render.js").Views["files"]} */ files: {},
  /** @type {Set<string>} */ shown: new Set(),
};

/** @param {string} url */
async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

/** @param {HTMLElement} pane @param {string} text */
function message(pane, text) {
  const p = document.createElement("p");
  p.className = "meta";
  p.textContent = text;
  pane.replaceChildren(p);
}

/** Repintar no debe quitar el foco a quien usa el teclado. */
function keepingFocus(/** @type {() => void} */ paint) {
  const key = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset.key;
  paint();
  if (key) /** @type {HTMLElement | null} */ (document.querySelector(`[data-key="${CSS.escape(key)}"]`))?.focus({ preventScroll: true });
}

const paintSessions = () =>
  keepingFocus(() => renderSessions(document, panes.sessions, state.sessions, state.session, pickSession, lang, state.omissions));

const paintTurns = () =>
  keepingFocus(() => renderTurns(document, panes.turns, state.data, state.request, state.shut, pickRequest, (turn) => {
    if (!state.shut.delete(turn)) state.shut.add(turn);
    paintTurns();
  }, lang));

const paintDetail = () =>
  keepingFocus(() => renderDetail(document, panes.detail, state.capture, state.opened, state.full,
    (index, open) => {
      state.opened.set(index, open);
      paintDetail();
    },
    async (index) => {
      const id = state.request;
      try {
        const { text } = await get(`/api/captures/${encodeURIComponent(String(id))}/blocks/${index}`);
        if (state.request !== id) return;
        state.full.set(index, text);
        paintDetail();
      } catch (error) {
        message(panes.detail, /** @type {Error} */ (error).message);
      }
    }, lang, {
      view: state.view,
      files: state.files,
      shown: state.shown,
      onView: (view) => {
        state.view = view;
        paintDetail();
        void loadFiles();
      },
      onShowAll: (name) => {
        state.shown.add(name);
        paintDetail();
      },
    }));

/** Pide los archivos que la vista elegida necesita y aún no tiene. */
async function loadFiles() {
  const { request: id, view, files } = state;
  /** @type {("md" | "request" | "response")[]} */
  const names = view === "raw" ? ["request", "response"] : view === "text" ? ["md"] : [];
  const missing = names.filter((name) => files[name] === undefined);
  if (!missing.length) return;
  await Promise.all(missing.map(async (name) => {
    try {
      const response = await fetch(`/api/captures/${encodeURIComponent(String(id))}/files/${name}`);
      files[name] = response.ok ? await response.text() : null;
    } catch {
      files[name] = null;
    }
  }));
  // Si ya se eligió otra petición u otra vista, no se toca la pantalla.
  if (state.files === files && state.view === view) paintDetail();
}

// Si la persona ya eligió otra cosa, la respuesta atrasada se descarta.
/** @param {string} key */
async function pickSession(key) {
  state.session = key;
  state.request = undefined;
  state.shut = new Set();
  paintSessions();
  message(panes.turns, t(lang, "loading"));
  message(panes.detail, t(lang, "pickRequest"));
  try {
    const data = await get(`/api/sessions/${encodeURIComponent(key)}`);
    if (state.session !== key) return;
    state.data = data;
    paintTurns();
  } catch (error) {
    if (state.session === key) message(panes.turns, /** @type {Error} */ (error).message);
  }
}

/** @param {string} id */
async function pickRequest(id) {
  state.request = id;
  state.opened = new Map();
  state.full = new Map();
  state.files = {};
  state.shown = new Set();
  paintTurns();
  message(panes.detail, t(lang, "loading"));
  try {
    const capture = await get(`/api/captures/${encodeURIComponent(id)}`);
    if (state.request !== id) return;
    const listed = [...state.data.turns.flatMap((/** @type {any} */ t) => t.requests), ...state.data.unassigned];
    capture.meta.title = listed.find((r) => r.id === id)?.title;
    state.capture = capture;
    panes.detail.scrollTop = 0;
    paintDetail();
    void loadFiles();
    // En pantalla estrecha el detalle queda debajo de las listas.
    if (matchMedia("(max-width: 900px)").matches) panes.detail.scrollIntoView();
  } catch (error) {
    if (state.request === id) message(panes.detail, /** @type {Error} */ (error).message);
  }
}

/** Textos fijos de la página y de los controles. */
function paintChrome() {
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = theme;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(lang, /** @type {HTMLElement} */ (node).dataset.i18n ?? "");
  }
  themeButton.textContent = t(lang, theme === "dark" ? "lightTheme" : "darkTheme");
  languageButton.textContent = t(lang, "language");
  autoButton.textContent = t(lang, seconds ? "autoOn" : "autoOff", { n: seconds });
  autoButton.setAttribute("aria-pressed", String(seconds > 0));
}

function paintAll() {
  paintChrome();
  if (!state.sessions.length) {
    if (state.omissions.length) paintSessions();
    else message(panes.sessions, t(lang, "emptySessions"));
    message(panes.turns, t(lang, "emptyTurns"));
    message(panes.detail, t(lang, "emptyDetail"));
    return;
  }
  paintSessions();
  if (state.data) paintTurns();
  if (state.capture && state.capture.meta.id === state.request) paintDetail();
  else message(panes.detail, t(lang, "pickRequest"));
}

/** Trae lo nuevo sin perder la selección; solo repinta lo que cambió. */
async function refresh() {
  if (document.hidden) return;
  try {
    const { sessions, omissions } = await get("/api/sessions");
    status.textContent = "";
    const changed = JSON.stringify([sessions, omissions]) !== JSON.stringify([state.sessions, state.omissions]);
    state.sessions = sessions;
    state.omissions = omissions;
    const key = state.session;
    if (!sessions.some((/** @type {any} */ s) => s.key === key)) {
      if (sessions.length) await pickSession(sessions[0].key);
      else if (changed) paintAll();
      return;
    }
    if (changed) paintSessions();
    const data = await get(`/api/sessions/${encodeURIComponent(String(key))}`);
    if (state.session !== key || JSON.stringify(data) === JSON.stringify(state.data)) return;
    state.data = data;
    paintTurns();
  } catch (error) {
    status.textContent = t(lang, "refreshFailed", { error: /** @type {Error} */ (error).message });
  }
}

const refresher = createRefresher(refresh);

themeButton.addEventListener("click", () => {
  theme = theme === "dark" ? "light" : "dark";
  remember("theme", theme);
  paintChrome();
});
languageButton.addEventListener("click", () => {
  lang = lang === "en" ? "es" : "en";
  remember("lang", lang);
  paintAll();
});
autoButton.addEventListener("click", () => {
  seconds = INTERVALS[(INTERVALS.indexOf(seconds) + 1) % INTERVALS.length] ?? 0;
  remember("refresh", String(seconds));
  paintChrome();
  refresher.set(seconds);
});

paintChrome();
try {
  ({ sessions: state.sessions, omissions: state.omissions } = await get("/api/sessions"));
  if (state.sessions.length) await pickSession(state.sessions[0].key);
  else paintAll();
} catch (error) {
  message(panes.sessions, /** @type {Error} */ (error).message);
}
refresher.set(seconds);
