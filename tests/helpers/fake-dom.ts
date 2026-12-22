/** Lo mínimo del DOM que usa render.js. */
export class El {
  tag: string;
  children: El[] = [];
  attributes: Record<string, string> = {};
  style: Record<string, unknown> = {};
  className = "";
  own = "";
  onclick?: () => void;
  constructor(tag: string) {
    this.tag = tag;
  }
  set textContent(value: string) {
    this.own = value;
    this.children = [];
  }
  get textContent(): string {
    return this.own + this.children.map((c) => c.textContent).join(" ");
  }
  append(...nodes: El[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: El[]) {
    this.children = nodes;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  addEventListener(_: string, fn: () => void) {
    this.onclick = fn;
  }
  all(): El[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}
export const doc = { createElement: (tag: string) => new El(tag) } as unknown as Document;
export const root = () => new El("div");
export const dom = (el: El) => el as unknown as HTMLElement;
export const buttons = (el: El) => el.all().filter((e) => e.tag === "button");
