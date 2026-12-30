import { expect, test } from '@playwright/test';

test.describe('Keyboard & accessibility flows', () => {
  test('command palette traps focus, exposes combobox semantics, and restores focus on Escape', async ({
    page
  }) => {
    await page.goto('/courses');

    const trigger = page.getByRole('button', { name: /Search playbooks/i });
    await trigger.click();

    const dialog = page.getByRole('dialog', { name: /Search playbooks and navigation/i });
    await expect(dialog).toBeVisible();

    const combobox = dialog.getByRole('combobox');
    await expect(combobox).toBeFocused();
    await expect(combobox).toHaveAttribute('aria-expanded', 'true');
    await expect(combobox).toHaveAttribute('aria-controls', 'command-palette-listbox');

    await combobox.press('ArrowDown');
    await expect(combobox).toHaveAttribute('aria-activedescendant', /command-palette-option-/);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('mobile navigation opens as a dialog, traps Tab, and restores focus on Escape', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/courses');

    const toggle = page.getByRole('button', { name: 'Open navigation menu' });
    await toggle.click();

    const dialog = page.getByRole('dialog', { name: 'Mobile navigation menu' });
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Tab');
    const focusInside = await dialog.evaluate((node) =>
      node.contains(document.activeElement)
    );
    expect(focusInside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});
