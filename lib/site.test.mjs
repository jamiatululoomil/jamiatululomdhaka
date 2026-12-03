import test from "node:test";
import assert from "node:assert/strict";
import { mergeSite, safeUrl, normalizePhone, telLink, waLink, todayISO } from "./site.mjs";
import { validateApplication, toCsv, newAppNo, MODES } from "./apply.mjs";

const classes = [{ id: "c1", name: "শরহে বেকায়া" }];
const good = { name: " আব্দুল্লাহ ", father: "আব্দুর রহমান", mother: "", dob: "2012-05-10", classId: "c1", mode: MODES[0], phone: "০১৭১২৩৪৫৬৭৮", address: "ঢাকা", prevSchool: "", note: "" };
const now = new Date("2026-12-03T00:00:00Z");

test("সাইটের ডিফল্ট ও মিশ্রণ", () => {
  const s = mergeSite({ name: "X", courses: [{ name: "ক" }], stats: "bad" });
  assert.equal(s.name, "X");
  assert.equal(s.courses[0].id, "i0");
  assert.deepEqual(s.stats, []);
  assert.equal(s.admissionOpen, true);
});

test("নিরাপদ লিংক", () => {
  assert.equal(safeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:image/svg+xml;base64,AAAA"), "");
  assert.ok(safeUrl("data:image/jpeg;base64,/9j/4AAQ=="));
  assert.equal(safeUrl(""), "");
});

test("ফোন নম্বর", () => {
  assert.equal(normalizePhone("০১৭১২৩৪৫৬৭৮"), "01712345678");
  assert.equal(normalizePhone("+8801712345678"), "01712345678");
  assert.equal(normalizePhone("01212345678"), "");
  assert.equal(normalizePhone("0171234"), "");
  assert.equal(telLink("০১৭১২-৩৪৫৬৭৮"), "tel:01712345678");
  assert.equal(waLink("01712345678"), "https://wa.me/8801712345678");
});

test("আজকের তারিখ স্থানীয় সময়ে", () => {
  assert.match(todayISO(), /^\d{4}-\d{2}-\d{2}$/);
});

test("ভর্তি আবেদন যাচাই", () => {
  const ok = validateApplication(good, classes, now);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.data.name, "আব্দুল্লাহ");
  assert.equal(ok.data.phone, "01712345678");
  assert.equal(ok.data.className, "শরহে বেকায়া");
  const bad = validateApplication({ ...good, name: "", dob: "2030-01-01", classId: "x", mode: "", phone: "123", address: "" }, classes, now);
  assert.equal(bad.errors.length, 6);
  assert.ok(validateApplication({ ...good, dob: "2012-02-30" }, classes, now).errors.length === 1);
  assert.ok(validateApplication({ ...good, dob: "১০/০৫/২০১২" }, classes, now).errors.length === 1);
});

test("আবেদন নম্বর ও CSV", () => {
  assert.match(newAppNo(), /^[0-9A-F]{8}$/);
  const csv = toCsv([{ a: '=1+1', b: 'সে বলল "হ্যাঁ"' }], [{ key: "a", label: "ক" }, { key: "b", label: "খ" }]);
  assert.equal(csv, '"ক","খ"\r\n"\'=1+1","সে বলল ""হ্যাঁ"""');
});
