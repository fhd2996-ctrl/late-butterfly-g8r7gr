import { useEffect, useRef, useState } from "react";
import { RecaptchaVerifier, signInWithPhoneNumber } from "firebase/auth";
import { auth } from "./firebase";

const countryCodes = [
  { code: "+966", label: "السعودية +966" },
  { code: "+971", label: "الإمارات +971" },
  { code: "+965", label: "الكويت +965" },
  { code: "+973", label: "البحرين +973" },
  { code: "+974", label: "قطر +974" },
  { code: "+968", label: "عُمان +968" },
];

export default function LoginPage() {
  const [countryCode, setCountryCode] = useState("+966");
  const [localPhone, setLocalPhone] = useState("5");
  const [code, setCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const recaptchaReadyRef = useRef(false);

  useEffect(() => {
    if (recaptchaReadyRef.current) return;

    window.recaptchaVerifier = new RecaptchaVerifier(
      auth,
      "recaptcha-container",
      {
        size: "invisible",
      }
    );

    recaptchaReadyRef.current = true;
  }, []);

  const formatPhone = () => {
    const digits = localPhone.replace(/\D/g, "");
    return `${countryCode}${digits}`;
  };

  const sendCode = async () => {
    const phone = formatPhone();

    if (!phone.startsWith("+") || phone.length < 8) {
      setMsg("تحقق من رقم الجوال");
      return;
    }

    try {
      setLoading(true);
      setMsg("");

      const result = await signInWithPhoneNumber(
        auth,
        phone,
        window.recaptchaVerifier
      );

      setConfirmationResult(result);
      setMsg("تم إرسال رمز التحقق");
    } catch (e) {
      console.error(e);
      setMsg(e.message || "فشل إرسال الرمز");
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    if (!confirmationResult) return;

    if (!code.trim()) {
      setMsg("أدخل رمز التحقق");
      return;
    }

    try {
      setLoading(true);
      setMsg("");

      await confirmationResult.confirm(code.trim());
      setMsg("تم تسجيل الدخول بنجاح");
    } catch (e) {
      console.error(e);
      setMsg(e.message || "الرمز غير صحيح");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.overlay} />
      <div style={styles.card}>
        <div style={styles.header}>
          <div style={styles.logo}>📋</div>
          <h1 style={styles.title}>تسجيل الدخول</h1>
          <p style={styles.subtitle}>لوحة تقييم الأداء الوظيفي لمدير المدرسة</p>
        </div>

        {!confirmationResult ? (
          <>
            <label style={styles.label}>رقم الجوال</label>

            <div style={styles.phoneRow}>
              <select
                style={styles.codeSelect}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
              >
                {countryCodes.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>

              <input
                style={styles.phoneInput}
                value={localPhone}
                onChange={(e) =>
                  setLocalPhone(e.target.value.replace(/\D/g, ""))
                }
                placeholder="5xxxxxxxx"
                inputMode="numeric"
              />
            </div>

            <button
              style={styles.primaryButton}
              onClick={sendCode}
              disabled={loading}
            >
              {loading ? "جاري الإرسال..." : "إرسال رمز التحقق"}
            </button>
          </>
        ) : (
          <>
            <label style={styles.label}>رمز التحقق</label>

            <input
              style={styles.otpInput}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="أدخل رمز التحقق"
              inputMode="numeric"
            />

            <button
              style={styles.primaryButton}
              onClick={verifyCode}
              disabled={loading}
            >
              {loading ? "جاري التحقق..." : "تأكيد الدخول"}
            </button>

            <button
              style={styles.secondaryButton}
              onClick={() => {
                setConfirmationResult(null);
                setCode("");
                setMsg("");
              }}
              disabled={loading}
            >
              تغيير رقم الجوال
            </button>
          </>
        )}

        <div id="recaptcha-container" />

        {msg ? <p style={styles.message}>{msg}</p> : null}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    direction: "rtl",
    fontFamily: "Tahoma, Arial, sans-serif",
    display: "grid",
    placeItems: "center",
    background:
      "radial-gradient(circle at top, rgba(99,102,241,0.18), transparent 35%), linear-gradient(180deg, #f8fbff 0%, #eef3ff 100%)",
    padding: 20,
    position: "relative",
    overflow: "hidden",
  },
  overlay: {
    position: "absolute",
    inset: 0,
    backdropFilter: "blur(2px)",
  },
  card: {
    position: "relative",
    width: "100%",
    maxWidth: 460,
    background: "rgba(255,255,255,0.92)",
    border: "1px solid rgba(255,255,255,0.7)",
    borderRadius: 28,
    padding: 28,
    boxShadow: "0 20px 50px rgba(29, 78, 216, 0.12)",
  },
  header: {
    textAlign: "center",
    marginBottom: 22,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 22,
    margin: "0 auto 14px",
    display: "grid",
    placeItems: "center",
    fontSize: 28,
    background: "linear-gradient(135deg, #4f46e5, #06b6d4)",
    color: "#fff",
    boxShadow: "0 12px 28px rgba(79,70,229,0.28)",
  },
  title: {
    margin: 0,
    color: "#0f172a",
    fontSize: 28,
  },
  subtitle: {
    marginTop: 10,
    marginBottom: 0,
    color: "#64748b",
    lineHeight: 1.8,
  },
  label: {
    display: "block",
    marginBottom: 10,
    color: "#334155",
    fontSize: 14,
  },
  phoneRow: {
    display: "grid",
    gridTemplateColumns: "160px 1fr",
    gap: 10,
  },
  codeSelect: {
    width: "100%",
    padding: "14px 12px",
    borderRadius: 16,
    border: "1px solid #dbe3f0",
    background: "#fff",
    fontSize: 14,
    outline: "none",
  },
  phoneInput: {
    width: "100%",
    padding: "14px 14px",
    borderRadius: 16,
    border: "1px solid #dbe3f0",
    background: "#fff",
    fontSize: 15,
    boxSizing: "border-box",
    outline: "none",
  },
  otpInput: {
    width: "100%",
    padding: "14px 14px",
    borderRadius: 16,
    border: "1px solid #dbe3f0",
    background: "#fff",
    fontSize: 15,
    boxSizing: "border-box",
    outline: "none",
  },
  primaryButton: {
    width: "100%",
    marginTop: 16,
    padding: "14px 16px",
    borderRadius: 16,
    border: "none",
    cursor: "pointer",
    color: "#fff",
    fontSize: 15,
    fontWeight: "bold",
    background: "linear-gradient(135deg, #4f46e5, #0ea5e9)",
    boxShadow: "0 12px 24px rgba(79,70,229,0.22)",
  },
  secondaryButton: {
    width: "100%",
    marginTop: 10,
    padding: "13px 16px",
    borderRadius: 16,
    border: "1px solid #dbe3f0",
    cursor: "pointer",
    color: "#334155",
    fontSize: 14,
    background: "#fff",
  },
  message: {
    marginTop: 16,
    color: "#334155",
    lineHeight: 1.8,
    textAlign: "center",
  },
};
