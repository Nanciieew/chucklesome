"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import {
  MIN_RATE_SAMPLE,
  STUDY_VOTE_LEVELS,
  type StudyCaptionResult,
  type StudyResults as Results,
  type StudyVoteValue,
} from "@/lib/study-results";

const number = (value: number) => value.toLocaleString("en-US");
const percent = (value: number) => `${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}%`;
const INITIAL_ROWS = 10;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-background/70 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function DistributionBar({ counts, total, className = "h-2" }: {
  counts: Record<StudyVoteValue, number>;
  total: number;
  className?: string;
}) {
  if (total === 0) return <div className={`${className} w-full rounded-full bg-muted`} />;
  return (
    <div
      className={`${className} flex w-full overflow-hidden rounded-full bg-muted`}
      role="img"
      aria-label={STUDY_VOTE_LEVELS.map((level) => `${level.label} ${counts[level.value]}`).join(", ")}
    >
      {STUDY_VOTE_LEVELS.map((level) =>
        counts[level.value] ? (
          <div
            key={level.value}
            className="h-full transition-[width] duration-700"
            style={{ width: `${(counts[level.value] / total) * 100}%`, backgroundColor: level.color }}
            title={`${level.label}: ${counts[level.value]}`}
          />
        ) : null
      )}
    </div>
  );
}

function FunnyRate({ caption }: { caption: StudyCaptionResult }) {
  if (caption.funnyRate === null) {
    return (
      <span className="text-xs text-muted-foreground">
        {caption.votes === 0 ? "No votes" : `Needs ${MIN_RATE_SAMPLE}+ votes`}
      </span>
    );
  }
  return <span className="font-medium tabular-nums">{percent(caption.funnyRate)}</span>;
}

export default function StudyResults({
  results,
  error,
  loading,
  captionText,
  onRetry,
}: {
  results: Results | null;
  error: boolean;
  loading: boolean;
  captionText: Map<string, string>;
  onRetry: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const text = (id: string) => captionText.get(id) ?? "Caption no longer mapped to this study";

  return (
    <Card id="results" className="scroll-mt-20 animate-in fade-in-0 slide-in-from-bottom-3">
      <CardContent className="space-y-5 p-4">
        <div>
          <CardTitle>Results</CardTitle>
          <CardDescription>
            Votes from participants in this study, across its full history.
          </CardDescription>
        </div>

        {loading ? (
          <div className="space-y-3 animate-pulse" aria-label="Loading results">
            <div className="grid gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-xl bg-muted" />)}
            </div>
            <div className="h-40 rounded-xl bg-muted/70" />
          </div>
        ) : error || !results ? (
          <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              Results could not be loaded.
            </p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Participants" value={number(results.participants)} note={`${number(results.completed)} finished`} />
              <Stat label="Votes" value={number(results.votes)} note={`From ${number(results.voters)} people`} />
              <Stat
                label="Funny rate"
                value={results.funnyRate === null ? "—" : percent(results.funnyRate)}
                note={results.funnyRate === null ? `Shown from ${MIN_RATE_SAMPLE} votes` : "Funny or very funny"}
              />
              <Stat
                label="Captions without votes"
                value={number(results.captionsWithoutVotes)}
                note={`of ${number(results.captions.length)} captions`}
              />
            </div>

            {results.votes === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">
                <BarChart3 className="h-6 w-6 opacity-50" aria-hidden="true" />
                No votes have been recorded for this study yet. Results will appear here once
                participants start voting.
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">How participants voted</h3>
                  <DistributionBar counts={results.distribution} total={results.votes} className="h-3" />
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {STUDY_VOTE_LEVELS.map((level) => (
                      <li key={level.value} className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: level.color }} />
                        {level.label}
                        <span className="font-medium tabular-nums text-foreground">
                          {number(results.distribution[level.value])}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-medium">Top captions</h3>
                  {results.top.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No caption has {MIN_RATE_SAMPLE} or more votes yet, so captions are not ranked.
                    </p>
                  ) : (
                    <ol className="space-y-2">
                      {results.top.map((caption, index) => (
                        <li key={caption.captionId} className="flex items-center gap-3 rounded-lg border border-border/60 p-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {index + 1}
                          </span>
                          <Link href={`/caption/${caption.captionId}`} className="min-w-0 flex-1 truncate text-sm hover:text-primary">
                            {text(caption.captionId)}
                          </Link>
                          <span className="shrink-0 text-right text-xs text-muted-foreground">
                            <FunnyRate caption={caption} /> funny · {number(caption.votes)} votes
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            )}

            {results.captions.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Votes per caption</h3>
                <div className="table-shell">
                  <div className="overflow-x-auto">
                    <table className="min-w-full table-base">
                      <thead className="table-head">
                        <tr>
                          <th>Id</th>
                          <th>Caption</th>
                          <th>Votes</th>
                          <th>Funny rate</th>
                          <th className="w-48">Breakdown</th>
                        </tr>
                      </thead>
                      <tbody className="bg-card divide-y divide-border">
                        {(showAll ? results.captions : results.captions.slice(0, INITIAL_ROWS)).map((caption) => (
                          <tr key={caption.captionId} className="hover:bg-muted/50 transition-colors">
                            <td className="font-sans text-xs">
                              <Link href={`/caption/${caption.captionId}`} title={caption.captionId} className="text-primary hover:underline">
                                {caption.captionId.slice(0, 8)}…
                              </Link>
                            </td>
                            <td className="max-w-[420px] truncate text-sm">{text(caption.captionId)}</td>
                            <td className="tabular-nums">{number(caption.votes)}</td>
                            <td><FunnyRate caption={caption} /></td>
                            <td><DistributionBar counts={caption.counts} total={caption.votes} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                {results.captions.length > INITIAL_ROWS && (
                  <Button variant="outline" size="sm" onClick={() => setShowAll((value) => !value)}>
                    {showAll ? "Show fewer" : `Show all ${number(results.captions.length)} captions`}
                  </Button>
                )}
              </div>
            )}

            <p className="text-xs leading-relaxed text-muted-foreground">
              Funny rate is the share of votes marked funny or very funny. It is shown only for
              {" "}{MIN_RATE_SAMPLE} or more votes, because smaller samples swing too much to
              compare. Top captions are ranked by funny rate, then by number of votes.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
