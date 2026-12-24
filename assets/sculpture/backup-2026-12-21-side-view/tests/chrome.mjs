import { chromium } from 'playwright';

// Exercise the same browser in normal operation and on a software-only
// renderer. Keeping this choice here leaves site feature detection intact.
export function launch(...args) {
  const software = process.env.SOFTWARE_GL
    ? ['--use-angle=swiftshader', '--disable-gpu-compositing'] : [];
  return chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--disable-background-networking', ...software, ...args],
  });
}
