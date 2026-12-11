"use client";
import { doc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";

// একটি কিতাবের শিক্ষক নির্বাচন ও সংরক্ষণ করার ড্রপডাউন
export default function TeacherSelect({
  teachers,
  session,
  cls,
  subjectId,
  isSavedSubject,
  busy,
  run,
  onSaved,
}) {
  const plainKey = `${cls.id}__${subjectId}`;
  const scopedKey = `${session}__${cls.id}__${subjectId}`;

  // session খালি থাকলে (জামাত পেজে মাস্টার জামাত) যেকোনো বর্ষের কী-ও ধরা হবে
  const isThisKey = (k) =>
    k === plainKey ||
    k === scopedKey ||
    (!session && k.endsWith(`__${plainKey}`));

  const hasThisSubject = (t) =>
    Array.isArray(t.assigned) && t.assigned.some(isThisKey);

  // বর্তমানে কোন শিক্ষক নির্ধারিত আছেন
  const assignedTeacherId = isSavedSubject
    ? teachers.find(hasThisSubject)?.id || ""
    : "";

  const saveTeacher = (newTeacherId) => {
    run(async () => {
      const isSpecialClass =
        !cls.isMaster && Boolean(String(cls.session || "").trim());
      const targetKey = isSpecialClass ? scopedKey : plainKey;

      const batch = writeBatch(db);
      let hasChanges = false;

      for (const t of teachers) {
        const currentList = Array.isArray(t.assigned) ? t.assigned : [];
        const cleaned = currentList.filter((k) => !isThisKey(k));

        if (t.id === newTeacherId) {
          if (!currentList.includes(targetKey)) {
            batch.update(doc(db, "users", t.id), {
              assigned: [...cleaned, targetKey],
            });
            hasChanges = true;
          }
        } else if (hasThisSubject(t)) {
          batch.update(doc(db, "users", t.id), { assigned: cleaned });
          hasChanges = true;
        }
      }

      if (hasChanges) {
        await batch.commit();
      }
      await onSaved();
    }, "কিতাবের শিক্ষক নির্ধারণ সংরক্ষণ হয়েছে।");
  };

  return (
    <label>
      শিক্ষক (পড়ান ও নম্বর দেন)
      <select
        value={assignedTeacherId}
        disabled={busy || !isSavedSubject}
        onChange={(e) => saveTeacher(e.target.value)}
      >
        <option value="">
          {isSavedSubject
            ? "-- শিক্ষক নির্বাচন করুন --"
            : "-- আগে কিতাব সংরক্ষণ করুন --"}
        </option>
        {teachers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} {t.phone ? `(${t.phone})` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
