import { NextResponse } from "next/server";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

if (!getApps().length) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Missing FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY in .env.local");
  }

  initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
}

export async function POST(req) {
  try {
    const { uid, newPassword } = await req.json();

    if (!uid || typeof newPassword !== "string" || newPassword.length < 6) {
      return NextResponse.json(
        { error: "সঠিক তথ্য দিন (পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে)।" },
        { status: 400 }
      );
    }

    await getAuth().updateUser(uid, {
      password: newPassword,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: error.message || "পাসওয়ার্ড রিসেট করা যায়নি।" },
      { status: 500 }
    );
  }
}