import type { Page } from "@playwright/test";

/**
 * P45: the shared row action width the page should have: the widest visible row action label at its natural
 * size, rounded up to a whole pixel, at least 64px. Measured here so the check holds whatever font the runner
 * resolves (pixel values differ between machines).
 */
export async function expectedRowWidth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll<HTMLElement>(".take-row > .btn, .pay-row .btn, .room-row .btn")].filter((b) => b.getClientRects().length > 0);
    const saved = buttons.map((b) => b.style.width);
    for (const b of buttons) b.style.width = "max-content";
    const widest = Math.max(0, ...buttons.map((b) => b.getBoundingClientRect().width));
    buttons.forEach((b, i) => (b.style.width = saved[i]!));
    return Math.max(64, Math.ceil(widest));
  });
}
