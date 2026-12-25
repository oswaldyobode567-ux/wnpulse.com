import { installFeedback } from "@/lib/feedback";
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import App from "@/App";
import { AppearanceProvider, initializeAppearance } from "@/components/AppLayout";

initializeAppearance();
const uninstallFeedback = installFeedback();
if (import.meta.hot) import.meta.hot.dispose(uninstallFeedback);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppearanceProvider><App /></AppearanceProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);

