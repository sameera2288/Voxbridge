import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

// The VOXBRIDGE app is plain HTML/CSS/JS in public/ideahub/. This route just forwards to it.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VOXBRIDGE — Connecting Voices. Creating Change." },
      {
        name: "description",
        content: "VOXBRIDGE connects student voices with college administration.",
      },
      { property: "og:title", content: "VOXBRIDGE — Connecting Voices. Creating Change." },
      {
        property: "og:description",
        content: "VOXBRIDGE connects student voices with college administration.",
      },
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
  return <p className="p-8 text-muted-foreground">Opening VOXBRIDGE…</p>;
}
