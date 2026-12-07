import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: {
        sitekey: string;
        callback: (token: string) => void;
        "expired-callback": () => void;
        "error-callback": () => void;
      }) => string;
      remove: (widgetId: string) => void;
    };
  }
}

export const turnstileSiteKey = (import.meta.env["VITE_TURNSTILE_SITE_KEY"] as string | undefined)?.trim() ?? "";

export function TurnstileCaptcha({ resetKey, onToken }: { resetKey: number; onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);
  callback.current = onToken;

  useEffect(() => {
    setFailed(false);
    callback.current(null);
    if (!turnstileSiteKey || !container.current) return;
    let disposed = false;
    let widgetId: string | undefined;
    const element = container.current;

    const render = () => {
      if (disposed || !window.turnstile) return;
      element.replaceChildren();
      widgetId = window.turnstile.render(element, {
        sitekey: turnstileSiteKey,
        callback: (token) => { if (!disposed) callback.current(token); },
        "expired-callback": () => { if (!disposed) callback.current(null); },
        "error-callback": () => { if (!disposed) { callback.current(null); setFailed(true); } },
      });
    };
    const onLoad = () => render();
    const onError = () => { if (!disposed) setFailed(true); };
    let script = document.querySelector<HTMLScriptElement>("script[data-tripful-turnstile]");
    if (window.turnstile) render();
    else {
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset["tripfulTurnstile"] = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", onLoad);
      script.addEventListener("error", onError);
      if (script.dataset["loaded"] === "true") render();
    }
    const originalOnLoad = script?.onload;
    if (script && !originalOnLoad) {
      script?.addEventListener("load", () => { if (script) script.dataset["loaded"] = "true"; }, { once: true });
    }

    return () => {
      disposed = true;
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onError);
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      element.replaceChildren();
    };
  }, [resetKey]);

  if (!turnstileSiteKey) return <p className="rounded-md border border-border bg-muted/50 p-3 text-sm text-muted-foreground" role="note">Phone sign-in needs CAPTCHA setup. Please use email or Google meanwhile.</p>;
  return <div>
    <div ref={container} aria-label="Human verification" />
    {failed && <p role="alert" className="mt-2 text-sm text-destructive">CAPTCHA couldn't load. Check your connection and try again.</p>}
  </div>;
}
