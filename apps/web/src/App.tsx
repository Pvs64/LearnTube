import {
  ClerkProvider,
  SignIn,
  SignUp,
  SignedIn,
  SignedOut,
  UserButton,
  useAuth
} from "@clerk/clerk-react";
import { LearnTubeApiClient } from "@learntube/api-client";
import type { UserProfileDto } from "@learntube/shared";
import { useEffect, useMemo, useState } from "react";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:4000";

function AccountPortal(): React.JSX.Element {
  const { getToken, isSignedIn } = useAuth();
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const apiClient = useMemo(
    () =>
      new LearnTubeApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => getToken()
      }),
    [getToken]
  );

  useEffect(() => {
    if (!isSignedIn) {
      setProfile(null);
      return;
    }

    let cancelled = false;
    apiClient
      .getMe()
      .then((user) => {
        if (!cancelled) {
          setProfile(user);
          setApiError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setApiError(err instanceof Error ? err.message : "Failed to verify session with API");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn]);

  return (
    <main
      style={{
        maxWidth: 480,
        margin: "48px auto",
        padding: "24px",
        borderRadius: "12px",
        border: "1px solid #1e293b",
        background: "#0f172a"
      }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.25rem" }}>LearnTube AI</h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "#94a3b8" }}>
            Clerk Sync Host &amp; Account Portal
          </p>
        </div>
        <SignedIn>
          <UserButton />
        </SignedIn>
      </header>

      <div style={{ marginTop: "24px" }}>
        <SignedOut>
          <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
            <button
              type="button"
              onClick={() => setAuthMode("sign-in")}
              style={{
                flex: 1,
                padding: "8px",
                borderRadius: "8px",
                border: "1px solid #334155",
                background: authMode === "sign-in" ? "#4f46e5" : "#1e293b",
                color: "#fff",
                cursor: "pointer"
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode("sign-up")}
              style={{
                flex: 1,
                padding: "8px",
                borderRadius: "8px",
                border: "1px solid #334155",
                background: authMode === "sign-up" ? "#4f46e5" : "#1e293b",
                color: "#fff",
                cursor: "pointer"
              }}
            >
              Sign Up
            </button>
          </div>
          {authMode === "sign-in" ? <SignIn routing="hash" /> : <SignUp routing="hash" />}
        </SignedOut>

        <SignedIn>
          <section
            style={{
              padding: "16px",
              borderRadius: "8px",
              background: "#1e293b",
              fontSize: "0.9rem"
            }}
          >
            <p style={{ margin: "0 0 8px", fontWeight: 600 }}>Session Active</p>
            <p style={{ margin: 0, color: "#cbd5e1" }}>
              Your LearnTube AI Chrome Extension automatically syncs with this session via Clerk
              Sync Host.
            </p>
            {profile && (
              <div style={{ marginTop: "12px", color: "#94a3b8", fontSize: "0.82rem" }}>
                <div>Email: {profile.email}</div>
                <div>Plan: {profile.subscription.plan.toUpperCase()}</div>
                <div>Language: {profile.preferences.outputLanguage}</div>
              </div>
            )}
            {apiError && (
              <p style={{ marginTop: "12px", color: "#f87171", fontSize: "0.82rem" }}>
                API Check: {apiError}
              </p>
            )}
          </section>
        </SignedIn>
      </div>
    </main>
  );
}

export function App(): React.JSX.Element {
  if (!PUBLISHABLE_KEY) {
    return (
      <main style={{ maxWidth: 480, margin: "48px auto", padding: "24px" }}>
        <h1>LearnTube AI — Sync Host</h1>
        <p style={{ color: "#94a3b8" }}>
          Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> in <code>apps/web/.env</code> to enable Clerk
          Email OTP, Password, and Google Sign-In.
        </p>
      </main>
    );
  }

  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
      <AccountPortal />
    </ClerkProvider>
  );
}
