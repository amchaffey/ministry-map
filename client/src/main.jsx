/**
 * @file   main.jsx
 * @brief  React application entry point — mounts the root component into the DOM.
 *
 * This file is the equivalent of `main()` for the frontend. Vite uses it as
 * the module graph entry point (configured in index.html via
 * `<script type="module" src="/src/main.jsx">`). Everything the browser loads
 * is reachable by following imports from here.
 *
 * `StrictMode` is a React development tool that intentionally double-invokes
 * render functions and effects to surface bugs caused by impure rendering or
 * missing effect cleanup. It has no effect in production builds.
 * Think of it as running with sanitizers enabled (`-fsanitize=address`) during
 * development but not in release.
 */

import { StrictMode }    from 'react';
import { createRoot }    from 'react-dom/client';
import App               from './App.jsx';

// `document.getElementById('root')` finds the <div id="root"> in index.html —
// the single DOM node React takes ownership of. After this call React manages
// all DOM mutations inside that node; nothing outside it is touched.
//
// `createRoot` is the React 18 API for concurrent rendering. It returns a
// root object whose `.render()` method kicks off the first render pass.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
