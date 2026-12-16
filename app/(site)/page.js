"use client";
import { useEffect, useState } from "react";
import { useSite } from "@/components/site";
import { getHomeDoc, getTeachers } from "@/lib/home";
import { getAll } from "@/lib/data";
import Hero from "@/components/home/Hero";
import About from "@/components/home/About";
import Academics from "@/components/home/Academics";
import People from "@/components/home/People";
import Updates from "@/components/home/Updates";
import Donate from "@/components/home/Donate";
import s from "@/components/home/home.module.css";

function mergeTeachers(homeTeachers = [], userTeachers = []) {
  const byId = new Map();
  const byName = new Map();

  for (const t of homeTeachers || []) {
    const normalized = {
      ...t,
      photo: t.photo || t.photoURL || t.image || "",
      designation: t.designation || t.role || "",
    };
    if (t.id) byId.set(t.id, normalized);
    if (t.name) byName.set(t.name.trim(), normalized);
  }

  for (const u of userTeachers || []) {
    const normalized = {
      id: u.id,
      name: u.name || "",
      designation: u.designation || "",
      photo: u.photo || u.photoURL || u.image || "",
      order: u.order ?? 9999,
    };
    const existing =
      (u.id && byId.get(u.id)) ||
      (u.name && byName.get(u.name.trim())) ||
      null;

    const merged = existing
      ? {
          ...existing,
          ...normalized,
          name: normalized.name || existing.name,
          designation: normalized.designation || existing.designation,
          photo: normalized.photo || existing.photo,
          order: existing.order ?? normalized.order,
        }
      : normalized;

    if (merged.id) byId.set(merged.id, merged);
    if (merged.name) byName.set(merged.name.trim(), merged);
  }

  return [...byId.values()].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
}

export default function Home() {
  const site = useSite();
  const [home, setHome] = useState({});
  const [teachers, setTeachers] = useState(null);

  useEffect(() => {
    getHomeDoc().then(setHome).catch(() => {});

    Promise.allSettled([getTeachers(), getAll("users")]).then(([homeRes, usersRes]) => {
      const homeList = homeRes.status === "fulfilled" && Array.isArray(homeRes.value) ? homeRes.value : [];
      const userList =
        usersRes.status === "fulfilled" && Array.isArray(usersRes.value)
          ? usersRes.value.filter((u) => u.role === "teacher")
          : [];

      if (homeRes.status === "rejected" && usersRes.status === "rejected") {
        setTeachers([]);
        return;
      }

      setTeachers(mergeTeachers(homeList, userList));
    });
  }, []);

  return (
    <div className={s.root}>
      <Hero site={site} home={home} />
      <About site={site} home={home} teacherCount={teachers?.length || 0} />
      <Academics courses={site.courses || []} features={home.features} deptImage={home.deptImage} />
      <People leaders={home.leaders} history={home.history} teachers={teachers} />
      <Updates />
       {/* <Donate funds={home.donateFunds} info={home.donateInfo} /> */}
    </div>
  );
}