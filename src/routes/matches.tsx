import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Plus } from "lucide-react";

import { FullScreenLoader, useRefreshSignal, useSession } from "@/components/auth/session-provider";
import { MatchesBrowser } from "@/components/matches/matches-browser";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listMatchesForUser } from "@/services/match-list";

export function MatchesPage() {
  const { user } = useSession();
  const refreshKey = useRefreshSignal();
  const { data: rows, isLoading } = useQuery({
    queryKey: ["matches", user?.id, refreshKey],
    queryFn: () => listMatchesForUser(user!, { includeArchived: true }),
    enabled: Boolean(user),
  });

  if (!user) return null;
  if (isLoading || !rows) return <FullScreenLoader label="Loading fixtures…" />;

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
