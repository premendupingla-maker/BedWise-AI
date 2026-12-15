import './styles/main.css';
import { startApp } from './App.js';
import { hydrateSession } from './services/auth.js';
import { store } from './services/store.js';

async function bootstrap() {
  await hydrateSession();
  await store.init();
  startApp(document.getElementById('app'));
}

bootstrap();
