import { CheckCircle2, Circle } from 'lucide-react';
import type { DailyMissionStep } from '@nexus/shared';

interface MissionStepsChecklistProps {
  steps: DailyMissionStep[];
  disabled?: boolean;
  darkVariant?: boolean;
  onToggle: (stepId: string) => void;
}

/** Shared accessible daily mission checklist reused across Skill Tree and Learn & Upskill. */
export function MissionStepsChecklist({
  steps,
  disabled = false,
  darkVariant = false,
  onToggle,
}: MissionStepsChecklistProps) {
  const itemClasses = darkVariant
    ? 'bg-[#090A0D]/75 hover:bg-[#1A1D26] border-[#2A2F3D] p-2.5 rounded-lg'
    : 'border-[#2A2F3D]/80 bg-[#12141A] hover:border-[#E04F67]/60 p-2 rounded';

  return (
    <ul className="space-y-2">
      {steps.map((step) => (
        <li key={step.id}>
          <button
            type="button"
            aria-pressed={step.done}
            disabled={disabled}
            onClick={() => onToggle(step.id)}
            className={`w-full text-left flex items-start gap-2.5 border disabled:opacity-50 text-xs ${itemClasses}`}
          >
            {step.done ? (
              <CheckCircle2
                className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <Circle className="h-4 w-4 text-[#A6B0C0] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className={step.done ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'}>
              {step.label}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
