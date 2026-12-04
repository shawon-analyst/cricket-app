"use client";

import * as React from "react";
import { Layers } from "lucide-react";
import { ScorecardView } from "@/components/scorecard/scorecard-view";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MatchState } from "@/services/match-state";

export function ScorecardTabs({ state }: { state: MatchState }) {
  if (state.innings.length === 0) {
    return <ScorecardView state={state} />;
  }

  return (
    <Tabs defaultValue="all" className="space-y-2">
      <TabsList className="flex-wrap">
        <TabsTrigger value="all">
          <Layers className="size-3.5" />
          All innings
        </TabsTrigger>
        {state.innings.map((innings) => {
          const team = state.teams.find(
            (candidate) => candidate.teamId === innings.battingTeamId,
          );
          return (
            <TabsTrigger
              key={innings.id}
              value={String(innings.inningsNumber)}
            >
              Inn {innings.inningsNumber}
              <span className="text-[10px] opacity-60">
                {team?.shortName ?? ""}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>

      <TabsContent value="all">
        <ScorecardView state={state} />
      </TabsContent>
      {state.innings.map((innings) => (
        <TabsContent
          key={innings.id}
          value={String(innings.inningsNumber)}
        >
          <ScorecardView
            state={state}
            focusInningsNumber={innings.inningsNumber}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}
