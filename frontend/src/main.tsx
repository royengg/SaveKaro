import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./components/layout/page-shell.css";
import "./components/content/buyer-pages.css";
import "./components/content/category-grid.css";
import App from "./App.tsx";
import { preconnectCriticalOrigins } from "./lib/preconnect";
import { initializeAnalytics } from "./lib/analytics/posthog";

preconnectCriticalOrigins();
initializeAnalytics();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
