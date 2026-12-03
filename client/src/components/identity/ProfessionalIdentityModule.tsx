import { useState } from 'react';
import { FileText, Globe, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';
import type { IdentityState, ResumeAnalysisResult, StudentProfile } from '@nexus/shared';

interface ProfessionalIdentityModuleProps {
  profile: StudentProfile;
  identityState: IdentityState;
  missingSkills: string[];
  isBusy: boolean;
  onAnalyzeResume: (resumeText: string) => Promise<void>;
  onGenerateInterviewQuestions: () => Promise<void>;
  onEvaluateInterviewAnswer: (question: string, answer: string) => Promise<void>;
}

function ResumeAnalysisReport({
  targetCareer,
  analysis,
}: {
  targetCareer: string;
  analysis: ResumeAnalysisResult;
}) {
  return (
    <div className="p-4 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs text-[#A6B0C0]">
            Heuristic Role Alignment Estimate ({targetCareer})
          </div>
          <div className="font-mono-tech text-2xl font-bold text-[#FF99AA]">
            {analysis.heuristicCompatibilityScore} / 100
          </div>
        </div>
        <span className="text-[11px] text-[#8E98AB] max-w-md">{analysis.heuristicDisclaimer}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D] space-y-1.5">
          <h2 className="font-mono-tech uppercase text-[#A6B0C0]">Observed Strengths</h2>
          <ul className="list-disc pl-4 space-y-1 text-[#EDF0F5]">
            {analysis.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D] space-y-1.5">
          <h2 className="font-mono-tech uppercase text-[#A6B0C0]">Experience & Skill Gaps</h2>
          <ul className="list-disc pl-4 space-y-1 text-[#FF99AA]">
            {analysis.skillAndExperienceGaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D] space-y-1.5">
          <h2 className="font-mono-tech uppercase text-[#A6B0C0]">
            Role-Specific Resume Improvements
          </h2>
          <ul className="list-disc pl-4 space-y-1 text-[#EDF0F5]">
            {analysis.roleSpecificImprovements.map((imp) => (
              <li key={imp}>{imp}</li>
            ))}
          </ul>
        </div>
        <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D] space-y-2">
          <div className="flex items-center gap-1.5 font-mono-tech uppercase text-[#A6B0C0]">
            <Globe className="h-3.5 w-3.5 text-[#E04F67]" aria-hidden="true" />
            LinkedIn Profile Guidance
          </div>
          <p className="text-[#EDF0F5] font-medium">
            {analysis.linkedinGuidance.headlineSuggestion}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-[#A6B0C0]">
            {analysis.linkedinGuidance.aboutSummaryChecklist.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function InterviewFeedbackList({ feedbacks }: { feedbacks: IdentityState['interviewFeedbacks'] }) {
  if (feedbacks.length === 0) return null;
  return (
    <div className="space-y-2.5 pt-2 border-t border-[#2A2F3D]">
      <h3 className="font-mono-tech text-xs uppercase text-[#A6B0C0]">
        Recent Mock Interview Feedback
      </h3>
      {feedbacks.slice(0, 3).map((fb) => (
        <div
          key={fb.id}
          className="p-3.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <strong className="text-[#EDF0F5]">{fb.question}</strong>
            <span className="font-mono-tech text-[#FF99AA]">
              Heuristic Clarity: {fb.heuristicClarityScore}%
            </span>
          </div>
          <p className="text-emerald-200">Strengths: {fb.strengths.join(' · ')}</p>
          <p className="text-[#A6B0C0]">Improve: {fb.improvements.join(' · ')}</p>
          <p className="text-[#8E98AB]">Outline: {fb.modelOutline}</p>
        </div>
      ))}
    </div>
  );
}

function MockInterviewSection({
  targetCareer,
  missingSkills,
  identityState,
  isBusy,
  onGenerateInterviewQuestions,
  onEvaluateInterviewAnswer,
}: {
  targetCareer: string;
  missingSkills: string[];
  identityState: IdentityState;
  isBusy: boolean;
  onGenerateInterviewQuestions: () => Promise<void>;
  onEvaluateInterviewAnswer: (question: string, answer: string) => Promise<void>;
}) {
  const firstQuestion = identityState.interviewQuestions[0]?.question ?? '';
  const [selectedQuestion, setSelectedQuestion] = useState(firstQuestion);
  const [answerDraft, setAnswerDraft] = useState('');
  const [answerError, setAnswerError] = useState<string | null>(null);
  const activeQuestion = selectedQuestion || firstQuestion;

  return (
    <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#EDF0F5]">
            AI Mock Interview & Answer Evaluator
          </h2>
          <p className="text-xs text-[#A6B0C0] mt-0.5">
            Practice role-specific questions calibrated to your missing skills (
            {missingSkills.slice(0, 3).join(', ') || targetCareer}).
          </p>
        </div>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void onGenerateInterviewQuestions()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#232836] border border-[#2A2F3D] disabled:opacity-50 text-[#EDF0F5] text-xs font-medium"
        >
          <Sparkles className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
          Generate Tailored Questions
        </button>
      </div>

      {identityState.interviewQuestions.length > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {identityState.interviewQuestions.map((q) => {
              const chosen = activeQuestion === q.question;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQuestion(q.question)}
                  aria-pressed={chosen}
                  className={`text-left p-3.5 rounded-lg border text-xs space-y-1 transition-colors ${
                    chosen
                      ? 'bg-[#9E1B32]/25 border-[#E04F67] text-[#EDF0F5]'
                      : 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0] hover:border-[#41495E]'
                  }`}
                >
                  <span className="font-mono-tech text-[10px] uppercase text-[#FF99AA]">
                    {q.type.replace('_', ' ')} · {q.focusSkill}
                  </span>
                  <div className="text-[#EDF0F5]">{q.question}</div>
                </button>
              );
            })}
          </div>

          {activeQuestion && (
            <div className="space-y-2">
              <label htmlFor="interview-answer" className="block text-xs text-[#A6B0C0]">
                Draft Your Answer (min 20 characters): <strong>{activeQuestion}</strong>
              </label>
              <textarea
                id="interview-answer"
                rows={4}
                value={answerDraft}
                onChange={(e) => setAnswerDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
              {answerError && (
                <p role="alert" className="text-xs text-[#FFD6DD]">
                  {answerError}
                </p>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (answerDraft.trim().length < 20) {
                    setAnswerError('Write at least 20 characters for substantive feedback.');
                    return;
                  }
                  setAnswerError(null);
                  void onEvaluateInterviewAnswer(activeQuestion, answerDraft.trim()).then(() =>
                    setAnswerDraft(''),
                  );
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Evaluate Interview Answer
              </button>
            </div>
          )}
        </div>
      )}

      <InterviewFeedbackList feedbacks={identityState.interviewFeedbacks} />
    </section>
  );
}

/** Block 06 workspace for privacy-aware resume alignment analysis and mock interview evaluation. */
export function ProfessionalIdentityModule({
  profile,
  identityState,
  missingSkills,
  isBusy,
  onAnalyzeResume,
  onGenerateInterviewQuestions,
  onEvaluateInterviewAnswer,
}: ProfessionalIdentityModuleProps) {
  const [resumeText, setResumeText] = useState('');
  const [resumeError, setResumeError] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
        <div>
          <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
            Block 06 · Professional Identity Intelligence
          </span>
          <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
            Resume Alignment, LinkedIn Strategy & AI Mock Interview Coach
          </h1>
          <div className="mt-2 inline-flex items-start gap-2 px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-xs text-[#A6B0C0]">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Your resume and interview answers are sent to an AI provider for analysis. Omit names,
              contact details, addresses, and other sensitive information before pasting. Automatic
              redaction is incomplete and may miss personal information. Scores are model-generated
              estimates — never proprietary ATS vendor scores.
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="identity-resume-input" className="block text-xs text-[#A6B0C0] mb-1">
            Paste Resume Text (projects, coursework, technical skills — min 60 characters)
          </label>
          <textarea
            id="identity-resume-input"
            rows={5}
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder="Projects: Built a rate-limited REST API in TypeScript + PostgreSQL... Skills: Java, SQL, React..."
            className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
          />
          {resumeError && (
            <p role="alert" className="text-xs text-[#FFD6DD] mt-1">
              {resumeError}
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            if (resumeText.trim().length < 60) {
              setResumeError('Paste at least 60 characters of resume experience/projects.');
              return;
            }
            setResumeError(null);
            void onAnalyzeResume(resumeText.trim());
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          Analyze Resume & Identity Alignment
        </button>

        {identityState.resumeAnalysis && (
          <ResumeAnalysisReport
            targetCareer={profile.targetCareer}
            analysis={identityState.resumeAnalysis}
          />
        )}
      </section>

      <MockInterviewSection
        targetCareer={profile.targetCareer}
        missingSkills={missingSkills}
        identityState={identityState}
        isBusy={isBusy}
        onGenerateInterviewQuestions={onGenerateInterviewQuestions}
        onEvaluateInterviewAnswer={onEvaluateInterviewAnswer}
      />
    </div>
  );
}
