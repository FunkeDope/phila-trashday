// Builds elements. Text is always set as text, never parsed as HTML: alerts
// and addresses are written elsewhere.

const SVG = 'http://www.w3.org/2000/svg';

function fill(element, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (name.startsWith('on')) {
      element.addEventListener(name.slice(2), value);
    } else {
      element.setAttribute(name, value === true ? '' : value);
    }
  }
  element.append(...children.flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false && c !== ''));
  return element;
}

// h makes an HTML element: h('button', { type: 'button', onclick: fn }, 'Save').
// Props are attributes, and "on…" ones are event listeners.
export function h(tag, props, ...children) {
  return fill(document.createElement(tag), props, children);
}

// svg makes an SVG element, the same way.
export function svg(tag, props, ...children) {
  return fill(document.createElementNS(SVG, tag), props, children);
}

// sourceLink links to the page something comes from.
export function sourceLink(source, text = source.title, props = {}) {
  return h('a', { href: source.url, rel: 'noopener noreferrer', target: '_blank', ...props }, text);
}
