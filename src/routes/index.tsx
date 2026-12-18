import { createFileRoute } from "@tanstack/react-router";
import { CinderGame } from "@/components/CinderGame";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <CinderGame />;
}
