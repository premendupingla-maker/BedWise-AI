import { shell } from './components/layout.js';
import { renderAuth } from './components/authView.js';
import { getCurrentUser, signOut } from './services/auth.js';
import { openEscalation } from './components/escalation.js';
import { store } from './services/store.js';
import dashboard from './pages/DashboardPage.js';
import registration from './pages/RegistrationPage.js';
import records from './pages/RecordsPage.js';
import monitoring from './pages/MonitoringPage.js';
import beds from './pages/BedsPage.js';
import recommendations from './pages/RecommendationsPage.js';
import history from './pages/HistoryPage.js';

const routes = { dashboard, registration, records, monitoring, beds, recommendations, history };

export function startApp(root) {
  let page = dashboard;
  let appVisible = true;
  let authOverlay = null;

  const render = () => {
    if (!appVisible) return;
    const view = root.querySelector('#view');
    const key = location.hash.replace('#/', '') || 'dashboard';
    page = routes[key] || dashboard;
    const a = document.activeElement;
    const id = a && a.id, pos = a?.selectionStart;
    view.innerHTML = page.render();
    document.title = `${page.title} | BedWise AI`;
    root.querySelectorAll('[data-nav]').forEach((l) => l.classList.toggle('active', l.dataset.nav === (routes[key] ? key : 'dashboard')));
    page.mount?.(view);
    const el = id && document.getElementById(id);
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* not a text input */ } }
  };

  const showApp = () => {
    root.innerHTML = shell(getCurrentUser());
    const view = root.querySelector('#view');
    root.querySelector('#escalate').addEventListener('click', openEscalation);
    root.querySelector('#menu').addEventListener('click', () => root.querySelector('#sidebar').classList.toggle('open'));
    root.querySelector('#login')?.addEventListener('click', openLogin);
    root.querySelector('#logout')?.addEventListener('click', () => { signOut(); showApp(); });
    root.querySelector('#gsearch').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      store.ui.globalSearch = e.target.value.trim();
      e.target.value = '';
      if (location.hash === '#/records') render(); else location.hash = '#/records';
    });
    render();
  };

  const openLogin = () => {
    if (authOverlay) return;
    authOverlay = document.createElement('div');
    authOverlay.className = 'auth-overlay';
    document.body.append(authOverlay);
    const closeLogin = () => {
      document.removeEventListener('keydown', onAuthKey);
      authOverlay?.remove();
      authOverlay = null;
    };
    const onAuthKey = (event) => { if (event.key === 'Escape') closeLogin(); };
    authOverlay.addEventListener('click', (event) => { if (event.target === authOverlay) closeLogin(); });
    document.addEventListener('keydown', onAuthKey);
    renderAuth(authOverlay, () => {
      closeLogin();
      location.hash = '#/dashboard';
      showApp();
    }, closeLogin);
  };

  window.addEventListener('hashchange', () => {
    if (!appVisible) return;
    root.querySelector('#sidebar').classList.remove('open');
    render();
    window.scrollTo(0, 0);
    root.querySelector('#view').focus();
  });
  store.subscribe(() => {
    if (!appVisible) return;
    if (page.static) return;
    if (document.activeElement?.closest?.('.reg-form')) return; // never wipe a form being typed in
    render();
  });
  showApp();
}
