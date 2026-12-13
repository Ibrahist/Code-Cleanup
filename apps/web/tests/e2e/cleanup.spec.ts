import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '../../../..');

test('registers messy sample repo, scans, filters findings, approves diff, applies fix, and protects ignored files', async ({
  page,
}) => {
  // Ensure fresh sample repositories exist
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'create-samples.mjs')], {
    cwd: ROOT,
  });

  const sampleRepo = path.join(ROOT, 'samples', 'plain-js');
  const protectedFile = path.join(sampleRepo, 'src', 'schema.generated.js');
  const protectedBefore = fs.readFileSync(protectedFile, 'utf8');

  await page.goto('/');
  await expect(page.getByText('How Code Cleanup Works (6-Step Pipeline)')).toBeVisible();
  await expect(page.getByText('Non-Negotiable Safety Rules')).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByText('Workspace Dashboard')).toBeVisible();

  await page.goto('/projects/new');
  await page.getByLabel('Project Name').fill('e2e-plain-js');
  await page.getByLabel('Local Folder Path').fill(sampleRepo);
  await page.getByRole('button', { name: 'Register & Scan' }).click();

  await page.waitForURL(/\/runs\/.+/);
  await expect(page.getByText('completed', { exact: true })).toBeVisible({ timeout: 45_000 });

  await page.getByRole('tab', { name: /Findings/ }).click();
  await page.getByLabel('Filter by bucket').selectOption('SAFE');

  // Protected generated file must never appear in SAFE fixes
  const safeRows = page.locator('tbody tr');
  const count = await safeRows.count();
  expect(count).toBeGreaterThan(0);

  // Open diff viewer for the first finding, approve it, and go back
  await safeRows
    .first()
    .getByRole('button', { name: /Review/ })
    .click();
  await page.waitForURL(/\/diff\//);
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Back to Run' }).click();

  await page.getByRole('tab', { name: /Findings/ }).click();
  const checkboxes = page.locator('tbody input[type="checkbox"]:not([disabled])');
  await expect(checkboxes.first()).toBeVisible();
  await checkboxes.first().check();
  await page.getByRole('button', { name: /Apply approved fixes/ }).click();
  await expect(page.getByText(/Apply Summary on Branch/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Final tests: PASSED/)).toBeVisible();

  // Confirm protected file remained untouched and dynamic module still exists
  expect(fs.readFileSync(protectedFile, 'utf8')).toBe(protectedBefore);
  expect(fs.existsSync(path.join(sampleRepo, 'src', 'dynamic-plugin.js'))).toBe(true);
});

test('renders mobile menu and avoids horizontal overflow on 375px mobile viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');

  const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(menuBtn).toBeVisible();
  await menuBtn.click();
  const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(mobileNav).toBeVisible();
  await expect(mobileNav.getByText('Dashboard')).toHaveCount(0);

  const homeOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(homeOverflow).toBe(false);

  await mobileNav.getByText('Plugins').click();
  await page.waitForURL('/guides/plugins');
  await expect(page.getByText('Install in Your AI Coding Tool')).toBeVisible();
  const pluginsOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(pluginsOverflow).toBe(false);

  await page.goto('/guides/quickstart');
  await expect(page.getByText('Get Started in 3 Minutes')).toBeVisible();
  await page.goto('/guides/cli');
  await expect(page.getByText('CLI & Bundled Skill Scripts')).toBeVisible();
  await page.goto('/guides/safety');
  await expect(page.getByText('Safety Guardrails, Triage Buckets & Tool Matrix')).toBeVisible();
  await page.goto('/guides/configuration');
  await expect(page.getByText('Configuration, Security & CI/CD')).toBeVisible();

  await page.goto('/dashboard');
  const dashOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(dashOverflow).toBe(false);
});
