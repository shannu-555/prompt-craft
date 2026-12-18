import type { Metadata } from "next";
import { Suspense } from "react";
import { UseTemplateClient } from "@/components/use-template-client";

export const metadata: Metadata = {
  title: "Use Template — Prompt Craft",
  description: "Fill in your template blanks and copy your ready prompt.",
};

async function UseTemplateContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <UseTemplateClient templateId={id} />;
}

export default function UseTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f7f7f4] p-8 text-center text-base text-slate-600">
          Loading...
        </div>
      }
    >
      <UseTemplateContent params={params} />
    </Suspense>
  );
}
