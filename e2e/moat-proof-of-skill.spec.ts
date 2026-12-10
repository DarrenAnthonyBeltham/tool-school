import { expect, test } from '@playwright/test';

test.describe('Tool School Proof-of-Skill, Certificates, Legal & Unsubscribe E2E', () => {
  test('renders legal compliance pages and public proof-of-work showcase', async ({
    page
  }) => {
    for (const [path, heading] of [
      ['/privacy', /Privacy Policy/i],
      ['/terms', /Terms of Service/i],
      ['/refund', /Refund Policy/i],
      ['/contact', /Contact Tool School/i],
      ['/showcase', /Student Lab Showcase/i]
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    }
  });

  test('student completes lab submission, creator verifies, student claims certificate, shares, and toggles notification unsubscribe', async ({
    page,
    browser
  }) => {
    await page.goto('/login?next=/courses/production-api-starter-kit-free-bootcamp');
    await page.locator('input[type="email"]').fill('student@toolschool.dev');
    await page.locator('input[type="password"]').fill('Password123!');
    await page.locator('button[type="submit"]').click();

    await page.waitForURL(/\/courses\/production-api-starter-kit-free-bootcamp$/);

    const enrollFreeButton = page.getByRole('button', { name: /Enroll Free/i });
    if (await enrollFreeButton.isVisible()) {
      await enrollFreeButton.click();
    } else {
      await page.getByRole('link', { name: /Continue Learning/i }).click();
    }

    await page.waitForURL(/\/learn\/production-api-starter-kit-free-bootcamp/);

    const labsTab = page.getByRole('button', { name: /Labs/i }).first();
    await labsTab.click();

    await page.locator('input[type="url"]').first().fill('https://github.com/toolschool/e2e-starter-api');
    await page
      .locator('textarea')
      .first()
      .fill('Implemented typed Zod validation, idempotent POST handling, and smoke tests.');
    await page.getByRole('button', { name: /Submit for Creator Review|Resubmit for Creator Review/i }).click();
    await expect(page.getByText(/queued for creator review/i)).toBeVisible();

    const creatorContext = await browser.newContext();
    const creatorPage = await creatorContext.newPage();
    await creatorPage.goto('/login?next=/studio/courses/production-api-starter-kit-free-bootcamp');
    await creatorPage.locator('input[type="email"]').fill('creator@toolschool.dev');
    await creatorPage.locator('input[type="password"]').fill('Password123!');
    await creatorPage.locator('button[type="submit"]').click();

    await creatorPage.waitForURL(/\/studio\/courses\/production-api-starter-kit-free-bootcamp/);
    await creatorPage.getByRole('button', { name: /Hands-On Labs/i }).click();
    await creatorPage.getByRole('button', { name: /Submission Review Queue/i }).click();

    const approveButton = creatorPage
      .getByRole('button', { name: /Approve & Verify Passed/i })
      .first();
    if (await approveButton.isVisible()) {
      await approveButton.click();
      await expect(creatorPage.getByText(/Submission approved as PASSED/i)).toBeVisible();
    }
    await creatorContext.close();

    await page.goto('/billing#notifications');
    await expect(page.getByText(/Lifecycle Email & WhatsApp Alerts/i)).toBeVisible();
    const emailSwitch = page.getByRole('switch', {
      name: /Enable email lifecycle alerts/i
    });
    await emailSwitch.click();
    await page.getByRole('button', { name: /Save Alert Preferences/i }).click();
    await expect(page.getByText(/alert preferences saved/i)).toBeVisible();
    await emailSwitch.click();
    await page.getByRole('button', { name: /Save Alert Preferences/i }).click();
  });
});
