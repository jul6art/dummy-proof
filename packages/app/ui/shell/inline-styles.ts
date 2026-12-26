// The terminal writes its styles inline, as `<style>` elements and `style` attributes, which the policy of the page
// refuses. They are handed to the browser as style sheets and properties set by the code, which it accepts. Nothing
// changes for the rest of the page: a component that brings its own styles is still refused.

/** Opens the terminal. The `<style>` elements it creates meanwhile are style sheets of the page. */
export function withItsStyles(open: () => void): void {
  const create = document.createElement.bind(document);
  document.createElement = (name: string, options?: ElementCreationOptions): HTMLElement => {
    if (name !== 'style') return create(name, options);
    // The policy refuses the element itself, even empty: another one takes its place, and shows nothing.
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets.push(sheet);
    const place = create('i');
    place.hidden = true;
    return Object.defineProperty(place, 'textContent', { set: (text: string) => sheet.replaceSync(text) });
  };
  try {
    open();
  } finally {
    // Back to the one of the browser.
    Reflect.deleteProperty(document, 'createElement');
  }
}

/** The exact colours of the agent come as the attribute of a `<span>`: the only elements this is for. */
HTMLSpanElement.prototype.setAttribute = function (this: HTMLSpanElement, name: string, value: string): void {
  if (name === 'style') this.style.cssText = value;
  else Element.prototype.setAttribute.call(this, name, value);
};
