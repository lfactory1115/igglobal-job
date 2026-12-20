// 이력서 A4 인쇄/PDF 및 Word(.docx) 출력 시 선택 가능한 항목 정의와 상태 관리 헬퍼를 제공하는 모듈입니다.

// 마지막으로 선택한 임시 체크박스 상태를 브라우저에 기억하기 위한 로컬 스토리지 키입니다.
const LAST_SELECTION_STORAGE_KEY = "igglobal_resume_last_selected_fields_v1";

// 이력서 출력 항목을 화면에 그룹별로 표시하기 위한 메타데이터 목록입니다. (총 24개 개별 항목)
export const RESUME_FIELD_GROUPS = [
  {
    id: "basic",
    title: "기본 신상 정보",
    fields: [
      { key: "photo", label: "증명사진" },
      { key: "nameKo", label: "성명 (한글)" },
      { key: "nameEn", label: "성명 (영문)" },
      { key: "nationality", label: "국적" },
      { key: "birthDate", label: "생년월일" },
      { key: "gender", label: "성별" },
      { key: "height", label: "키" },
      { key: "weight", label: "몸무게" },
      { key: "maritalStatus", label: "결혼 상태" },
      { key: "familyInfo", label: "가족 사항" },
      { key: "visaType", label: "체류자격(비자)" },
      { key: "visaExpiry", label: "비자 만료일" },
      { key: "koreanLevel", label: "한국어 수준" },
      { key: "phone", label: "연락처" },
      { key: "email", label: "E-Mail" },
      { key: "address", label: "현 거주지" }
    ]
  },
  {
    id: "career",
    title: "학력 · 희망조건 · 경력 · 기타",
    fields: [
      { key: "educationHistory", label: "학력 사항" },
      { key: "education", label: "최종 학력" },
      { key: "desiredJob", label: "희망 직종" },
      { key: "desiredRegion", label: "희망 지역" },
      { key: "desiredSalary", label: "희망 급여" },
      { key: "careerEntries", label: "주요 경력 사항" },
      { key: "certificationEntries", label: "보유 자격증 및 면허" },
      { key: "selfIntro", label: "특기 및 소개" }
    ]
  }
];

// 모든 출력 항목의 고유 키 목록을 1차원 배열로 추출합니다.
export const RESUME_FIELD_KEYS = RESUME_FIELD_GROUPS.flatMap((group) =>
  group.fields.map((field) => field.key)
);

// 전체 항목이 모두 선택(true) 또는 모두 해제(false)된 상태 객체를 생성합니다.
export function createAllSelectedFields(isSelected = true) {
  const result = {};
  RESUME_FIELD_KEYS.forEach((key) => {
    result[key] = Boolean(isSelected);
  });
  return result;
}

// 외부에서 전달된 선택 객체를 24개 항목 boolean 맵으로 안전하게 정규화합니다.
// 객체가 없거나 특정 키가 누락된 경우 기존 전체 출력 동작과 호환되도록 true를 기본값으로 적용합니다.
export function normalizeSelectedFields(rawFields) {
  const normalized = {};
  const source = rawFields && typeof rawFields === "object" ? rawFields : null;
  RESUME_FIELD_KEYS.forEach((key) => {
    normalized[key] = source && key in source ? Boolean(source[key]) : true;
  });
  return normalized;
}

// 특정 항목이 출력 대상으로 선택되었는지 여부를 반환합니다.
export function isFieldSelected(selectedFields, key) {
  if (!selectedFields || typeof selectedFields !== "object") return true;
  return key in selectedFields ? Boolean(selectedFields[key]) : true;
}

// 현재 선택된 항목 개수를 계산합니다.
export function countSelectedFields(selectedFields) {
  const normalized = normalizeSelectedFields(selectedFields);
  return RESUME_FIELD_KEYS.reduce((count, key) => count + (normalized[key] ? 1 : 0), 0);
}

// 두 선택 상태 객체가 24개 항목 모두 동일한지 비교합니다.
export function areFieldSelectionsEqual(fieldsA, fieldsB) {
  const normA = normalizeSelectedFields(fieldsA);
  const normB = normalizeSelectedFields(fieldsB);
  return RESUME_FIELD_KEYS.every((key) => normA[key] === normB[key]);
}

// 브라우저 로컬 스토리지에 저장된 직전 선택 상태를 불러옵니다.
export function loadLastSelectedFields() {
  try {
    const raw = window.localStorage.getItem(LAST_SELECTION_STORAGE_KEY);
    if (!raw) return createAllSelectedFields(true);
    const parsed = JSON.parse(raw);
    return normalizeSelectedFields(parsed);
  } catch {
    return createAllSelectedFields(true);
  }
}

// 사용자가 마지막으로 조정한 선택 상태를 브라우저 로컬 스토리지에 저장합니다.
export function saveLastSelectedFields(selectedFields) {
  try {
    const normalized = normalizeSelectedFields(selectedFields);
    window.localStorage.setItem(LAST_SELECTION_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // 프라이빗 모드 등으로 로컬 스토리지 쓰기가 제한된 경우 무시합니다.
  }
}
