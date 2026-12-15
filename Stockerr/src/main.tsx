import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import PaytmCallback from './components/PaytmCallback';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname.replace(/\/$/, '') === '/callback' ? <PaytmCallback /> : <App />}
  </React.StrictMode>,
);
