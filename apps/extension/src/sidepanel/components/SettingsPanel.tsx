import {
  OUTPUT_LANGUAGES,
  type BillingInterval,
  type OutputLanguage,
  type PaymentProvider,
  type QuotaFeatureKey,
  type SubscriptionStatusDto,
  type UsageSummaryDto
} from "@learntube/shared";
import { Crown, ExternalLink, LogOut, ShieldCheck, User, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";

interface SettingsPanelProps {
  outputLanguage: OutputLanguage;
  onLanguageChange: (language: OutputLanguage) => void;
  onClose: () => void;
}

const FEATURE_LABELS: Record<QuotaFeatureKey, string> = {
  videos: "Videos",
  transcripts: "Transcripts",
  summaries: "Summaries",
  askAiQuestions: "Ask AI",
  flashcardSets: "Flashcards",
  quizzes: "Quizzes"
};

export function SettingsPanel({
  outputLanguage,
  onLanguageChange,
  onClose
}: SettingsPanelProps): React.JSX.Element {
  const {
    configured,
    isLoaded,
    isSignedIn,
    userDisplayName,
    userEmail,
    profile,
    apiClient,
    apiError,
    openSignInPortal,
    signOut,
    refreshProfile
  } = useAuthSession();

  const [subscription, setSubscription] = useState<SubscriptionStatusDto | null>(null);
  const [usage, setUsage] = useState<UsageSummaryDto | null>(null);
  const [billingProvider, setBillingProvider] = useState<PaymentProvider>("stripe");
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("monthly");
  const [billingMessage, setBillingMessage] = useState<string | null>(null);
  const [isBillingBusy, setIsBillingBusy] = useState(false);

  const loadSubscriptionData = useCallback(async () => {
    if (!apiClient || !isSignedIn) return;
    try {
      const [subDto, usageDto] = await Promise.all([
        apiClient.getSubscriptionStatus(),
        apiClient.getUsageSummary()
      ]);
      setSubscription(subDto);
      setUsage(usageDto);
    } catch {
      // Non-blocking when offline.
    }
  }, [apiClient, isSignedIn]);

  useEffect(() => {
    void loadSubscriptionData();
  }, [loadSubscriptionData]);

  const handleCheckout = async () => {
    if (!apiClient) return;
    setBillingMessage(null);
    setIsBillingBusy(true);
    try {
      const session = await apiClient.createCheckoutSession({
        provider: billingProvider,
        interval: billingInterval
      });
      if (typeof chrome !== "undefined" && chrome.tabs?.create) {
        void chrome.tabs.create({ url: session.checkoutUrl });
      } else {
        window.open(session.checkoutUrl, "_blank", "noopener,noreferrer");
      }
      setBillingMessage(`Opened ${session.provider} checkout (${session.amountLabel}).`);
    } catch (err) {
      setBillingMessage(err instanceof Error ? err.message : "Failed to start checkout");
    } finally {
      setIsBillingBusy(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!apiClient) return;
    setBillingMessage(null);
    setIsBillingBusy(true);
    try {
      const updated = await apiClient.cancelSubscription();
      setSubscription(updated);
      await refreshProfile();
      setBillingMessage("Subscription set to cancel at the end of the current period.");
    } catch (err) {
      setBillingMessage(err instanceof Error ? err.message : "Failed to cancel subscription");
    } finally {
      setIsBillingBusy(false);
    }
  };

  const activePlan = subscription?.plan ?? profile?.subscription.plan ?? "free";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Profile &amp; Settings</h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close settings">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Account
            </CardTitle>
            {isSignedIn ? (
              <Badge variant={activePlan === "pro" ? "default" : "success"}>
                {activePlan.toUpperCase()}
              </Badge>
            ) : (
              <Badge variant="outline">{configured ? "Signed Out" : "Setup Needed"}</Badge>
            )}
          </div>
          <CardDescription>
            {isSignedIn
              ? "Authenticated via Clerk Sync Host."
              : "Sign in with Email OTP, password, or Google via Clerk Sync Host."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {!configured ? (
            <div className="rounded-md border border-border bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
              Configure <code className="text-foreground">VITE_CLERK_PUBLISHABLE_KEY</code> and{" "}
              <code className="text-foreground">VITE_CLERK_SYNC_HOST</code> in{" "}
              <code className="text-foreground">apps/extension/.env</code> to enable Clerk sign-in.
            </div>
          ) : !isLoaded ? (
            <p className="text-xs text-muted-foreground">Checking Clerk session...</p>
          ) : isSignedIn ? (
            <div className="space-y-2">
              <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                <p className="font-medium text-foreground">
                  {profile?.fullName ?? userDisplayName ?? "LearnTube Learner"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {profile?.email ?? userEmail ?? "Signed in"}
                </p>
              </div>
              {apiError && (
                <p className="text-[11px] text-amber-300">Backend sync: {apiError}</p>
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => void signOut()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </div>
          ) : (
            <Button variant="default" size="sm" className="w-full" onClick={openSignInPortal}>
              <ExternalLink className="h-3.5 w-3.5" />
              Sign In via Sync Host
            </Button>
          )}
        </CardContent>
      </Card>

      {isSignedIn && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-amber-400" />
                Plan &amp; Monthly Quotas
              </CardTitle>
              <Badge variant={activePlan === "pro" ? "default" : "secondary"}>
                {activePlan === "pro" ? "Pro Plan" : "Free Plan"}
              </Badge>
            </div>
            {subscription?.currentPeriodEnd && (
              <CardDescription>
                {subscription.cancelAtPeriodEnd ? "Ends" : "Renews"} on{" "}
                {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {usage && (
              <div className="space-y-1.5 text-[11px]">
                {(Object.keys(FEATURE_LABELS) as QuotaFeatureKey[]).map((key) => {
                  const stat = usage.features[key];
                  const pct = Math.min(100, Math.round((stat.used / Math.max(1, stat.limit)) * 100));
                  return (
                    <div key={key} className="space-y-0.5">
                      <div className="flex justify-between text-muted-foreground">
                        <span>{FEATURE_LABELS[key]}</span>
                        <span className="font-mono text-foreground">
                          {stat.used}/{stat.limit}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 90 ? "bg-amber-400" : "bg-primary"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activePlan === "free" ? (
              <div className="space-y-2 border-t border-border pt-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Billing interval"
                    value={billingInterval}
                    onChange={(e) => setBillingInterval(e.target.value as BillingInterval)}
                    className="rounded border border-border bg-background px-2 py-1 text-[11px]"
                  >
                    <option value="monthly">Monthly Pro</option>
                    <option value="annual">Annual Pro</option>
                  </select>
                  <select
                    aria-label="Payment provider"
                    value={billingProvider}
                    onChange={(e) => setBillingProvider(e.target.value as PaymentProvider)}
                    className="rounded border border-border bg-background px-2 py-1 text-[11px]"
                  >
                    <option value="stripe">Stripe</option>
                    <option value="razorpay">Razorpay</option>
                  </select>
                </div>
                <Button
                  size="sm"
                  className="w-full"
                  disabled={isBillingBusy}
                  onClick={() => void handleCheckout()}
                >
                  <Crown className="h-3.5 w-3.5" />
                  Upgrade to Pro ({billingInterval})
                </Button>
              </div>
            ) : (
              !subscription?.cancelAtPeriodEnd && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={isBillingBusy}
                  onClick={() => void handleCancelSubscription()}
                >
                  Cancel Pro Renewal
                </Button>
              )
            )}

            {billingMessage && (
              <p className="text-[11px] text-muted-foreground">{billingMessage}</p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Default Output Language</CardTitle>
          <CardDescription>
            Applies across Transcript translation, Summaries, Notes, Ask AI, Flashcards, and Quizzes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {OUTPUT_LANGUAGES.map((lang) => {
            const selected = outputLanguage === lang.id;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => onLanguageChange(lang.id)}
                className={`flex w-full items-start justify-between rounded-md border p-2.5 text-left transition-colors ${
                  selected
                    ? "border-primary bg-primary/10"
                    : "border-border hover:bg-muted/60"
                }`}
              >
                <div>
                  <p className="text-xs font-medium text-foreground">{lang.label}</p>
                  <p className="text-[11px] text-muted-foreground">{lang.description}</p>
                </div>
                {selected && <Badge variant="default">Active</Badge>}
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Content &amp; Privacy Policy
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-[11px] text-muted-foreground">
          <p>Only authorized user uploads and licensed transcript providers are processed.</p>
          <p>Raw uploaded audio is deleted by default after successful transcript generation.</p>
        </CardContent>
      </Card>
    </div>
  );
}
