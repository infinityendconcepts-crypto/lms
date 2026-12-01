import {
  Filter,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import type { CrmSegment } from "@prisma/client";
import { Badge, EmptyState } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  createCrmSegmentAction,
  deleteCrmSegmentAction,
  updateCrmSegmentAction,
} from "@/lib/actions/crm";
import { parseSegmentFilters } from "@/lib/crm";
import { formatDate } from "@/lib/utils";
import { SegmentFields, channelLabel, sourceLabel, stageLabel } from "@/components/admin/crm/CrmFields";

type SegmentRow = CrmSegment & { _count: { campaigns: number } };

function filterSummary(
  segment: SegmentRow,
  tenants: { id: string; name: string }[]
) {
  const filters = parseSegmentFilters(segment.filters);
  const parts: string[] = [];
  if (filters.stages?.length) parts.push(filters.stages.map(stageLabel).join(" / "));
  if (filters.sources?.length) parts.push(filters.sources.map(sourceLabel).join(" / "));
  if (filters.tags?.length) parts.push(filters.tags.map((tag) => `#${tag}`).join(" "));
  if (filters.channel) parts.push(`${channelLabel(filters.channel)} consent`);
  if (filters.tenantId) {
    const tenant = tenants.find((entry) => entry.id === filters.tenantId);
    parts.push(tenant?.name ?? "Workspace");
  }
  if (filters.createdWithinDays) parts.push(`added in ${filters.createdWithinDays}d`);
  return parts.length ? parts.join(" · ") : "All contacts";
}

export function SegmentsPanel({
  segments,
  tenants,
  audienceCounts,
}: {
  segments: SegmentRow[];
  tenants: { id: string; name: string }[];
  audienceCounts: Record<string, number>;
}) {
  return (
    <div className="space-y-4">
      <details className="card overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Plus className="size-4 text-brand-500" /> New segment
          </span>
          <Badge tone="brand">Saved audience</Badge>
        </summary>
        <form
          action={createCrmSegmentAction}
          className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2"
        >
          <SegmentFields prefix="new-segment" tenants={tenants} />
          <div className="sm:col-span-2">
            <SubmitButton pendingText="Creating segment…">Create segment</SubmitButton>
          </div>
        </form>
      </details>

      <section className="card">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-xs font-bold text-slate-800">Segments</h3>
          <Badge tone="slate">{segments.length} total</Badge>
        </div>
        {segments.length === 0 ? (
          <EmptyState
            icon={<Filter className="size-5" />}
            title="No saved segments yet"
            description="Combine stage, source, tags and consent into reusable audiences."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {segments.map((segment) => {
              const audience = audienceCounts[segment.id] ?? 0;
              return (
                <div key={segment.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900">{segment.name}</p>
                        <Badge tone={audience > 0 ? "green" : "slate"}>
                          <Users className="mr-1 inline size-3" />
                          {audience} contact{audience === 1 ? "" : "s"}
                        </Badge>
                        <Badge tone="slate">
                          {segment._count.campaigns} campaign
                          {segment._count.campaigns === 1 ? "" : "s"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {segment.description || filterSummary(segment, tenants)}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {filterSummary(segment, tenants)} · updated{" "}
                        {formatDate(segment.updatedAt, true)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <details className="relative">
                        <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                          Edit
                        </summary>
                        <form
                          action={updateCrmSegmentAction}
                          className="absolute right-0 z-20 mt-2 w-[32rem] max-w-[calc(100vw-3rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                        >
                          <input type="hidden" name="segmentId" value={segment.id} />
                          <SegmentFields
                            segment={segment}
                            prefix={`segment-${segment.id}`}
                            tenants={tenants}
                          />
                          <SubmitButton className="w-full" pendingText="Saving…">
                            Save segment
                          </SubmitButton>
                        </form>
                      </details>
                      <form action={deleteCrmSegmentAction}>
                        <input type="hidden" name="segmentId" value={segment.id} />
                        <SubmitButton
                          variant="ghost"
                          className="btn-sm px-1.5 text-rose-500"
                          confirm={
                            segment._count.campaigns > 0
                              ? `“${segment.name}” is used by a campaign and cannot be deleted.`
                              : `Delete segment “${segment.name}”?`
                          }
                          pendingText="…"
                        >
                          <Trash2 className="size-3.5" />
                        </SubmitButton>
                      </form>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
