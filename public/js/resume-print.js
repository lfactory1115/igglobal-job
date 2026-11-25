// 한국 채용 기업 전달용 A4 이력서 미리보기 및 PDF 인쇄 출력을 담당하는 모듈입니다.
import { escapeHtml } from "./utils.js?v=261125_4";

// 근로자 상세 정보를 바탕으로 깔끔한 A4 이력서 HTML을 생성합니다.
export function buildResumeHtml(worker) {
  const photoHtml = worker.photoUrl
    ? `<img src="${escapeHtml(worker.photoUrl)}" alt="증명사진" />`
    : `<span>사진 없음</span>`;

  const careerHtml = worker.careerHistory
    ? escapeHtml(worker.careerHistory).replace(/\n/g, "<br>")
    : "기재된 경력 사항이 없습니다.";

  const certsHtml = worker.certifications
    ? escapeHtml(worker.certifications).replace(/\n/g, "<br>")
    : "-";

  const introHtml = worker.selfIntro
    ? escapeHtml(worker.selfIntro).replace(/\n/g, "<br>")
    : "-";

  return `
    <div class="resume-preview-paper">
      <h2 class="resume-title">이 력 서</h2>

      <div class="resume-top-grid">
        <div class="resume-photo-box">${photoHtml}</div>
        <table class="resume-table" style="margin-bottom: 0;">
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
              <th>생년월일 / 성별</th>
              <td>${escapeHtml(worker.birthDate) || "-"} (${escapeHtml(worker.gender) || "-"})</td>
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
              <th>비상 연락처</th>
              <td>${escapeHtml(worker.emergencyContact) || "-"}</td>
            </tr>
            <tr>
              <th>현 거주지</th>
              <td colspan="3">${escapeHtml(worker.address) || "-"}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="resume-section-heading">학력 및 희망 근무 조건</h3>
      <table class="resume-table">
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
        <tbody>
          <tr>
            <td style="min-height: 80px; line-height: 1.65;">${careerHtml}</td>
          </tr>
        </tbody>
      </table>

      <h3 class="resume-section-heading">보유 자격증 및 특기</h3>
      <table class="resume-table">
        <tbody>
          <tr>
            <th>자격증 / 면허</th>
            <td>${certsHtml}</td>
          </tr>
          <tr>
            <th>특기 및 소개</th>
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
