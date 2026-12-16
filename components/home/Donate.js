"use client";
import { useState } from "react";
import Link from "next/link";
import { toBn } from "@/lib/result.mjs";
import { useReveal } from "./useReveal";
import { Arrow } from "./ui";
import s from "./home.module.css";

export default function Donate({ funds = [], info }) {
  const [fund, setFund] = useState(0);
  const [amount, setAmount] = useState(1000);
  const [show, setShow] = useState(false);
  const ref = useReveal();
  return (
    <div ref={ref} className={s.wrap}>
      <section id="donate" className={s.donate} data-reveal>
        <h2>উন্নয়নে আপনার অংশগ্রহণ</h2>
        {funds.length > 0 && (
          <div className={s.chips}>
            {funds.map((f, i) => <button key={f} type="button" aria-pressed={fund === i} onClick={() => setFund(i)}>{f}</button>)}
          </div>
        )}
        <div className={s.chips}>
          {[500, 1000, 5000, 10000].map((a) => <button key={a} type="button" aria-pressed={amount === a} onClick={() => setAmount(a)}>৳{toBn(a)}</button>)}
        </div>
        <button type="button" className={`${s.btn} ${s.btnLight}`} onClick={() => setShow(true)}>দান করুন — ৳{toBn(amount)} <Arrow /></button>
        {show && (
          <p className={s.info} role="status">
            {info || <>দানের পদ্ধতি জানতে <Link href="/contact">মাদরাসার সাথে যোগাযোগ করুন</Link>।</>}
          </p>
        )}
      </section>
    </div>
  );
}
