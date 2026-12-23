// The little of the Navigation API used here. TypeScript 5.9 has no types
// for it, and browsers without it simply follow the link.
interface Entry { index: number; url: string | null }
interface Navigation { currentEntry: Entry | null; entries: () => Entry[] }
const navigation = () => (window as Window & { navigation?: Navigation }).navigation;

export const plainClick = (event: MouseEvent) =>
  !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
// A link to the place one step behind goes back to it, as it was left.
export function returnTo(link: HTMLAnchorElement) {
  link.addEventListener('click', (event) => {
    const here = navigation()?.currentEntry?.index ?? 0;
    if (!here || navigation()?.entries()[here - 1]?.url !== link.href || !plainClick(event)) return;
    event.preventDefault();
    history.back();
  });
}
