import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { MatchesBrowser } from "@/components/matches/matches-browser";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth/session";
import { listMatchesForUser } from "@/services/match-list";

export const metadata: Metadata = { title: "Matches" };

export default async function MatchesPage() {
  const user = await requirePageUser();
  const rows = await listMatchesForUser(user, { includeArchived: true });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fixtures"
        title="Matches"
        description="Every fixture you can score or view. Live matches update from the delivery log."
        actions={
          <Button asChild>
            <Link href="/matches/new">
              <Plus /> New match
            </Link>
          </Button>
        }
      />
      <MatchesBrowser rows={rows} />
    </div>
  );
}
