import { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { useParams } from "react-router-dom";
import { db } from "./firebase";

function buildEvidenceKey(sectionTitle, evidenceIndex) {
  return `${sectionTitle}__${evidenceIndex}`;
}

function normalizeArabic(text = "") {
  return text
    .toString()
    .replace(/[أإآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0600-\u06FF0-9a-zA-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export default function PublicReportPage() {
  const { uid } = useParams();
  const [report, setReport] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const loadReport = async () => {
      try {
        const ref = doc(db, "public_reports", uid);
        const snap = await getDoc(ref);

        if (snap.exists() && snap.data().isPublished) {
          setReport(snap.data());
        } else {
          setReport(null);
        }
      } catch (error) {
        console.error(error);
        setReport(null);
      } finally {
        setLoading(false);
      }
    };

    loadReport();
  }, [uid]);

  const filteredSections = useMemo(() => {
    if (!report?.sections) return [];
    if (!search.trim()) return report.sections;

    return report.sections
      .map((section) => {
        const filteredEvidences = (section.evidences || [])
          .map((text, index) => ({ text, index }))
          .filter(
            (item) =>
              normalizeArabic(section.title).includes(
                normalizeArabic(search)
              ) || normalizeArabic(item.text).includes(normalizeArabic(search))
          );

        if (
          normalizeArabic(section.title).includes(normalizeArabic(search)) ||
          filteredEvidences.length > 0
        ) {
          return {
            ...section,
            filteredEvidences,
          };
        }

        return null;
      })
      .filter(Boolean);
  }, [report, search]);

  if (loading) {
    return <div style={styles.page}>جاري تحميل التقرير...</div>;
  }

  if (!report) {
    return <div style={styles.page}>هذا التقرير غير متاح حاليًا.</div>;
  }

  const totalEvidences =
    report.sections?.reduce(
      (sum, sec) => sum + (sec.evidences?.length || 0),
      0
    ) || 0;

  return (
    <div style={styles.page}>
      <style>{printCss}</style>

      <div className="public-screen">
        <div style={styles.header}>
          <h1 style={styles.title}>تقرير تقييم الأداء الوظيفي</h1>
          <p style={styles.subtitle}>
            {report.userInfo?.managerName} | {report.userInfo?.schoolName}
          </p>
          <p style={styles.meta}>
            عدد عناصر التقييم: {report.sections?.length || 0} | إجمالي الشواهد:{" "}
            {totalEvidences}
          </p>
          <p style={styles.meta}>تاريخ التقرير: {report.reportDate || "-"}</p>

          <div style={styles.headerActions}>
            <input
              style={styles.searchInput}
              placeholder="ابحث في التقرير..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button style={styles.printBtn} onClick={() => window.print()}>
              طباعة / حفظ PDF
            </button>
          </div>
        </div>

        <div style={styles.grid}>
          {filteredSections.map((section) => {
            const evidencesToShow = section.filteredEvidences
              ? section.filteredEvidences
              : (section.evidences || []).map((text, index) => ({
                  text,
                  index,
                }));

            return (
              <div
                key={section.title}
                style={{
                  ...styles.card,
                  borderTop: `6px solid ${section.color}`,
                }}
              >
                <h3 style={styles.cardTitle}>{section.title}</h3>
                <p style={styles.cardMeta}>
                  الوزن: {section.weight}% | عدد الشواهد:{" "}
                  {section.evidences?.length || 0}
                </p>

                <div style={{ marginTop: 12 }}>
                  {evidencesToShow.map(({ text, index }) => {
                    const key = buildEvidenceKey(section.title, index);
                    const item = report.attachments?.[key] || {
                      images: [],
                      pdf: null,
                    };

                    return (
                      <div key={key} style={styles.item}>
                        <p style={styles.evidenceNumber}>الشاهد {index + 1}</p>
                        <p style={styles.evidenceText}>{text}</p>

                        {item.images?.length > 0 && (
                          <div style={styles.imageRow}>
                            {item.images.map((img, imgIndex) => (
                              <img
                                key={imgIndex}
                                src={img.url}
                                alt="evidence"
                                style={styles.image}
                                onClick={() => setPreview(img.url)}
                              />
                            ))}
                          </div>
                        )}

                        {item.pdf && (
                          <div style={styles.pdfBox}>
                            <span>
                              {item.pdf.original_filename || "ملف PDF مرفق"}
                            </span>
                            <a
                              href={item.pdf.url}
                              target="_blank"
                              rel="noreferrer"
                              style={styles.pdfLink}
                            >
                              فتح الملف
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {preview && (
        <div style={styles.modal} onClick={() => setPreview(null)}>
          <img src={preview} alt="preview" style={styles.previewImg} />
        </div>
      )}
    </div>
  );
}

const printCss = `
  @media print {
    .public-screen {
      padding: 0 !important;
    }

    button, input {
      display: none !important;
    }

    body {
      margin: 0;
      background: #fff !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  }
`;

const styles = {
  page: {
    minHeight: "100vh",
    padding: 20,
    background: "linear-gradient(180deg, #f8fbff 0%, #eef4fb 100%)",
    direction: "rtl",
    fontFamily: "Tahoma, Arial, sans-serif",
  },
  header: {
    background: "rgba(255,255,255,0.95)",
    borderRadius: 24,
    padding: 22,
    marginBottom: 20,
    boxShadow: "0 14px 34px rgba(15,23,42,0.06)",
  },
  title: {
    margin: 0,
    color: "#0f172a",
    fontSize: 28,
  },
  subtitle: {
    color: "#64748b",
    marginTop: 10,
    marginBottom: 6,
  },
  meta: {
    color: "#64748b",
    margin: "6px 0",
  },
  headerActions: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 16,
  },
  searchInput: {
    flex: 1,
    minWidth: 220,
    padding: 14,
    borderRadius: 16,
    border: "1px solid #dbe3f0",
    background: "#fff",
  },
  printBtn: {
    border: "none",
    background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
    color: "#fff",
    borderRadius: 16,
    padding: "12px 18px",
    cursor: "pointer",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: 16,
  },
  card: {
    background: "#fff",
    padding: 18,
    borderRadius: 18,
    boxShadow: "0 10px 24px rgba(15,23,42,0.06)",
  },
  cardTitle: {
    margin: 0,
    color: "#243447",
    lineHeight: 1.7,
  },
  cardMeta: {
    marginTop: 8,
    color: "#667085",
  },
  item: {
    marginTop: 12,
    paddingTop: 12,
    borderTop: "1px solid #eee",
  },
  evidenceNumber: {
    margin: "0 0 6px 0",
    color: "#667085",
    fontSize: 13,
  },
  evidenceText: {
    margin: 0,
    lineHeight: 1.9,
    color: "#111827",
  },
  imageRow: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 8,
  },
  image: {
    width: 74,
    height: 74,
    objectFit: "cover",
    borderRadius: 10,
    cursor: "pointer",
    border: "1px solid #e5e7eb",
  },
  pdfBox: {
    marginTop: 10,
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    alignItems: "center",
    flexWrap: "wrap",
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    borderRadius: 12,
    padding: 10,
  },
  pdfLink: {
    textDecoration: "none",
    color: "#ea580c",
    fontWeight: "bold",
  },
  modal: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.75)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 999,
  },
  previewImg: {
    maxWidth: "92%",
    maxHeight: "92%",
    borderRadius: 12,
  },
};
