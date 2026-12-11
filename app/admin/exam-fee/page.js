
"use client";

import { useEffect, useMemo, useState } from "react";

import {
  getClasses,
  getEnrollments,
  getExamFee,
  getExams,
  markAllStudentsFeePaid,
  saveExamFeeConfig,
  setStudentFeePaid,
} from "@/lib/data";

import { toBn, toEn } from "@/lib/result.mjs";
import { Guard, useAuth } from "@/components/auth";
import { Select, useAction } from "@/components/ui";

function AdminExamFeeContent() {
  const { profile } = useAuth();

  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);

  const [sel, setSel] = useState({
    session: "",
    exam: "",
    cls: "",
  });

  const [students, setStudents] = useState([]);

  const [feeConfig, setFeeConfig] = useState({
    amount: 0,
    paidRolls: [],
  });

  const [amountInput, setAmountInput] = useState("");
  const [rollSearch, setRollSearch] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const { busy, run, view } = useAction();

  useEffect(() => {
    run(async () => {
      const [e, c] = await Promise.all([
        getExams(),
        getClasses(),
      ]);

      setExams(e);
      setClasses(c);

      const uniqueSessions = [
        ...new Set(e.map((x) => x.session).filter(Boolean)),
      ].sort((a, b) => b.localeCompare(a));

      if (uniqueSessions.length > 0) {
        setSel((prev) => ({
          ...prev,
          session: uniqueSessions[0],
        }));
      }
    });
  }, []);

  const sessions = useMemo(
    () =>
      [...new Set(
        exams.map((e) => e.session).filter(Boolean)
      )].sort((a, b) => b.localeCompare(a)),
    [exams]
  );

  const filteredExams = useMemo(() => {
    if (!sel.session) return [];

    return exams.filter(
      (e) => e.session === sel.session
    );
  }, [exams, sel.session]);

  const currentExam = useMemo(
    () =>
      filteredExams.find((e) => e.id === sel.exam) || null,
    [filteredExams, sel.exam]
  );

  const currentClass = useMemo(
    () => classes.find((c) => c.id === sel.cls) || null,
    [classes, sel.cls]
  );

  const loadFeeAndRolls = async (exObj, clsObj) => {
    const [list, feeData] = await Promise.all([
      getEnrollments(exObj.session, clsObj.id),
      getExamFee(exObj.id, clsObj.id),
    ]);

    return { list, feeData };
  };

  useEffect(() => {
    if (!currentExam || !currentClass) {
      setStudents([]);
      setFeeConfig({ amount: 0, paidRolls: [] });
      setAmountInput("");
      return;
    }

    let cancelled = false;

    setLoadingList(true);

    (async () => {
      try {
        const { list, feeData } = await loadFeeAndRolls(
          currentExam,
          currentClass
        );

        if (cancelled) return;

        setStudents(list);
        setFeeConfig(feeData);

        setAmountInput(
          feeData.amount ? String(feeData.amount) : ""
        );
      } catch (error) {
        if (!cancelled) {
          run(async () => {
            throw error;
          });
        }
      } finally {
        if (!cancelled) {
          setLoadingList(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentExam, currentClass]);

  const handleSaveAmount = (e) => {
    e.preventDefault();

    if (!currentExam || !currentClass) return;

    run(async () => {
      const cleaned = toEn(amountInput).trim();
      const num = cleaned === "" ? 0 : Number(cleaned);

      if (!Number.isFinite(num) || num < 0) {
        throw new Error("সঠিক টাকার পরিমাণ দিন।");
      }

      await saveExamFeeConfig({
        examId: currentExam.id,
        classId: currentClass.id,
        amount: num,
      });

      const { feeData } = await loadFeeAndRolls(
        currentExam,
        currentClass
      );

      setFeeConfig(feeData);
    }, "পরীক্ষার টাকার পরিমাণ সংরক্ষণ হয়েছে।");
  };

  const handleTogglePaid = (roll, nextPaid) => {
    if (!currentExam || !currentClass) return;

    run(async () => {
      await setStudentFeePaid({
        examId: currentExam.id,
        classId: currentClass.id,
        roll,
        paid: nextPaid,
      });

      const { feeData } = await loadFeeAndRolls(
        currentExam,
        currentClass
      );

      setFeeConfig(feeData);
    },
    nextPaid
      ? `রোল ${toBn(roll)} পরিশোধিত হয়েছে।`
      : `রোল ${toBn(roll)} বকেয়া হয়েছে।`);
  };

  const handlePayAll = () => {
    if (!currentExam || !currentClass || !students.length) {
      return;
    }

    const allRolls = students
      .map((s) => Number(toEn(s.roll ?? "")))
      .filter((r) => Number.isFinite(r));

    if (!allRolls.length) return;

    if (
      !confirm(
        `${currentClass.name} জামাতের সব রোল (${toBn(
          allRolls.length
        )}টি) ফি পরিশোধিত করবেন?`
      )
    ) {
      return;
    }

    run(async () => {
      await markAllStudentsFeePaid({
        examId: currentExam.id,
        classId: currentClass.id,
        rolls: allRolls,
      });

      const { feeData } = await loadFeeAndRolls(
        currentExam,
        currentClass
      );

      setFeeConfig(feeData);
    }, "সব রোল ফি পরিশোধিত হয়েছে।");
  };

  const paidSet = useMemo(
    () =>
      new Set(
        (feeConfig.paidRolls || []).map((r) => Number(r))
      ),
    [feeConfig.paidRolls]
  );

  const visibleStudents = useMemo(() => {
    const q = toEn(rollSearch).trim();

    if (!q) return students;

    return students.filter((s) => {
      const rEn = String(toEn(s.roll ?? ""));
      const rBn = String(toBn(s.roll ?? ""));

      return (
        rEn.includes(q) ||
        rBn.includes(rollSearch.trim())
      );
    });
  }, [students, rollSearch]);

  if (profile && profile.role !== "admin") {
    return (
      <p className="msg error">
        এই পেজটি শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।
      </p>
    );
  }

  const feeAmount = Number(feeConfig.amount || 0);

  const paidCount = students.filter((s) =>
    paidSet.has(Number(toEn(s.roll ?? "")))
  ).length;

  const unpaidCount = Math.max(
    0,
    students.length - paidCount
  );

  const collectedAmount = paidCount * feeAmount;
  const dueAmount = unpaidCount * feeAmount;

  return (
    <>
      <h1>পরীক্ষার ফি</h1>

      <div className="card row">
        <Select
          label="শিক্ষাবর্ষ"
          value={sel.session}
          onChange={(v) =>
            setSel({
              session: v,
              exam: "",
              cls: "",
            })
          }
          options={sessions.map((yr) => ({
            value: yr,
            label: toBn(yr),
          }))}
        />

        <Select
          label="পরীক্ষা"
          value={sel.exam}
          onChange={(v) =>
            setSel({
              ...sel,
              exam: v,
              cls: "",
            })
          }
          options={filteredExams.map((e) => ({
            value: e.id,
            label: e.name,
          }))}
        />

        <Select
          label="জামাত"
          value={sel.cls}
          onChange={(v) =>
            setSel({
              ...sel,
              cls: v,
            })
          }
          options={classes.map((c) => ({
            value: c.id,
            label: c.name,
          }))}
        />
      </div>

      {currentExam && currentClass && (
        <div className="card">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              marginBottom: "14px",
            }}
          >
            <h2 style={{ margin: 0 }}>
              {currentExam.name} ({toBn(currentExam.session)})
              {" — "}
              {currentClass.name}
            </h2>

            {feeAmount > 0 &&
              students.length > 0 &&
              unpaidCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePayAll}
                >
                  সব রোল পরিশোধিত করুন (
                  {toBn(unpaidCount)}টি বাকি)
                </button>
              )}
          </div>

          <form
            onSubmit={handleSaveAmount}
            className="row"
            style={{
              alignItems: "flex-end",
              marginBottom: "14px",
            }}
          >
            <label style={{ width: "200px" }}>
              টাকার পরিমাণ (৳)
              <input
                value={amountInput}
                onChange={(e) =>
                  setAmountInput(e.target.value)
                }
                placeholder="যেমন: ৫০০"
              />
            </label>

            <button type="submit" disabled={busy}>
              টাকা সেট করুন
            </button>
          </form>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "14px",
              padding: "10px 12px",
              borderRadius: "8px",
              backgroundColor: "#f8fafc",
              border: "1px solid #cbd5e1",
              fontSize: "0.95rem",
            }}
          >
            <span>
              নির্ধারিত ফি:{" "}
              <strong>{toBn(feeAmount)} ৳</strong>
            </span>

            <span>
              মোট রোল:{" "}
              <strong>{toBn(students.length)}</strong>
            </span>

            <span style={{ color: "#15803d" }}>
              পরিশোধিত:{" "}
              <strong>{toBn(paidCount)}</strong>
            </span>

            <span style={{ color: "#b91c1c" }}>
              বকেয়া:{" "}
              <strong>{toBn(unpaidCount)}</strong>
            </span>

            <span style={{ color: "#0f766e" }}>
              মোট আদায়কৃত টাকা:{" "}
              <strong>{toBn(collectedAmount)} ৳</strong>
            </span>

            {feeAmount > 0 && (
              <span style={{ color: "#b91c1c" }}>
                বকেয়া টাকা:{" "}
                <strong>{toBn(dueAmount)} ৳</strong>
              </span>
            )}
          </div>

          {feeAmount === 0 && (
            <p className="msg">
              টাকার পরিমাণ ০ নির্ধারিত আছে—তাই সব রোল পরীক্ষায়
              অংশগ্রহণ ও নম্বর এন্ট্রির জন্য খোলা থাকবে।
            </p>
          )}

          {loadingList ? (
            <p className="muted">তালিকা লোড হচ্ছে…</p>
          ) : students.length === 0 ? (
            <p className="msg">
              এই জামাতে কোনো রোল তালিকাভুক্ত নেই।
            </p>
          ) : (
            <>
              <div
                className="row"
                style={{ marginBottom: "10px" }}
              >
                <label style={{ width: "220px" }}>
                  রোল খুঁজুন
                  <input
                    value={rollSearch}
                    onChange={(e) =>
                      setRollSearch(e.target.value)
                    }
                    placeholder="রোল নম্বর লিখুন..."
                  />
                </label>
              </div>

              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>রোল</th>
                      <th>ফি অবস্থা</th>
                      <th>পরীক্ষার অনুমতি</th>
                      <th>কাজ</th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleStudents.map((s) => {
                      const rollNum = Number(
                        toEn(s.roll ?? "")
                      );

                      const isPaid =
                        feeAmount === 0 ||
                        paidSet.has(rollNum);

                      return (
                        <tr key={s.studentId}>
                          <td>{toBn(s.roll)}</td>

                          <td>
                            {feeAmount === 0 ? (
                              <span>ফি প্রযোজ্য নয়</span>
                            ) : isPaid ? (
                              <span
                                style={{
                                  color: "#15803d",
                                  fontWeight: 700,
                                }}
                              >
                                পরিশোধিত ({toBn(feeAmount)} ৳)
                              </span>
                            ) : (
                              <span
                                style={{
                                  color: "#b91c1c",
                                  fontWeight: 700,
                                }}
                              >
                                বকেয়া ({toBn(feeAmount)} ৳)
                              </span>
                            )}
                          </td>

                          <td>
                            {isPaid ? (
                              <span
                                style={{
                                  color: "#15803d",
                                  fontWeight: 600,
                                }}
                              >
                                দিতে পারবে
                              </span>
                            ) : (
                              <span
                                style={{
                                  color: "#b91c1c",
                                  fontWeight: 700,
                                }}
                              >
                                দিতে পারবে না
                              </span>
                            )}
                          </td>

                          <td>
                            {feeAmount > 0 && (
                              <button
                                type="button"
                                className={
                                  isPaid ? "danger" : ""
                                }
                                disabled={busy}
                                onClick={() =>
                                  handleTogglePaid(
                                    rollNum,
                                    !isPaid
                                  )
                                }
                              >
                                {isPaid
                                  ? "বকেয়া করুন"
                                  : "পরিশোধিত করুন"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {view}
    </>
  );
}

export default function AdminExamFeePage() {
  return (
    <Guard>
      <AdminExamFeeContent />
    </Guard>
  );
}
