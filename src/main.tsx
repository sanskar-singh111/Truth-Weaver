import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import PrivacyPolicy from './pages/PrivacyPolicy.tsx';
import Terms from './pages/Terms.tsx';
import './index.css';

// The server answers every path with this page, so the path picks what to show
const path = window.location.pathname.replace(/\/+$/, '');
const Page = path === '/privacy' ? PrivacyPolicy : path === '/terms' ? Terms : App;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
