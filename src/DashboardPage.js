import { useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { sections, userInfo } from "./evaluationData";

const CLOUD_NAME = "mocloud";
const UPLOAD_PRESET = "school_evidence";
const MAX_IMAGES = 4;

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

function wordScore(a = "", b = "") {
  const aWords = normalizeArabic(a).split(" ").filter(Boolean);
  const bWords = normalizeArabic(b).split(" ").filter(Boolean);

  if (!aWords.length || !bWords.length) return 0;

  let score = 0;

  for (const word of aWords) {
    if (bWords.includes(word)) score += 2;
    else if (bWords.some((w) => w.includes(word) || word.includes(w)))
      score += 1;
  }

  return score;
}

function findBestOfficialEvidence(oldTitle, oldItem) {
  const titleHints = {
    "القيادة التشغيلية": "أداء الواجبات الوظيفية",
    "المجتمع والشراكات": "التفاعل مع أولياء الأمور",
    "العمل في الظروف المختلفة":
      "مرن وقادر على تنفيذ أعماله في ظل ظروف العمل المختلفة",
    "المبادرات النوعية": "يدعم ويشارك المبادرات النوعية",
    "الانضباط الطلابي": "يتخذ إجراءات تربوية تحقق الانضباط المدرسي",
    "إدارة الموارد": "يدير الموارد في المدرسة بكفاءة",
    "التطوير المهني": "يدعم تنفيذ برامج التطوير المهني",
    "تقويم الأداء": "يقيم أداء منسوبي المدرسة",
    "تحسين نواتج التعلم": "ينفذ إجراءات علمية لتحسين نتائج التعلم",
    "الخطط المدرسية": "يتابع تنفيذ الخطط المدرسية بمختلف أنواعها",
    "الأنشطة الطلابية":
      "يهيئ الفرص والإمكانات الداعمة لمشاركة الطلاب في الأنشطة الصفية وغير الصفية",
    "المنصات الرقمية":
      "يوظف المنصات الرقمية وتطبيقاتها المعتمدة في دعم عمليات التعليم والتعلم",
    "السلوك الإيجابي": "يتابع تعزيز السلوك الإيجابي للطلاب",
    "السلامة والبيئة المدرسية": "يهيئ بيئة مدرسية آمنة ومحفزة على التعلم",
  };

  const targetSectionTitle = titleHints[oldTitle];
  const candidateSections = targetSectionTitle
    ? sections.filter((s) => s.title === targetSectionTitle)
    : sections;

  let best = null;

  for (const section of candidateSections) {
    section.evidences.forEach((evidenceText, index) => {
      const score =
        wordScore(oldItem, evidenceText) +
        wordScore(oldTitle, section.title) +
        (normalizeArabic(evidenceText).includes(normalizeArabic(oldItem))
          ? 3
          : 0);

      if (!best || score > best.score) {
        best = {
          sectionTitle: section.title,
          evidenceIndex: index,
          evidenceText,
          score,
        };
      }
    });
  }

  return best && best.score > 0 ? best : null;
}

function parseOldKey(key) {
  const section = oldSections.find((sec) => key.startsWith(`${sec.title}-`));
  if (!section) return null;

  const suffix = key.replace(`${section.title}-`, "");
  const index = Number(suffix);

  if (Number.isNaN(index) || !section.items[index]) return null;

  return {
    oldSectionTitle: section.title,
    oldEvidenceIndex: index,
    oldEvidenceText: section.items[index],
  };
}

function getTodayString() {
  return new Date().toLocaleDateString("ar-SA");
}

export default function DashboardPage({ user }) {
  const [activeSection, setActiveSection] = useState(null);
  const [attachments, setAttachments] = useState({});
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [isPublished, setIsPublished] = useState(false);
  const [reportDate] = useState(getTodayString());

  const fileInputRefs = useRef({});
  const cameraInputRefs = useRef({});
  const pdfInputRefs = useRef({});
  const migratedRef = useRef(false);
  const detailsRef = useRef(null);

  useEffect(() => {
    const loadEvidence = async () => {
      try {
        const snap = await getDocs(
          collection(db, "users", user.uid, "evidence")
        );
        const map = {};

        snap.forEach((d) => {
          const data = d.data();
          map[d.id] = {
            images: data.images || [],
            pdf: data.pdf || null,
            sectionTitle: data.sectionTitle || "",
            evidenceText: data.evidenceText || "",
            updatedAt: data.updatedAt || Date.now(),
            migratedFrom: data.migratedFrom || null,
          };
        });

        setAttachments(map);
      } catch (error) {
        console.error(error);
      }
    };

    const loadShareState = async () => {
      try {
        const ref = doc(db, "public_reports", user.uid);
        const snap = await getDoc(ref);

        setIsPublished(snap.exists() && !!snap.data().isPublished);
        setShareUrl(`${window.location.origin}/share/${user.uid}`);
      } catch (error) {
        console.error(error);
      }
    };

    loadEvidence();
    loadShareState();
  }, [user.uid]);

  useEffect(() => {
    if (migratedRef.current) return;
    if (!Object.keys(attachments).length) return;

    const migrateOldEvidence = async () => {
      try {
        migratedRef.current = true;

        const updates = { ...attachments };
        let changed = false;

        for (const [oldKey, oldValue] of Object.entries(attachments)) {
          if (oldKey.includes("__")) continue;

          const parsed = parseOldKey(oldKey);
          if (!parsed) continue;

          const match = findBestOfficialEvidence(
            parsed.oldSectionTitle,
            parsed.oldEvidenceText
          );

          if (!match) continue;

          const newKey = buildEvidenceKey(
            match.sectionTitle,
            match.evidenceIndex
          );
          const existing = updates[newKey] || {
            images: [],
            pdf: null,
            sectionTitle: match.sectionTitle,
            evidenceText: match.evidenceText,
          };

          const mergedImages = [
            ...(existing.images || []),
            ...(oldValue.images || []),
          ].slice(0, MAX_IMAGES);

          const mergedPdf = existing.pdf || oldValue.pdf || null;

          updates[newKey] = {
            ...existing,
            images: mergedImages,
            pdf: mergedPdf,
            sectionTitle: match.sectionTitle,
            evidenceText: match.evidenceText,
            updatedAt: Date.now(),
            migratedFrom: oldKey,
          };

          await setDoc(
            doc(db, "users", user.uid, "evidence", newKey),
            updates[newKey],
            { merge: true }
          );

          changed = true;
        }

        if (changed) {
          setAttachments(updates);
        }
      } catch (error) {
        console.error("Migration error", error);
      }
    };

    migrateOldEvidence();
  }, [attachments, user.uid]);

  const saveAttachmentDoc = async (
    key,
    nextValue,
    sectionTitle,
    evidenceText,
    extra = {}
  ) => {
    await setDoc(
      doc(db, "users", user.uid, "evidence", key),
      {
        uid: user.uid,
        sectionTitle,
        evidenceText,
        images: nextValue.images || [],
        pdf: nextValue.pdf || null,
        updatedAt: Date.now(),
        ...extra,
      },
      { merge: true }
    );
  };

  const uploadToCloudinary = async (file, resourceType = "auto") => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", UPLOAD_PRESET);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`,
      {
        method: "POST",
        body: formData,
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.error?.message || "فشل رفع الملف");
    }

    return {
      url: data.secure_url,
      public_id: data.public_id,
      original_filename: data.original_filename || file.name,
      resource_type: data.resource_type || resourceType,
    };
  };

  const handleImageUpload = async (e, key, sectionTitle, evidenceText) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const existing = attachments[key]?.images || [];
    const remaining = MAX_IMAGES - existing.length;

    if (remaining <= 0) {
      e.target.value = "";
      return;
    }

    const selected = files.slice(0, remaining);

    try {
      setLoading(true);

      const uploadedImages = await Promise.all(
        selected.map((file) => uploadToCloudinary(file, "image"))
      );

      const nextValue = {
        ...(attachments[key] || {}),
        images: [...existing, ...uploadedImages].slice(0, MAX_IMAGES),
        pdf: attachments[key]?.pdf || null,
      };

      setAttachments((prev) => ({
        ...prev,
        [key]: nextValue,
      }));

      await saveAttachmentDoc(key, nextValue, sectionTitle, evidenceText);
    } catch (error) {
      console.error(error);
      alert(error.message || "حدث خطأ أثناء رفع الصور");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const handlePdfUpload = async (e, key, sectionTitle, evidenceText) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setLoading(true);

      const uploadedPdf = await uploadToCloudinary(file, "image");

      const nextValue = {
        ...(attachments[key] || {}),
        images: attachments[key]?.images || [],
        pdf: uploadedPdf,
      };

      setAttachments((prev) => ({
        ...prev,
        [key]: nextValue,
      }));

      await saveAttachmentDoc(key, nextValue, sectionTitle, evidenceText);
    } catch (error) {
      console.error(error);
      alert(error.message || "حدث خطأ أثناء رفع ملف PDF");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const deleteImage = async (key, index, sectionTitle, evidenceText) => {
    const current = attachments[key] || { images: [], pdf: null };
    const nextImages = current.images.filter((_, i) => i !== index);
    const nextValue = {
      ...current,
      images: nextImages,
    };

    try {
      setAttachments((prev) => ({
        ...prev,
        [key]: nextValue,
      }));

      if (!nextImages.length && !current.pdf) {
        await deleteDoc(doc(db, "users", user.uid, "evidence", key));
      } else {
        await saveAttachmentDoc(key, nextValue, sectionTitle, evidenceText);
      }
    } catch (error) {
      console.error(error);
      alert("تعذر حذف الصورة");
    }
  };

  const deletePdf = async (key, sectionTitle, evidenceText) => {
    const current = attachments[key] || { images: [], pdf: null };
    const nextValue = {
      ...current,
      pdf: null,
    };

    try {
      setAttachments((prev) => ({
        ...prev,
        [key]: nextValue,
      }));

      if (!current.images.length) {
        await deleteDoc(doc(db, "users", user.uid, "evidence", key));
      } else {
        await saveAttachmentDoc(key, nextValue, sectionTitle, evidenceText);
      }
    } catch (error) {
      console.error(error);
      alert("تعذر حذف ملف PDF");
    }
  };

  const buildReportPayload = () => ({
    ownerUid: user.uid,
    isPublished: true,
    userInfo,
    sections,
    attachments,
    reportDate,
    updatedAt: Date.now(),
  });

  const publishReport = async () => {
    try {
      setLoading(true);

      await setDoc(doc(db, "public_reports", user.uid), buildReportPayload());

      setIsPublished(true);
      await navigator.clipboard.writeText(shareUrl);
      alert("تم نشر التقرير ونسخ الرابط");
    } catch (error) {
      console.error(error);
      alert("تعذر نشر التقرير");
    } finally {
      setLoading(false);
    }
  };

  const closeShare = async () => {
    try {
      setLoading(true);

      await setDoc(
        doc(db, "public_reports", user.uid),
        {
          isPublished: false,
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      setIsPublished(false);
      alert("تم إغلاق مشاركة الرابط");
    } catch (error) {
      console.error(error);
      alert("تعذر إغلاق المشاركة");
    } finally {
      setLoading(false);
    }
  };

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      alert("تم نسخ الرابط");
    } catch (error) {
      alert("تعذر نسخ الرابط");
    }
  };

  const printReport = () => {
    window.print();
  };

  const openFilePicker = (key) => {
    fileInputRefs.current[key]?.click();
  };

  const openCameraPicker = (key) => {
    cameraInputRefs.current[key]?.click();
  };

  const openPdfPicker = (key) => {
    pdfInputRefs.current[key]?.click();
  };

  const getSectionProgress = (section) => {
    const total = section.evidences.length;
    const completed = section.evidences.filter((_, idx) => {
      const key = buildEvidenceKey(section.title, idx);
      const item = attachments[key];
      return !!item && ((item.images?.length || 0) > 0 || !!item.pdf);
    }).length;

    return {
      total,
      completed,
      percent: total ? Math.round((completed / total) * 100) : 0,
    };
  };

  const filteredSections = useMemo(() => {
    if (!search.trim()) return sections;

    return sections.filter((section) => {
      const inTitle = normalizeArabic(section.title).includes(
        normalizeArabic(search)
      );
      const inEvidence = section.evidences.some((e) =>
        normalizeArabic(e).includes(normalizeArabic(search))
      );
      return inTitle || inEvidence;
    });
  }, [search]);

  const filteredEvidences = useMemo(() => {
    if (!activeSection) return [];

    const mapped = activeSection.evidences.map((text, index) => ({
      text,
      originalIndex: index,
    }));

    if (!search.trim()) return mapped;

    return mapped.filter(
      (item) =>
        normalizeArabic(item.text).includes(normalizeArabic(search)) ||
        normalizeArabic(activeSection.title).includes(normalizeArabic(search))
    );
  }, [activeSection, search]);

  const totalSections = sections.length;
  const totalEvidences = sections.reduce(
    (sum, section) => sum + section.evidences.length,
    0
  );
  const completedEvidences = sections.reduce((sum, section) => {
    return (
      sum +
      section.evidences.filter((_, idx) => {
        const key = buildEvidenceKey(section.title, idx);
        const item = attachments[key];
        return !!item && ((item.images?.length || 0) > 0 || !!item.pdf);
      }).length
    );
  }, 0);

  return (
    <div style={styles.page}>
      <style>{printCss}</style>

      <div className="screen-only" style={styles.container}>
        <div style={styles.headerCard}>
          <div>
            <h1 style={styles.mainTitle}>لوحة تقييم الأداء الوظيفي</h1>
            <p style={styles.subTitle}>
              {userInfo.managerName} | {userInfo.schoolName}
            </p>
            <p style={styles.metaLine}>
              عدد العناصر: {totalSections} | إجمالي الشواهد: {totalEvidences} |
              الشواهد المرفوعة: {completedEvidences}
            </p>
          </div>

          <div style={styles.topActions}>
            <button style={styles.actionPrimary} onClick={publishReport}>
              نشر التقرير
            </button>

            <button style={styles.actionPrint} onClick={printReport}>
              طباعة / حفظ PDF
            </button>

            <button
              style={{
                ...styles.actionDanger,
                opacity: isPublished ? 1 : 0.5,
                cursor: isPublished ? "pointer" : "not-allowed",
              }}
              onClick={closeShare}
              disabled={!isPublished}
            >
              إغلاق المشاركة
            </button>

            <button style={styles.actionSecondary} onClick={copyShareLink}>
              نسخ الرابط
            </button>

            <button style={styles.actionDark} onClick={() => signOut(auth)}>
              تسجيل الخروج
            </button>
          </div>
        </div>

        <div style={styles.shareBox}>
          <div>
            <strong>حالة الرابط:</strong> {isPublished ? "مفعل" : "مغلق"}
          </div>
          <input style={styles.shareInput} value={shareUrl} readOnly />
        </div>

        <div style={styles.searchWrap}>
          <input
            style={styles.searchInput}
            placeholder="ابحث في عناصر التقييم أو الشواهد..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? <p style={styles.loading}>جاري التنفيذ...</p> : null}

        <div style={styles.grid}>
          {filteredSections.map((section) => {
            const progress = getSectionProgress(section);

            return (
              <div
                key={section.title}
                style={{
                  ...styles.card,
                  borderTop: `6px solid ${section.color}`,
                }}
                onClick={() => {
                  setActiveSection(section);

                  setTimeout(() => {
                    detailsRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }, 120);
                }}
              >
                <div style={styles.cardHead}>
                  <div
                    style={{ ...styles.weightBadge, background: section.color }}
                  >
                    {section.weight}%
                  </div>
                  <h3 style={styles.cardTitle}>{section.title}</h3>
                </div>

                <p style={styles.cardSub}>
                  عدد الشواهد: {section.evidences.length}
                </p>

                <div style={styles.progressWrap}>
                  <div style={styles.progressText}>
                    {progress.completed} / {progress.total}
                  </div>
                  <div style={styles.progressBarBg}>
                    <div
                      style={{
                        ...styles.progressBarFill,
                        width: `${progress.percent}%`,
                        background: section.color,
                      }}
                    />
                  </div>
                  <div style={styles.progressPercent}>{progress.percent}%</div>
                </div>
              </div>
            );
          })}
        </div>

        {activeSection && (
          <div ref={detailsRef} style={styles.details}>
            <div style={styles.detailsHeader}>
              <div>
                <h2 style={styles.sectionTitle}>{activeSection.title}</h2>
                <p style={styles.sectionMeta}>
                  نسبة الإنجاز: {activeSection.weight}% | عدد الشواهد:{" "}
                  {activeSection.evidences.length}
                </p>
              </div>

              <div
                style={{
                  ...styles.sectionPill,
                  background: activeSection.color,
                }}
              >
                الشواهد الرسمية
              </div>
            </div>

            {filteredEvidences.map(({ text, originalIndex }) => {
              const key = buildEvidenceKey(activeSection.title, originalIndex);
              const item = attachments[key] || { images: [], pdf: null };
              const imageCount = item.images?.length || 0;
              const isFull = imageCount >= MAX_IMAGES;

              return (
                <div key={key} style={styles.item}>
                  <div style={styles.itemBody}>
                    <div style={styles.itemTopLine}>
                      <span style={styles.evidenceBadge}>
                        الشاهد {originalIndex + 1}
                      </span>
                    </div>

                    <p style={styles.itemText}>{text}</p>

                    {imageCount > 0 && (
                      <div style={styles.imageRow}>
                        {item.images.map((img, index) => (
                          <div key={index} style={styles.imageBox}>
                            <img
                              src={img.url}
                              alt="evidence"
                              style={styles.image}
                              onClick={() => setPreview(img.url)}
                            />
                            <button
                              style={styles.smallDelete}
                              onClick={() =>
                                deleteImage(
                                  key,
                                  index,
                                  activeSection.title,
                                  text
                                )
                              }
                              type="button"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {item.pdf && (
                      <div style={styles.pdfBox}>
                        <div>
                          <strong>ملف PDF:</strong>{" "}
                          {item.pdf.original_filename || "ملف مرفق"}
                        </div>
                        <div style={styles.pdfActions}>
                          <a
                            href={item.pdf.url}
                            target="_blank"
                            rel="noreferrer"
                            style={styles.pdfLink}
                          >
                            فتح الملف
                          </a>
                          <button
                            style={styles.pdfDelete}
                            type="button"
                            onClick={() =>
                              deletePdf(key, activeSection.title, text)
                            }
                          >
                            حذف الملف
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={styles.counterRow}>
                      <span>
                        الصور: {imageCount} / {MAX_IMAGES}
                      </span>
                      <span>PDF: {item.pdf ? "مرفق" : "غير مرفق"}</span>
                    </div>
                  </div>

                  <div style={styles.actions}>
                    <button
                      type="button"
                      style={{
                        ...styles.uploadBtn,
                        opacity: isFull ? 0.5 : 1,
                        cursor: isFull ? "not-allowed" : "pointer",
                      }}
                      onClick={() => !isFull && openFilePicker(key)}
                      disabled={isFull}
                    >
                      تحميل صور
                    </button>

                    <button
                      type="button"
                      style={{
                        ...styles.cameraBtn,
                        opacity: isFull ? 0.5 : 1,
                        cursor: isFull ? "not-allowed" : "pointer",
                      }}
                      onClick={() => !isFull && openCameraPicker(key)}
                      disabled={isFull}
                    >
                      تصوير
                    </button>

                    <button
                      type="button"
                      style={styles.pdfBtn}
                      onClick={() => openPdfPicker(key)}
                    >
                      رفع PDF
                    </button>

                    <input
                      ref={(el) => (fileInputRefs.current[key] = el)}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) =>
                        handleImageUpload(e, key, activeSection.title, text)
                      }
                    />

                    <input
                      ref={(el) => (cameraInputRefs.current[key] = el)}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      multiple
                      hidden
                      onChange={(e) =>
                        handleImageUpload(e, key, activeSection.title, text)
                      }
                    />

                    <input
                      ref={(el) => (pdfInputRefs.current[key] = el)}
                      type="file"
                      accept="application/pdf"
                      hidden
                      onChange={(e) =>
                        handlePdfUpload(e, key, activeSection.title, text)
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="print-only" style={printStyles.wrapper}>
        <div style={printStyles.header}>
          <h1 style={printStyles.title}>تقرير تقييم الأداء الوظيفي</h1>
          <p style={printStyles.meta}>اسم المدرسة: {userInfo.schoolName}</p>
          <p style={printStyles.meta}>اسم المدير: {userInfo.managerName}</p>
          <p style={printStyles.meta}>تاريخ التقرير: {reportDate}</p>
        </div>

        {sections.map((section) => (
          <div key={section.title} style={printStyles.section}>
            <div
              style={{
                ...printStyles.sectionHeader,
                borderRight: `6px solid ${section.color}`,
              }}
            >
              <h2 style={printStyles.sectionTitle}>{section.title}</h2>
              <div style={printStyles.sectionMeta}>
                الوزن: {section.weight}% | عدد الشواهد:{" "}
                {section.evidences.length}
              </div>
            </div>

            {section.evidences.map((evidenceText, index) => {
              const key = buildEvidenceKey(section.title, index);
              const item = attachments[key] || { images: [], pdf: null };

              return (
                <div key={key} style={printStyles.evidenceBlock}>
                  <p style={printStyles.evidenceLabel}>الشاهد {index + 1}</p>
                  <p style={printStyles.evidenceText}>{evidenceText}</p>

                  {item.images?.length > 0 && (
                    <div style={printStyles.imagesRow}>
                      {item.images.map((img, imgIndex) => (
                        <img
                          key={imgIndex}
                          src={img.url}
                          alt="evidence"
                          style={printStyles.image}
                        />
                      ))}
                    </div>
                  )}

                  {item.pdf && (
                    <p style={printStyles.pdfText}>
                      ملف PDF مرفق: {item.pdf.original_filename || "ملف مرفق"}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {preview && (
        <div style={styles.modal} onClick={() => setPreview(null)}>
          <img src={preview} alt="preview" style={styles.previewImg} />
        </div>
      )}
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background:
      "radial-gradient(circle at top, rgba(59,130,246,0.08), transparent 20%), linear-gradient(180deg, #f7faff 0%, #eef4fb 100%)",
    direction: "rtl",
    fontFamily: "Tahoma, Arial, sans-serif",
  },
  container: {
    padding: 20,
  },
  headerCard: {
    background: "rgba(255,255,255,0.9)",
    border: "1px solid rgba(255,255,255,0.75)",
    borderRadius: 24,
    padding: 20,
    boxShadow: "0 16px 40px rgba(15, 23, 42, 0.06)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
    marginBottom: 18,
  },
  mainTitle: {
    margin: 0,
    color: "#0f172a",
    fontSize: 30,
  },
  subTitle: {
    marginTop: 10,
    marginBottom: 6,
    color: "#475569",
    fontSize: 16,
  },
  metaLine: {
    margin: 0,
    color: "#64748b",
    fontSize: 14,
  },
  topActions: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  actionPrimary: {
    background: "linear-gradient(135deg, #10b981, #059669)",
    color: "#fff",
    border: "none",
    borderRadius: 14,
    padding: "11px 16px",
    cursor: "pointer",
  },
  actionPrint: {
    background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
    color: "#fff",
    border: "none",
    borderRadius: 14,
    padding: "11px 16px",
    cursor: "pointer",
  },
  actionDanger: {
    background: "linear-gradient(135deg, #ef4444, #dc2626)",
    color: "#fff",
    border: "none",
    borderRadius: 14,
    padding: "11px 16px",
  },
  actionSecondary: {
    background: "#fff",
    color: "#0f172a",
    border: "1px solid #dbe3f0",
    borderRadius: 14,
    padding: "11px 16px",
    cursor: "pointer",
  },
  actionDark: {
    background: "#0f172a",
    color: "#fff",
    border: "none",
    borderRadius: 14,
    padding: "11px 16px",
    cursor: "pointer",
  },
  shareBox: {
    background: "#fff",
    borderRadius: 20,
    padding: 16,
    boxShadow: "0 10px 30px rgba(15,23,42,0.05)",
    marginBottom: 18,
  },
  shareInput: {
    width: "100%",
    padding: 12,
    marginTop: 10,
    borderRadius: 14,
    border: "1px solid #dbe3f0",
    boxSizing: "border-box",
  },
  searchWrap: {
    marginBottom: 18,
  },
  searchInput: {
    width: "100%",
    padding: 14,
    borderRadius: 18,
    border: "1px solid #dbe3f0",
    background: "#fff",
    boxSizing: "border-box",
    fontSize: 15,
  },
  loading: {
    color: "#334155",
    marginBottom: 12,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: 16,
  },
  card: {
    background: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    padding: 18,
    cursor: "pointer",
    boxShadow: "0 12px 32px rgba(15,23,42,0.06)",
  },
  cardHead: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  weightBadge: {
    minWidth: 58,
    textAlign: "center",
    color: "#fff",
    borderRadius: 999,
    padding: "6px 10px",
    fontSize: 13,
  },
  cardTitle: {
    margin: 0,
    color: "#0f172a",
    lineHeight: 1.8,
    fontSize: 17,
  },
  cardSub: {
    color: "#64748b",
    marginTop: 12,
    marginBottom: 0,
  },
  progressWrap: {
    marginTop: 14,
  },
  progressText: {
    marginBottom: 6,
    color: "#64748b",
    fontSize: 13,
  },
  progressBarBg: {
    height: 10,
    background: "#e2e8f0",
    borderRadius: 999,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 999,
  },
  progressPercent: {
    marginTop: 6,
    color: "#64748b",
    fontSize: 12,
  },
  details: {
    marginTop: 26,
    background: "rgba(255,255,255,0.94)",
    borderRadius: 24,
    padding: 22,
    boxShadow: "0 18px 42px rgba(15,23,42,0.07)",
  },
  detailsHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    marginBottom: 16,
  },
  sectionTitle: {
    margin: 0,
    color: "#0f172a",
    lineHeight: 1.8,
  },
  sectionMeta: {
    marginTop: 8,
    marginBottom: 0,
    color: "#64748b",
  },
  sectionPill: {
    color: "#fff",
    borderRadius: 999,
    padding: "8px 14px",
    fontSize: 13,
  },
  item: {
    display: "flex",
    justifyContent: "space-between",
    gap: 14,
    flexWrap: "wrap",
    padding: "16px 0",
    borderBottom: "1px solid #edf2f7",
  },
  itemBody: {
    flex: 1,
    minWidth: 260,
  },
  itemTopLine: {
    marginBottom: 8,
  },
  evidenceBadge: {
    display: "inline-block",
    padding: "6px 12px",
    borderRadius: 999,
    background: "#eef2ff",
    color: "#4338ca",
    fontSize: 13,
  },
  itemText: {
    margin: 0,
    lineHeight: 1.95,
    color: "#0f172a",
  },
  imageRow: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 12,
  },
  imageBox: {
    position: "relative",
  },
  image: {
    width: 88,
    height: 88,
    objectFit: "cover",
    borderRadius: 12,
    border: "1px solid #dbe3f0",
    cursor: "pointer",
  },
  smallDelete: {
    position: "absolute",
    top: -8,
    left: -8,
    width: 24,
    height: 24,
    borderRadius: "50%",
    border: "none",
    background: "#ef4444",
    color: "#fff",
    cursor: "pointer",
  },
  pdfBox: {
    marginTop: 12,
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    borderRadius: 14,
    padding: 12,
  },
  pdfActions: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 10,
  },
  pdfLink: {
    textDecoration: "none",
    color: "#ea580c",
    fontWeight: "bold",
  },
  pdfDelete: {
    border: "none",
    background: "#ef4444",
    color: "#fff",
    borderRadius: 10,
    padding: "8px 12px",
    cursor: "pointer",
  },
  counterRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
    marginTop: 12,
    color: "#64748b",
    fontSize: 13,
  },
  actions: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  uploadBtn: {
    background: "#0ea5e9",
    color: "#fff",
    border: "none",
    borderRadius: 12,
    padding: "10px 14px",
  },
  cameraBtn: {
    background: "#14b8a6",
    color: "#fff",
    border: "none",
    borderRadius: 12,
    padding: "10px 14px",
  },
  pdfBtn: {
    background: "#f59e0b",
    color: "#fff",
    border: "none",
    borderRadius: 12,
    padding: "10px 14px",
    cursor: "pointer",
  },
  modal: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.85)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 9999,
  },
  previewImg: {
    maxWidth: "92%",
    maxHeight: "92%",
    borderRadius: 16,
  },
};

const printCss = `
  .print-only {
    display: none;
  }

  @media print {
    .screen-only {
      display: none !important;
    }

    .print-only {
      display: block !important;
    }

    body {
      background: #fff !important;
      margin: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  }
`;

const printStyles = {
  wrapper: {
    padding: "24px",
    direction: "rtl",
    fontFamily: "Tahoma, Arial, sans-serif",
    color: "#111827",
    background: "#fff",
  },
  header: {
    borderBottom: "2px solid #0f172a",
    paddingBottom: 16,
    marginBottom: 20,
  },
  title: {
    margin: 0,
    fontSize: 28,
  },
  meta: {
    margin: "8px 0 0 0",
    fontSize: 15,
  },
  section: {
    marginBottom: 20,
    breakInside: "avoid",
  },
  sectionHeader: {
    background: "#f8fafc",
    padding: "12px 14px",
    marginBottom: 10,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 20,
  },
  sectionMeta: {
    marginTop: 6,
    color: "#475569",
  },
  evidenceBlock: {
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    breakInside: "avoid",
  },
  evidenceLabel: {
    margin: 0,
    color: "#334155",
    fontSize: 13,
  },
  evidenceText: {
    marginTop: 8,
    marginBottom: 10,
    lineHeight: 1.9,
  },
  imagesRow: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  image: {
    width: 120,
    height: 120,
    objectFit: "cover",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
  },
  pdfText: {
    marginTop: 10,
    color: "#b45309",
  },
};
