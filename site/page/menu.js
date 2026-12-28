// The design switch, in the header's menu.

import { h } from '../lib/dom.js';

// wireMenu fills the menu with the designs. choose is told which was picked.
export function wireMenu({ menu, list, designs, current, choose }) {
  const show = (id) => {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(designs[i].id === id)));
    document.documentElement.dataset.design = id;
  };
  const buttons = designs.map(({ id, name }) => h('button', {
    type: 'button',
    onclick: () => {
      show(id);
      close();
      choose(id);
    },
  }, name));
  list.replaceChildren(h('span', {}, 'Design'), ...buttons);
  show(current);

  function close() {
    const hadFocus = menu.contains(document.activeElement);
    menu.open = false;
    if (hadFocus) {
      menu.querySelector('summary').focus();
    }
  }

  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target)) {
      menu.open = false;
    }
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) {
      close();
    }
  });
}
