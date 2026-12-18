import type { Metadata } from "next";
import { PromptCraftApp } from "@/components/prompt-craft-app";

export const metadata: Metadata = {
  title: "Prompt Craft — Better first drafts, fewer retries",
  description:
    "Turn a rough idea into 3 clear, reusable prompts for students and working professionals.",
};

export default function HomePage() {
  return <PromptCraftApp />;
}
