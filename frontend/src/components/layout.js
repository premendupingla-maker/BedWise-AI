import { icon } from './icons.js';
import { esc } from '../utils/helpers.js';

export const NAV = [
  ['dashboard', 'Dashboard', 'layout'], ['registration', 'Emergency Registration', 'userplus'], ['records', 'Patient Records', 'folder'],
  ['monitoring', 'Daily Monitoring', 'activity'], ['beds', 'Bed Management', 'bed'], ['recommendations', 'AI Recommendations', 'sparkles'], ['history', 'Transfer History', 'history'],
];

export const shell = (user) => {
  const initials = user?.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return `
<div class="app">
  <aside class="sidebar" id="sidebar" aria-label="Main navigation">
    <a class="brand" href="#/dashboard"><img src="/assets/logo.svg" alt="" width="36" height="36"><span><strong>BedWise AI</strong><small>Smart hospital bed management</small></span></a>
    <nav>${NAV.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}">${icon(i)}<span>${l}</span></a>`).join('')}</nav>
    <div class="side-note"><span class="dot"></span> ${user ? 'Backend connected' : 'Sign in required'}<br><small>Authenticated MongoDB API · Gemini AI advisory.</small></div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn menu-btn" id="menu" aria-label="Open menu">${icon('menu', 22)}</button>
      <label class="search"><span class="sr">Search patients or beds</span>${icon('search')}<input id="gsearch" type="search" placeholder="Search patient or bed, then press Enter"></label>
      <span class="demo-tag">${user ? 'Backend Connected · Educational Prototype' : 'Staff Sign-In Required'}</span>
      <button class="btn danger" id="escalate">${icon('alert')} Emergency escalation</button>
      <div class="user">${user
        ? `<span class="avatar">${esc(initials)}</span><span><strong>${esc(user.name)}</strong><small>${esc(user.role)}</small></span><button class="btn ghost logout-btn" id="logout" type="button">Log out</button>`
        : '<button class="btn primary" id="login" type="button">Log in</button>'}</div>
    </header>
    <main id="view" tabindex="-1"></main>
  </div>
</div>`;
};
