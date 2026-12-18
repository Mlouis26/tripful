import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { GUIDE_STEPS, guideSeen, markGuideSeen } from "@/lib/onboarding";

/** Opens the guide once, the first time someone lands on their trip page. */
export function useFirstVisitGuide(enabled: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled || guideSeen()) return;
    markGuideSeen();
    setOpen(true);
  }, [enabled]);
  return [open, setOpen] as const;
}

/** Short optional guide: a bottom sheet on phones, a centered dialog on larger screens. */
export function QuickGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const mobile = useIsMobile();
  const [step, setStep] = useState(0);
  useEffect(() => { if (open) setStep(0); }, [open]);
  const change = (o: boolean) => { if (!o) markGuideSeen(); onOpenChange(o); };
  const total = GUIDE_STEPS.length;
  const current = GUIDE_STEPS[step] ?? GUIDE_STEPS[0];
  const last = step === total - 1;

  const progress = (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs font-bold uppercase tracking-widest text-primary">Step {step + 1} of {total}</p>
      <div aria-hidden="true" className="flex gap-1.5">
        {GUIDE_STEPS.map((s, i) => (
          <span key={s.title} className={cn("h-2 rounded-full transition-all", i === step ? "w-6 bg-primary" : i < step ? "w-2 bg-primary/50" : "w-2 bg-border")} />
        ))}
      </div>
    </div>
  );
  const buttons = (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
      <div>
        {!last && <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => change(false)}>Skip</Button>}
      </div>
      {step > 0 ? <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => setStep(step - 1)}>Back</Button> : <span />}
      <Button type="button" className="min-h-11 min-w-24 rounded-full" onClick={() => (last ? change(false) : setStep(step + 1))}>{last ? "Got it" : "Next"}</Button>
    </div>
  );

  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={change}>
        <DrawerContent>
          <div className="px-4 pt-4">{progress}</div>
          <DrawerHeader className="text-left" aria-live="polite">
            <DrawerTitle className="text-2xl font-extrabold leading-tight">{current.title}</DrawerTitle>
            <DrawerDescription className="text-base">{current.body}</DrawerDescription>
          </DrawerHeader>
          <div className="p-4 pb-6">{buttons}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-md">
        <div className="pr-8">{progress}</div>
        <DialogHeader aria-live="polite">
          <DialogTitle className="text-2xl font-extrabold leading-tight">{current.title}</DialogTitle>
          <DialogDescription className="text-base">{current.body}</DialogDescription>
        </DialogHeader>
        {buttons}
      </DialogContent>
    </Dialog>
  );
}
