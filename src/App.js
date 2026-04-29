import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { auth } from "./firebase";
import LoginPage from "./LoginPage";
import DashboardPage from "./DashboardPage";
import PublicReportPage from "./PublicReportPage";

function ProtectedRoute({ user, children }) {
  if (user === undefined) {
    return (
      <div
        style={{
          padding: 24,
          direction: "rtl",
          fontFamily: "Tahoma, Arial, sans-serif",
        }}
      >
        جاري التحقق...
      </div>
    );
  }

  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u || null);
    });

    return () => unsub();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />}
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute user={user}>
              <DashboardPage user={user} />
            </ProtectedRoute>
          }
        />

        <Route path="/share/:uid" element={<PublicReportPage />} />

        <Route
          path="*"
          element={<Navigate to={user ? "/dashboard" : "/login"} replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}
