import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

// The IDEAHUB app is plain HTML/CSS/JS in public/ideahub/. This route just forwards to it.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "IDEAHUB – Student Ideas Platform" },
      { name: "description", content: "Share, discover and review student project ideas." },
      { property: "og:title", content: "IDEAHUB – Student Ideas Platform" },
      { property: "og:description", content: "Share, discover and review student project ideas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  useEffect(() => {
    window.location.replace("/ideahub/index.html");
  }, []);
  return <p className="p-8 text-muted-foreground">Opening IDEAHUB…</p>;
}
