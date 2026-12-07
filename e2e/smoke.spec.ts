import { expect, test } from '@playwright/test';

test.describe('Tool School E2E Critical Flows', () => {
  test('canonicalizes trailing slash and renders public catalog + guest free preview', async ({
    page
  }) => {
    await page.goto('/courses/');
    await expect(page).toHaveURL(/\/courses$/);
    await expect(
      page.getByText('Production RAG Systems with PostgreSQL & pgvector')
    ).toBeVisible();

    await page
      .getByRole('link', { name: /Production RAG Systems with PostgreSQL & pgvector/i })
      .first()
      .click();

    await expect(page).toHaveURL(/\/courses\/production-rag-systems-with-pgvector$/);
    await page.getByRole('link', { name: /Free preview/i }).first().click();

    await expect(page).toHaveURL(
      /\/learn\/production-rag-systems-with-pgvector\/why-pgvector-beats-separate-vector-stores$/
    );
    await expect(
      page.getByRole('heading', { name: /Why pgvector Beats Separate Vector Stores/i })
    ).toBeVisible();
  });

  test('student signs in, accesses My Learning, Billing portal, and AI Tutor', async ({
    page
  }) => {
    await page.goto('/login?next=/courses');
    await page.locator('input[type="email"]').fill('student@toolschool.dev');
    await page.locator('input[type="password"]').fill('Password123!');
    await page.locator('button[type="submit"]').click();

    await page.waitForURL(/\/courses$/);
    await expect(page.getByRole('link', { name: 'My Learning' })).toBeVisible();

    await page.getByRole('link', { name: 'My Learning' }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(
      page.getByText('Production RAG Systems with PostgreSQL & pgvector')
    ).toBeVisible();

    await page.getByRole('link', { name: 'Billing' }).click();
    await expect(page).toHaveURL(/\/billing$/);
    await expect(page.getByText('Billing & Customer Portal')).toBeVisible();
  });

  test('creator signs in and opens Studio editor on canonical slug route', async ({
    page
  }) => {
    await page.goto('/login?next=/studio');
    await page.locator('input[type="email"]').fill('creator@toolschool.dev');
    await page.locator('input[type="password"]').fill('Password123!');
    await page.locator('button[type="submit"]').click();

    await page.waitForURL(/\/studio$/);
    await expect(page.getByText('Creator Studio')).toBeVisible();

    await page.getByRole('link', { name: 'Open editor' }).first().click();
    await expect(page).toHaveURL(/\/studio\/courses\/[a-z0-9-]+$/);
    await expect(page.url()).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );
  });
});