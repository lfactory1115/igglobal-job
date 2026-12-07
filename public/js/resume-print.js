// 한국 채용 기업 전달용 A4 이력서 미리보기 및 PDF 인쇄 출력을 담당하는 모듈입니다.
import { escapeHtml } from "./utils.js?v=261207_10";

// 근로자 상세 정보를 바탕으로 깔끔한 A4 이력서 HTML을 생성합니다.
export function buildResumeHtml(worker) {
  const photoHtml = worker.photoUrl
    ? `<img src="${escapeHtml(worker.photoUrl)}" alt="증명사진" />`
    : `<span>사진 없음</span>`;

  // 키와 몸무게 입력값이 있을 경우 단위(cm, kg)를 붙여 보기 좋게 조합합니다.
  const bodySizeText =
    worker.height || worker.weight
      ? `${worker.height ? `${escapeHtml(worker.height)}cm` : "-"} / ${worker.weight ? `${escapeHtml(worker.weight)}kg` : "-"}`
      : "-";

  const careerHtml = worker.careerHistory
    ? escapeHtml(worker.careerHistory).replace(/\n/g, "<br>")
    : "기재된 경력 사항이 없습니다.";

  const certsHtml = worker.certifications
    ? escapeHtml(worker.certifications).replace(/\n/g, "<br>")
    : "-";

  const introHtml = worker.selfIntro
    ? escapeHtml(worker.selfIntro).replace(/\n/g, "<br>")
    : "-";

  // 학력 사항 배열(재학기간, 학교명, 전공, 소재지)을 A4 이력서 표 행으로 변환합니다.
  const eduList = Array.isArray(worker.educationHistory)
    ? worker.educationHistory.filter((item) => item && (item.period || item.school || item.major || item.location))
    : [];
  const eduRowsHtml =
    eduList.length > 0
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
  const careerRowsHtml =
    careerList.length > 0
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
  const certRowsHtml =
    certList.length > 0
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
              <td>${escapeHtml(worker.nameKo) || "-"}</td>
              <th>성명 (영문)</th>
              <td>${escapeHtml(worker.nameEn) || "-"}</td>
            </tr>
            <tr>
              <th>국적</th>
              <td>${escapeHtml(worker.nationality) || "-"}</td>
              <th>생년월일/성별</th>
              <td>${escapeHtml(worker.birthDate) || "-"} (${escapeHtml(worker.gender) || "-"})</td>
            </tr>
            <tr>
              <th>키 / 몸무게</th>
              <td>${bodySizeText}</td>
              <th>결혼 상태</th>
              <td>${escapeHtml(worker.maritalStatus) || "-"}</td>
            </tr>
            <tr>
              <th>가족 사항</th>
              <td colspan="3">${escapeHtml(worker.familyInfo) || "-"}</td>
            </tr>
            <tr>
              <th>체류자격(비자)</th>
              <td>${escapeHtml(worker.visaType) || "-"} (만료: ${escapeHtml(worker.visaExpiry) || "-"})</td>
              <th>한국어 수준</th>
              <td>${escapeHtml(worker.koreanLevel) || "-"}</td>
            </tr>
            <tr>
              <th>연락처</th>
              <td>${escapeHtml(worker.phone) || "-"}</td>
              <th>E-Mail</th>
              <td>${escapeHtml(worker.email) || "-"}</td>
            </tr>
            <tr>
              <th>현 거주지</th>
              <td colspan="3">${escapeHtml(worker.address) || "-"}</td>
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
            <td>${escapeHtml(worker.education) || "-"}</td>
            <th>희망 직종</th>
            <td>${escapeHtml(worker.desiredJob) || "-"}</td>
          </tr>
          <tr>
            <th>희망 지역</th>
            <td>${escapeHtml(worker.desiredRegion) || "-"}</td>
            <th>희망 급여</th>
            <td>${escapeHtml(worker.desiredSalary) || "-"}</td>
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
export function printWorkerResume(worker) {
  const printArea = document.getElementById("print-resume-area");
  if (!printArea) return;
  printArea.innerHTML = buildResumeHtml(worker);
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
