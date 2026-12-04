/**
 * Hash 路由＋權限守門（僅改善體驗；真正的授權在後端）。
 */
const routes = new Map();
let notFound = null;
let current = null;

export function route(path, def) { routes.set(path, def); }
export function fallback(def) { notFound = def; }
export function currentPath() { return (location.hash || '#/dashboard').slice(1).split('?')[0]; }
export function query() { return new URLSearchParams((location.hash.split('?')[1]) || ''); }
export function go(path) { if (location.hash !== '#' + path) location.hash = '#' + path; else render(); }

let guard = () => true;
let renderer = () => {};
export function setGuard(fn) { guard = fn; }
export function setRenderer(fn) { renderer = fn; }

export async function render() {
  const path = currentPath();
  const def = routes.get(path) || notFound;
  if (current && current.leave && current.leave() === false) return;
  if (!guard(def, path)) return;
  current = def;
  await renderer(def, path);
}

export function start() {
  window.addEventListener('hashchange', render);
  render();
}

export function allRoutes() { return routes; }
