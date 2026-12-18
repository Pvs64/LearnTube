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
import type {
  BillingHistoryEntryDto,
  SubscriptionStatusDto,
  UserProfileDto
} from "@learntube/shared";
import { useCallback, useEffect, useMemo, useState } from "react";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:4000";

function AccountPortal(): React.JSX.Element {
  const { getToken, isSignedIn } = useAuth();
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [profile, setProfile] = useState<UserProfileDto | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionStatusDto | null>(null);
  const [billingHistory, setBillingHistory] = useState<BillingHistoryEntryDto[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<string | null>(null);

  const apiClient = useMemo(
    () =>
      new LearnTubeApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => getToken()
      }),
    [getToken]
  );

  const refreshAccount = useCallback(async () => {
    if (!isSignedIn) {
      setProfile(null);
      setSubscription(null);
      setBillingHistory([]);
      return;
    }

    try {
      const [user, sub, history] = await Promise.all([
        apiClient.getMe(),
        apiClient.getSubscriptionStatus(),
        apiClient.getBillingHistory()
      ]);
      setProfile(user);
      setSubscription(sub);
      setBillingHistory(history);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Failed to verify session with API");
    }
  }, [apiClient, isSignedIn]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (checkout === "success") {
      setCheckoutBanner("Payment completed! Your Pro subscription updates via webhook.");
    } else if (checkout === "canceled") {
      setCheckoutBanner("Checkout canceled. You remain on your current plan.");
    }
  }, []);

  useEffect(() => {
    void refreshAccount();
  }, [refreshAccount]);

  const startCheckout = async (provider: "stripe" | "razorpay", interval: "monthly" | "annual") => {
    try {
      const session = await apiClient.createCheckoutSession({ provider, interval });
      window.location.href = session.checkoutUrl;
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to launch checkout");
    }
  };

  return (
    <main
      style={{
        maxWidth: 520,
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
            Clerk Sync Host, Account &amp; Billing Portal
          </p>
        </div>
        <SignedIn>
          <UserButton />
        </SignedIn>
      </header>

      {checkoutBanner && (
        <div
          style={{
            marginTop: "16px",
            padding: "10px 12px",
            borderRadius: "8px",
            background: "#1e293b",
            border: "1px solid #4f46e5",
            fontSize: "0.85rem"
          }}
        >
          {checkoutBanner}
        </div>
      )}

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
                <div>
                  Plan: {(subscription?.plan ?? profile.subscription.plan).toUpperCase()} (
                  {subscription?.status ?? profile.subscription.status})
                </div>
                <div>Language: {profile.preferences.outputLanguage}</div>
              </div>
            )}

            {subscription?.plan === "free" && (
              <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
                <button
                  type="button"
                  onClick={() => void startCheckout("stripe", "monthly")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#4f46e5",
                    color: "#fff",
                    cursor: "pointer",
                    fontSize: "0.8rem"
                  }}
                >
                  Upgrade Monthly (Stripe)
                </button>
                <button
                  type="button"
                  onClick={() => void startCheckout("razorpay", "annual")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid #475569",
                    background: "#0f172a",
                    color: "#fff",
                    cursor: "pointer",
                    fontSize: "0.8rem"
                  }}
                >
                  Annual (Razorpay)
                </button>
              </div>
            )}

            {billingHistory.length > 0 && (
              <div style={{ marginTop: "14px", fontSize: "0.8rem", color: "#cbd5e1" }}>
                <strong>Billing History</strong>
                {billingHistory.slice(0, 5).map((entry) => (
                  <div key={entry.id} style={{ marginTop: "4px", color: "#94a3b8" }}>
                    {new Date(entry.createdAt).toLocaleDateString()} — {entry.provider} —{" "}
                    {entry.status} ({entry.currency} {(entry.amountCents / 100).toFixed(2)})
                  </div>
                ))}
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
