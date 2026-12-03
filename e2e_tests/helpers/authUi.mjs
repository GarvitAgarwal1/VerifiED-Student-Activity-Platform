export async function loginViaUi(page, email, password, { expectHomeRoute } = {}) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });

  const emailInput = page
    .locator('input[type="email"], input[name="email"], input[name="username"]')
    .first();
  const passwordInput = page
    .locator('input[type="password"], input[name="password"]')
    .first();
  const submitBtn = page.locator('button[type="submit"]').first();

  await emailInput.waitFor({ state: 'visible', timeout: 10_000 });
  await emailInput.fill(email);
  await passwordInput.fill(password);
  await submitBtn.click();

  if (expectHomeRoute) {
    await page.waitForURL(
      (url) => url.pathname === expectHomeRoute || url.pathname.startsWith(`${expectHomeRoute}/`),
      { timeout: 15_000 }
    );
    await page.waitForLoadState('networkidle').catch(() => {});
  }
}

export async function logoutViaUi(page) {
  const logoutBtn = page
    .locator(
      'button[title*="Logout" i], button[aria-label*="Logout" i], button[title*="Sign out" i], button:has-text("Logout"), button:has-text("Sign Out"), button:has-text("Log out")'
    )
    .first();

  await logoutBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await logoutBtn.click();
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 10_000 });
}

export async function setThemeMode(page, targetMode) {
  const wantDark = targetMode === 'dark';
  const isCurrentlyDark = await page.evaluate(() =>
    document.documentElement.classList.contains('dark')
  );
  if (isCurrentlyDark === wantDark) return;

  const toggleBtn = page
    .locator(
      'button[aria-label*="theme" i], button[title*="Mode" i], button[title*="Theme" i], button[aria-label*="mode" i]'
    )
    .filter({ visible: true })
    .first();

  if ((await toggleBtn.count()) > 0) {
    await toggleBtn.click();
  } else {
    // Fallback: set localStorage & toggle class via UI/reload if no visible header button
    await page.evaluate((mode) => {
      localStorage.setItem('theme', mode);
      document.documentElement.classList.toggle('dark', mode === 'dark');
    }, targetMode);
  }

  await page.waitForFunction(
    (expected) => document.documentElement.classList.contains('dark') === expected,
    wantDark,
    { timeout: 5_000 }
  );
  await page.waitForTimeout(200);
}

export async function navigateSidebar(page, { href, linkText }) {
  const selector = href
    ? `nav a[href="${href}"]`
    : `nav a:has-text("${linkText}")`;

  const menuBtn = page
    .locator(
      'button[aria-label*="menu" i], button[aria-label*="sidebar" i], button[aria-label*="navigation" i], header button.md\\:hidden, div.md\\:hidden button, button.md\\:hidden'
    )
    .filter({ visible: true })
    .first();
  const mobileOverlay = page.locator('div.fixed.inset-0.z-40');
  const closeDrawerBtn = page.locator('button[aria-label*="close" i]').filter({ visible: true }).first();

  const isMobile = (await menuBtn.count()) > 0;
  if (isMobile) {
    // Wait for any exiting mobile drawer overlay/backdrop to finish detaching before checking link.count()
    if ((await mobileOverlay.count()) > 0 || (await closeDrawerBtn.count()) > 0) {
      await mobileOverlay.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => {});
      await closeDrawerBtn.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});
    }
  }

  let link = page.locator(selector).filter({ visible: true }).first();
  if ((await link.count()) === 0) {
    // Try opening mobile sidebar drawer
    if ((await menuBtn.count()) > 0) {
      await menuBtn.click({ timeout: 10_000 });
      await closeDrawerBtn.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(250);
    }
    link = page.locator(selector).filter({ visible: true }).first();
  }

  await link.waitFor({ state: 'visible', timeout: 10_000 });
  await link.click({ timeout: 10_000 });
  if (href) {
    await page.waitForURL((url) => url.pathname === href, { timeout: 10_000 });
  }
  await page.waitForLoadState('networkidle').catch(() => {});

  // Wait until any closing mobile drawer overlay detaches rather than relying on a fixed sleep
  if (isMobile || (await mobileOverlay.count()) > 0) {
    await mobileOverlay.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => {});
    await closeDrawerBtn.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});
  } else {
    await page.waitForTimeout(150);
  }
}
