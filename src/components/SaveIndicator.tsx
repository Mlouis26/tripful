import { Check, CloudUpload, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SaveIndicator({ status, retry }: { status: "idle" | "saving" | "saved" | "error"; retry: () => Promise<void> }) {
  return <div role="status" aria-live="polite" className="flex min-h-8 items-center gap-1.5 text-xs text-muted-foreground">
    {status === "saving" ? <><Loader2 className="size-3.5 animate-spin" />Saving...</> : status === "saved" ? <><Check className="size-3.5 text-primary" />Saved</> : status === "error" ? <><CloudUpload className="size-3.5" />Couldn't save<Button variant="ghost" size="sm" onClick={() => void retry().catch(() => {})}><RefreshCw className="size-3.5" />Retry</Button></> : null}
  </div>;
}