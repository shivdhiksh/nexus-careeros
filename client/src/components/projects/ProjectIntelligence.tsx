import { useState } from 'react';
import { CheckCircle2, Circle, Code2, ExternalLink, FolderGit2, Sparkles } from 'lucide-react';
import type { GitHubPortfolioAnalysis, ProjectBlueprint, StudentProfile } from '@nexus/shared';

interface ProjectIntelligenceProps {
  profile: StudentProfile;
  projects: ProjectBlueprint[];
  githubAnalysis: GitHubPortfolioAnalysis | null;
  missingSkills: string[];
  isBusy: boolean;
  onGenerateProjects: () => Promise<void>;
  onToggleMilestone: (projectId: string, milestoneId: string) => Promise<void>;
  onSaveProjectEvidence: (
    projectId: string,
    evidenceUrl: string,
    evidenceNote: string,
  ) => Promise<void>;
  onAnalyzeGitHub: (username: string) => Promise<void>;
}

export function ProjectIntelligence({
  profile,
  projects,
  githubAnalysis,
  missingSkills,
  isBusy,
  onGenerateProjects,
  onToggleMilestone,
  onSaveProjectEvidence,
  onAnalyzeGitHub,
}: ProjectIntelligenceProps) {
  const initialGithub = profile.githubUsername ?? (githubAnalysis ? githubAnalysis.username : '');
  const [githubInput, setGithubInput] = useState(initialGithub);
  const [evidenceDrafts, setEvidenceDrafts] = useState<
    Record<string, { url: string; note: string }>
  >({});

  return (
    <div className="space-y-6">
      {/* Practical Project Blueprints */}
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
              Module 05 · Project & Portfolio Intelligence
            </span>
            <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
              Gap-Closing Engineering Projects
            </h1>
            <p className="text-sm text-[#A6B0C0] mt-1">
              Build high-signal portfolio projects specifically scoped to close your missing skills
              for {profile.targetCareer}.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onGenerateProjects}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {projects.length > 0 ? 'Refresh Project Blueprints' : 'Generate Project Blueprints'}
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="p-6 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D] text-center space-y-2">
            <FolderGit2 className="h-8 w-8 text-[#E04F67] mx-auto" aria-hidden="true" />
            <p className="text-sm text-[#A6B0C0]">
              Click “Generate Project Blueprints” to create tailored project architectures,
              milestones, and GitHub README checklists based on{' '}
              {missingSkills.length > 0
                ? `your missing skills (${missingSkills.slice(0, 4).join(', ')})`
                : 'your target career track'}
              .
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {projects.map((project) => (
              <article
                key={project.id}
                className="p-5 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#FF99AA]">
                      {project.difficulty} · ~{project.estimatedWeeks} weeks
                    </span>
                    <h2 className="font-display text-lg font-bold text-[#EDF0F5] mt-0.5">
                      {project.title}
                    </h2>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-[#A6B0C0] leading-relaxed">
                  {project.problemStatement}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {project.techStack.map((tech) => (
                    <span
                      key={tech}
                      className="font-mono-tech text-[11px] px-2 py-0.5 rounded bg-[#1A1D26] border border-[#2A2F3D] text-[#EDF0F5]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#2A2F3D]">
                  <h3 className="font-mono-tech text-[11px] uppercase tracking-wider text-[#A6B0C0] mb-2">
                    Project Milestones
                  </h3>
                  <ul className="space-y-2">
                    {project.milestones.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-pressed={m.completed}
                          onClick={() => onToggleMilestone(project.id, m.id)}
                          className="w-full text-left flex items-start gap-2.5 p-2.5 rounded-lg bg-[#12141A] hover:bg-[#1A1D26] disabled:opacity-60 border border-[#2A2F3D] text-xs"
                        >
                          {m.completed ? (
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
                          <div>
                            <div
                              className={`font-medium ${
                                m.completed ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'
                              }`}
                            >
                              {m.title}
                            </div>
                            <div className="text-[#A6B0C0] mt-0.5">{m.deliverable}</div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#2A2F3D] space-y-2 text-xs">
                  <div className="font-mono-tech text-[11px] uppercase tracking-wider text-[#A6B0C0]">
                    GitHub & Deployment Guidance ({project.githubGuidance.deploymentTarget})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="text-[#EDF0F5] font-medium block mb-1">
                        Suggested Repo Structure
                      </span>
                      <ul className="list-disc list-inside text-[#A6B0C0] font-mono-tech text-[11px] space-y-0.5">
                        {project.githubGuidance.repoStructure.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <span className="text-[#EDF0F5] font-medium block mb-1">
                        README Checklist
                      </span>
                      <ul className="list-disc list-inside text-[#A6B0C0] text-[11px] space-y-0.5">
                        {project.githubGuidance.readmeChecklist.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Portfolio Evidence Tracking */}
                  <div className="pt-3 border-t border-[#2A2F3D]/70 space-y-2">
                    <div className="font-mono-tech text-[11px] uppercase tracking-wider text-[#FF99AA]">
                      Portfolio Evidence Tracker
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="url"
                        aria-label={`Repo or Demo URL for ${project.title}`}
                        value={evidenceDrafts[project.id]?.url ?? project.evidenceUrl ?? ''}
                        onChange={(e) =>
                          setEvidenceDrafts((prev) => ({
                            ...prev,
                            [project.id]: {
                              url: e.target.value,
                              note: prev[project.id]?.note ?? project.evidenceNote ?? '',
                            },
                          }))
                        }
                        placeholder="https://github.com/you/repo"
                        className="px-2.5 py-1.5 rounded bg-[#12141A] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                      />
                      <input
                        type="text"
                        aria-label={`Verification note for ${project.title}`}
                        value={evidenceDrafts[project.id]?.note ?? project.evidenceNote ?? ''}
                        onChange={(e) =>
                          setEvidenceDrafts((prev) => ({
                            ...prev,
                            [project.id]: {
                              url: prev[project.id]?.url ?? project.evidenceUrl ?? '',
                              note: e.target.value,
                            },
                          }))
                        }
                        placeholder="Deployed link / test benchmark note"
                        className="px-2.5 py-1.5 rounded bg-[#12141A] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {project.evidenceUrl ? (
                        <a
                          href={project.evidenceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          Verified Evidence Attached
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#8E98AB]">
                          Attach your GitHub repo or deployment proof URL.
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const draft = evidenceDrafts[project.id] ?? {
                            url: project.evidenceUrl ?? '',
                            note: project.evidenceNote ?? '',
                          };
                          void onSaveProjectEvidence(
                            project.id,
                            draft.url.trim(),
                            draft.note.trim(),
                          );
                        }}
                        className="px-3 py-1 rounded bg-[#1A1D26] hover:bg-[#232836] border border-[#2A2F3D] text-[11px] text-[#EDF0F5]"
                      >
                        Save Evidence
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Optional Public GitHub Portfolio Intelligence */}
      <section
        aria-labelledby="github-intel-heading"
        className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2
              id="github-intel-heading"
              className="font-display text-xl font-bold text-[#EDF0F5] flex items-center gap-2"
            >
              <Code2 className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
              Optional GitHub Portfolio Intelligence
            </h2>
            <p className="text-xs text-[#A6B0C0] mt-1">
              Inspects public GitHub repositories via the GitHub API to connect observed portfolio
              artifacts to your career roadmap.
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = githubInput.trim().replace(/^@/, '');
              if (clean) {
                setGithubInput(clean);
                await onAnalyzeGitHub(clean);
              }
            }}
            className="flex flex-wrap items-center gap-2 w-full sm:w-auto"
          >
            <input
              type="text"
              aria-label="GitHub username"
              value={githubInput}
              onChange={(e) => setGithubInput(e.target.value)}
              placeholder="GitHub username"
              className="min-w-0 flex-1 sm:flex-initial px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
            <button
              type="submit"
              disabled={isBusy || !githubInput.trim()}
              className="px-4 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] border border-[#2A2F3D] text-sm font-medium text-[#EDF0F5] disabled:opacity-50"
            >
              Inspect Public Repos
            </button>
          </form>
        </div>

        {githubAnalysis && (
          <div className="space-y-4 pt-2 border-t border-[#2A2F3D]">
            <div className="p-3 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-xs text-[#A6B0C0]">
              {githubAnalysis.disclaimer}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
                <div className="text-xs text-[#A6B0C0]">Public Repositories</div>
                <div className="font-mono-tech text-xl font-semibold text-[#EDF0F5] mt-1">
                  {githubAnalysis.publicRepoCount}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
                <div className="text-xs text-[#A6B0C0]">Repo Description Coverage</div>
                <div className="font-mono-tech text-xl font-semibold text-[#EDF0F5] mt-1">
                  {githubAnalysis.documentationScore}%
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
                <div className="text-xs text-[#A6B0C0]">Top Observed Languages</div>
                <div className="text-xs font-mono-tech text-[#FF99AA] mt-1">
                  {githubAnalysis.topLanguages.length > 0
                    ? githubAnalysis.topLanguages
                        .slice(0, 3)
                        .map((l) => `${l.language} (${String(l.count)})`)
                        .join(', ')
                    : 'None detected'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D] space-y-2">
                <h3 className="font-mono-tech uppercase text-[#EDF0F5]">Roadmap Connections</h3>
                <ul className="list-disc list-inside text-[#A6B0C0] space-y-1">
                  {githubAnalysis.roadmapConnections.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D] space-y-2">
                <h3 className="font-mono-tech uppercase text-[#FF99AA]">Observed Portfolio Gaps</h3>
                <ul className="list-disc list-inside text-[#A6B0C0] space-y-1">
                  {githubAnalysis.portfolioGaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>

            {githubAnalysis.observedRepos.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {githubAnalysis.observedRepos.slice(0, 6).map((repo) => (
                  <a
                    key={repo.name}
                    href={repo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3 rounded-lg bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#EDF0F5]">
                      <span className="truncate">{repo.name}</span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0 text-[#A6B0C0]"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-[11px] text-[#A6B0C0] line-clamp-2">{repo.description}</p>
                    <div className="font-mono-tech text-[10px] text-[#FF99AA]">
                      {repo.primaryLanguage ?? 'Multi'} · ★ {repo.stars}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
