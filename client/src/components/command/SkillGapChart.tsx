import type { SkillGapItem } from '@nexus/shared';

interface SkillGapChartProps {
  gaps: SkillGapItem[];
}

const LEVEL_LABELS: Record<number, string> = {
  0: 'None',
  1: 'Beginner',
  2: 'Intermediate',
  3: 'Advanced',
};

const PRIORITY_STYLE: Record<SkillGapItem['priority'], string> = {
  critical: 'bg-[#9E1B32]/30 text-[#FF99AA] border-[#E04F67]/60',
  high: 'bg-amber-950/50 text-amber-200 border-amber-600/50',
  moderate: 'bg-[#1A1D26] text-[#A6B0C0] border-[#2A2F3D]',
};

export function SkillGapChart({ gaps }: SkillGapChartProps) {
  if (gaps.length === 0) {
    return (
      <div className="p-4 rounded-lg border border-emerald-800/50 bg-emerald-950/20 text-sm text-emerald-200">
        All tracked core skills meet or exceed the baseline target level for your selected track.
      </div>
    );
  }

  return (
    <div
      className="space-y-3"
      role="region"
      aria-label="Skill gap analysis breakdown"
    >
      {gaps.map((gap) => {
        const currentPct = Math.round((gap.currentLevel / 3) * 100);
        const targetPct = Math.round((gap.targetLevel / 3) * 100);

        return (
          <div
            key={gap.skill}
            className="p-3 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-sm font-medium text-[#EDF0F5]">{gap.skill}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-xs text-[#A6B0C0]">
                  {LEVEL_LABELS[gap.currentLevel] ?? 'None'} → {LEVEL_LABELS[gap.targetLevel] ?? 'Target'}
                </span>
                <span
                  className={`font-mono-tech text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${PRIORITY_STYLE[gap.priority]}`}
                >
                  {gap.priority}
                </span>
              </div>
            </div>

            <div
              className="relative h-2.5 w-full rounded-full bg-[#1A1D26] overflow-hidden"
              role="progressbar"
              aria-label={`${gap.skill} readiness`}
              aria-valuenow={gap.currentLevel}
              aria-valuemin={0}
              aria-valuemax={gap.targetLevel}
            >
              {/* Target ceiling marker */}
              <div
                className="absolute inset-y-0 left-0 bg-[#2A2F3D]"
                style={{ width: `${String(targetPct)}%` }}
              />
              {/* Current proficiency */}
              <div
                className="absolute inset-y-0 left-0 bg-[#D63A55] transition-all"
                style={{ width: `${String(currentPct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
