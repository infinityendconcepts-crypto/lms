import {
  FileText,
  Megaphone,
  Plus,
  Trash2,
} from "lucide-react";
import type { CrmTemplate } from "@prisma/client";
import { Badge, EmptyState } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import {
  createCampaignFromTemplateAction,
  createCrmTemplateAction,
  deleteCrmTemplateAction,
  updateCrmTemplateAction,
} from "@/lib/actions/crm";
import { formatDate } from "@/lib/utils";
import { TemplateFields, channelLabel } from "@/components/admin/crm/CrmFields";

type TemplateRow = CrmTemplate & { _count: { campaigns: number } };

export function TemplatesPanel({ templates }: { templates: TemplateRow[] }) {
  return (
    <div className="space-y-4">
      <details className="card overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Plus className="size-4 text-brand-500" /> New template
          </span>
          <Badge tone="brand">Reusable copy</Badge>
        </summary>
        <form
          action={createCrmTemplateAction}
          className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-5 sm:grid-cols-2"
        >
          <TemplateFields prefix="new-template" />
          <div className="sm:col-span-2">
            <SubmitButton pendingText="Creating template…">Create template</SubmitButton>
          </div>
        </form>
      </details>

      <section className="card">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-xs font-bold text-slate-800">Templates</h3>
          <Badge tone="slate">{templates.length} total</Badge>
        </div>
        {templates.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" />}
            title="No templates yet"
            description="Save your best marketing copy so campaigns stay consistent."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {templates.map((template) => (
              <div key={template.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">{template.name}</p>
                      <Badge tone="sky">{channelLabel(template.channel)}</Badge>
                      <Badge tone="slate">
                        {template._count.campaigns} campaign
                        {template._count.campaigns === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Updated {formatDate(template.updatedAt, true)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <form action={createCampaignFromTemplateAction}>
                      <input type="hidden" name="templateId" value={template.id} />
                      <SubmitButton variant="secondary" className="btn-sm" pendingText="Creating…">
                        <Megaphone className="size-3.5" /> Use in campaign
                      </SubmitButton>
                    </form>
                    <details className="relative">
                      <summary className="btn-ghost btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        Edit
                      </summary>
                      <form
                        action={updateCrmTemplateAction}
                        className="absolute right-0 z-20 mt-2 w-[30rem] max-w-[calc(100vw-3rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
                      >
                        <input type="hidden" name="templateId" value={template.id} />
                        <TemplateFields template={template} prefix={`template-${template.id}`} />
                        <SubmitButton className="w-full" pendingText="Saving…">
                          Save template
                        </SubmitButton>
                      </form>
                    </details>
                    <form action={deleteCrmTemplateAction}>
                      <input type="hidden" name="templateId" value={template.id} />
                      <SubmitButton
                        variant="ghost"
                        className="btn-sm px-1.5 text-rose-500"
                        confirm={`Delete template “${template.name}”? Campaigns that used it keep their copy.`}
                        pendingText="…"
                      >
                        <Trash2 className="size-3.5" />
                      </SubmitButton>
                    </form>
                  </div>
                </div>

                <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
                  {template.subject && template.channel === "EMAIL" && (
                    <p className="mb-1 font-semibold text-slate-700">{template.subject}</p>
                  )}
                  <p className="whitespace-pre-line">
                    {template.body.length > 320 ? `${template.body.slice(0, 320)}…` : template.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
