import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicLive } from "@/components/live/public-live";
import { loadMatchState } from "@/services/match-state";

export const metadata: Metadata = {
  title: "Live cricket score",
  robots: { index: false, follow: false },
};

export default async function PublicLivePage(props: PageProps<"/live/[code]">) {
  const { code } = await props.params;
  const state = await loadMatchState(code, {
    shareCodeOnly: true,
    includeEvents: false,
  });
  if (!state) notFound();

  return <PublicLive initialState={state} shareCode={code} />;
}
