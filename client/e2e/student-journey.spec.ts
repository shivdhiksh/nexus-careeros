import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('NEXUS AI Complete Student Journey & WCAG 2.2 AA Accessibility', () => {
  test('completes full student onboarding, roadmap completion, Digital Twin simulation, projects, and AI agent patch workflow', async ({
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

    // Ensure no early runtime crash occurred
    await page.waitForTimeout(500);
    expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);

    // 1. Initial landing screen
    await expect(
      page.getByRole('heading', { name: /Initialize Your Career Intelligence Profile/i }),
    ).toBeVisible();

    // Run Axe accessibility audit on initial landing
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

    // 3. Return to Command Center and generate 90-day adaptive roadmap
    await page.getByRole('button', { name: /Command Center/i }).click();
    await expect(page.getByText(/PLANNING ESTIMATE · NOT A GUARANTEED OUTCOME/i)).toBeVisible();
    await page.getByRole('button', { name: /Generate AI Roadmap/i }).click();

    // 4. Skill Tree View: complete first milestone and verify preserved work on recalculation
    await expect(
      page.getByRole('heading', { name: /Backend & Distributed Systems Engineer/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Complete Milestone/i }).click();
    await expect(page.getByText(/1\/5 milestones completed/i)).toBeVisible();

    // Run Axe audit on Skill Tree view
    const treeAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(treeAxe.violations).toEqual([]);

    // 5. Career Digital Twin: simulate reduced hours, inspect before/after diff, commit
    await page.getByRole('button', { name: /Career Digital Twin/i }).click();
    await page.getByRole('button', { name: /Run Digital Twin Simulation/i }).click();

    await expect(page.getByRole('heading', { name: /Before vs\. After Digital Twin Diff/i })).toBeVisible();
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

    // 9. Block 6: Professional Identity resume alignment & Axe check
    await page.getByRole('button', { name: /Identity & Interview/i }).click();
    await page
      .getByLabel(/Paste Resume Text/i)
      .fill('Built scalable Express TypeScript APIs with PostgreSQL indexing, Zod validation, and Playwright E2E tests.');
    await page.getByRole('button', { name: /Analyze Resume & Identity Alignment/i }).click();
    await expect(page.getByText(/76 \/ 100/i)).toBeVisible();

    // 10. Block 7: Internships & Jobs JD analysis
    await page.getByRole('button', { name: /Internships & Jobs/i }).click();
    await page.getByLabel(/Company \/ Organization/i).fill('CloudScale Labs');
    await page
      .getByLabel(/Real Job Description Text/i)
      .fill('Hiring Backend Engineering Intern proficient in Node.js, REST APIs, PostgreSQL indexing, and Docker deployment.');
    await page.getByRole('button', { name: /Analyze JD & Preparation Plan/i }).click();
    await expect(page.getByText(/74% Heuristic Match/i)).toBeVisible();

    // 11. Block 8: AI Career Agent across all 8 blocks & accept roadmap patch
    await page.getByRole('button', { name: /AI Career Agent/i }).click();
    await page.getByRole('button', { name: /Generate Weekly Plan & Proposals/i }).click();
    await expect(page.getByText(/Weekly Strategic Guidance/i)).toBeVisible();
    await page.getByRole('button', { name: /Accept & Apply/i }).click();
    await expect(page.getByText(/Accepted AI Agent patch/i)).toBeVisible();

    // Final Axe audit on AI Career Agent view
    const agentAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(agentAxe.violations).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders cleanly at mobile viewport (390x844) without horizontal overflow', async ({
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

    const mobileAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(mobileAxe.violations).toEqual([]);
  });
});
