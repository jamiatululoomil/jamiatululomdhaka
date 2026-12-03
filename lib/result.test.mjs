import test from "node:test";
import assert from "node:assert/strict";
import { computeResults, parseScore, parseStudentRows, DEFAULT_SETTINGS } from "./result.mjs";

const subjects = [{ id: "a", name: "ক", full: 100, pass: 35 }, { id: "b", name: "খ", full: 100, pass: 35 }];
const students = [1, 2, 3, 4, 5].map((n) => ({ studentId: "s" + n, roll: String(n), name: "n" + n }));
const marks = {
  a: { s1: 90, s2: 90, s3: 70, s4: 100, s5: "A" },
  b: { s1: 70, s2: 70, s3: 60, s4: 34, s5: 80 },
};

test("বিভাগ, গড় ও মেধাস্থান", () => {
  const { rows, missing } = computeResults({ students, subjects, marks, settings: DEFAULT_SETTINGS });
  assert.equal(missing.length, 0);
  assert.deepEqual(rows.map((r) => r.average), [80, 80, 65, 67, 40]);
  assert.deepEqual(rows.map((r) => r.division), ["মুমতায", "মুমতায", "জায়্যিদ জিদ্দান", "রাসিব", "রাসিব"]);
  assert.deepEqual(rows.map((r) => r.position), [1, 1, 2, null, null]);
});

test("যিমনী ও বাকি নম্বর", () => {
  const settings = { ...DEFAULT_SETTINGS, zimniMax: 1 };
  assert.equal(computeResults({ students, subjects, marks, settings }).rows[3].division, "যিমনী");
  assert.equal(computeResults({ students, subjects, marks: { a: marks.a }, settings }).missing.length, 5);
});

test("ইনপুট যাচাই", () => {
  assert.equal(parseScore("৮৫", 100), 85);
  assert.equal(parseScore("অ", 100), "A");
  assert.equal(parseScore("", 100), null);
  assert.equal(parseScore("101", 100), undefined);
  assert.equal(parseScore("-1", 100), undefined);
  const p = parseStudentRows("১০০১\t১\tআব্দুল্লাহ\tপিতা\n1002,1,নাম\n10/3,2,নাম");
  assert.equal(p.rows.length, 1);
  assert.equal(p.errors.length, 2);
});
