// 한국 채용 기업 전달용 A4 이력서 미리보기 및 PDF 인쇄 출력을 담당하는 모듈입니다.
import { escapeHtml } from "./utils.js?v=261220_1";
import { isFieldSelected } from "./resume-options.js?v=261220_1";

// 단일 항목이 선택된 경우 이스케이프된 값(미입력 시 "-")을, 선택 해제된 경우 완전 공백(&nbsp;)을 반환합니다.
function formatCellHtml(selectedFields, key, rawValue) {
  if (!isFieldSelected(selectedFields, key)) return "&nbsp;";
  return escapeHtml(rawValue) || "-";
}

// 복합 셀(키/몸무게)의 선택 상태에 따라 불필요한 구분 기호 없이 텍스트 또는 공백을 조합합니다.
function formatBodySizeHtml(worker, selectedFields) {
  const showHeight = isFieldSelected(selectedFields, "height");
  const showWeight = isFieldSelected(selectedFields, "weight");
  if (!showHeight && !showWeight) return "&nbsp;";

  if (showHeight && showWeight) {
    return worker.height || worker.weight
      ? `${worker.height ? `${escapeHtml(worker.height)}cm` : "-"} / ${worker.weight ? `${escapeHtml(worker.weight)}kg` : "-"}`
      : "-";
  }
  if (showHeight) {
    return worker.height ? `${escapeHtml(worker.height)}cm` : "-";
  }
  return worker.weight ? `${escapeHtml(worker.weight)}kg` : "-";
}

// 복합 셀(생년월일/성별)의 선택 상태에 따라 괄호 잔여 문자 없이 텍스트 또는 공백을 조합합니다.
function formatBirthGenderHtml(worker, selectedFields) {
  const showBirth = isFieldSelected(selectedFields, "birthDate");
  const showGender = isFieldSelected(selectedFields, "gender");
  if (!showBirth && !showGender) return "&nbsp;";

  if (showBirth && showGender) {
    return `${escapeHtml(worker.birthDate) || "-"} (${escapeHtml(worker.gender) || "-"})`;
  }
  if (showBirth) {
    return escapeHtml(worker.birthDate) || "-";
  }
  return escapeHtml(worker.gender) || "-";
}

// 복합 셀(체류자격/만료일)의 선택 상태에 따라 불필요한 만료 문구 없이 텍스트 또는 공백을 조합합니다.
function formatVisaHtml(worker, selectedFields) {
  const showVisaType = isFieldSelected(selectedFields, "visaType");
  const showVisaExpiry = isFieldSelected(selectedFields, "visaExpiry");
  if (!showVisaType && !showVisaExpiry) return "&nbsp;";

  if (showVisaType && showVisaExpiry) {
    return `${escapeHtml(worker.visaType) || "-"} (만료: ${escapeHtml(worker.visaExpiry) || "-"})`;
  }
  if (showVisaType) {
    return escapeHtml(worker.visaType) || "-";
  }
  return `만료: ${escapeHtml(worker.visaExpiry) || "-"}`;
}

// 선택 해제된 4열 표 섹션에 출력할 빈 공백 1행 HTML을 생성합니다.
const BLANK_FOUR_COL_ROW_HTML = `
  <tr>
    <td>&nbsp;</td>
    <td>&nbsp;</td>
    <td>&nbsp;</td>
    <td>&nbsp;</td>
  </tr>
`;

// 근로자 상세 정보와 출력 항목 선택 상태를 바탕으로 A4 이력서 HTML을 생성합니다.
export function buildResumeHtml(worker, selectedFields = null) {
  // 증명사진 미선택 시 '사진 없음' 문구 없이 빈 사진 테두리 칸만 유지합니다.
  const showPhoto = isFieldSelected(selectedFields, "photo");
  const photoHtml = !showPhoto
    ? ""
    : worker.photoUrl
      ? `<img src="${escapeHtml(worker.photoUrl)}" alt="증명사진" />`
      : `<span>사진 없음</span>`;

  const bodySizeText = formatBodySizeHtml(worker, selectedFields);
  const birthGenderText = formatBirthGenderHtml(worker, selectedFields);
  const visaText = formatVisaHtml(worker, selectedFields);

  const careerHtml = worker.careerHistory
    ? escapeHtml(worker.careerHistory).replace(/\n/g, "<br>")
    : "기재된 경력 사항이 없습니다.";

  const certsHtml = worker.certifications
    ? escapeHtml(worker.certifications).replace(/\n/g, "<br>")
    : "-";

  const introHtml = !isFieldSelected(selectedFields, "selfIntro")
    ? "&nbsp;"
    : worker.selfIntro
      ? escapeHtml(worker.selfIntro).replace(/\n/g, "<br>")
      : "-";

  // 학력 사항 배열(재학기간, 학교명, 전공, 소재지)을 A4 이력서 표 행으로 변환합니다.
  const eduList = Array.isArray(worker.educationHistory)
    ? worker.educationHistory.filter((item) => item && (item.period || item.school || item.major || item.location))
    : [];
  const eduRowsHtml = !isFieldSelected(selectedFields, "educationHistory")
    ? BLANK_FOUR_COL_ROW_HTML
    : eduList.length > 0
      ? eduList
          .map(
            (item) => `
            <tr>
              <td>${escapeHtml(item.period) || "-"}</td>
              <td>${escapeHtml(item.school) || "-"}</td>
              <td>${escapeHtml(item.major) || "-"}</td>
              <td>${escapeHtml(item.location) || "-"}</td>
            </tr>
          `
          )
          .join("")
      : `
        <tr>
          <td colspan="4" style="text-align: center; color: #64748b;">기재된 학력 사항이 없습니다.</td>
        </tr>
      `;

  // 주요 경력 사항 배열(근무회사, 근무기간, 부서/직책, 근무상태(퇴사이유))을 표 행으로 변환합니다.
  const careerList = Array.isArray(worker.careerEntries)
    ? worker.careerEntries.filter((item) => item && (item.company || item.period || item.role || item.statusReason))
    : [];
  const careerRowsHtml = !isFieldSelected(selectedFields, "careerEntries")
    ? BLANK_FOUR_COL_ROW_HTML
    : careerList.length > 0
      ? careerList
          .map(
            (item) => `
            <tr>
              <td>${escapeHtml(item.company) || "-"}</td>
              <td>${escapeHtml(item.period) || "-"}</td>
              <td>${escapeHtml(item.role) || "-"}</td>
              <td>${escapeHtml(item.statusReason) || "-"}</td>
            </tr>
          `
          )
          .join("")
      : worker.careerHistory
        ? `<tr><td colspan="4" style="line-height: 1.65;">${careerHtml}</td></tr>`
        : `<tr><td colspan="4" style="text-align: center; color: #64748b;">기재된 경력 사항이 없습니다.</td></tr>`;

  // 보유 자격증 및 면허 배열(자격 종류, 발급 기관, 취득 일자, 기타 사항)을 표 행으로 변환합니다.
  const certList = Array.isArray(worker.certificationEntries)
    ? worker.certificationEntries.filter((item) => item && (item.type || item.issuer || item.acquiredDate || item.note))
    : [];
  const certRowsHtml = !isFieldSelected(selectedFields, "certificationEntries")
    ? BLANK_FOUR_COL_ROW_HTML
    : certList.length > 0
      ? certList
          .map(
            (item) => `
            <tr>
              <td>${escapeHtml(item.type) || "-"}</td>
              <td>${escapeHtml(item.issuer) || "-"}</td>
              <td>${escapeHtml(item.acquiredDate) || "-"}</td>
              <td>${escapeHtml(item.note) || "-"}</td>
            </tr>
          `
          )
          .join("")
      : worker.certifications
        ? `<tr><td colspan="4" style="line-height: 1.65;">${certsHtml}</td></tr>`
        : `<tr><td colspan="4" style="text-align: center; color: #64748b;">기재된 자격증 및 면허가 없습니다.</td></tr>`;

  return `
    <div class="resume-preview-paper">
      <h2 class="resume-title">이 력 서</h2>

      <div class="resume-top-grid">
        <div class="resume-photo-box">${photoHtml}</div>
        <table class="resume-table" style="margin-bottom: 0;">
          <!-- 항목명 셀(18%)을 줄이고 입력 내용 셀(32%)을 넓혀 긴 날짜·비자 정보가 한 줄로 표시되도록 합니다. -->
          <colgroup>
            <col style="width: 18%;" />
            <col style="width: 32%;" />
            <col style="width: 18%;" />
            <col style="width: 32%;" />
          </colgroup>
          <tbody>
            <tr>
              <th>성명 (한글)</th>
              <td>${formatCellHtml(selectedFields, "nameKo", worker.nameKo)}</td>
              <th>성명 (영문)</th>
              <td>${formatCellHtml(selectedFields, "nameEn", worker.nameEn)}</td>
            </tr>
            <tr>
              <th>국적</th>
              <td>${formatCellHtml(selectedFields, "nationality", worker.nationality)}</td>
              <th>생년월일/성별</th>
              <td>${birthGenderText}</td>
            </tr>
            <tr>
              <th>키 / 몸무게</th>
              <td>${bodySizeText}</td>
              <th>결혼 상태</th>
              <td>${formatCellHtml(selectedFields, "maritalStatus", worker.maritalStatus)}</td>
            </tr>
            <tr>
              <th>가족 사항</th>
              <td colspan="3">${formatCellHtml(selectedFields, "familyInfo", worker.familyInfo)}</td>
            </tr>
            <tr>
              <th>체류자격(비자)</th>
              <td>${visaText}</td>
              <th>한국어 수준</th>
              <td>${formatCellHtml(selectedFields, "koreanLevel", worker.koreanLevel)}</td>
            </tr>
            <tr>
              <th>연락처</th>
              <td>${formatCellHtml(selectedFields, "phone", worker.phone)}</td>
              <th>E-Mail</th>
              <td>${formatCellHtml(selectedFields, "email", worker.email)}</td>
            </tr>
            <tr>
              <th>현 거주지</th>
              <td colspan="3">${formatCellHtml(selectedFields, "address", worker.address)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="resume-section-heading">학력 사항</h3>
      <table class="resume-table">
        <thead>
          <tr>
            <th style="width: 24%;">재학기간</th>
            <th style="width: 28%;">학교명</th>
            <th style="width: 24%;">전공</th>
            <th style="width: 24%;">소재지</th>
          </tr>
        </thead>
        <tbody>
          ${eduRowsHtml}
        </tbody>
      </table>

      <h3 class="resume-section-heading">최종 학력 및 희망 근무 조건</h3>
      <table class="resume-table">
        <!-- 하단 2열 키-값 표도 항목명(16%)과 입력 내용(34%) 비율로 통일해 가독성을 높입니다. -->
        <colgroup>
          <col style="width: 16%;" />
          <col style="width: 34%;" />
          <col style="width: 16%;" />
          <col style="width: 34%;" />
        </colgroup>
        <tbody>
          <tr>
            <th>최종 학력</th>
            <td>${formatCellHtml(selectedFields, "education", worker.education)}</td>
            <th>희망 직종</th>
            <td>${formatCellHtml(selectedFields, "desiredJob", worker.desiredJob)}</td>
          </tr>
          <tr>
            <th>희망 지역</th>
            <td>${formatCellHtml(selectedFields, "desiredRegion", worker.desiredRegion)}</td>
            <th>희망 급여</th>
            <td>${formatCellHtml(selectedFields, "desiredSalary", worker.desiredSalary)}</td>
          </tr>
        </tbody>
      </table>

      <h3 class="resume-section-heading">주요 경력 사항</h3>
      <table class="resume-table">
        <thead>
          <tr>
            <th style="width: 26%;">근무회사</th>
            <th style="width: 24%;">근무기간</th>
            <th style="width: 24%;">부서/직책</th>
            <th style="width: 26%;">근무상태(퇴사이유)</th>
          </tr>
        </thead>
        <tbody>
          ${careerRowsHtml}
        </tbody>
      </table>

      <h3 class="resume-section-heading">보유 자격증 및 면허</h3>
      <table class="resume-table">
        <thead>
          <tr>
            <th style="width: 26%;">자격 종류</th>
            <th style="width: 26%;">발급 기관</th>
            <th style="width: 20%;">취득 일자</th>
            <th style="width: 28%;">기타 사항</th>
          </tr>
        </thead>
        <tbody>
          ${certRowsHtml}
        </tbody>
      </table>

      <h3 class="resume-section-heading">특기 및 소개</h3>
      <table class="resume-table">
        <tbody>
          <tr>
            <td style="line-height: 1.65;">${introHtml}</td>
          </tr>
        </tbody>
      </table>

      <p style="margin-top: 24px; text-align: right; font-size: 12px; color: #64748b;">
        IG Global Job 인력관리 시스템 출력본 · 출력일: ${new Date().toISOString().slice(0, 10)}
      </p>
    </div>
  `;
}

// 인쇄 전용 영역에 이력서를 렌더링한 뒤 브라우저 인쇄(PDF 저장 포함) 대화상자를 엽니다.
export function printWorkerResume(worker, selectedFields = null) {
  const printArea = document.getElementById("print-resume-area");
  if (!printArea) return;
  printArea.innerHTML = buildResumeHtml(worker, selectedFields);
  window.print();
}

// 등록된 서류 사본 이미지만 선별하여 A4 인쇄용 HTML을 생성합니다.
export function buildDocumentsHtml(worker, docs) {
  const docDefinitions = [
    { key: "photoUrl", label: "증명사진" },
    { key: "passportImageUrl", label: "여권 사본" },
    { key: "arcFrontUrl", label: "외국인등록증 (앞면)" },
    { key: "arcBackUrl", label: "외국인등록증 (뒷면)" }
  ];

  // 실제 이미지가 등록된 항목만 필터링합니다.
  const registeredDocs = docDefinitions.filter(({ key }) => Boolean(docs?.[key]));

  const cardsHtml = registeredDocs
    .map(
      ({ key, label }) => `
      <div class="doc-print-card">
        <div class="doc-print-card-header">${escapeHtml(label)}</div>
        <div class="doc-print-img-wrap">
          <img src="${escapeHtml(docs[key])}" alt="${escapeHtml(label)}" />
        </div>
      </div>
    `
    )
    .join("");

  const displayName = [worker.nameKo, worker.nameEn].filter(Boolean).join(" / ") || "-";

  return `
    <div class="resume-preview-paper">
      <h2 class="resume-title" style="letter-spacing: 0.14em;">근로자 서류 사본</h2>

      <table class="resume-table" style="margin-bottom: 16px;">
        <colgroup>
          <col style="width: 16%;" />
          <col style="width: 34%;" />
          <col style="width: 16%;" />
          <col style="width: 34%;" />
        </colgroup>
        <tbody>
          <tr>
            <th>성명</th>
            <td>${escapeHtml(displayName)}</td>
            <th>국적</th>
            <td>${escapeHtml(worker.nationality) || "-"}</td>
          </tr>
          <tr>
            <th>비자 종류</th>
            <td>${escapeHtml(worker.visaType) || "-"}</td>
            <th>등록 서류</th>
            <td>총 ${registeredDocs.length}건</td>
          </tr>
        </tbody>
      </table>

      <div class="doc-print-list">
        ${cardsHtml}
      </div>

      <p style="margin-top: 24px; text-align: right; font-size: 12px; color: #64748b;">
        IG Global Job 인력관리 시스템 출력본 · 출력일: ${new Date().toISOString().slice(0, 10)}
      </p>
    </div>
  `;
}

// 등록된 서류 이미지만 인쇄 전용 영역에 렌더링한 뒤 브라우저 인쇄(PDF 저장 포함) 대화상자를 엽니다.
export function printWorkerDocuments(worker, docs) {
  const printArea = document.getElementById("print-resume-area");
  if (!printArea) return;
  printArea.innerHTML = buildDocumentsHtml(worker, docs);
  window.print();
}
