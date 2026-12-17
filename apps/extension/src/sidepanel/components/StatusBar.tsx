import type { OutputLanguage, ProcessingStatus } from "@learntube/shared";
import { AlertCircle, CheckCircle2, CircleDashed, Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";

interface StatusBarProps {
  status: ProcessingStatus;
  message: string;
  outputLanguage: OutputLanguage;
}

export function StatusBar({
  status,
  message,
  outputLanguage
}: StatusBarProps): React.JSX.Element {
  const isSpinning = status === "detecting" || status === "processing";

  return (
    <footer className="border-t border-border bg-card/70 px-3.5 py-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          {isSpinning ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
          ) : status === "error" ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
          ) : status === "ready" || status === "completed" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <CircleDashed className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <span
            className={cn(
              "truncate",
              status === "error" ? "text-destructive" : "text-muted-foreground"
            )}
            title={message}
          >
            {message}
          </span>
        </div>

        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {outputLanguage === "hinglish" ? "Hinglish" : "English"}
        </span>
      </div>
    </footer>
  );
}
