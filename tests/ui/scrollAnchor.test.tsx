import { afterEach, describe, expect, it } from "vitest";

import { isListAtEnd, revealGridCard } from "../../src/ui/scrollAnchor";

afterEach(() => { document.body.innerHTML = ""; });

function rect(top: number): DOMRect {
  return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) };
}

function makeList(scroll: { scrollHeight: number; clientHeight: number; scrollTop?: number }) {
  const list = document.createElement("div");
  list.style.paddingTop = "24px";
  Object.defineProperty(list, "scrollHeight", { value: scroll.scrollHeight, configurable: true });
  Object.defineProperty(list, "clientHeight", { value: scroll.clientHeight, configurable: true });
  Object.defineProperty(list, "scrollTop", {
    value: scroll.scrollTop ?? 0,
    writable: true,
    configurable: true,
  });
  document.body.append(list);
  return list;
}

describe("result list scroll anchoring", () => {
  it("treats the list as at its end only within a small threshold", () => {
    expect(isListAtEnd(makeList({ scrollHeight: 1000, clientHeight: 400, scrollTop: 600 }))).toBe(true);
    expect(isListAtEnd(makeList({ scrollHeight: 1000, clientHeight: 400, scrollTop: 570 }))).toBe(true);
    expect(isListAtEnd(makeList({ scrollHeight: 1000, clientHeight: 400, scrollTop: 500 }))).toBe(false);
    expect(isListAtEnd(makeList({ scrollHeight: 300, clientHeight: 400 }))).toBe(true);
  });

  it("scrolls the grid card at the given index to the top of the list", () => {
    const list = makeList({ scrollHeight: 1200, clientHeight: 400, scrollTop: 0 });
    const grid = document.createElement("div");
    const first = document.createElement("button");
    const second = document.createElement("button");
    grid.append(first, second);
    list.append(grid);

    // Content positions: the first card sits below the list padding, the second one a row lower.
    const listTop = 100;
    list.getBoundingClientRect = () => rect(listTop);
    first.getBoundingClientRect = () => rect(listTop + 24 - list.scrollTop);
    second.getBoundingClientRect = () => rect(listTop + 361 - list.scrollTop);

    expect(revealGridCard(list, 1)).toBe(true);
    expect(list.scrollTop).toBe(337);
  });

  it("never scrolls above the top of the list", () => {
    const list = makeList({ scrollHeight: 800, clientHeight: 400, scrollTop: 120 });
    const grid = document.createElement("div");
    const first = document.createElement("button");
    grid.append(first);
    list.append(grid);

    list.getBoundingClientRect = () => rect(50);
    // The card's content offset is 10px; minus the 24px padding would be negative.
    first.getBoundingClientRect = () => rect(-60);

    expect(revealGridCard(list, 0)).toBe(true);
    expect(list.scrollTop).toBe(0);
  });

  it("reports nothing to reveal when the grid has no card at that index", () => {
    const list = makeList({ scrollHeight: 800, clientHeight: 400, scrollTop: 250 });
    const grid = document.createElement("div");
    grid.append(document.createElement("button"));
    list.append(grid);

    expect(revealGridCard(list, 1)).toBe(false);
    expect(list.scrollTop).toBe(250);
  });
});
