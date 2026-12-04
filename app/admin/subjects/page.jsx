"use client";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getClasses } from "@/lib/data";
import { toBn, toEn } from "@/lib/result.mjs";
import { Select, useAction } from "@/components/ui";

const makeAssignKey = (classId, subjectId) => `${classId}__${subjectId}`;

export default function SubjectsPage() {
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [search, setSearch] = useState("");

  // নির্বাচিত জামাতের কিতাবের খসড়া তালিকা
  const [subjects, setSubjects] = useState([]);
  // প্রতিটি কিতাবের জন্য নির্বাচিত শিক্ষকের uid ম্যাপ: { [subjectId]: teacherUid }
  const [assignedMap, setAssignedMap] = useState({});

  const { busy, run, view } = useAction();

  // কিতাব ও শিক্ষকদের assigned ডেটা থেকে ম্যাপ তৈরি
  const buildAssignedMapForClass = (cls, teacherList) => {
    const map = {};
    if (!cls) return map;
    for (const s of cls.subjects || []) {
      const key = makeAssignKey(cls.id, s.id);
      const foundTeacher = teacherList.find((t) =>
        Array.isArray(t.assigned) ? t.assigned.includes(key) : false
      );
      map[s.id] = foundTeacher ? foundTeacher.id : "";
    }
    return map;
  };

  const loadAll = async (keepClassId = "") => {
    const [clsList, usersSnap] = await Promise.all([
      getClasses(),
      getDocs(collection(db, "users")),
    ]);

    const userList = usersSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((u) => !u.disabled);

    setClasses(clsList);
    setTeachers(userList);

    const targetId = keepClassId || selectedClassId || clsList[0]?.id || "";
    setSelectedClassId(targetId);

    const activeCls = clsList.find((c) => c.id === targetId);
    if (activeCls) {
      setSubjects((activeCls.subjects || []).map((s) => ({ ...s })));
      setAssignedMap(buildAssignedMapForClass(activeCls, userList));
    } else {
      setSubjects([]);
      setAssignedMap({});
    }
  };

  useEffect(() => {
    run(() => loadAll());
  }, []);

  const handleSelectClass = (clsId) => {
    setSelectedClassId(clsId);
    const activeCls = classes.find((c) => c.id === clsId);
    if (activeCls) {
      setSubjects((activeCls.subjects || []).map((s) => ({ ...s })));
      setAssignedMap(buildAssignedMapForClass(activeCls, teachers));
    } else {
      setSubjects([]);
      setAssignedMap({});
    }
  };

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  const editSubjectField = (index, field, value) => {
    setSubjects((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const addSubjectRow = () => {
    const newId = Math.random().toString(36).slice(2, 10);
    setSubjects((prev) => [
      ...prev,
      { id: newId, name: "", full: 100, pass: 35 },
    ]);
    setAssignedMap((prev) => ({ ...prev, [newId]: "" }));
  };

  const removeSubjectRow = (subjectObj) => {
    if (!confirm(`"${subjectObj.name || "এই কিতাব"}" বাদ দেবেন?`)) return;
    setSubjects((prev) => prev.filter((item) => item.id !== subjectObj.id));
    setAssignedMap((prev) => {
      const next = { ...prev };
      delete next[subjectObj.id];
      return next;
    });
  };

  const saveSubjectsAndAssignments = () =>
    run(async () => {
      if (!currentClass) throw new Error("আগে একটি জামাত নির্বাচন করুন।");

      const cleaned = subjects.map((s) => ({
        id: s.id,
        name: s.name.trim(),
        full: Number(toEn(s.full)),
        pass: Number(toEn(s.pass) || NaN),
      }));

      if (
        cleaned.some(
          (s) => !s.name || !(s.full > 0) || !(s.pass >= 0 && s.pass <= s.full)
        )
      ) {
        throw new Error(
          "সব কিতাবের নাম, পূর্ণ নম্বর এবং সঠিক পাস নম্বর (০ থেকে পূর্ণ নম্বরের মধ্যে) দিন।"
        );
      }

      const batch = writeBatch(db);

      // ১. জামাতের subjects আপডেট
      batch.update(doc(db, "classes", currentClass.id), {
        subjects: cleaned,
      });

      // ২. এই জামাতের সব কিতাবের assignKey তালিকা
      const classAssignKeys = new Set(
        cleaned.map((s) => makeAssignKey(currentClass.id, s.id))
      );

      // কিতাবের id -> নতুন নির্বাচিত শিক্ষক uid
      const desiredOwnerByKey = new Map();
      for (const s of cleaned) {
        const key = makeAssignKey(currentClass.id, s.id);
        const uid = assignedMap[s.id] || "";
        desiredOwnerByKey.set(key, uid);
      }

      // প্রতিটি শিক্ষকের assigned অ্যারে আপডেট করা
      for (const t of teachers) {
        const existing = Array.isArray(t.assigned) ? t.assigned : [];
        // আগে এই জামাতের সাথে যুক্ত থাকা সব পুরনো key বাদ দিন
        const withoutThisClass = existing.filter((k) => !classAssignKeys.has(k));

        // এই শিক্ষকের জন্য নতুন করে যে key-গুলো নির্ধারিত হয়েছে তা যোগ করুন
        const newlyAdded = [];
        for (const [key, uid] of desiredOwnerByKey.entries()) {
          if (uid === t.id && !withoutThisClass.includes(key)) {
            newlyAdded.push(key);
          }
        }

        const nextAssigned = [...withoutThisClass, ...newlyAdded];
        const changed =
          nextAssigned.length !== existing.length ||
          nextAssigned.some((val, idx) => val !== existing[idx]);

        if (changed) {
          batch.update(doc(db, "users", t.id), { assigned: nextAssigned });
        }
      }

      await batch.commit();
      await loadAll(currentClass.id);
    }, "কিতাব ও উস্তাদ বণ্টন সংরক্ষণ হয়েছে।");

  // সার্চ অনুযায়ী কিতাব ফিল্টার (ইন্ডেক্সসহ ধরে রাখা হয়েছে যেন এডিট করলে সঠিক রো আপডেট হয়)
  const visibleSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects
      .map((s, index) => ({ s, index }))
      .filter(({ s }) => {
        if (!q) return true;
        const teacherName =
          teachers.find((t) => t.id === assignedMap[s.id])?.name || "";
        return (
          (s.name || "").toLowerCase().includes(q) ||
          teacherName.toLowerCase().includes(q)
        );
      });
  }, [subjects, search, teachers, assignedMap]);

  // শিক্ষকভিত্তিক সারসংক্ষেপ
  const teacherSummary = useMemo(() => {
    const classById = new Map(classes.map((c) => [c.id, c]));
    return teachers
      .map((t) => {
        const items = [];
        for (const key of t.assigned || []) {
          const [cid, sid] = String(key).split("__");
          const cls = classById.get(cid);
          const subj = cls?.subjects?.find((x) => x.id === sid);
          if (cls && subj) {
            items.push(`${cls.name} — ${subj.name}`);
          }
        }
        return {
          id: t.id,
          name: t.name || t.email || t.phone || "নামবিহীন শিক্ষক",
          role: t.role || "teacher",
          items,
        };
      })
      .filter((row) => row.role !== "admin" || row.items.length > 0);
  }, [teachers, classes]);

  return (
    <>
      <h1>কিতাব ও উস্তাদ বণ্টন</h1>

      {/* জামাত সিলেক্ট ও সার্চ */}
      <div className="card">
        <div className="row" style={{ flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
          {classes.map((c) => (
            <button
              key={c.id}
              type="button"
              className={selectedClassId === c.id ? "" : "secondary"}
              disabled={busy}
              onClick={() => handleSelectClass(c.id)}
            >
              {c.name} ({toBn((c.subjects || []).length)})
            </button>
          ))}
        </div>

        <div className="row" style={{ alignItems: "flex-end" }}>
          <Select
            label="জামাত"
            value={selectedClassId}
            onChange={handleSelectClass}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
          />
          <label style={{ flex: 1 }}>
            কিতাব বা উস্তাদ খুঁজুন
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="কিতাবের নাম বা উস্তাদের নাম লিখুন..."
            />
          </label>
        </div>
      </div>

      {view}

      {/* নির্বাচিত জামাতের কিতাব ও উস্তাদ নির্ধারণ */}
      {currentClass && (
        <div className="card">
          <div
            className="row"
            style={{
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "12px",
            }}
          >
            <h2 style={{ margin: 0 }}>
              {currentClass.name} — কিতাবসমূহ ({toBn(subjects.length)}টি)
            </h2>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={addSubjectRow}
            >
              + কিতাব যোগ করুন
            </button>
          </div>

          {visibleSubjects.length === 0 ? (
            <p className="muted">এই জামাতে কোনো কিতাব যুক্ত করা হয়নি।</p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>কিতাবের নাম</th>
                    <th>পূর্ণ নম্বর</th>
                    <th>পাস নম্বর</th>
                    <th>পড়াবেন (উস্তাদ)</th>
                    <th>কাজ</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSubjects.map(({ s, index }) => (
                    <tr key={s.id}>
                      <td>{toBn(index + 1)}</td>
                      <td>
                        <input
                          value={s.name}
                          onChange={(e) =>
                            editSubjectField(index, "name", e.target.value)
                          }
                          placeholder="যেমন: হেদায়া ১ম খণ্ড"
                        />
                      </td>
                      <td>
                        <input
                          className="small"
                          value={s.full}
                          onChange={(e) =>
                            editSubjectField(index, "full", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="small"
                          value={s.pass}
                          onChange={(e) =>
                            editSubjectField(index, "pass", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <select
                          value={assignedMap[s.id] || ""}
                          onChange={(e) =>
                            setAssignedMap((prev) => ({
                              ...prev,
                              [s.id]: e.target.value,
                            }))
                          }
                        >
                          <option value="">— উস্তাদ নির্বাচন করুন —</option>
                          {teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name || t.email || t.phone || t.id}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => removeSubjectRow(s)}
                        >
                          বাদ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="row" style={{ marginTop: "14px", gap: "8px" }}>
            <button
              type="button"
              disabled={busy}
              onClick={saveSubjectsAndAssignments}
            >
              {busy ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={addSubjectRow}
            >
              + কিতাব যোগ করুন
            </button>
          </div>
        </div>
      )}

      {/* শিক্ষকভিত্তিক বরাদ্দ সারসংক্ষেপ */}
      <div className="card">
        <h2>উস্তাদভিত্তিক বরাদ্দ তালিকা</h2>
        {teacherSummary.length === 0 ? (
          <p className="muted">কোনো শিক্ষকের তথ্য পাওয়া যায়নি।</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>উস্তাদ</th>
                  <th>বরাদ্দকৃত কিতাব</th>
                </tr>
              </thead>
              <tbody>
                {teacherSummary.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.name}</strong>
                    </td>
                    <td>
                      {row.items.length > 0 ? (
                        row.items.join(" • ")
                      ) : (
                        <span className="muted">কোনো কিতাব বরাদ্দ নেই</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}