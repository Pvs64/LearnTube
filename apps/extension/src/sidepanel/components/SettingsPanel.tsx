import { OUTPUT_LANGUAGES, type OutputLanguage } from "@learntube/shared";
import { ShieldCheck, User, X } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";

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
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Account
            </CardTitle>
            <Badge variant="outline">Phase 2 (Clerk)</Badge>
          </div>
          <CardDescription>
            Email OTP / password and Google Sync Host authentication will connect here in Phase 2.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="secondary" size="sm" className="w-full" disabled>
            Sign in with Clerk (Coming in Phase 2)
          </Button>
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
