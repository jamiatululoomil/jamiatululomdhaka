"use client";
import { PageHead } from "@/components/site";
import ResultSearch from "@/components/result-search";

export default function ResultPage() {
  return (
    <>
      <PageHead title="পরীক্ষার ফলাফল" lead="পরীক্ষা, জামাত ও রোল নম্বর দিয়ে ফলাফল দেখুন।" />
      <div className="wrap section">
        <ResultSearch />
      </div>
    </>
  );
}
