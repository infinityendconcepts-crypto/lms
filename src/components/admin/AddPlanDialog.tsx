"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Plus } from "lucide-react";
import { OverlayModal } from "@/components/OverlayModal";
import { SubmitButton } from "@/components/SubmitButton";
import { createPlanAction } from "@/lib/actions/admin";
import { PlanFormContents } from "@/components/admin/PlanFormFields";

function CreatePlanForm({ onDone }: { onDone: () => void }) {
  const { pending } = useFormStatus();
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending) onDone();
    wasPending.current = pending;
  }, [pending, onDone]);

  return (
    <form action={createPlanAction} className="space-y-4">
      <input type="hidden" name="tab" value="plans" />
      <div>
        <label className="label" htmlFor="new-plan-key">
          Plan ID <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <input
          id="new-plan-key"
          name="key"
          maxLength={40}
          placeholder="Generated from the name"
          className="input uppercase"
        />
        <p className="mt-1 text-[10px] text-slate-400">
          Letters, numbers and hyphens. Leave blank to generate it.
        </p>
      </div>
      <PlanFormContents idPrefix="new-plan" />
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
        <button type="button" onClick={onDone} className="btn-secondary">
          Cancel
        </button>
        <SubmitButton pendingText="Creating plan…">
          <Plus className="size-3.5" /> Create plan
        </SubmitButton>
      </div>
    </form>
  );
}

export function AddPlanDialog() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-primary btn-sm">
        <Plus className="size-3.5" /> Add plan
      </button>
      <OverlayModal
        open={open}
        onClose={close}
        title="Add a plan"
        subtitle="Create a new selectable plan for signup and workspace billing."
        size="lg"
      >
        <CreatePlanForm onDone={close} />
      </OverlayModal>
    </>
  );
}
