import React, { useEffect } from "react";
import Router from "next/router";
import Layout from "../components/Layout";
import { SessionProvider } from "../lib/session";
import { VotesProvider } from "../lib/useVotes";
import { oswald } from "../lib/fonts";
import "../styles/globals.css";

export default function App({ Component, pageProps }) {
  useEffect(() => {
    let previousPath = window.location.pathname;
    const handleRouteChangeComplete = (url) => {
      const { pathname, hash } = new URL(url, window.location.href);
      if (previousPath === pathname) return;
      previousPath = pathname;
      // Next handles explicit anchors. Same-page data refreshes keep their scroll.
      if (!hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    };

    Router.events.on("routeChangeComplete", handleRouteChangeComplete);
    return () => Router.events.off("routeChangeComplete", handleRouteChangeComplete);
  }, []);

  return (
    <div className={oswald.className}>
      <SessionProvider>
        <VotesProvider>
          <Layout seasonNav={pageProps.seasonNav}>
            <Component key={JSON.stringify([pageProps.franchiseSlug, pageProps.seasonNumber, pageProps.groupId, pageProps.profileUserId])} {...pageProps} />
          </Layout>
        </VotesProvider>
      </SessionProvider>
    </div>
  );
}
