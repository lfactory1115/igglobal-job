// 실무에서 사용하는 한국 체류자격(비자) 코드 목록을 지정된 우선순위에 따라 정의합니다.
export const VISA_TYPES = [
  { code: "D-4", label: "D-4 (일반연수)" },
  { code: "D-2", label: "D-2 (학사)" },
  { code: "D-2-3", label: "D-2-3 (석사)" },
  { code: "D-10", label: "D-10 (구직)" },
  { code: "E-7-1", label: "E-7-1 (특정활동)" },
  { code: "E-7-2", label: "E-7-2" },
  { code: "E-7-3", label: "E-7-3" },
  { code: "E-7-4", label: "E-7-4" },
  { code: "E-7-4R", label: "E-7-4R" },
  { code: "E-9", label: "E-9 (비전문)" },
  { code: "F-2-R", label: "F-2-R (거주/인구소멸)" },
  { code: "F-2", label: "F-2" },
  { code: "F-4", label: "F-4" },
  { code: "F-5", label: "F-5" },
  { code: "F-6", label: "F-6" },
  { code: "기타", label: "기타체류자격" }
];

// 근로자 취업 진행 상태 옵션과 UI 배지 스타일을 매핑합니다.
export const WORKER_STATUSES = [
  { value: "구직대기", label: "구직 대기", badge: "info" },
  { value: "면접진행", label: "면접 진행", badge: "warning" },
  { value: "취업확정", label: "취업 확정", badge: "info" },
  { value: "근무중", label: "근무 중", badge: "success" },
  { value: "계약만료", label: "계약 만료/이직", badge: "neutral" },
  { value: "출국", label: "출국", badge: "neutral" }
];

// 한국어 의사소통 및 자격 수준(TOPIK 1~6급, 사회통합 1~6급) 선택 옵션 목록입니다.
export const KOREAN_LEVELS = [
  "TOPIK 1급",
  "TOPIK 2급",
  "TOPIK 3급",
  "TOPIK 4급",
  "TOPIK 5급",
  "TOPIK 6급",
  "사회통합 1급",
  "사회통합 2급",
  "사회통합 3급",
  "사회통합 4급",
  "사회통합 5급",
  "사회통합 6급"
];

// 근로자 배치 직무/부서 선택 옵션 목록입니다.
export const JOB_ROLES = [
  "MCT",
  "CNC",
  "용접",
  "사출",
  "단순생산"
];

// 근로자 결혼 상태 선택 옵션 목록입니다.
export const MARITAL_STATUSES = [
  "미혼",
  "기혼",
  "이혼",
  "기타"
];

// XSS 방지를 위해 HTML 특수문자를 안전하게 이스케이프합니다.
export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// YYYY-MM-DD 문자열과 오늘 날짜(로컬 기준) 간의 남은 일수(D-Day)를 계산합니다.
export function calculateDDay(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split("-");
  if (parts.length !== 3) return null;

  const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

// D-Day 수치를 바탕으로 긴급도 상태, 라벨, 배지 클래스를 반환합니다.
export function getExpiryInfo(dateStr) {
  const days = calculateDDay(dateStr);
  if (days === null) {
    return { days: null, level: "none", label: "미입력", badgeClass: "pill-neutral" };
  }
  if (days < 0) {
    return { days, level: "expired", label: `만료 (${Math.abs(days)}일 경과)`, badgeClass: "pill-danger" };
  }
  if (days === 0) {
    return { days, level: "danger", label: "오늘 만료 (D-Day)", badgeClass: "pill-danger" };
  }
  if (days <= 30) {
    return { days, level: "danger", label: `D-${days}`, badgeClass: "pill-danger" };
  }
  if (days <= 90) {
    return { days, level: "warning", label: `D-${days}`, badgeClass: "pill-warning" };
  }
  return { days, level: "ok", label: `D-${days}`, badgeClass: "pill-success" };
}

// 비자, 여권, 외국인등록증 중 가장 임박한 만료 정보를 찾아 반환합니다.
export function getMostUrgentExpiry(worker) {
  const targets = [
    { type: "비자", date: worker.visaExpiry },
    { type: "여권", date: worker.passportExpiry },
    { type: "등록증", date: worker.arcExpiry }
  ];

  let urgent = null;
  for (const item of targets) {
    const info = getExpiryInfo(item.date);
    if (info.days === null) continue;
    if (!urgent || info.days < urgent.days) {
      urgent = { ...info, type: item.type, date: item.date };
    }
  }
  return urgent;
}

// 목록 화면에서 개인정보 보호를 위해 외국인등록번호 뒷자리를 마스킹합니다.
export function maskArcNumber(arcNumber) {
  if (!arcNumber) return "-";
  const cleaned = String(arcNumber).trim();
  if (cleaned.length <= 7) return cleaned;
  return `${cleaned.slice(0, 8)}******`;
}

// 목록 화면에서 여권번호 일부를 마스킹합니다.
export function maskPassportNumber(passportNumber) {
  if (!passportNumber) return "-";
  const cleaned = String(passportNumber).trim();
  if (cleaned.length <= 4) return cleaned;
  return `${cleaned.slice(0, 3)}****${cleaned.slice(-2)}`;
}

// 근로자 상태 값에 맞는 배지 HTML 클래스를 반환합니다.
export function getStatusBadgeClass(statusValue) {
  const found = WORKER_STATUSES.find((item) => item.value === statusValue);
  return found ? `pill-${found.badge}` : "pill-neutral";
}

// Spark 무료 요금제 준수를 위해 브라우저에서 이미지를 자동 리사이징·압축하여 Data URL로 변환합니다.
export function compressImageFile(file, maxWidth = 1000, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("이미지 파일(JPG, PNG, WebP)만 업로드할 수 있습니다."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("이미지 파일을 읽지 못했습니다."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("유효한 이미지 형식이 아닙니다."));
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);

        // Firestore 문서당 1MB 제한을 넘지 않도록 안전 상한(450KB)을 검사합니다.
        if (approxBytes > 450 * 1024) {
          const smallerUrl = canvas.toDataURL("image/jpeg", 0.52);
          resolve({
            dataUrl: smallerUrl,
            sizeKB: Math.round((smallerUrl.length * 3) / 4 / 1024)
          });
          return;
        }

        resolve({
          dataUrl,
          sizeKB: Math.round(approxBytes / 1024)
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// 필터링된 근로자 목록을 UTF-8 BOM이 포함된 CSV(엑셀 호환) 파일로 내려받습니다.
export function exportWorkersToCsv(workers) {
  const headers = [
    "한글성명",
    "영문성명",
    "국적",
    "생년월일",
    "성별",
    "키(cm)",
    "몸무게(kg)",
    "결혼상태",
    "가족사항",
    "연락처",
    "E-Mail",
    "진행상태",
    "체류자격(비자)",
    "비자만료일",
    "여권번호",
    "여권만료일",
    "외국인등록번호",
    "등록증만료일",
    "취업기업",
    "담당직무",
    "입사일",
    "한국어수준",
    "최종학력",
    "학력사항",
    "주요경력",
    "보유자격증",
    "거주지주소"
  ];

  const escapeCsvCell = (val) => {
    const text = val === null || val === undefined ? "" : String(val);
    return `"${text.replace(/"/g, '""')}"`;
  };

  // 구조화된 배열 항목(학력/경력/자격증)을 CSV 셀에 담기 좋은 요약 문자열로 변환합니다.
  const formatEntryList = (list, keys, fallbackText = "") => {
    if (Array.isArray(list) && list.length > 0) {
      const formatted = list
        .map((item) => keys.map((k) => item?.[k]).filter(Boolean).join(" / "))
        .filter(Boolean)
        .join("; ");
      if (formatted) return formatted;
    }
    return fallbackText || "";
  };

  const rows = workers.map((w) => [
    w.nameKo,
    w.nameEn,
    w.nationality,
    w.birthDate,
    w.gender,
    w.height,
    w.weight,
    w.maritalStatus,
    w.familyInfo,
    w.phone,
    w.email,
    w.status,
    w.visaType,
    w.visaExpiry,
    w.passportNumber,
    w.passportExpiry,
    w.arcNumber,
    w.arcExpiry,
    w.companyName,
    w.jobRole,
    w.hireDate,
    w.koreanLevel,
    w.education,
    formatEntryList(w.educationHistory, ["period", "school", "major", "location"]),
    formatEntryList(w.careerEntries, ["company", "period", "role", "statusReason"], w.careerHistory),
    formatEntryList(w.certificationEntries, ["type", "issuer", "acquiredDate", "note"], w.certifications),
    w.address
  ].map(escapeCsvCell).join(","));

  const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `igglobal-job-근로자명단-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
