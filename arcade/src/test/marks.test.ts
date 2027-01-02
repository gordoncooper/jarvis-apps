// The scores on the door frame after a go (src/web/marks.js): who stands where, and what is said about it.
import { expect, test } from "bun:test";
// @ts-ignore: the page's own files are plain JavaScript
import { chase, withMe } from "../src/web/marks.js";

const board = [
    { name: "Mia", score: 40 },
    { name: "Leo", score: 30 },
    { name: "Ana", score: 12 },
  ],
  names = (rows: any[]) => rows.map((r) => (r.me ? `${r.name}*` : r.name) + r.score);

test("a go stands where its score puts it, and on a tie whoever was there first stays on top", () => {
  expect(names(withMe(board, 35, "Zoe"))).toEqual(["Mia40", "Zoe*35", "Leo30", "Ana12"]);
  expect(names(withMe(board, 30, "Zoe"))).toEqual(["Mia40", "Leo30", "Zoe*30", "Ana12"]);
  expect(names(withMe(board, 40, "Zoe"))).toEqual(["Mia40", "Zoe*40", "Leo30", "Ana12"]);
  expect(names(withMe([], 5, "Zoe"))).toEqual(["Zoe*5"]);
});
test("my own old mark makes way for a better or equal go, and stays above a worse one", () => {
  expect(names(withMe(board, 31, "Leo"))).toEqual(["Mia40", "Leo*31", "Ana12"]);
  expect(names(withMe(board, 30, "Leo"))).toEqual(["Mia40", "Leo*30", "Ana12"]);
  expect(names(withMe(board, 3, "Leo"))).toEqual(["Mia40", "Leo30", "Ana12", "Leo*3"]);
});
test("what it says is what it takes to get past the next one up", () => {
  const says = (score: number, name = "Zoe", on = board) => chase(withMe(on, score, name), name);
  expect(says(35)).toBe("6 more and you pass Mia.");
  expect(says(30)).toBe("1 more and you pass Leo."); // level with him, so not past him
  expect(says(41)).toBe("The highest mark on the frame. Next is Mia, with 40.");
  expect(says(35, "Mia")).toBe("6 more and you beat your own best.");
  expect(says(3, "Leo")).toBe("10 more and you pass Ana.");
  expect(says(5, "Zoe", [])).toBe("The first mark on the frame.");
});
test("a number is written as the browser writes it", () => {
  const write = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (at = "de-DE", ...more) {
    return write.call(this, at, ...more);
  }; // a browser set to German
  try {
    expect(chase(withMe([{ name: "Mia", score: 4320 }], 1200, "Zoe"), "Zoe")).toBe("3.121 more and you pass Mia.");
  } finally {
    Number.prototype.toLocaleString = write;
  }
});
