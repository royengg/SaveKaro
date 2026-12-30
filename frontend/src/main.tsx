import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./components/layout/page-shell.css";
import "./components/content/buyer-pages.css";
import "./components/content/category-grid.css";
import "./components/content/deal-listing.css";
import { parseListingPath } from "@savekaro/content/deal-listings";
import App from "./App.tsx";
import { preconnectCriticalOrigins } from "./lib/preconnect";
import { initializeAnalytics } from "./lib/analytics/posthog";
import { loadDealDetailRoute, loadDealListingRoute, loadRouteForDocument } from "./lib/routePreload";
import { feedScopeOf, startFeedRoute } from "./hooks/useFeedRoute";

preconnectCriticalOrigins();
initializeAnalytics();
startFeedRoute(window.location.pathname);

const container = document.getElementById("root")!;

function renderApp() {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

/** The lazily loaded page behind a server-rendered document; the homepage and feeds need none. */
function documentRoute(pathname: string) {
  if (pathname.startsWith("/deal/")) return loadDealDetailRoute;
  return parseListingPath(pathname) && !feedScopeOf(pathname) ? loadDealListingRoute : null;
}

// The first render replaces the server's HTML, so on these documents it waits for their page.
const loadRoute = container.hasChildNodes() ? documentRoute(window.location.pathname) : null;
if (loadRoute) {
  loadRouteForDocument(loadRoute).then(renderApp, (error: unknown) => {
    console.error("The page could not load; showing the server's version", error);
  });
} else {
  renderApp();
}
