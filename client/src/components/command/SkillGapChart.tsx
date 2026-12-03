import type { SkillGapItem } from '@nexus/shared';

interface SkillGapChartProps {
  gaps: SkillGapItem[];
}

const MAX_SKILL_SCALE = 3;

const EXACT_LEVEL_LABELS: Record<number, string> = {
  0: 'Missing',
  1: 'Beginner',
  2: 'Intermediate',
  3: 'Advanced',
};

const PRIORITY_STYLE: Record<SkillGapItem['priority'], string> = {
  critical: 'bg-[#9E1B32]/30 text-[#FF99AA] border-[#E04F67]/60',
  high: 'bg-amber-950/50 text-amber-200 border-amber-600/50',
  moderate: 'bg-[#1A1D26] text-[#A6B0C0] border-[#2A2F3D]',
};

/**
 * Formats a gap item's current skill evidence truthfully so fractional keyword overlaps
 * are labeled as partial estimates rather than falsely reading "None" beside nonzero bars.
 */
function formatCurrentEvidenceLabel(gap: SkillGapItem): string {
  if (gap.currentLevel <= 0) {
    return 'Missing';
  }
  const isPartial = gap.matchType === 'partial' || !Number.isInteger(gap.currentLevel);
  if (isPartial) {
    const pctOfScale = Math.round((gap.currentLevel / MAX_SKILL_SCALE) * 100);
    return `Partial (~${String(pctOfScale)}%)`;
  }
  return EXACT_LEVEL_LABELS[gap.currentLevel] ?? `Level ${String(gap.currentLevel)}`;
}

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
        const currentPct = Math.round((gap.currentLevel / MAX_SKILL_SCALE) * 100);
        const targetPct = Math.round((gap.targetLevel / MAX_SKILL_SCALE) * 100);
        const currentLabel = formatCurrentEvidenceLabel(gap);
        const targetLabel = EXACT_LEVEL_LABELS[gap.targetLevel] ?? 'Target';
        const isPartial =
          gap.currentLevel > 0 && (gap.matchType === 'partial' || !Number.isInteger(gap.currentLevel));

        return (
          <div
            key={gap.skill}
            className="p-3 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-sm font-medium text-[#EDF0F5]">{gap.skill}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-xs text-[#A6B0C0]">
                  {currentLabel} → {targetLabel}
                </span>
                <span
                  className={`font-mono-tech text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${PRIORITY_STYLE[gap.priority]}`}
                >
                  {gap.priority}
                </span>
              </div>
            </div>

            {isPartial && gap.matchedFrom && (
              <p className="text-[11px] text-[#A6B0C0] mb-1.5">
                Partial keyword overlap from confirmed <span className="text-[#EDF0F5]">{gap.matchedFrom}</span> (not full sub-skill proficiency).
              </p>
            )}

            <div
              className="relative h-2.5 w-full rounded-full bg-[#1A1D26] overflow-hidden"
              role="progressbar"
              aria-label={`${gap.skill} readiness`}
              aria-valuenow={gap.currentLevel}
              aria-valuemin={0}
              aria-valuemax={gap.targetLevel}
              aria-valuetext={`${currentLabel} toward ${targetLabel}`}
            >
              {/* Target ceiling marker */}
              <div
                className="absolute inset-y-0 left-0 bg-[#2A2F3D]"
                style={{ width: `${String(targetPct)}%` }}
              />
              {/* Current confirmed or partial proficiency */}
              <div
                className={`absolute inset-y-0 left-0 transition-all ${
                  isPartial ? 'bg-[#E04F67]/85' : 'bg-[#D63A55]'
                }`}
                style={{ width: `${String(currentPct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
