import './styles/main.css';
import { startApp } from './App.js';
import { store } from './services/store.js';

store.init();
startApp(document.getElementById('app'));
