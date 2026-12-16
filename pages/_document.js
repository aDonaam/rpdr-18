import { votingPath } from "../lib/voteRoutes.mjs";
import { Html, Head, Main, NextScript } from "next/document";

// Start the cookie check before hydration, including on the static domain hub.
// A cross-tab switch before React takes over invalidates this response.
const bootstrap = `
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  (() => {
    const includeVotes = ${votingPath}.test(location.pathname);
    let voteRevision;
    try { if (includeVotes) voteRevision = localStorage.getItem("rr_votes"); } catch {}
    const controller = new AbortController();
    function changed(event) {
      if (event.key === "rr_user" || event.key === null) controller.abort();
    }
    window.addEventListener("storage", changed);
    const timeout = setTimeout(() => controller.abort(), 10000);
    const response = fetch("/api/rr-session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeVotes }), signal: controller.signal
    }).catch(() => null);
    window.takeSessionCheck = () => {
      clearTimeout(timeout);
      window.removeEventListener("storage", changed);
      delete window.takeSessionCheck;
      if (!controller.signal.aborted) return { controller, response, voteRevision };
    };
  })();
`;

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <script dangerouslySetInnerHTML={{ __html: bootstrap }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
