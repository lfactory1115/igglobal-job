// 근로자 상세 정보를 정식 Microsoft Word(.docx) 이력서 파일로 생성·다운로드하는 모듈입니다.
// 외부 서버 없이 브라우저 내 JSZip으로 OpenXML(.docx)을 직접 조립하여 Spark 무료 요금제를 유지합니다.
import { isFieldSelected } from "./resume-options.js?v=261220_1";

// XML 텍스트 노드 및 속성값에 들어가면 안 되는 특수문자·제어문자를 안전하게 이스케이프합니다.
function escapeXml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Base64 Data URL에서 바이너리 바이트 배열과 이미지 확장자를 추출합니다.
function parseImageDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,(.+)$/i);
  if (!match) return null;

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === "jpg" ? "jpeg" : rawExt;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { ext, bytes };
}

// 파일명에 사용할 수 없는 문자를 안전하게 치환합니다.
function sanitizeFilename(name) {
  return String(name || "근로자")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_");
}

// 단일 문단(<w:p>) XML을 생성합니다.
function buildParagraphXml(text, options = {}) {
  const {
    bold = false,
    sizeHalfPt = 19,
    color = "0F172A",
    align = "left",
    spaceBefore = 0,
    spaceAfter = 0,
    line = 260
  } = options;

  const lines = String(text ?? "").split(/\r?\n/);
  const runsXml = lines
    .map((lineText, idx) => {
      const br = idx > 0 ? "<w:br/>" : "";
      return `${br}<w:r>
        <w:rPr>
          <w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic" w:cs="Malgun Gothic"/>
          ${bold ? "<w:b/>" : ""}
          <w:color w:val="${color}"/>
          <w:sz w:val="${sizeHalfPt}"/>
          <w:szCs w:val="${sizeHalfPt}"/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(lineText)}</w:t>
      </w:r>`;
    })
    .join("");

  return `<w:p>
    <w:pPr>
      <w:jc w:val="${align}"/>
      <w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/>
    </w:pPr>
    ${runsXml}
  </w:p>`;
}

// 좌측 파란 세로 강조선이 포함된 섹션 제목 문단 XML을 생성합니다.
function buildSectionHeadingXml(title) {
  return `<w:p>
    <w:pPr>
      <w:pBdr>
        <w:left w:val="single" w:sz="24" w:space="6" w:color="2563EB"/>
      </w:pBdr>
      <w:spacing w:before="200" w:after="80" w:line="240" w:lineRule="auto"/>
    </w:pPr>
    <w:r>
      <w:rPr>
        <w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic" w:cs="Malgun Gothic"/>
        <w:b/>
        <w:color w:val="0F172A"/>
        <w:sz w:val="21"/>
        <w:szCs w:val="21"/>
      </w:rPr>
      <w:t xml:space="preserve">${escapeXml(title)}</w:t>
    </w:r>
  </w:p>`;
}

// 증명사진 이미지를 Word DrawingML(<w:drawing>)로 삽입하는 문단 XML을 생성합니다.
function buildPhotoDrawingParagraphXml(relId) {
  // 3.0cm × 3.9cm 규격 (1cm = 360000 EMU)
  const cx = 1080000;
  const cy = 1404000;
  return `<w:p>
    <w:pPr>
      <w:jc w:val="center"/>
      <w:spacing w:before="0" w:after="0"/>
    </w:pPr>
    <w:r>
      <w:drawing>
        <wp:inline distT="0" distB="0" distL="0" distR="0"
          xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
          <wp:extent cx="${cx}" cy="${cy}"/>
          <wp:effectExtent l="0" t="0" r="0" b="0"/>
          <wp:docPr id="1" name="WorkerPhoto"/>
          <wp:cNvGraphicFramePr>
            <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
          </wp:cNvGraphicFramePr>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:nvPicPr>
                  <pic:cNvPr id="0" name="photo"/>
                  <pic:cNvPicPr/>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </pic:blipFill>
                <pic:spPr>
                  <a:xfrm>
                    <a:off x="0" y="0"/>
                    <a:ext cx="${cx}" cy="${cy}"/>
                  </a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                </pic:spPr>
              </pic:pic>
            </a:graphicData>
          </a:graphic>
        </wp:inline>
      </w:drawing>
    </w:r>
  </w:p>`;
}

// 표 셀(<w:tc>) XML을 생성합니다.
function buildCellXml(contentXml, options = {}) {
  const {
    width = 2000,
    fill = "",
    gridSpan = 1,
    vMerge = "",
    vAlign = "center",
    padTop = 70,
    padBottom = 70,
    padLeft = 100,
    padRight = 100
  } = options;

  const spanXml = gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : "";
  const vMergeXml =
    vMerge === "restart"
      ? `<w:vMerge w:val="restart"/>`
      : vMerge === "continue"
        ? `<w:vMerge/>`
        : "";
  const shdXml = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : "";

  return `<w:tc>
    <w:tcPr>
      <w:tcW w:w="${width}" w:type="dxa"/>
      ${spanXml}
      ${vMergeXml}
      ${shdXml}
      <w:tcMar>
        <w:top w:w="${padTop}" w:type="dxa"/>
        <w:bottom w:w="${padBottom}" w:type="dxa"/>
        <w:left w:w="${padLeft}" w:type="dxa"/>
        <w:right w:w="${padRight}" w:type="dxa"/>
      </w:tcMar>
      <w:vAlign w:val="${vAlign}"/>
    </w:tcPr>
    ${contentXml}
  </w:tc>`;
}

// 라벨 셀(연파랑 배경, 굵은 글씨) XML을 생성합니다.
function buildHeaderCellXml(label, width, align = "left") {
  return buildCellXml(
    buildParagraphXml(label, { bold: true, sizeHalfPt: 18, color: "1E293B", align }),
    { width, fill: "EFF6FF" }
  );
}

// 일반 값 셀 XML을 생성합니다. allowBlank가 true이면 빈 문자열을 "-"로 치환하지 않고 완전 공백으로 유지합니다.
function buildValueCellXml(text, width, options = {}) {
  const { gridSpan = 1, align = "left", color = "0F172A", allowBlank = false } = options;
  const displayText = allowBlank ? String(text ?? "") : text || "-";
  return buildCellXml(
    buildParagraphXml(displayText, { sizeHalfPt: 18, color, align }),
    { width, gridSpan }
  );
}

// 선택 해제된 단일 항목에 대해 완전 공백 셀 XML을 반환하고, 선택된 경우 기존 값을 출력합니다.
function buildSelectedValueCellXml(selectedFields, key, rawValue, width, options = {}) {
  if (!isFieldSelected(selectedFields, key)) {
    return buildValueCellXml("", width, { ...options, allowBlank: true });
  }
  return buildValueCellXml(rawValue, width, options);
}

// 선택 해제된 4열 표 섹션에 출력할 빈 공백 1행 XML을 생성합니다.
function buildBlankFourColRowXml(cols) {
  return `<w:tr>
    ${buildValueCellXml("", cols[0], { allowBlank: true })}
    ${buildValueCellXml("", cols[1], { allowBlank: true })}
    ${buildValueCellXml("", cols[2], { allowBlank: true })}
    ${buildValueCellXml("", cols[3], { allowBlank: true })}
  </w:tr>`;
}

// 복합 셀(키/몸무게)의 선택 상태에 따라 텍스트와 공백 허용 여부를 계산합니다.
function resolveBodySizeForDocx(worker, selectedFields) {
  const showHeight = isFieldSelected(selectedFields, "height");
  const showWeight = isFieldSelected(selectedFields, "weight");
  if (!showHeight && !showWeight) {
    return { text: "", allowBlank: true };
  }
  if (showHeight && showWeight) {
    const text =
      worker.height || worker.weight
        ? `${worker.height ? `${worker.height}cm` : "-"} / ${worker.weight ? `${worker.weight}kg` : "-"}`
        : "-";
    return { text, allowBlank: false };
  }
  if (showHeight) {
    return { text: worker.height ? `${worker.height}cm` : "-", allowBlank: false };
  }
  return { text: worker.weight ? `${worker.weight}kg` : "-", allowBlank: false };
}

// 복합 셀(생년월일/성별)의 선택 상태에 따라 텍스트와 공백 허용 여부를 계산합니다.
function resolveBirthGenderForDocx(worker, selectedFields) {
  const showBirth = isFieldSelected(selectedFields, "birthDate");
  const showGender = isFieldSelected(selectedFields, "gender");
  if (!showBirth && !showGender) {
    return { text: "", allowBlank: true };
  }
  if (showBirth && showGender) {
    return { text: `${worker.birthDate || "-"} (${worker.gender || "-"})`, allowBlank: false };
  }
  if (showBirth) {
    return { text: worker.birthDate || "-", allowBlank: false };
  }
  return { text: worker.gender || "-", allowBlank: false };
}

// 복합 셀(체류자격/만료일)의 선택 상태에 따라 텍스트와 공백 허용 여부를 계산합니다.
function resolveVisaForDocx(worker, selectedFields) {
  const showVisaType = isFieldSelected(selectedFields, "visaType");
  const showVisaExpiry = isFieldSelected(selectedFields, "visaExpiry");
  if (!showVisaType && !showVisaExpiry) {
    return { text: "", allowBlank: true };
  }
  if (showVisaType && showVisaExpiry) {
    return { text: `${worker.visaType || "-"} (만료: ${worker.visaExpiry || "-"})`, allowBlank: false };
  }
  if (showVisaType) {
    return { text: worker.visaType || "-", allowBlank: false };
  }
  return { text: `만료: ${worker.visaExpiry || "-"}`, allowBlank: false };
}

// 표(<w:tbl>) 외곽선 및 그리드 구조를 감싸는 XML을 생성합니다.
function buildTableXml(colWidths, rowsXml) {
  const totalWidth = colWidths.reduce((sum, w) => sum + w, 0);
  const gridColsXml = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>${gridColsXml}</w:tblGrid>
    ${rowsXml.join("")}
  </w:tbl>`;
}

// 전체 word/document.xml 본문을 선택 항목 상태에 맞춰 조립합니다.
export function buildDocumentXml(worker, hasPhoto, selectedFields = null) {
  const bodySize = resolveBodySizeForDocx(worker, selectedFields);
  const birthGender = resolveBirthGenderForDocx(worker, selectedFields);
  const visaInfo = resolveVisaForDocx(worker, selectedFields);
  const showPhoto = isFieldSelected(selectedFields, "photo");

  // 1) 기본 신상 정보 표 (좌측 7행 병합 증명사진 + 우측 4열 정보)
  const basicCols = [1850, 1550, 2628, 1550, 2628];
  const photoCellContent = !showPhoto
    ? buildParagraphXml("")
    : hasPhoto
      ? buildPhotoDrawingParagraphXml("rIdPhoto")
      : buildParagraphXml("사진 없음", { sizeHalfPt: 17, color: "64748B", align: "center" });

  const basicRows = [
    `<w:tr>
      ${buildCellXml(photoCellContent, { width: 1850, vMerge: "restart", fill: "F8FAFC", padLeft: 40, padRight: 40 })}
      ${buildHeaderCellXml("성명 (한글)", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "nameKo", worker.nameKo, 2628)}
      ${buildHeaderCellXml("성명 (영문)", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "nameEn", worker.nameEn, 2628)}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("국적", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "nationality", worker.nationality, 2628)}
      ${buildHeaderCellXml("생년월일/성별", 1550)}
      ${buildValueCellXml(birthGender.text, 2628, { allowBlank: birthGender.allowBlank })}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("키 / 몸무게", 1550)}
      ${buildValueCellXml(bodySize.text, 2628, { allowBlank: bodySize.allowBlank })}
      ${buildHeaderCellXml("결혼 상태", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "maritalStatus", worker.maritalStatus, 2628)}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("가족 사항", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "familyInfo", worker.familyInfo, 6806, { gridSpan: 3 })}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("체류자격(비자)", 1550)}
      ${buildValueCellXml(visaInfo.text, 2628, { allowBlank: visaInfo.allowBlank })}
      ${buildHeaderCellXml("한국어 수준", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "koreanLevel", worker.koreanLevel, 2628)}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("연락처", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "phone", worker.phone, 2628)}
      ${buildHeaderCellXml("E-Mail", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "email", worker.email, 2628)}
    </w:tr>`,
    `<w:tr>
      ${buildCellXml(buildParagraphXml(""), { width: 1850, vMerge: "continue", fill: "F8FAFC" })}
      ${buildHeaderCellXml("현 거주지", 1550)}
      ${buildSelectedValueCellXml(selectedFields, "address", worker.address, 6806, { gridSpan: 3 })}
    </w:tr>`
  ];

  // 2) 학력 사항 표
  const eduCols = [2450, 2856, 2450, 2450];
  const eduList = Array.isArray(worker.educationHistory)
    ? worker.educationHistory.filter((i) => i && (i.period || i.school || i.major || i.location))
    : [];
  const eduBodyRows = !isFieldSelected(selectedFields, "educationHistory")
    ? [buildBlankFourColRowXml(eduCols)]
    : eduList.length > 0
      ? eduList.map(
          (i) => `<w:tr>
            ${buildValueCellXml(i.period, eduCols[0])}
            ${buildValueCellXml(i.school, eduCols[1])}
            ${buildValueCellXml(i.major, eduCols[2])}
            ${buildValueCellXml(i.location, eduCols[3])}
          </w:tr>`
        )
      : [
          `<w:tr>${buildValueCellXml("기재된 학력 사항이 없습니다.", 10206, {
            gridSpan: 4,
            align: "center",
            color: "64748B"
          })}</w:tr>`
        ];
  const eduRows = [
    `<w:tr>
      ${buildHeaderCellXml("재학기간", eduCols[0])}
      ${buildHeaderCellXml("학교명", eduCols[1])}
      ${buildHeaderCellXml("전공", eduCols[2])}
      ${buildHeaderCellXml("소재지", eduCols[3])}
    </w:tr>`,
    ...eduBodyRows
  ];

  // 3) 최종 학력 및 희망 근무 조건 표
  const desireCols = [1700, 3403, 1700, 3403];
  const desireRows = [
    `<w:tr>
      ${buildHeaderCellXml("최종 학력", desireCols[0])}
      ${buildSelectedValueCellXml(selectedFields, "education", worker.education, desireCols[1])}
      ${buildHeaderCellXml("희망 직종", desireCols[2])}
      ${buildSelectedValueCellXml(selectedFields, "desiredJob", worker.desiredJob, desireCols[3])}
    </w:tr>`,
    `<w:tr>
      ${buildHeaderCellXml("희망 지역", desireCols[0])}
      ${buildSelectedValueCellXml(selectedFields, "desiredRegion", worker.desiredRegion, desireCols[1])}
      ${buildHeaderCellXml("희망 급여", desireCols[2])}
      ${buildSelectedValueCellXml(selectedFields, "desiredSalary", worker.desiredSalary, desireCols[3])}
    </w:tr>`
  ];

  // 4) 주요 경력 사항 표
  const careerCols = [2650, 2450, 2450, 2656];
  const careerList = Array.isArray(worker.careerEntries)
    ? worker.careerEntries.filter((i) => i && (i.company || i.period || i.role || i.statusReason))
    : [];
  const careerBodyRows = !isFieldSelected(selectedFields, "careerEntries")
    ? [buildBlankFourColRowXml(careerCols)]
    : careerList.length > 0
      ? careerList.map(
          (i) => `<w:tr>
            ${buildValueCellXml(i.company, careerCols[0])}
            ${buildValueCellXml(i.period, careerCols[1])}
            ${buildValueCellXml(i.role, careerCols[2])}
            ${buildValueCellXml(i.statusReason, careerCols[3])}
          </w:tr>`
        )
      : worker.careerHistory
        ? [`<w:tr>${buildValueCellXml(worker.careerHistory, 10206, { gridSpan: 4 })}</w:tr>`]
        : [
            `<w:tr>${buildValueCellXml("기재된 경력 사항이 없습니다.", 10206, {
              gridSpan: 4,
              align: "center",
              color: "64748B"
            })}</w:tr>`
          ];
  const careerRows = [
    `<w:tr>
      ${buildHeaderCellXml("근무회사", careerCols[0])}
      ${buildHeaderCellXml("근무기간", careerCols[1])}
      ${buildHeaderCellXml("부서/직책", careerCols[2])}
      ${buildHeaderCellXml("근무상태(퇴사이유)", careerCols[3])}
    </w:tr>`,
    ...careerBodyRows
  ];

  // 5) 보유 자격증 및 면허 표
  const certCols = [2650, 2650, 2050, 2856];
  const certList = Array.isArray(worker.certificationEntries)
    ? worker.certificationEntries.filter((i) => i && (i.type || i.issuer || i.acquiredDate || i.note))
    : [];
  const certBodyRows = !isFieldSelected(selectedFields, "certificationEntries")
    ? [buildBlankFourColRowXml(certCols)]
    : certList.length > 0
      ? certList.map(
          (i) => `<w:tr>
            ${buildValueCellXml(i.type, certCols[0])}
            ${buildValueCellXml(i.issuer, certCols[1])}
            ${buildValueCellXml(i.acquiredDate, certCols[2])}
            ${buildValueCellXml(i.note, certCols[3])}
          </w:tr>`
        )
      : worker.certifications
        ? [`<w:tr>${buildValueCellXml(worker.certifications, 10206, { gridSpan: 4 })}</w:tr>`]
        : [
            `<w:tr>${buildValueCellXml("기재된 자격증 및 면허가 없습니다.", 10206, {
              gridSpan: 4,
              align: "center",
              color: "64748B"
            })}</w:tr>`
          ];
  const certRows = [
    `<w:tr>
      ${buildHeaderCellXml("자격 종류", certCols[0])}
      ${buildHeaderCellXml("발급 기관", certCols[1])}
      ${buildHeaderCellXml("취득 일자", certCols[2])}
      ${buildHeaderCellXml("기타 사항", certCols[3])}
    </w:tr>`,
    ...certBodyRows
  ];

  // 6) 특기 및 소개 표
  const introText = !isFieldSelected(selectedFields, "selfIntro") ? "" : worker.selfIntro || "-";
  const introRows = [
    `<w:tr>
      ${buildCellXml(
        buildParagraphXml(introText, { sizeHalfPt: 18, color: "0F172A", line: 300 }),
        { width: 10206, padTop: 100, padBottom: 100 }
      )}
    </w:tr>`
  ];

  const todayStr = new Date().toISOString().slice(0, 10);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${buildParagraphXml("이  력  서", { bold: true, sizeHalfPt: 38, align: "center", spaceAfter: 200 })}
    ${buildTableXml(basicCols, basicRows)}
    ${buildSectionHeadingXml("학력 사항")}
    ${buildTableXml(eduCols, eduRows)}
    ${buildSectionHeadingXml("최종 학력 및 희망 근무 조건")}
    ${buildTableXml(desireCols, desireRows)}
    ${buildSectionHeadingXml("주요 경력 사항")}
    ${buildTableXml(careerCols, careerRows)}
    ${buildSectionHeadingXml("보유 자격증 및 면허")}
    ${buildTableXml(certCols, certRows)}
    ${buildSectionHeadingXml("특기 및 소개")}
    ${buildTableXml([10206], introRows)}
    ${buildParagraphXml(`IG Global Job 인력관리 시스템 출력본 · 출력일: ${todayStr}`, {
      sizeHalfPt: 16,
      color: "64748B",
      align: "right",
      spaceBefore: 220
    })}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="720" w:right="850" w:bottom="720" w:left="850" w:header="400" w:footer="400" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

// 근로자 데이터를 선택 항목 설정에 맞춰 정식 Word(.docx) 파일로 생성해 브라우저에서 즉시 다운로드합니다.
export async function exportWorkerResumeDocx(worker, selectedFields = null) {
  if (typeof window.JSZip !== "function") {
    throw new Error("Word 생성 라이브러리(JSZip)를 불러오지 못했습니다. 페이지를 새로고침해 주세요.");
  }

  const zip = new window.JSZip();
  // 증명사진 항목이 선택 해제된 경우 불필요한 이미지 바이너리를 Word 패키지에 포함하지 않습니다.
  const showPhoto = isFieldSelected(selectedFields, "photo");
  const parsedPhoto = showPhoto ? parseImageDataUrl(worker.photoUrl) : null;
  const hasPhoto = Boolean(parsedPhoto);

  // 1) [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="webp" ContentType="image/webp"/>
  <Default Extension="gif" ContentType="image/gif"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  // 2) _rels/.rels
  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  // 3) word/_rels/document.xml.rels
  const photoRelXml = hasPhoto
    ? `<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.${parsedPhoto.ext}"/>`
    : "";
  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${photoRelXml}
</Relationships>`;

  // 4) word/styles.xml (맑은 고딕 기본 스타일 정의)
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic" w:cs="Malgun Gothic"/>
        <w:sz w:val="19"/>
        <w:szCs w:val="19"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  zip.file("[Content_Types].xml", contentTypesXml);
  zip.file("_rels/.rels", rootRelsXml);
  zip.file("word/_rels/document.xml.rels", docRelsXml);
  zip.file("word/styles.xml", stylesXml);
  zip.file("word/document.xml", buildDocumentXml(worker, hasPhoto, selectedFields));

  if (hasPhoto) {
    zip.file(`word/media/photo.${parsedPhoto.ext}`, parsedPhoto.bytes);
  }

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const safeName = sanitizeFilename(worker.nameKo || worker.nameEn || "근로자");
  const filename = `이력서_${safeName}_${todayStr}.docx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
