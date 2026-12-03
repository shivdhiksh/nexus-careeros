import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  GraduationCap,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  AdaptiveRoadmap,
  LearnPracticeResponse,
  LearnResourcesResponse,
  LearnState,
  QuizAttempt,
  SkillLevel,
  StudentProfile,
} from '@nexus/shared';

interface LearnUpskillModuleProps {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap | null;
  learnState: LearnState;
  practiceSession: LearnPracticeResponse | null;
  resourcesSession: LearnResourcesResponse | null;
  isBusy: boolean;
  onToggleMissionStep: (nodeId: string, stepId: string) => Promise<void>;
  onRequestPractice: (skill: string, level: SkillLevel) => Promise<void>;
  onRecordQuizAttempt: (attempt: QuizAttempt, markWeakSkill: boolean) => Promise<void>;
  onRequestGroundedResources: (skill: string) => Promise<void>;
}

export function LearnUpskillModule({
  profile,
  roadmap,
  learnState,
  practiceSession,
  resourcesSession,
  isBusy,
  onToggleMissionStep,
  onRequestPractice,
  onRecordQuizAttempt,
  onRequestGroundedResources,
}: LearnUpskillModuleProps) {
  const skillCandidates = useMemo(() => {
    const names = new Set<string>([
      ...profile.requiredSkillsForTarget.map((s) => s.name),
      ...profile.currentSkills.map((s) => s.name),
      ...(roadmap?.nodes.flatMap((n) => n.skillsTargeted) ?? []),
    ]);
    return Array.from(names).slice(0, 12);
  }, [profile.currentSkills, profile.requiredSkillsForTarget, roadmap]);

  const [selectedSkill, setSelectedSkill] = useState<string>(
    skillCandidates[0] ?? 'Data Structures & Algorithms',
  );
  const [selectedLevel, setSelectedLevel] = useState<SkillLevel>('beginner');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submittedQuizSkill, setSubmittedQuizSkill] = useState<string | null>(null);

  const activeNodes = (roadmap?.nodes ?? []).filter(
    (n) => n.status === 'available' || n.status === 'in_progress',
  );
  const completedSteps = (roadmap?.nodes ?? []).reduce(
    (sum, n) => sum + n.dailyMissionSteps.filter((s) => s.done).length,
    0,
  );
  const totalSteps = (roadmap?.nodes ?? []).reduce(
    (sum, n) => sum + n.dailyMissionSteps.length,
    0,
  );

  const avgQuizScore =
    learnState.quizAttempts.length > 0
      ? Math.round(
          learnState.quizAttempts.reduce((sum, a) => sum + a.scorePct, 0) /
            learnState.quizAttempts.length,
        )
      : null;

  const handleGradeQuiz = async () => {
    if (!practiceSession) return;
    const correctCount = practiceSession.questions.filter(
      (q) => answers[q.id] === q.correctIndex,
    ).length;
    const scorePct = Math.round((correctCount / practiceSession.questions.length) * 100);
    const attempt: QuizAttempt = {
      id: `quiz-${String(Date.now())}`,
      skill: practiceSession.skill,
      scorePct,
      correctCount,
      totalQuestions: practiceSession.questions.length,
      revisionNote: practiceSession.revisionTip,
      completedAt: new Date().toISOString(),
    };
    setSubmittedQuizSkill(practiceSession.skill);
    await onRecordQuizAttempt(attempt, scorePct < 70);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
          Block 03 · Learn & Upskill Intelligence
        </span>
        <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
          Daily Missions, Skill Assessments & Grounded Resources
        </h1>
        <p className="text-sm text-[#A6B0C0] mt-1">
          Execute daily learning missions synced with your roadmap, validate concepts with AI
          diagnostic quizzes, and fetch genuine documentation via Google Search grounding.
        </p>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
            <div className="text-xs text-[#A6B0C0]">Roadmap Mission Steps Completed</div>
            <div className="font-mono-tech text-2xl font-semibold text-[#EDF0F5] mt-1">
              {completedSteps} / {totalSteps}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
            <div className="text-xs text-[#A6B0C0]">Diagnostic Quiz Average</div>
            <div className="font-mono-tech text-2xl font-semibold text-[#FF99AA] mt-1">
              {avgQuizScore !== null ? `${String(avgQuizScore)}%` : 'No quizzes yet'}
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
            <div className="text-xs text-[#A6B0C0]">Adaptive Revision Focus</div>
            <div className="text-sm font-medium text-[#EDF0F5] mt-1.5">
              {learnState.weakSkills.length > 0
                ? learnState.weakSkills.slice(0, 3).join(', ')
                : 'No flagged weak areas'}
            </div>
          </div>
        </div>
      </section>

      {/* Active Daily Learning Missions */}
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <GraduationCap className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
            Active Weekly Learning Missions
          </h2>
        </div>

        {activeNodes.length === 0 ? (
          <p className="text-sm text-[#A6B0C0]">
            Generate a roadmap first or mark a milestone available to unlock daily study steps.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeNodes.slice(0, 4).map((node) => (
              <div
                key={node.id}
                className="p-4 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] uppercase text-[#FF99AA]">
                    Week {node.weekNumber} · {node.estimatedHours}h
                  </span>
                  <span className="text-[11px] text-[#A6B0C0]">
                    {node.skillsTargeted.slice(0, 2).join(' · ')}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#EDF0F5]">{node.title}</h3>
                <ul className="space-y-1.5">
                  {node.dailyMissionSteps.map((step) => (
                    <li key={step.id}>
                      <button
                        type="button"
                        onClick={() => void onToggleMissionStep(node.id, step.id)}
                        className="w-full text-left flex items-start gap-2.5 p-2 rounded border border-[#2A2F3D]/80 bg-[#12141A] hover:border-[#E04F67]/60 text-xs"
                      >
                        {step.done ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="h-4 w-4 text-[#A6B0C0] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <span className={step.done ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'}>
                          {step.label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Skill Assessment & Practice Quiz */}
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-[240px]">
            <div>
              <label htmlFor="learn-skill-select" className="block text-xs text-[#A6B0C0] mb-1">
                Skill to Assess / Study
              </label>
              <input
                id="learn-skill-select"
                list="learn-skill-options"
                value={selectedSkill}
                onChange={(e) => setSelectedSkill(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
              <datalist id="learn-skill-options">
                {skillCandidates.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="learn-level-select" className="block text-xs text-[#A6B0C0] mb-1">
                Target Difficulty
              </label>
              <select
                id="learn-level-select"
                value={selectedLevel}
                onChange={(e) => setSelectedLevel(e.target.value as SkillLevel)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBusy || selectedSkill.trim().length < 2}
              onClick={() => {
                setAnswers({});
                setSubmittedQuizSkill(null);
                void onRequestPractice(selectedSkill.trim(), selectedLevel);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Start Skill Quiz
            </button>

            <button
              type="button"
              disabled={isBusy || selectedSkill.trim().length < 2}
              onClick={() => void onRequestGroundedResources(selectedSkill.trim())}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#232836] border border-[#2A2F3D] disabled:opacity-50 text-[#EDF0F5] text-sm font-medium"
            >
              <Search className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
              Find Grounded Resources
            </button>
          </div>
        </div>

        {practiceSession && (
          <div className="p-4 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-[#EDF0F5]">
                Diagnostic Assessment: {practiceSession.skill}
              </h3>
              <span className="font-mono-tech text-[11px] text-[#A6B0C0]">
                {practiceSession.questions.length} questions
              </span>
            </div>

            {practiceSession.questions.map((q, idx) => {
              const picked = answers[q.id];
              const isGraded = submittedQuizSkill === practiceSession.skill;
              return (
                <fieldset
                  key={q.id}
                  className="p-3.5 rounded-lg bg-[#12141A] border border-[#2A2F3D] space-y-2"
                >
                  <legend className="text-sm font-medium text-[#EDF0F5] px-1">
                    {idx + 1}. {q.question}
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {q.options.map((opt, optIdx) => {
                      const selected = picked === optIdx;
                      const correct = optIdx === q.correctIndex;
                      let stateClass = 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0]';
                      if (isGraded) {
                        if (correct) {
                          stateClass = 'bg-emerald-950/40 border-emerald-500/70 text-emerald-200';
                        } else if (selected) {
                          stateClass = 'bg-[#9E1B32]/30 border-[#E04F67] text-[#FFD6DD]';
                        }
                      } else if (selected) {
                        stateClass = 'bg-[#9E1B32]/25 border-[#E04F67] text-[#EDF0F5]';
                      }

                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          aria-pressed={selected}
                          className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${stateClass}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {isGraded && (
                    <p className="text-xs text-[#A6B0C0] pt-1">
                      <strong className="text-[#EDF0F5]">Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </fieldset>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#A6B0C0]">
                <strong className="text-[#FF99AA]">Adaptive Revision Tip:</strong>{' '}
                {practiceSession.revisionTip}
              </p>
              <button
                type="button"
                disabled={
                  Object.keys(answers).length < practiceSession.questions.length ||
                  submittedQuizSkill === practiceSession.skill
                }
                onClick={() => void handleGradeQuiz()}
                className="px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
              >
                {submittedQuizSkill === practiceSession.skill
                  ? 'Score Saved to Weekly Summary'
                  : 'Submit Quiz & Save Score'}
              </button>
            </div>
          </div>
        )}

        {resourcesSession && (
          <div className="p-4 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#EDF0F5]">
                Verified Learning Resources: {resourcesSession.skill}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#A6B0C0]">{resourcesSession.guidanceSummary}</p>
            {resourcesSession.sources.length === 0 ? (
              <p className="text-xs text-amber-200">
                Google Search grounding returned zero external URL citations for this query.
              </p>
            ) : (
              <ul className="space-y-2">
                {resourcesSession.sources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-[#FF99AA] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{src.title}</span>
                      <span className="text-[#8E98AB]">
                        (retrieved {new Date(src.retrievedAt).toLocaleDateString()})
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Weekly Learning Summary */}
      {learnState.quizAttempts.length > 0 && (
        <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-3">
            <RefreshCw className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
              Weekly Assessment History & Revision Queue
            </h2>
          </div>
          <ul className="space-y-2">
            {learnState.quizAttempts.slice(0, 6).map((attempt) => (
              <li
                key={attempt.id}
                className="p-3 rounded-lg bg-[#090A0D] border border-[#2A2F3D] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-medium text-[#EDF0F5]">{attempt.skill}</span>
                  <span className="text-[#A6B0C0] ml-2">· {attempt.revisionNote}</span>
                </div>
                <span className="font-mono-tech text-[#FF99AA]">
                  {attempt.scorePct}% ({attempt.correctCount}/{attempt.totalQuestions})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
