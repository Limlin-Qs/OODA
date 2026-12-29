import { test, expect } from '@playwright/test'

test('stale OIDC callbacks return to the application with a usable login action', async ({ page }) => {
  await page.goto('/auth/callback?code=stale-code&state=stale-state')

  await expect(page.getByRole('alert')).toContainText('登录页面已过期或登录链接已使用，请重新登录。')
  await expect(page.getByRole('link', { name: '重新登录' })).toHaveAttribute('href', '/auth/login')
  await expect(page).toHaveURL(/\/$/)
})
