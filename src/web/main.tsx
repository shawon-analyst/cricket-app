import * as React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { Providers } from "@/components/providers";
import {
  AuthPage,
  HistoryPage,
  OwnMatchPage,
  PublicMatchPage,
  WebNotFound,
} from "./pages";
import { WebSessionProvider } from "./session";

import "@/styles/globals.css";

function App() {
  return (
    <BrowserRouter>
      <Providers>
        <WebSessionProvider>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/dashboard" element={<HistoryPage />} />
            <Route path="/matches/:id" element={<OwnMatchPage />} />
            <Route path="/live/:code" element={<PublicMatchPage />} />
            <Route path="*" element={<WebNotFound />} />
          </Routes>
        </WebSessionProvider>
      </Providers>
    </BrowserRouter>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("The application root is missing.");

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
