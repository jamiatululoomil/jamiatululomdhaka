"use client";
import { useState } from "react";
import { uid } from "@/lib/site.mjs";

// যেকোনো কাজ চালানো, ব্যস্ত অবস্থা ও বার্তা দেখানোর জন্য
export function useAction(deniedText = "অনুমতি নেই, অথবা নম্বর লক করা আছে।") {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  async function run(fn, success) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      if (success) setMessage({ text: success });
      return true;
    } catch (e) {
      const text = e.code === "permission-denied" ? deniedText : e.message;
      setMessage({ text, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const view = message && <div role="status" className={`msg no-print ${message.error ? "error" : ""}`}>{message.text}</div>;
  return { busy, run, view };
}

export function Select({ label, value, onChange, options, placeholder = "বাছাই করুন" }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

// সারি যোগ, বাদ ও ওঠানামার তালিকা (কোর্স, পরিসংখ্যান ইত্যাদির জন্য)
export function ListEditor({ label, items, onChange, fields, addLabel }) {
  const update = (i, key, v) => onChange(items.map((it, j) => (j === i ? { ...it, [key]: v } : it)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <fieldset className="list-editor">
      <legend>{label}</legend>
      {items.length === 0 && <p className="muted">এখনো কিছু যোগ করা হয়নি।</p>}
      {items.map((it, i) => (
        <div className="list-item" key={it.id}>
          <div className="list-fields">
            {fields.map((f) => (
              <label key={f.key} className={f.area ? "span-2" : ""}>
                {f.label}
                {f.area
                  ? <textarea rows={3} value={it[f.key] || ""} onChange={(e) => update(i, f.key, e.target.value)} />
                  : <input value={it[f.key] || ""} onChange={(e) => update(i, f.key, e.target.value)} />}
              </label>
            ))}
          </div>
          <div className="item-actions">
            <button type="button" className="secondary" aria-label="উপরে নিন" onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="secondary" aria-label="নিচে নিন" onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="danger" aria-label="বাদ দিন" onClick={() => onChange(items.filter((_, j) => j !== i))}>বাদ</button>
          </div>
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => onChange([...items, { id: uid(), ...Object.fromEntries(fields.map((f) => [f.key, ""])) }])}>
        + {addLabel}
      </button>
    </fieldset>
  );
}
