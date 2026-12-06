import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  HashRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import { GuestOnly, SessionProvider } from "@/components/auth/session-provider";
import { Providers } from "@/components/providers";
import { isTauriRuntime } from "@/lib/db/executor";
import { runMigrations } from "@/lib/db/migrate";
import { installLocalApi } from "@/lib/local-api/router";
import { startPeriodicBackups } from "@/lib/native/backup";
import { isCloudAuthEnabled } from "@/lib/cloud/config";
import { syncNow } from "@/lib/cloud/sync";
import { AppLayout } from "@/routes/app-layout";
import { ConnectionErrorPage } from "@/routes/connection-error";
import { DashboardPage } from "@/routes/dashboard";
import { LiveMatchPage } from "@/routes/match-live";
import { MatchScorecardPage } from "@/routes/match-scorecard";
import { MatchSetupPage } from "@/routes/match-setup";
import { NewMatchPage } from "@/routes/match-new";
import { MatchesPage } from "@/routes/matches";
import { NotFoundPage } from "@/routes/not-found";
import { PlayersPage } from "@/routes/players";
import { PublicLivePage } from "@/routes/public-live";
import { RegisterPage } from "@/routes/register";
import { SettingsPage } from "@/routes/settings";
import { TeamsPage } from "@/routes/teams";
import { LoginPage } from "@/routes/login";

import "@/styles/globals.css";

installLocalApi();

function App() {
  const Router = isTauriRuntime() ? HashRouter : BrowserRouter;
  return (
    <Router>
      <Providers>
        <SessionProvider>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route
              path="/login"
              element={
                <GuestOnly>
                  <LoginPage />
                </GuestOnly>
              }
            />
            <Route
              path="/register"
              element={
                <GuestOnly>
                  <RegisterPage />
                </GuestOnly>
              }
            />
            <Route path="/connection-error" element={<ConnectionErrorPage />} />
            <Route path="/live/:code" element={<PublicLivePage />} />

            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/matches" element={<MatchesPage />} />
              <Route path="/matches/new" element={<NewMatchPage />} />
              <Route path="/matches/:id/live" element={<LiveMatchPage />} />
              <Route path="/matches/:id/setup" element={<MatchSetupPage />} />
              <Route path="/matches/:id/scorecard" element={<MatchScorecardPage />} />
              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </SessionProvider>
      </Providers>
    </Router>
  );
}

function FatalScreen({ error }: { error: unknown }) {
  return (
    <div className="flex min-h-screen items-center justify-center page-glow px-6">
      <div className="surface w-full max-w-lg space-y-4 rounded-3xl p-8 text-center">
        <p className="eyebrow text-[var(--danger)]">Startup problem</p>
        <h1 className="text-xl font-semibold text-white">CREASE could not open its database.</h1>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Your existing data has not been changed. Close the app and try again, or
          restore a backup from the CREASE Backups folder.
        </p>
        <pre className="max-h-40 overflow-auto rounded-xl border border-[var(--border)] bg-black/30 p-3 text-left text-[11px] text-[var(--danger)]">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      </div>
    </div>
  );
}

function installAutoSync() {
  if (!isCloudAuthEnabled() || typeof window === "undefined") return;
  const run = () => {
    void syncNow().catch(() => {
      // Offline is a normal state; the next online event retries.
    });
  };
  window.addEventListener("online", run);
  window.setInterval(() => {
    if (document.visibilityState === "visible") run();
  }, 60_000);
  run();
}

async function boot() {
  const container = document.getElementById("root");
  if (!container) throw new Error("The application root is missing.");

  try {
    await runMigrations();
  } catch (error) {
    console.error("[boot] migrations failed", error);
    createRoot(container).render(<FatalScreen error={error} />);
    return;
  }

  createRoot(container).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
  startPeriodicBackups();
  installAutoSync();
}

void boot();
