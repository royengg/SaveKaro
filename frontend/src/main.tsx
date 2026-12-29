import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./components/layout/page-shell.css";
import "./components/content/buyer-pages.css";
import "./components/content/category-grid.css";
import App from "./App.tsx";
import { preconnectCriticalOrigins } from "./lib/preconnect";
import { initializeAnalytics } from "./lib/analytics/posthog";
import { loadDealDetailForDocument } from "./lib/routePreload";

preconnectCriticalOrigins();
initializeAnalytics();

const container = document.getElementById("root")!;

function renderApp() {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// The first render replaces the server's HTML, so on a deal document it waits for the deal page.
if (container.hasChildNodes() && window.location.pathname.startsWith("/deal/")) {
  loadDealDetailForDocument().then(renderApp, (error: unknown) => {
    console.error("The deal page could not load; showing the server's version", error);
  });
} else {
  renderApp();
}
