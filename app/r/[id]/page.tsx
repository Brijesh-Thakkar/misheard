import type { Metadata } from "next";
import { ResultView } from "@/components/ResultView";
import { getRun } from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const r = await getRun(id);
  const title = r?.funniest ? `ai heard "${r.funniest.said}" as "${r.funniest.heard}" 💀` : "how badly does AI mishear you?";
  const description = "5 speech-to-text AIs raced to hear one phrase. test how badly it mishears you.";
  const image = `/api/og/${id}`;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }], type: "website" },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function SharedRun({ params }: Props) {
  const { id } = await params;
  const r = await getRun(id);
  if (!r) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 text-center">
        <h1 className="text-3xl font-bold">this run has expired 🫥</h1>
        <p className="text-dim">shared runs live for 30 days. make your own:</p>
        <a href="/?via=share" className="rounded-full bg-white px-6 py-3 font-bold text-ink">try yours →</a>
      </main>
    );
  }
  return <ResultView record={r} />;
}
