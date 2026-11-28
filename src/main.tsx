import React from "react";
import ReactDOM from "react-dom/client";
import { ToastProvider } from "@heroui/react";

import App from "./ui/App";
import ErrorBoundary from "./ui/components/ErrorBoundary";
import { PlayerProvider } from "./ui/player";
import { loadConfig } from "./config";
import { refreshDarkMode } from "./ui/theming";

import "./ui/styles.css";

await loadConfig();

refreshDarkMode();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PlayerProvider>
        <App />
      </PlayerProvider>
      <ToastProvider placement="bottom" />
    </ErrorBoundary>
  </React.StrictMode>,
);
