"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";

export default function InstallPage() {
  const pageRef = useRef(null);
  const logoRef = useRef(null);
  const cardRef = useRef(null);

  const [mounted, setMounted] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [platformLabel, setPlatformLabel] = useState("Web App");
  const [statusMessage, setStatusMessage] = useState("");
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    setMounted(true);

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);

    setIsIos(iosDevice);

    if (iosDevice) {
      setPlatformLabel("iPhone / iPad (Safari)");
    } else if (/Android/i.test(ua)) {
      setPlatformLabel("Android (Chrome)");
    } else if (/Mac/i.test(ua)) {
      setPlatformLabel("macOS (Chrome / Edge)");
    } else {
      setPlatformLabel("Windows PC (Chrome / Edge)");
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsInstalled(standalone);

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setIsInstalling(false);
      setStatusMessage("অ্যাপটি সফলভাবে আপনার ডিভাইসে ইনস্টল হয়েছে।");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  // Run GSAP only after mount so SSR and client initial DOM match 100%
  useEffect(() => {
    if (!mounted || !pageRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".gsap-card",
        { y: 18 },
        {
          y: 0,
          duration: 0.65,
          ease: "power3.out",
          clearProps: "transform",
        }
      );

      gsap.fromTo(
        ".gsap-stagger",
        { y: 10 },
        {
          y: 0,
          duration: 0.45,
          stagger: 0.06,
          delay: 0.08,
          ease: "power2.out",
          clearProps: "transform",
        }
      );

      gsap.to(".gsap-float", {
        y: -5,
        duration: 2.4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });

      gsap.to(".gsap-glow", {
        scale: 1.12,
        opacity: 0.7,
        duration: 2.6,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    }, pageRef);

    return () => ctx.revert();
  }, [mounted]);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      setStatusMessage(
        "সরাসরি প্রম্পট না এলে ব্রাউজার মেনু (⋮ বা ...) থেকে 'Install app' অথবা 'Add to Home screen' নির্বাচন করুন।"
      );
      return;
    }

    try {
      setIsInstalling(true);
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;

      if (outcome === "accepted") {
        setStatusMessage("অ্যাপ ইনস্টল প্রক্রিয়া শুরু হয়েছে...");
      } else {
        setStatusMessage("ইনস্টল বাতিল করা হয়েছে। প্রয়োজনে আবার চেষ্টা করুন।");
      }
    } catch {
      setStatusMessage("ইনস্টল প্রম্পট খোলা যায়নি। ব্রাউজার মেনু ব্যবহার করুন।");
    } finally {
      setIsInstalling(false);
      setDeferredPrompt(null);
    }
  };

  return (
    <main
      ref={pageRef}
      style={{
        minHeight: "100vh",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        background:
          "radial-gradient(circle at top, #e6f5ec 0%, #f4f7f5 52%, #e9efec 100%)",
        fontFamily:
          "'Hind Siliguri', 'Noto Serif Bengali', system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "-120px",
          left: "50%",
          transform: "translateX(-50%)",
          width: "460px",
          height: "460px",
          borderRadius: "9999px",
          background:
            "radial-gradient(circle, rgba(0,139,69,0.16) 0%, rgba(166,143,53,0.08) 48%, rgba(0,139,69,0) 72%)",
          pointerEvents: "none",
        }}
      />

      <section
        ref={cardRef}
        className="gsap-card"
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          maxWidth: "460px",
          backgroundColor: "#ffffff",
          borderRadius: "24px",
          border: "1px solid rgba(0, 139, 69, 0.14)",
          boxShadow: "0 24px 60px rgba(15, 42, 28, 0.10)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "6px",
            width: "100%",
            background: "linear-gradient(90deg, #008B45 0%, #A68F35 100%)",
          }}
        />

        <div style={{ padding: "28px 24px 24px" }}>
          <div
            className="gsap-stagger"
            style={{
              display: "flex",
              justifyContent: "center",
              marginBottom: "18px",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 14px",
                borderRadius: "9999px",
                backgroundColor: "#eef8f2",
                color: "#007339",
                fontSize: "12.5px",
                fontWeight: 600,
                border: "1px solid rgba(0, 139, 69, 0.18)",
              }}
            >
              <span
                style={{
                  width: "7px",
                  height: "7px",
                  borderRadius: "9999px",
                  backgroundColor: "#008B45",
                  display: "inline-block",
                }}
              />
              {mounted ? `Official PWA • ${platformLabel}` : "Official PWA"}
            </span>
          </div>

          <div
            className="gsap-stagger"
            style={{
              position: "relative",
              width: "116px",
              height: "116px",
              margin: "0 auto 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              className="gsap-glow"
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: "6px",
                borderRadius: "9999px",
                backgroundColor: "rgba(0, 139, 69, 0.12)",
                filter: "blur(10px)",
              }}
            />
            <div
              ref={logoRef}
              className="gsap-float"
              style={{
                position: "relative",
                width: "104px",
                height: "104px",
                borderRadius: "24px",
                backgroundColor: "#ffffff",
                border: "1px solid rgba(0, 0, 0, 0.06)",
                boxShadow: "0 10px 24px rgba(0, 0, 0, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px",
                overflow: "hidden",
              }}
            >
              <img
                src="/logo.svg"
                alt="জামিয়াতুল উলূমিল ইসলামিয়া ঢাকা লোগো"
                style={{
                  width: "84px",
                  height: "84px",
                  maxWidth: "84px",
                  maxHeight: "84px",
                  objectFit: "contain",
                  display: "block",
                }}
              />
            </div>
          </div>

          <div
            className="gsap-stagger"
            style={{ textAlign: "center", marginBottom: "22px" }}
          >
            <h1
              style={{
                margin: "0 0 6px",
                fontSize: "22px",
                lineHeight: 1.3,
                fontWeight: 700,
                color: "#0f2a1c",
              }}
            >
              জামিয়াতুল উলূমিল ইসলামিয়া ঢাকা
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: "14px",
                lineHeight: 1.55,
                color: "#526059",
              }}
            >
              অ্যাডমিন ও শিক্ষক পোর্টাল এখন অ্যাপ হিসেবে ইনস্টল করে দ্রুত ব্যবহার
              করুন।
            </p>
          </div>

          <div
            className="gsap-stagger"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "8px",
              marginBottom: "22px",
            }}
          >
            {[
              { label: "দ্রুত লোডিং", sub: "Standalone" },
              { label: "রোল সাপোর্ট", sub: "Admin / Teacher" },
              { label: "অফলাইন শেল", sub: "Safe Cache" },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  backgroundColor: "#f7faf8",
                  border: "1px solid #e3ece6",
                  borderRadius: "14px",
                  padding: "10px 8px",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    fontSize: "12.5px",
                    fontWeight: 700,
                    color: "#008B45",
                  }}
                >
                  {item.label}
                </div>
                <div style={{ fontSize: "11px", color: "#6b7771" }}>
                  {item.sub}
                </div>
              </div>
            ))}
          </div>

          <div className="gsap-stagger" style={{ marginBottom: "16px" }}>
            {mounted && isInstalled ? (
              <div
                style={{
                  backgroundColor: "#eefaf3",
                  border: "1px solid #b7e4c7",
                  color: "#0f5132",
                  borderRadius: "16px",
                  padding: "16px",
                  textAlign: "center",
                  fontSize: "14px",
                  fontWeight: 600,
                }}
              >
                আপনার ডিভাইসে অ্যাপটি ইতিমধ্যে ইনস্টল করা আছে।
              </div>
            ) : mounted && isIos ? (
              <div
                style={{
                  backgroundColor: "#fffbeb",
                  border: "1px solid #fde68a",
                  color: "#451a03",
                  borderRadius: "16px",
                  padding: "16px",
                  textAlign: "left",
                  fontSize: "13.5px",
                  lineHeight: 1.65,
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    marginBottom: "6px",
                    color: "#92400e",
                  }}
                >
                  iPhone / iPad (Safari)-এ ইনস্টল করার নিয়ম:
                </div>
                <div>১. নিচের <strong>Share (↑)</strong> বাটনে চাপুন।</div>
                <div>
                  ২. <strong>Add to Home Screen</strong> সিলেক্ট করুন।
                </div>
                <div>৩. উপরে <strong>Add</strong> চাপলেই হোম স্ক্রিনে যুক্ত হবে।</div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleInstallClick}
                disabled={isInstalling}
                style={{
                  width: "100%",
                  padding: "14px 18px",
                  borderRadius: "16px",
                  border: "none",
                  background:
                    "linear-gradient(135deg, #008B45 0%, #006b35 100%)",
                  color: "#ffffff",
                  fontSize: "16px",
                  fontWeight: 700,
                  cursor: isInstalling ? "wait" : "pointer",
                  boxShadow: "0 12px 24px rgba(0, 139, 69, 0.25)",
                }}
              >
                {isInstalling ? "ইনস্টল হচ্ছে..." : "অ্যাপ ডাউনলোড / ইনস্টল করুন"}
              </button>
            )}
          </div>

          {statusMessage && (
            <div
              style={{
                marginBottom: "16px",
                padding: "12px 14px",
                borderRadius: "12px",
                backgroundColor: "#f3f4f6",
                color: "#374151",
                fontSize: "13px",
                lineHeight: 1.5,
                textAlign: "center",
              }}
            >
              {statusMessage}
            </div>
          )}

          <div
            className="gsap-stagger"
            style={{
              borderTop: "1px solid #e6ece8",
              paddingTop: "16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              fontSize: "13.5px",
            }}
          >
            <Link
              href="/login"
              style={{
                flex: 1,
                textAlign: "center",
                padding: "10px 12px",
                borderRadius: "12px",
                backgroundColor: "#eef8f2",
                color: "#007339",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              লগইন পেজে যান
            </Link>
            <Link
              href="/"
              style={{
                flex: 1,
                textAlign: "center",
                padding: "10px 12px",
                borderRadius: "12px",
                backgroundColor: "#f5f7f6",
                color: "#374151",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              হোম পেজ
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
