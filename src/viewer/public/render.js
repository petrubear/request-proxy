// @ts-check
// Pinta con textContent: lo capturado nunca se interpreta como HTML.

import { t } from "./i18n.js";

/** @typedef {import("./i18n.js").Lang} Lang */

/**
 * @param {Document} doc
 * @param {string} tag
 * @param {string} className
 * @param {...(Node | string)} children
 */
function el(doc, tag, className, ...children) {
  const node = doc.createElement(tag);
  node.className = className;
  for (const child of children) {
    if (typeof child === "string") {
      const span = doc.createElement("span");
      span.textContent = child;
      node.append(span);
    } else node.append(child);
  }
  return node;
}

/**
 * @param {Document} doc @param {string} className @param {string} key @param {() => void} onClick
 * @param {...(Node | string)} children
 */
function button(doc, className, key, onClick, ...children) {
  const node = el(doc, "button", className, ...children);
  node.setAttribute("type", "button");
  node.setAttribute("data-key", key);
  node.addEventListener("click", onClick);
  return node;
}

const LOCALE = { en: "en-US", es: "es" };
/** @param {string} iso @param {Lang} lang */
const time = (iso, lang) => new Date(iso).toLocaleTimeString(LOCALE[lang], { hour12: false });
/** @param {string} iso @param {Lang} lang */
const day = (iso, lang) => new Date(iso).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" });
/** @param {number} bytes */
const size = (bytes) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);
/** @param {number} n @param {Lang} lang */
const count = (n, lang) => `${n} ${t(lang, n === 1 ? "request" : "requests")}`;
/** @param {Lang} lang @param {string} group @param {{key: string, name?: string, n?: number}} message */
const say = (lang, group, message) => t(lang, `${group}.${message.key}`, message);
/** @param {{status?: number, outcome?: string}} item @param {Lang} lang */
const state = (item, lang) => {
  // Un error del proveedor llega entero: "Completa" confundiría.
  const failed = (item.status ?? 0) >= 400 && item.outcome === "complete";
  const outcome = item.outcome && t(lang, `outcome.${failed ? "failed" : item.outcome}`);
  return [item.status, outcome].filter(Boolean).join(" · ") || t(lang, "noStatus");
};

/**
 * @param {Document} doc @param {HTMLElement} root @param {any[]} sessions
 * @param {string | undefined} selected @param {(key: string) => void} onPick @param {Lang} [lang]
 */
export function renderSessions(doc, root, sessions, selected, onPick, lang = "en") {
  root.replaceChildren(
    ...sessions.map((s) => {
      const problems = s.problems ? ` · ${t(lang, "problemsCount", { n: s.problems })}` : "";
      const node = button(
        doc, "card", `s:${s.key}`, () => onPick(s.key),
        el(doc, "span", "name", s.name ?? t(lang, "noSession")),
        el(doc, "span", "meta", `${String(s.key).slice(0, 8)} · ${day(s.lastAt, lang)} ${time(s.lastAt, lang)}`),
        el(doc, "span", "meta", `${count(s.count, lang)}${problems}`),
      );
      node.setAttribute("aria-pressed", String(s.key === selected));
      return node;
    }),
  );
}

/** @param {Document} doc @param {any} r @param {string | undefined} selected @param {(id: string) => void} onPick @param {Lang} lang */
function requestCard(doc, r, selected, onPick, lang) {
  const strip = el(doc, "span", "strip");
  for (const block of r.strip ?? []) {
    const part = el(doc, "span", `part kind-${block.kind}`);
    // Propiedad, no atributo style: la CSP solo bloquea el atributo.
    part.style.flexGrow = String(Math.max(1, Math.sqrt(block.bytes / 100)));
    strip.append(part);
  }
  const aux = r.aux ? ` · ${t(lang, "aux")}` : "";
  const node = button(
    doc, "card", `r:${r.id}`, () => onPick(r.id),
    el(doc, "span", "row meta", `${time(r.startedAt, lang)}${aux}`, el(doc, "span", r.problem ? "bad" : "good", state(r, lang))),
    el(doc, "span", "name", say(lang, "title", r.title)),
    ...(r.issue ? [el(doc, "span", "bad", t(lang, `issue.${r.issue}`))] : []),
    strip,
  );
  node.setAttribute("aria-pressed", String(r.id === selected));
  return node;
}

/**
 * @param {Document} doc @param {HTMLElement} root @param {{turns: any[], unassigned: any[]}} data
 * @param {string | undefined} selected @param {Set<string>} shut
 * @param {(id: string) => void} onPick @param {(turn: string) => void} onToggle @param {Lang} [lang]
 */
export function renderTurns(doc, root, data, selected, shut, onPick, onToggle, lang = "en") {
  const nodes = data.turns.map((turn) => {
    const key = String(turn.number);
    const open = !shut.has(key);
    const problems = turn.requests.some((/** @type {any} */ r) => r.problem);
    const header = button(
      doc, "turn", `t:${key}`, () => onToggle(key),
      el(doc, "span", "row meta", t(lang, "turn", { n: key }), el(doc, "span", problems ? "bad" : "",
        `${count(turn.requests.length, lang)} · ${(turn.durationMs / 1000).toFixed(1)} s${problems ? ` · ${t(lang, "problems")}` : ""}`)),
      el(doc, "span", "name prompt", turn.prompt.length > 160 ? `${turn.prompt.slice(0, 160)}…` : turn.prompt),
    );
    header.setAttribute("aria-expanded", String(open));
    const group = el(doc, "div", "group", header);
    if (open) {
      group.append(el(doc, "div", "requests", ...turn.requests.map((/** @type {any} */ r) => requestCard(doc, r, selected, onPick, lang))));
    }
    return group;
  });
  if (data.unassigned.length) {
    nodes.push(el(doc, "div", "group",
      el(doc, "h2", "heading", t(lang, "unclassified")),
      ...data.unassigned.map((r) => requestCard(doc, r, selected, onPick, lang))));
  }
  root.replaceChildren(...nodes);
}

/**
 * @param {Document} doc @param {HTMLElement} root @param {{meta: any, blocks: any[]}} capture
 * @param {Map<number, boolean>} opened bloques que la persona abrió o cerró
 * @param {Map<number, string>} full texto completo ya pedido
 * @param {(index: number, open: boolean) => void} onToggle @param {(index: number) => void} onFull
 * @param {Lang} [lang]
 */
export function renderDetail(doc, root, capture, opened, full, onToggle, onFull, lang = "en") {
  const { meta, blocks } = capture;
  const summary = [meta.model, `${meta.durationMs} ms`, (meta.status || meta.outcome) && `HTTP ${state(meta, lang)}`,
    time(meta.startedAt, lang)].filter(Boolean).join(" · ");
  const nodes = [
    el(doc, "h1", "title", meta.title ? say(lang, "title", meta.title) : t(lang, "captured")),
    el(doc, "p", "meta", summary),
    el(doc, "p", "meta", meta.id),
    ...(meta.issue ? [el(doc, "p", "notice", t(lang, `issue.${meta.issue}`))] : []),
  ];
  let zone = "";
  blocks.forEach((block, index) => {
    if (block.zone !== zone) {
      zone = block.zone;
      nodes.push(el(doc, "h2", "heading", t(lang, zone === "req" ? "sent" : "received")));
    }
    const open = opened.get(index) ?? !block.collapsed;
    const kind = t(lang, `kind.${block.kind}`);
    const label = say(lang, "label", block.label);
    const header = button(
      doc, "block-head", `b:${index}`, () => onToggle(index, !open),
      el(doc, "span", `chip kind-${block.kind}`, kind),
      el(doc, "span", "label", label === kind ? "" : label),
      el(doc, "span", "meta", size(block.bytes)),
    );
    header.setAttribute("aria-expanded", String(open));
    const article = el(doc, "article", "block", header);
    if (open) {
      const body = el(doc, "div", "body");
      body.textContent = block.note ? say(lang, "note", block.note) : full.get(index) ?? block.preview;
      article.append(body);
      if (block.truncated && !full.has(index)) {
        article.append(button(doc, "more", `m:${index}`, () => onFull(index), t(lang, "showAll")));
      }
    }
    nodes.push(article);
  });
  root.replaceChildren(...nodes);
}
