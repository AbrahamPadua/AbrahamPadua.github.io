import assert from 'node:assert/strict';

// Observe the new document at first paint. A successful navigation alone
// cannot distinguish the hinged page from the browser's default fade.
export async function watchTurn(page) {
  await page.addInitScript(() => {
    window.addEventListener('pagereveal', async event => {
      const turn = event.viewTransition;
      if (!turn) {
        window.bookMotion = [];
        return;
      }
      try {
        await turn.ready;
        const animations = document.getAnimations()
          .filter(animation => animation.effect?.pseudoElement?.includes('(book-cover)'))
          .map(animation => animation.animationName);
        await turn.finished;
        window.bookMotion = animations;
      } catch (error) {
        window.bookMotion = [String(error)];
      }
    });
  });
}

export async function checkTurn(page, motion = true) {
  await page.waitForFunction(() => Array.isArray(window.bookMotion), null, {timeout:6000});
  const animations = await page.evaluate(() => window.bookMotion);
  if (!motion) return assert.deepEqual(animations, [], 'Reduced motion skips the turn');
  assert.ok(animations.includes('open-book') && animations.includes('approach-paper'),
    page.url() + ' missing the book transition, observed ' + JSON.stringify(animations));
}
