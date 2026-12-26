import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./app/App";
import "./styles.css";

// Cache hashed assets (dish pictures above all) so repeat visits
// show every picture instantly instead of waiting on the network.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* site works without it */ });
  });
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing root element");

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
