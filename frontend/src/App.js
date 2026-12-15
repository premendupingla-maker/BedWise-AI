import { shell } from './components/layout.js';
import { renderAuth } from './components/authView.js';
import { getCurrentUser, onAuthChange, signOut } from './services/auth.js';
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
  let lastUserId = getCurrentUser()?.id || null;

  const render = () => {
    if (!appVisible) return;
    const view = root.querySelector('#view');
    if (!view) return;
    const key = location.hash.replace('#/', '') || 'dashboard';
    page = routes[key] || dashboard;
    const a = document.activeElement;
    const id = a && a.id;
    const pos = a?.selectionStart;
    view.innerHTML = page.render();
    document.title = `${page.title} | BedWise AI`;
    root.querySelectorAll('[data-nav]').forEach((l) => l.classList.toggle('active', l.dataset.nav === (routes[key] ? key : 'dashboard')));
    view.querySelectorAll('[data-retry-store]').forEach((btn) => {
      btn.addEventListener('click', () => { store.refresh(); });
    });
    view.querySelectorAll('[data-open-login]').forEach((btn) => {
      btn.addEventListener('click', openLogin);
    });
    page.mount?.(view);
    const el = id && document.getElementById(id);
    if (el) {
      el.focus();
      try { el.setSelectionRange(pos, pos); } catch { /* not a text input */ }
    }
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
    renderAuth(
      authOverlay,
      async () => {
        closeLogin();
        location.hash = '#/dashboard';
        await store.refresh();
        showApp();
      },
      closeLogin
    );
  };

  const showApp = () => {
    root.innerHTML = shell(getCurrentUser());
    root.querySelector('#escalate').addEventListener('click', openEscalation);
    root.querySelector('#menu').addEventListener('click', () => root.querySelector('#sidebar').classList.toggle('open'));
    root.querySelector('#login')?.addEventListener('click', openLogin);
    root.querySelector('#logout')?.addEventListener('click', async () => {
      await signOut();
      store.clear();
      showApp();
    });
    root.querySelector('#gsearch').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      store.ui.globalSearch = e.target.value.trim();
      e.target.value = '';
      if (location.hash === '#/records') render();
      else location.hash = '#/records';
    });
    render();
  };

  onAuthChange((user) => {
    const nextUserId = user?.id || null;
    if (nextUserId !== lastUserId) {
      lastUserId = nextUserId;
      if (!nextUserId) {
        store.clear();
      }
      showApp();
    }
  });

  window.addEventListener('hashchange', () => {
    if (!appVisible) return;
    root.querySelector('#sidebar')?.classList.remove('open');
    render();
    window.scrollTo(0, 0);
    root.querySelector('#view')?.focus();
  });

  store.subscribe(() => {
    if (!appVisible) return;
    if (page.static) return;
    if (document.activeElement?.closest?.('.reg-form')) return;
    render();
  });

  showApp();
}
