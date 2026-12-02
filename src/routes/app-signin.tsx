import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { startGoogleRedirect } from "@/lib/guest-auth";
import { GUEST_APP_ID } from "@/lib/guest-app-google";

// Opened by the guest Android app in a Chrome Custom Tab. First visit starts
// Google sign-in; Google returns here with done=1, and this page hands the
// session back to the app (see guest-app-auth.server.ts).
export const Route = createFileRoute("/app-signin")({
  head: () => ({ meta: [{ title: "Sign in — The Plix" }, { name: "robots", content: "noindex" }] }),
  component: AppSignIn,
});

function AppSignIn() {
  const [error, setError] = useState<string | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const challenge = params.get("challenge") ?? "";
    const fail = () => setError("Google sign-in didn't complete. Close this page and try again.");
    if (!/^[0-9a-f]{64}$/.test(challenge)) return fail();
    if (params.get("done") !== "1") {
      void startGoogleRedirect(`${window.location.origin}/app-signin?done=1&challenge=${challenge}`)
        .then((r) => (r.success ? undefined : fail()))
        .catch(fail);
      return;
    }
    void fetch("/api/auth/app-handoff/mint", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challenge }),
    })
      .then(async (res) => {
        const { token } = (await res.json()) as { token?: string };
        if (!res.ok || !token) return fail();
        const url = `${GUEST_APP_ID}://oauth-callback?token=${encodeURIComponent(token)}`;
        setReturnUrl(url);
        window.location.href = url;
      })
      .catch(fail);
  }, []);

  return (
    <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center gap-5 bg-[#F7F5F0] px-6 text-center text-[#2F3E34]">
      {error ? (
        <p className="max-w-xs text-sm font-medium text-red-700">{error}</p>
      ) : returnUrl ? (
        // Chrome can block an automatic jump into an app; a tap always works.
        <a href={returnUrl} className="rounded-full bg-[#2F3E34] px-6 py-3 text-sm font-semibold text-white">
          Return to The Plix app
        </a>
      ) : (
        <>
          <Loader2 className="size-6 animate-spin" aria-hidden />
          <p className="text-sm">Signing you in with Google&hellip;</p>
        </>
      )}
    </div>
  );
}
