import { h, mount, icon, badgeForState } from '../ui.js';
import { NAV, can } from '../app.js';

export const title = '更多';

export async function render(el, { state }) {
  mount(el, NAV.map((g) => {
    const items = g.items.filter((i) => !i.perm || can(i.perm[0], i.perm[1]));
    if (!items.length) return null;
    return h('section', { style: 'margin-bottom:20px' }, h('h3', null, g.group),
      h('div', { class: 'list' }, items.map((i) => {
        const m = i.module && state.modules.find((x) => x.id === i.module);
        return h('a', { class: 'list-item', href: '#' + i.path, style: 'text-decoration:none;color:inherit;align-items:center' },
          icon(i.icon), h('div', { class: 'grow title' }, i.label), m && m.status !== 'IMPLEMENTED' ? badgeForState(m.status) : null);
      })));
  }));
}
