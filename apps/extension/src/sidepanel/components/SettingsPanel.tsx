import { OUTPUT_LANGUAGES, type OutputLanguage } from "@learntube/shared";
import { ExternalLink, LogOut, ShieldCheck, User, X } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { useAuthSession } from "../context/AuthContext";

interface SettingsPanelProps {
  outputLanguage: OutputLanguage;
  onLanguageChange: (language: OutputLanguage) => void;
  onClose: () => void;
}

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
    apiError,
    openSignInPortal,
    signOut
  } = useAuthSession();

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
              <Badge variant="success">
                {profile?.subscription.plan.toUpperCase() ?? "FREE"}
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
