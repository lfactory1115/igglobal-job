// Word(.docx) 이력서 양식 파일을 브라우저에서 직접 파싱하여 근로자 등록 폼 데이터로 변환하는 모듈입니다.
import {
  VISA_TYPES,
  KOREAN_LEVELS,
  MARITAL_STATUSES,
  compressImageFile
} from "./utils.js?v=261208_3";

// WordprocessingML XML 네임스페이스 상수입니다.
const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

// 라벨 비교 시 공백과 특수문자를 제거해 소문자로 정규화합니다.
function normalizeLabel(text) {
  return String(text || "")
    .replace(/\s+/g, "")
    .replace(/[()（）:/·\-_]/g, "")
    .toLowerCase();
}

// 빈 값 또는 '-' 대시 기호만 있는 플레이스홀더 텍스트인지 확인합니다.
function cleanCellValue(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed === "–") {
    return "";
  }
  return trimmed;
}

// XML 셀(<w:tc>) 내부의 모든 문단과 텍스트 노드를 줄바꿈을 유지하며 추출합니다.
function extractCellText(tcNode) {
  const paragraphs = Array.from(tcNode.getElementsByTagNameNS(W_NS, "p"));
  if (paragraphs.length === 0) {
    return (tcNode.textContent || "").trim();
  }

  const lines = paragraphs.map((pNode) => {
    let line = "";
    const walker = (node) => {
      if (node.nodeType !== 1) return;
      if (node.namespaceURI === W_NS && node.localName === "t") {
        line += node.textContent || "";
        return;
      }
      if (node.namespaceURI === W_NS && (node.localName === "br" || node.localName === "cr")) {
        line += "\n";
        return;
      }
      if (node.namespaceURI === W_NS && node.localName === "tab") {
        line += " ";
        return;
      }
      for (const child of node.childNodes) {
        walker(child);
      }
    };
    walker(pNode);
    return line.trim();
  });

  return lines.filter((l, idx) => l !== "" || (idx > 0 && idx < lines.length - 1)).join("\n").trim();
}

// 날짜 문자열(YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD 등)을 input[type="date"] 표준 형식(YYYY-MM-DD)으로 추출합니다.
function extractIsoDate(text) {
  const match = String(text || "").match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (!match) return "";
  const year = match[1];
  const month = String(Number(match[2])).padStart(2, "0");
  const day = String(Number(match[3])).padStart(2, "0");
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) {
    return "";
  }
  return `${year}-${month}-${day}`;
}

// 한글 성명을 성(last)과 이름(first)으로 분리합니다.
function splitKoreanName(fullName) {
  const trimmed = cleanCellValue(fullName);
  if (!trimmed) return { last: "", first: "" };

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return { last: parts[0], first: parts.slice(1).join(" ") };
  }

  // 공백 없이 2~4자 한글로 입력된 경우 첫 글자를 성으로 분리합니다.
  if (/^[가-힣]{2,4}$/.test(trimmed)) {
    return { last: trimmed.slice(0, 1), first: trimmed.slice(1) };
  }

  return { last: trimmed, first: "" };
}

// 영문 성명을 성(last)과 이름(first)으로 분리합니다.
function splitEnglishName(fullName) {
  const trimmed = cleanCellValue(fullName);
  if (!trimmed) return { last: "", first: "" };

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return { last: parts[0], first: parts.slice(1).join(" ") };
  }
  return { last: trimmed, first: "" };
}

// '생년월일/성별' 통합 텍스트에서 생년월일과 성별을 분리 추출합니다.
function parseBirthAndGender(text) {
  const raw = cleanCellValue(text);
  const birthDate = extractIsoDate(raw);
  let gender = "";

  if (/여성|여자|\(여\)|\/\s*여\b|female|\bf\b/i.test(raw)) {
    gender = "여성";
  } else if (/남성|남자|\(남\)|\/\s*남\b|male|\bm\b/i.test(raw)) {
    gender = "남성";
  }

  return { birthDate, gender };
}

// '키 / 몸무게' 텍스트(예: '171cm / 63kg')에서 키와 몸무게 숫자를 각각 추출합니다.
function parseHeightAndWeight(text) {
  const raw = cleanCellValue(text);
  if (!raw) return { height: "", weight: "" };

  const cmMatch = raw.match(/(\d+(?:\.\d+)?)\s*cm/i);
  const kgMatch = raw.match(/(\d+(?:\.\d+)?)\s*kg/i);
  if (cmMatch || kgMatch) {
    return {
      height: cmMatch ? cmMatch[1] : "",
      weight: kgMatch ? kgMatch[1] : ""
    };
  }

  const numbers = raw.match(/\d+(?:\.\d+)?/g) || [];
  return {
    height: numbers[0] || "",
    weight: numbers[1] || ""
  };
}

// '체류자격(비자)' 텍스트(예: 'D-2-3 (만료: 2027-02-16)')에서 비자 코드와 만료일을 분리 추출합니다.
function parseVisaInfo(text) {
  const raw = cleanCellValue(text);
  if (!raw) return { visaType: "", visaExpiry: "" };

  const visaExpiry = extractIsoDate(raw);
  const upper = raw.toUpperCase();

  // 긴 코드(E-7-4R, D-2-3 등)부터 우선 비교하여 부분 일치 오탐을 방지합니다.
  const sortedCodes = [...VISA_TYPES]
    .map((v) => v.code)
    .filter((code) => code !== "기타")
    .sort((a, b) => b.length - a.length);

  let visaType = "";
  for (const code of sortedCodes) {
    if (upper.includes(code.toUpperCase())) {
      visaType = code;
      break;
    }
  }
  if (!visaType && raw.includes("기타")) {
    visaType = "기타";
  }

  return { visaType, visaExpiry };
}

// 한국어 수준 텍스트를 시스템 선택 옵션(TOPIK 1~6급, 사회통합 1~6급)에 매칭합니다.
function matchKoreanLevel(text) {
  const raw = cleanCellValue(text);
  if (!raw) return "";

  const normalized = raw.replace(/토픽/g, "TOPIK").replace(/\s+/g, "").toUpperCase();
  for (const level of KOREAN_LEVELS) {
    if (normalized.includes(level.replace(/\s+/g, "").toUpperCase())) {
      return level;
    }
  }
  return "";
}

// 결혼 상태 텍스트를 시스템 선택 옵션(미혼, 기혼, 이혼, 기타)에 매칭합니다.
function matchMaritalStatus(text) {
  const raw = cleanCellValue(text);
  if (!raw) return "";

  for (const status of MARITAL_STATUSES) {
    if (raw.includes(status)) return status;
  }
  if (/싱글|single/i.test(raw)) return "미혼";
  if (/married/i.test(raw)) return "기혼";
  return "";
}

// 표 행 목록을 2차원 문자열 배열로 변환합니다.
function parseTableMatrix(tblNode) {
  const rows = [];
  for (const child of tblNode.childNodes) {
    if (child.nodeType === 1 && child.namespaceURI === W_NS && child.localName === "tr") {
      const cells = [];
      for (const tc of child.childNodes) {
        if (tc.nodeType === 1 && tc.namespaceURI === W_NS && tc.localName === "tc") {
          cells.push(extractCellText(tc));
        }
      }
      rows.push(cells);
    }
  }
  return rows;
}

// Word(.docx) 내부의 word/media/ 폴더에서 첫 번째 증명사진 이미지를 추출해 압축 Data URL로 변환합니다.
async function extractPhotoFromZip(zip) {
  const imageEntries = Object.values(zip.files).filter(
    (entry) => !entry.dir && /^word\/media\/.+\.(jpe?g|png|webp|gif|bmp)$/i.test(entry.name)
  );
  if (imageEntries.length === 0) return "";

  // 파일명 순으로 첫 번째 이미지를 증명사진으로 사용합니다.
  imageEntries.sort((a, b) => a.name.localeCompare(b.name));
  const target = imageEntries[0];
  const ext = target.name.split(".").pop().toLowerCase();
  const mimeMap = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp"
  };
  const mimeType = mimeMap[ext] || "image/jpeg";
  const blob = await target.async("blob");
  const file = new File([blob], target.name.split("/").pop() || "photo.jpg", { type: mimeType });

  const compressed = await compressImageFile(file);
  return compressed.dataUrl || "";
}

// 라벨-값 쌍 매핑 테이블 정의입니다.
const LABEL_KEY_MAP = {
  성명한글: "nameKo",
  한글성명: "nameKo",
  성명영문: "nameEn",
  영문성명: "nameEn",
  국적: "nationality",
  생년월일성별: "birthGender",
  키몸무게: "heightWeight",
  결혼상태: "maritalStatus",
  가족사항: "familyInfo",
  체류자격비자: "visaInfo",
  비자종류: "visaInfo",
  한국어수준: "koreanLevel",
  연락처: "phone",
  국내연락처: "phone",
  email: "email",
  이메일: "email",
  현거주지: "address",
  국내거주지주소: "address",
  최종학력: "education",
  희망직종: "desiredJob",
  희망지역: "desiredRegion",
  희망근무지역: "desiredRegion",
  희망급여: "desiredSalary"
};

// Word(.docx) 파일 객체를 스캔하여 근로자 폼 자동 입력용 구조화 데이터를 반환합니다.
export async function scanResumeDocx(file) {
  if (!file) {
    throw new Error("선택된 파일이 없습니다.");
  }
  if (!/\.docx$/i.test(file.name)) {
    throw new Error("Word(.docx) 형식의 이력서 파일만 스캔할 수 있습니다.");
  }
  if (typeof window.JSZip !== "function") {
    throw new Error("문서 스캔 라이브러리(JSZip)를 불러오지 못했습니다. 페이지를 새로고침해 주세요.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const zip = await window.JSZip.loadAsync(arrayBuffer);

  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("올바른 Word(.docx) 문서 구조가 아닙니다.");
  }

  const xmlString = await docXmlFile.async("string");
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, "application/xml");
  if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("문서 XML을 해석하는 중 오류가 발생했습니다.");
  }

  const rawFields = {};
  const educationHistory = [];
  const careerEntries = [];
  const certificationEntries = [];
  let selfIntro = "";

  const tables = Array.from(xmlDoc.getElementsByTagNameNS(W_NS, "tbl"));
  tables.forEach((tblNode) => {
    const matrix = parseTableMatrix(tblNode);
    if (matrix.length === 0) return;

    const firstRowNorm = matrix[0].map((cell) => normalizeLabel(cell));

    // 1) 학력 사항 표 판별 (재학기간 · 학교명 · 전공 · 소재지)
    if (firstRowNorm.includes("재학기간") && firstRowNorm.includes("학교명")) {
      matrix.slice(1).forEach((row) => {
        const entry = {
          period: cleanCellValue(row[0]),
          school: cleanCellValue(row[1]),
          major: cleanCellValue(row[2]),
          location: cleanCellValue(row[3])
        };
        if (Object.values(entry).some(Boolean)) {
          educationHistory.push(entry);
        }
      });
      return;
    }

    // 2) 주요 경력 사항 표 판별 (근무회사 · 근무기간 · 부서/직책 · 근무상태(퇴사이유))
    if (firstRowNorm.includes("근무회사") && firstRowNorm.includes("근무기간")) {
      matrix.slice(1).forEach((row) => {
        const entry = {
          company: cleanCellValue(row[0]),
          period: cleanCellValue(row[1]),
          role: cleanCellValue(row[2]),
          statusReason: cleanCellValue(row[3])
        };
        if (Object.values(entry).some(Boolean)) {
          careerEntries.push(entry);
        }
      });
      return;
    }

    // 3) 보유 자격증 및 면허 표 판별 (자격 종류 · 발급 기관 · 취득 일자 · 기타 사항)
    if (firstRowNorm.includes("자격종류") && firstRowNorm.includes("발급기관")) {
      matrix.slice(1).forEach((row) => {
        const entry = {
          type: cleanCellValue(row[0]),
          issuer: cleanCellValue(row[1]),
          acquiredDate: cleanCellValue(row[2]),
          note: cleanCellValue(row[3])
        };
        if (Object.values(entry).some(Boolean)) {
          certificationEntries.push(entry);
        }
      });
      return;
    }

    // 4) 라벨-값 쌍 기반 표(기본 신상 정보, 최종 학력 및 희망 근무 조건) 추출
    let matchedAnyLabel = false;
    matrix.forEach((row) => {
      for (let i = 0; i < row.length - 1; i += 1) {
        const norm = normalizeLabel(row[i]);
        const fieldKey = LABEL_KEY_MAP[norm];
        if (fieldKey) {
          matchedAnyLabel = true;
          const val = cleanCellValue(row[i + 1]);
          if (val) {
            rawFields[fieldKey] = val;
          }
          i += 1;
        }
      }
    });

    // 5) 라벨 표가 아닌 단일 셀 박스 표는 '특기 및 소개'로 추출합니다.
    if (!matchedAnyLabel && matrix.length === 1 && matrix[0].length === 1) {
      const introText = cleanCellValue(matrix[0][0]);
      if (introText) {
        selfIntro = selfIntro ? `${selfIntro}\n${introText}` : introText;
      }
    }
  });

  // 복합 문자열 필드를 폼 입력 규격에 맞게 세분화합니다.
  const koName = splitKoreanName(rawFields.nameKo);
  const enName = splitEnglishName(rawFields.nameEn);
  const { birthDate, gender } = parseBirthAndGender(rawFields.birthGender);
  const { height, weight } = parseHeightAndWeight(rawFields.heightWeight);
  const { visaType, visaExpiry } = parseVisaInfo(rawFields.visaInfo);
  const koreanLevel = matchKoreanLevel(rawFields.koreanLevel);
  const maritalStatus = matchMaritalStatus(rawFields.maritalStatus);

  // 문서 내 삽입된 증명사진이 있으면 추출·압축합니다.
  let photoUrl = "";
  try {
    photoUrl = await extractPhotoFromZip(zip);
  } catch (err) {
    console.warn("이력서 내 증명사진 추출 생략:", err);
  }

  return {
    fields: {
      nameKoLast: koName.last,
      nameKoFirst: koName.first,
      nameEnLast: enName.last,
      nameEnFirst: enName.first,
      nationality: rawFields.nationality || "",
      birthDate,
      gender,
      height,
      weight,
      maritalStatus,
      familyInfo: rawFields.familyInfo || "",
      phone: rawFields.phone || "",
      email: rawFields.email || "",
      koreanLevel,
      address: rawFields.address || "",
      visaType,
      visaExpiry,
      education: rawFields.education || "",
      desiredJob: rawFields.desiredJob || "",
      desiredRegion: rawFields.desiredRegion || "",
      desiredSalary: rawFields.desiredSalary || "",
      selfIntro
    },
    educationHistory,
    careerEntries,
    certificationEntries,
    photoUrl
  };
}
