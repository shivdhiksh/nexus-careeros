import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzePublicGitHubProfile } from '../services/githubService.js';

describe('GitHub Public Portfolio Service & Rate Limit Recovery', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns clear 429 GITHUB_RATE_LIMITED guidance without requiring a private token', async () => {
    const resetEpoch = String(Math.floor(Date.now() / 1000) + 180);
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': resetEpoch,
          },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      analyzePublicGitHubProfile({
        username: 'octocat',
        targetCareer: 'Backend Engineer',
        missingSkills: ['Docker'],
      }),
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'GITHUB_RATE_LIMITED',
      message: expect.stringContaining('No private token is required'),
    });
  });

  it('maps missing GitHub profiles cleanly to 404 GITHUB_USER_NOT_FOUND', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      analyzePublicGitHubProfile({
        username: 'missing-user-xyz-999',
        targetCareer: 'Backend Engineer',
        missingSkills: [],
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'GITHUB_USER_NOT_FOUND',
    });
  });

  it('extracts sanitized non-fork repo summaries and documentation score on 200', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            login: 'octocat',
            html_url: 'https://github.com/octocat',
            public_repos: 2,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              name: 'api-gateway',
              html_url: 'https://github.com/octocat/api-gateway',
              description: 'Distributed TypeScript API gateway with Redis rate limiter',
              language: 'TypeScript',
              stargazers_count: 14,
              updated_at: '2026-12-01T00:00:00.000Z',
              fork: false,
              topics: ['redis', 'typescript'],
            },
            {
              name: 'forked-sample',
              html_url: 'https://github.com/octocat/forked-sample',
              description: 'Forked repo should be ignored',
              language: 'JavaScript',
              stargazers_count: 1,
              updated_at: '2026-12-01T00:00:00.000Z',
              fork: true,
            },
          ]),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const analysis = await analyzePublicGitHubProfile({
      username: 'octocat',
      targetCareer: 'Backend Engineer',
      missingSkills: ['Redis', 'Docker'],
    });

    expect(analysis.observedRepos).toHaveLength(1);
    expect(analysis.documentationScore).toBe(100);
    expect(analysis.topLanguages[0]).toEqual({ language: 'TypeScript', count: 1 });
    expect(analysis.roadmapConnections.some((c) => c.includes('Redis'))).toBe(true);
  });

  it('handles single-endpoint anonymous 403 rate limits with Retry-After seconds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            login: 'octocat',
            html_url: 'https://github.com/octocat',
            public_repos: 1,
          }),
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Secondary rate limit' }), {
          status: 403,
          headers: { 'retry-after': '120' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      analyzePublicGitHubProfile({
        username: 'octocat',
        targetCareer: 'Backend Engineer',
        missingSkills: ['Docker'],
      }),
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'GITHUB_RATE_LIMITED',
      message: expect.stringContaining('in ~2 min'),
    });
  });

  it('flags low documentation scores and empty non-fork repo sets cleanly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            login: 'newbie',
            html_url: 'https://github.com/newbie',
            public_repos: 1,
          }),
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              name: 'undocumented-lab',
              html_url: 'https://github.com/newbie/undocumented-lab',
              description: null,
              language: null,
              stargazers_count: 0,
              updated_at: '2026-12-01T00:00:00.000Z',
              fork: false,
            },
          ]),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const lowDoc = await analyzePublicGitHubProfile({
      username: 'newbie',
      targetCareer: 'Backend Engineer',
      missingSkills: ['Kubernetes'],
    });
    expect(lowDoc.documentationScore).toBe(0);
    expect(lowDoc.portfolioGaps.some((g) => g.includes('clear descriptions'))).toBe(true);
    expect(lowDoc.portfolioGaps.some((g) => g.includes('Kubernetes'))).toBe(true);

    const emptyFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            login: 'forkonly',
            html_url: 'https://github.com/forkonly',
            public_repos: 0,
          }),
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', emptyFetch);

    const empty = await analyzePublicGitHubProfile({
      username: 'forkonly',
      targetCareer: 'Backend Engineer',
      missingSkills: [],
    });
    expect(empty.observedRepos).toHaveLength(0);
    expect(empty.portfolioGaps.some((g) => g.includes('No non-fork public repositories'))).toBe(
      true,
    );
  });

  it('maps generic network errors to 502 GITHUB_FETCH_FAILED', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNRESET upstream');
      }),
    );

    await expect(
      analyzePublicGitHubProfile({
        username: 'octocat',
        targetCareer: 'Backend Engineer',
        missingSkills: [],
      }),
    ).rejects.toMatchObject({
      statusCode: 502,
      code: 'GITHUB_FETCH_FAILED',
      message: 'ECONNRESET upstream',
    });
  });
});
