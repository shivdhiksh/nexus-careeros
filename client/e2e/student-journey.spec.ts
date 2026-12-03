import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const DEPENDENT_TABS = [
  { label: 'Career Roadmap', heading: /Initialize Your Student Profile to Unlock Career Roadmap/i },
  {
    label: 'Learn & Upskill',
    heading: /Initialize Your Student Profile to Unlock Learn & Upskill/i,
  },
  {
    label: 'Build & Showcase',
    heading: /Initialize Your Student Profile to Unlock Build & Showcase/i,
  },
  {
    label: 'Career Digital Twin',
    heading: /Initialize Your Student Profile to Unlock Career Digital Twin/i,
  },
  {
    label: 'Opportunity Radar',
    heading: /Initialize Your Student Profile to Unlock Opportunity Radar/i,
  },
  {
    label: 'Identity & Interview',
    heading: /Initialize Your Student Profile to Unlock Identity & Interview/i,
  },
  {
    label: 'Internships & Jobs',
    heading: /Initialize Your Student Profile to Unlock Internships & Jobs/i,
  },
  {
    label: 'AI Career Agent',
    heading: /Initialize Your Student Profile to Unlock AI Career Agent/i,
  },
] as const;

test.describe('NEXUS AI Complete Student Journey & WCAG 2.2 AA Accessibility', () => {
  test('allows keyboard & mouse navigation to every module before onboarding without blocked cursors or horizontal nav scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const nav = page.getByRole('navigation', { name: 'Career OS modules' });
    await expect(nav).toBeVisible();

    // Keyboard Tab traversal reaches skip link and module navigation buttons from document start
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: /Skip to main content/i })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('button', { name: 'Command Center' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('button', { name: 'AI Discovery' })).toBeFocused();

    // No horizontal overflow on the navbar or document at desktop viewport
    const overflowCheck = await page.evaluate(() => {
      const navEl = document.querySelector('nav[aria-label="Career OS modules"]');
      return {
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        navOverflow: navEl ? navEl.scrollWidth > navEl.clientWidth : true,
      };
    });
    expect(overflowCheck.docOverflow).toBe(false);
    expect(overflowCheck.navOverflow).toBe(false);

    // Every nav button must be enabled, interactive (never cursor-not-allowed), and render a valid screen
    const buttons = nav.locator('button');
    const buttonCount = await buttons.count();
    expect(buttonCount).toBe(10);
    for (let i = 0; i < buttonCount; i += 1) {
      const btn = buttons.nth(i);
      await expect(btn).toBeEnabled();
      const cursor = await btn.evaluate((el) => getComputedStyle(el).cursor);
      expect(cursor).not.toBe('not-allowed');
    }

    // Clicking each dependent tab before onboarding renders a clear prerequisite gate with working CTA
    for (const tab of DEPENDENT_TABS) {
      await nav.getByRole('button', { name: tab.label }).click();
      await expect(page.getByRole('heading', { name: tab.heading })).toBeVisible();
      await expect(page.getByRole('button', { name: /Configure Student Profile/i })).toBeVisible();
    }

    // Keyboard activation (focus + Enter / Space) transitions cleanly to Profile onboarding
    const twinNavBtn = nav.getByRole('button', { name: 'Career Digital Twin' });
    await twinNavBtn.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', {
        name: /Initialize Your Student Profile to Unlock Career Digital Twin/i,
      }),
    ).toBeVisible();

    const configureBtn = page.getByRole('button', { name: /Configure Student Profile/i });
    await configureBtn.focus();
    await page.keyboard.press('Space');
    await expect(page.getByLabel(/Full Name/i)).toBeVisible();
  });

  test('completes full student onboarding, pre-roadmap gates, Digital Twin simulation, projects, and AI agent patch workflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.route('**/api/**', async (route) => {
      const headers = {
        ...route.request().headers(),
        authorization: 'Bearer e2e-test-token',
      };
      await route.continue({ headers });
    });
    const res = await page.goto('/');
    expect(res?.status()).toBe(200);

    await page.waitForTimeout(500);
    expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);

    // 1. Initial landing screen
    await expect(
      page.getByRole('heading', { name: /Initialize Your Career Intelligence Profile/i }),
    ).toBeVisible();

    const landingAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(landingAxe.violations).toEqual([]);

    // 2. Navigate to Student Profile & complete onboarding
    await page.getByRole('button', { name: /Configure Student Profile/i }).click();
    await page.getByLabel(/Full Name/i).fill('Ananya Deshmukh');
    await page.getByLabel(/College \/ University/i).fill('COEP Technological University');
    await page.getByRole('button', { name: /Save & Analyze Career Fit with Gemini/i }).click();

    await expect(
      page.getByRole('heading', { name: /Personalized Career Fit Analysis/i }),
    ).toBeVisible();

    // 2b. Verify roadmap-dependent modules show actionable roadmap prerequisite gate after onboarding
    await page.getByRole('button', { name: /Career Digital Twin/i }).click();
    await expect(
      page.getByRole('heading', {
        name: /Generate an Active Roadmap to Unlock Career Digital Twin/i,
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Generate 90-Day AI Roadmap/i })).toBeVisible();

    // 3. Click Back to Command Center on the prerequisite gate and generate 90-day adaptive roadmap
    await page.getByRole('button', { name: /Back to Command Center/i }).click();
    await expect(page.getByText(/PLANNING ESTIMATE · NOT A GUARANTEED OUTCOME/i)).toBeVisible();
    await page.getByRole('button', { name: /Generate AI Roadmap/i }).click();

    // 4. Skill Tree View: complete first milestone and verify preserved work on recalculation
    await expect(
      page.getByRole('heading', { name: /Backend & Distributed Systems Engineer/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Complete Milestone/i }).click();
    await expect(page.getByText(/1\/5 milestones completed/i)).toBeVisible();

    const treeAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(treeAxe.violations).toEqual([]);

    // 5. Career Digital Twin: simulate reduced hours, inspect before/after diff, commit
    await page.getByRole('button', { name: /Career Digital Twin/i }).click();
    await page.getByRole('button', { name: /Run Digital Twin Simulation/i }).click();

    await expect(
      page.getByRole('heading', { name: /Before vs\. After Digital Twin Diff/i }),
    ).toBeVisible();
    await expect(page.getByText(/1 \/ 1 nodes/i)).toBeVisible();
    await page.getByRole('button', { name: /Commit Revised Roadmap/i }).click();

    // 6. Build & Showcase: generate projects & attach portfolio evidence
    await page.getByRole('button', { name: /Build & Showcase/i }).click();
    await page.getByRole('button', { name: /Generate Project Blueprints/i }).click();
    await expect(
      page.getByRole('heading', { name: /Distributed API Rate Limiter/i }),
    ).toBeVisible();

    // 7. Block 3: Learn & Upskill quiz & grounded resources
    await page.getByRole('button', { name: /Learn & Upskill/i }).click();
    await page.getByRole('button', { name: /Start Skill Quiz/i }).click();
    await expect(page.getByText(/Diagnostic Assessment:/i)).toBeVisible();

    // 8. Block 5: Opportunity Radar grounded discovery
    await page.getByRole('button', { name: /Opportunity Radar/i }).click();
    await page.getByRole('button', { name: /Discover via Search Grounding/i }).click();
    await expect(page.getByText(/Google Summer of Code Official Portal/i)).toBeVisible();

    // 9. Block 6: Professional Identity resume alignment
    await page.getByRole('button', { name: /Identity & Interview/i }).click();
    await page
      .getByLabel(/Paste Resume Text/i)
      .fill(
        'Built scalable Express TypeScript APIs with PostgreSQL indexing, Zod validation, and Playwright E2E tests.',
      );
    await page.getByRole('button', { name: /Analyze Resume & Identity Alignment/i }).click();
    await expect(page.getByText(/76 \/ 100/i)).toBeVisible();

    // 10. Block 7: Internships & Jobs JD analysis
    await page.getByRole('button', { name: /Internships & Jobs/i }).click();
    await page.getByLabel(/Company \/ Organization/i).fill('CloudScale Labs');
    await page
      .getByLabel(/Real Job Description Text/i)
      .fill(
        'Hiring Backend Engineering Intern proficient in Node.js, REST APIs, PostgreSQL indexing, and Docker deployment.',
      );
    await page.getByRole('button', { name: /Analyze JD & Preparation Plan/i }).click();
    await expect(page.getByText(/74% Heuristic Match/i)).toBeVisible();

    // 11. Block 8: AI Career Agent across all 8 blocks & accept roadmap patch
    await page.getByRole('button', { name: /AI Career Agent/i }).click();
    await page.getByRole('button', { name: /Generate Weekly Plan & Proposals/i }).click();
    await expect(page.getByText(/Weekly Strategic Guidance/i)).toBeVisible();
    await page.getByRole('button', { name: /Accept & Apply/i }).click();
    await expect(page.getByText(/Accepted AI Agent patch/i)).toBeVisible();

    const agentAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(agentAxe.violations).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders cleanly at mobile viewport (390x844) with all nav items reachable and zero horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Initialize Your Career Intelligence Profile/i }),
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Mobile click on Agent nav item works with zero overflow and opens prerequisite gate
    await page
      .getByRole('navigation', { name: 'Career OS modules' })
      .getByRole('button', { name: /Agent/i })
      .click();
    await expect(
      page.getByRole('heading', {
        name: /Initialize Your Student Profile to Unlock AI Career Agent/i,
      }),
    ).toBeVisible();

    const mobileAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(mobileAxe.violations).toEqual([]);
  });

  test('LIVE-01/LIVE-02/LIVE-03: preserves unsaved profile draft across navigation, labels partial skill overlap, and provides explicit non-AI starter fallback on 504', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route('**/api/**', async (route) => {
      if (route.request().url().includes('/api/roadmap/generate')) {
        await route.fulfill({
          status: 504,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'AI request timed out.' } }),
        });
        return;
      }
      await route.continue({
        headers: {
          ...route.request().headers(),
          authorization: 'Bearer e2e-test-token',
        },
      });
    });

    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Career OS modules' });

    // LIVE-02: Unsaved draft persists across navigation before clicking Save
    await nav.getByRole('button', { name: 'AI Discovery' }).click();
    await page.getByLabel(/Full Name/i).fill('Draft Preservation Test');
    await page.getByLabel(/College \/ University/i).fill('IIIT Hyderabad');

    await nav.getByRole('button', { name: 'Command Center' }).click();
    await expect(
      page.getByRole('heading', { name: /Initialize Your Career Intelligence Profile/i }),
    ).toBeVisible();

    await nav.getByRole('button', { name: 'AI Discovery' }).click();
    await expect(page.getByLabel(/Full Name/i)).toHaveValue('Draft Preservation Test');
    await expect(page.getByLabel(/College \/ University/i)).toHaveValue('IIIT Hyderabad');

    // Save & Analyze so Command Center computes SkillGapChart with partial overlap (SQL -> SQL & Database Design)
    await page.getByRole('button', { name: /Save & Analyze Career Fit with Gemini/i }).click();
    await expect(
      page.getByRole('heading', { name: /Personalized Career Fit Analysis/i }),
    ).toBeVisible();

    // LIVE-03: Partial overlap appears as Partial (~XX%), not None
    await nav.getByRole('button', { name: 'Command Center' }).click();
    await expect(page.getByText(/Partial \(~\d+%\)/i).first()).toBeVisible();

    // LIVE-01: 504 on roadmap generate reveals explicit non-AI starter template button
    await page.getByRole('button', { name: /Generate AI Roadmap/i }).click();
    const starterBtn = page.getByRole('button', { name: /Load Offline Starter Plan \(Non-AI\)/i });
    await expect(starterBtn).toBeVisible();
    await starterBtn.click();

    await expect(page.getByText(/DETERMINISTIC STARTER TEMPLATE · NOT LIVE AI/i)).toBeVisible();
    await page.getByRole('button', { name: /Complete Milestone/i }).click();
    await expect(page.getByText(/1\/5 milestones completed/i)).toBeVisible();
  });

  test('renders cleanly at tablet viewport (768x1024) with zero overflow and passes WCAG 2.2 AA + reload draft retention', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');

    const nav = page.getByRole('navigation', { name: 'Career OS modules' });
    await expect(nav).toBeVisible();

    const tabletOverflow = await page.evaluate(() => ({
      docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      navOverflow:
        (document.querySelector('nav[aria-label="Career OS modules"]')?.scrollWidth ?? 0) >
        (document.querySelector('nav[aria-label="Career OS modules"]')?.clientWidth ?? 0),
    }));
    expect(tabletOverflow.docOverflow).toBe(false);
    expect(tabletOverflow.navOverflow).toBe(false);

    // Reload recovery of unsaved onboarding draft
    await nav.getByRole('button', { name: 'AI Discovery' }).click();
    await page.getByLabel(/Full Name/i).fill('Tablet Draft Persistence');
    await page.reload();
    await nav.getByRole('button', { name: 'AI Discovery' }).click();
    await expect(page.getByLabel(/Full Name/i)).toHaveValue('Tablet Draft Persistence');

    const tabletAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(tabletAxe.violations).toEqual([]);
  });
});
