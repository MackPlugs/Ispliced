/** How close to the end the list must be for "Load more" to follow appended packs. */
const FOLLOW_END_THRESHOLD_PX = 48;

/** Whether the result list is scrolled to (or near) the end of its content. */
export function isListAtEnd(list: HTMLElement) {
  return list.scrollHeight - list.scrollTop - list.clientHeight <= FOLLOW_END_THRESHOLD_PX;
}

/**
 * Scrolls the result list so the grid card at `index` sits at the top of the
 * visible area, keeping the list's own padding above it. Returns false when
 * the grid has no such card, i.e. the page that loaded added nothing new.
 */
export function revealGridCard(list: HTMLElement, index: number): boolean {
  const card = list.firstElementChild?.children[index];
  if (!(card instanceof HTMLElement)) return false;

  const listTop = list.getBoundingClientRect().top;
  const cardTop = card.getBoundingClientRect().top - listTop + list.scrollTop;
  const padding = Number.parseFloat(getComputedStyle(list).paddingTop) || 0;
  list.scrollTop = Math.max(0, cardTop - padding);
  return true;
}
