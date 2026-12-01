"use client";

export function TemplateApply({
  templates,
  subjectId,
  bodyId,
}: {
  templates: { id: string; name: string; channel: string; subject: string; body: string }[];
  subjectId: string;
  bodyId: string;
}) {
  if (templates.length === 0) return null;
  return (
    <div>
      <label className="label" htmlFor={`${bodyId}-template`}>
        Apply template
      </label>
      <select
        id={`${bodyId}-template`}
        className="select"
        defaultValue=""
        onChange={(e) => {
          const template = templates.find((t) => t.id === e.target.value);
          if (!template) return;
          const subject = document.getElementById(subjectId) as HTMLInputElement | null;
          const body = document.getElementById(bodyId) as HTMLTextAreaElement | null;
          if (subject && template.subject) subject.value = template.subject;
          if (body) {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
            setter?.call(body, template.body);
            body.dispatchEvent(new Event("input", { bubbles: true }));
          }
          e.currentTarget.value = "";
        }}
      >
        <option value="">Choose a template…</option>
        {templates.map((template) => (
          <option key={template.id} value={template.id}>
            {template.name} ({template.channel})
          </option>
        ))}
      </select>
      <p className="mt-1 text-[10px] text-slate-400">Applies subject/body to this draft; you can still edit before sending.</p>
    </div>
  );
}
