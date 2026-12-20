// IG Global Job 외국인 근로자 인력관리 웹 애플리케이션 메인 컨트롤러입니다.
import {
  auth,
  googleProvider,
  SUPER_ADMIN_EMAIL,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "./firebase-config.js?v=261220_1";
import {
  VISA_TYPES,
  WORKER_STATUSES,
  KOREAN_LEVELS,
  JOB_ROLES,
  MARITAL_STATUSES,
  escapeHtml,
  getExpiryInfo,
  getMostUrgentExpiry,
  maskArcNumber,
  maskPassportNumber,
  getStatusBadgeClass,
  compressImageFile,
  exportWorkersToCsv
} from "./utils.js?v=261220_1";
import {
  normalizeEmail,
  checkIsAdminEmail,
  recordAdminLogin,
  syncExistingAccountsToAdmins,
  subscribeWorkers,
  saveWorker,
  deleteWorker,
  getWorkerDocuments,
  saveWorkerDocuments,
  getWorkerNotes,
  addWorkerNote,
  deleteWorkerNote,
  subscribeCompanies,
  saveCompany,
  deleteCompany,
  subscribeAdmins,
  addAdminEmail,
  removeAdminEmail,
  subscribeResumePresets,
  saveResumePreset,
  deleteResumePreset
} from "./db.js?v=261220_1";
import {
  RESUME_FIELD_GROUPS,
  RESUME_FIELD_KEYS,
  createAllSelectedFields,
  normalizeSelectedFields,
  countSelectedFields,
  areFieldSelectionsEqual,
  loadLastSelectedFields,
  saveLastSelectedFields
} from "./resume-options.js?v=261220_1";
import { buildResumeHtml, printWorkerResume, printWorkerDocuments } from "./resume-print.js?v=261220_1";
import { scanResumeDocx } from "./resume-scanner.js?v=261220_1";
import { exportWorkerResumeDocx } from "./resume-docx.js?v=261220_1";

// 애플리케이션 전역 상태를 한곳에서 관리합니다.
const state = {
  user: null,
  workers: [],
  companies: [],
  admins: [],
  resumePresets: [],
  currentView: "dashboard",
  searchQuery: "",
  filters: {
    status: "",
    visa: "",
    expiry: ""
  },
  editingWorkerId: null,
  editingWorkerDocs: {
    photoUrl: "",
    passportImageUrl: "",
    arcFrontUrl: "",
    arcBackUrl: ""
  },
  editingCompanyId: null,
  pendingDeleteDocKey: null,
  resumeOutput: {
    payload: null,
    mode: "print",
    selectedFields: loadLastSelectedFields(),
    activePresetId: null
  },
  unsubscribers: []
};

// 서류 사본 키에 대응하는 한글 항목명을 정의합니다.
const DOC_LABELS = {
  photoUrl: "증명사진",
  passportImageUrl: "여권 사본",
  arcFrontUrl: "외국인등록증 (앞면)",
  arcBackUrl: "외국인등록증 (뒷면)"
};

// 주요 DOM 요소를 캐싱합니다.
const dom = {
  authScreen: document.getElementById("auth-screen"),
  authError: document.getElementById("auth-error"),
  appShell: document.getElementById("app-shell"),
  sidebar: document.getElementById("sidebar"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  btnLogout: document.getElementById("btn-logout"),
  btnMobileMenu: document.getElementById("btn-mobile-menu"),
  globalSearchInput: document.getElementById("global-search-input"),
  btnExportCsv: document.getElementById("btn-export-csv"),
  btnAddWorker: document.getElementById("btn-add-worker"),
  btnAddCompany: document.getElementById("btn-add-company"),
  workerDrawerBackdrop: document.getElementById("worker-drawer-backdrop"),
  workerForm: document.getElementById("worker-form"),
  companyModalBackdrop: document.getElementById("company-modal-backdrop"),
  companyForm: document.getElementById("company-form"),
  companyWorkersModalBackdrop: document.getElementById("company-workers-modal-backdrop"),
  resumeOutputModalBackdrop: document.getElementById("resume-output-modal-backdrop"),
  lightboxBackdrop: document.getElementById("lightbox-backdrop"),
  lightboxImg: document.getElementById("lightbox-img"),
  lightboxTitle: document.getElementById("lightbox-title"),
  toastContainer: document.getElementById("toast-container")
};

// 사용자에게 짧은 토스트 알림을 표시합니다.
function showToast(message, isError = false) {
  const el = document.createElement("div");
  el.className = `toast${isError ? " error" : ""}`;
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

// 정적 선택 옵션(비자, 상태, 한국어 수준, 필터)을 초기화합니다.
function initSelectOptions() {
  const statusSelect = document.getElementById("w-status");
  const filterStatus = document.getElementById("filter-status");
  WORKER_STATUSES.forEach((item) => {
    statusSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</option>`);
    filterStatus.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</option>`);
  });

  const visaSelect = document.getElementById("w-visaType");
  const filterVisa = document.getElementById("filter-visa");
  VISA_TYPES.forEach((item) => {
    visaSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(item.code)}">${escapeHtml(item.label)}</option>`);
    filterVisa.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(item.code)}">${escapeHtml(item.code)}</option>`);
  });

  const koreanSelect = document.getElementById("w-koreanLevel");
  KOREAN_LEVELS.forEach((level) => {
    koreanSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`);
  });

  // 배치 직무/부서 드롭다운에 지정된 5가지 옵션을 채웁니다.
  const jobRoleSelect = document.getElementById("w-jobRole");
  JOB_ROLES.forEach((role) => {
    jobRoleSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(role)}">${escapeHtml(role)}</option>`);
  });

  // 결혼 상태 드롭다운에 정의된 선택 옵션을 채웁니다.
  const maritalSelect = document.getElementById("w-maritalStatus");
  MARITAL_STATUSES.forEach((status) => {
    maritalSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`);
  });
}

// 연계 기업 드롭다운 옵션을 최신 기업 목록으로 갱신합니다.
function refreshCompanySelectOptions(selectedId = "") {
  const select = document.getElementById("w-companyId");
  select.innerHTML = `<option value="">-- 미배정 / 직접 입력 --</option>`;
  state.companies.forEach((company) => {
    const opt = document.createElement("option");
    opt.value = company.id;
    opt.textContent = company.name;
    select.appendChild(opt);
  });
  select.value = selectedId || "";
}

// 활성화된 Firestore 실시간 구독을 모두 해제합니다.
function clearSubscriptions() {
  state.unsubscribers.forEach((unsub) => {
    if (typeof unsub === "function") unsub();
  });
  state.unsubscribers = [];
}

// 현재 화면(대시보드/근로자/만료알림/기업/권한설정)을 전환합니다.
function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("hidden", sec.id !== `view-${viewName}`);
  });
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  dom.sidebar.classList.remove("open");
}

// 검색어와 필터 조건을 반영한 근로자 목록을 반환합니다.
function getFilteredWorkers() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.workers.filter((w) => {
    if (state.filters.status && w.status !== state.filters.status) return false;
    if (state.filters.visa && w.visaType !== state.filters.visa) return false;

    if (state.filters.expiry) {
      const limit = Number(state.filters.expiry);
      const urgent = getMostUrgentExpiry(w);
      if (!urgent || urgent.days > limit) return false;
    }

    if (!q) return true;
    const haystack = [
      w.nameKo,
      w.nameEn,
      w.nationality,
      w.visaType,
      w.passportNumber,
      w.arcNumber,
      w.companyName,
      w.phone,
      w.email,
      w.jobRole
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return haystack.includes(q);
  });
}

// 모든 근로자의 비자·여권·등록증 만료 항목 중 90일 이내 또는 만료된 목록을 추출합니다.
function getExpiringItems() {
  const items = [];
  for (const w of state.workers) {
    const checks = [
      { kind: "비자", date: w.visaExpiry },
      { kind: "여권", date: w.passportExpiry },
      { kind: "외국인등록증", date: w.arcExpiry }
    ];
    for (const check of checks) {
      const info = getExpiryInfo(check.date);
      if (info.days !== null && info.days <= 90) {
        items.push({ worker: w, kind: check.kind, date: check.date, info });
      }
    }
  }
  items.sort((a, b) => a.info.days - b.info.days);
  return items;
}

// 대시보드 KPI 및 최근/임박 리스트를 렌더링합니다.
function renderDashboard() {
  const total = state.workers.length;
  const workingCount = state.workers.filter((w) => w.status === "근무중").length;
  const waitingCount = state.workers.filter((w) => w.status === "구직대기").length;
  const expiringItems = getExpiringItems();
  const uniqueExpiringWorkers = new Set(expiringItems.map((i) => i.worker.id));
  const urgent30Count = new Set(
    expiringItems.filter((i) => i.info.days <= 30).map((i) => i.worker.id)
  ).size;

  document.getElementById("kpi-total-workers").textContent = String(total);
  document.getElementById("kpi-working-workers").textContent = String(workingCount);
  document.getElementById("kpi-waiting-sub").textContent = `구직 대기 ${waitingCount}명`;
  document.getElementById("kpi-expiring-workers").textContent = String(uniqueExpiringWorkers.size);
  document.getElementById("kpi-urgent-sub").textContent = `30일 이내 긴급 ${urgent30Count}명`;
  document.getElementById("kpi-total-companies").textContent = String(state.companies.length);

  document.getElementById("nav-count-workers").textContent = String(total);
  document.getElementById("nav-count-expiring").textContent = String(expiringItems.length);
  document.getElementById("nav-count-companies").textContent = String(state.companies.length);

  const expiryContainer = document.getElementById("dashboard-expiry-list");
  if (expiringItems.length === 0) {
    expiryContainer.innerHTML = `<div class="empty-state"><p>90일 이내 만료 예정 항목이 없습니다.</p></div>`;
  } else {
    expiryContainer.innerHTML = expiringItems
      .slice(0, 6)
      .map(
        ({ worker, kind, date, info }) => `
        <div class="expiry-item" data-open-worker="${escapeHtml(worker.id)}">
          <div>
            <div class="expiry-title">${escapeHtml(worker.nameKo)} · ${escapeHtml(kind)} 만료</div>
            <div class="expiry-meta tabular">${escapeHtml(date)} · ${escapeHtml(worker.companyName || "미배정")}</div>
          </div>
          <span class="pill ${info.badgeClass} tabular">${escapeHtml(info.label)}</span>
        </div>
      `
      )
      .join("");
  }

  const recentContainer = document.getElementById("dashboard-recent-list");
  if (state.workers.length === 0) {
    recentContainer.innerHTML = `
      <div class="empty-state">
        <h3>등록된 근로자가 없습니다</h3>
        <p>우측 상단의 '+ 근로자 등록' 버튼으로 첫 인력을 등록해 보세요.</p>
      </div>
    `;
  } else {
    recentContainer.innerHTML = state.workers
      .slice(0, 6)
      .map(
        (w) => `
        <div class="expiry-item" data-open-worker="${escapeHtml(w.id)}">
          <div>
            <div class="expiry-title">${escapeHtml(w.nameKo)} (${escapeHtml(w.nationality || "-")})</div>
            <div class="expiry-meta">${escapeHtml(w.visaType || "비자 미입력")} · ${escapeHtml(w.companyName || "구직 중")}</div>
          </div>
          <span class="pill ${getStatusBadgeClass(w.status)}">${escapeHtml(w.status || "구직대기")}</span>
        </div>
      `
      )
      .join("");
  }
}

// 근로자 통합 테이블을 렌더링합니다.
function renderWorkersTable() {
  const filtered = getFilteredWorkers();
  document.getElementById("workers-result-count").textContent = `총 ${filtered.length}명`;
  const tbody = document.getElementById("workers-table-body");

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6">
          <div class="empty-state">
            <h3>조건에 맞는 근로자가 없습니다</h3>
            <p>검색어나 필터를 초기화하거나 새 근로자를 등록해 주세요.</p>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((w) => {
      const initial = (w.nameKo || w.nameEn || "?").slice(0, 1);
      const thumb = w.photoUrl
        ? `<img src="${escapeHtml(w.photoUrl)}" alt="${escapeHtml(w.nameKo)}" />`
        : escapeHtml(initial);
      const visaInfo = getExpiryInfo(w.visaExpiry);
      const urgent = getMostUrgentExpiry(w);

      return `
        <tr data-open-worker="${escapeHtml(w.id)}">
          <td>
            <div class="worker-cell">
              <div class="worker-thumb">${thumb}</div>
              <div>
                <div class="worker-name-ko">${escapeHtml(w.nameKo)}</div>
                <div class="worker-name-en">${escapeHtml(w.nameEn || "-")}</div>
              </div>
            </div>
          </td>
          <td>
            <div>${escapeHtml(w.nationality || "-")}</div>
            <div class="worker-name-en tabular">${escapeHtml(w.phone || "-")}</div>
          </td>
          <td>
            <div><strong>${escapeHtml(w.visaType || "-")}</strong></div>
            <div class="worker-name-en tabular">${escapeHtml(w.visaExpiry || "만료일 미입력")} (${escapeHtml(visaInfo.label)})</div>
          </td>
          <td class="tabular">
            <div>여권: ${escapeHtml(maskPassportNumber(w.passportNumber))}</div>
            <div class="worker-name-en">등록증: ${escapeHtml(maskArcNumber(w.arcNumber))}</div>
          </td>
          <td>
            <div>${escapeHtml(w.companyName || "미배정")}</div>
            <div style="margin-top: 4px;">
              <span class="pill ${getStatusBadgeClass(w.status)}">${escapeHtml(w.status || "구직대기")}</span>
            </div>
          </td>
          <td>
            ${
              urgent
                ? `<span class="pill ${urgent.badgeClass} tabular">${escapeHtml(urgent.type)} ${escapeHtml(urgent.label)}</span>`
                : `<span class="pill pill-neutral">일정 없음</span>`
            }
          </td>
        </tr>
      `;
    })
    .join("");
}

// 만료 임박 알림 전용 테이블을 렌더링합니다.
function renderExpiringTable() {
  const items = getExpiringItems();
  const tbody = document.getElementById("expiring-table-body");

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5">
          <div class="empty-state">
            <h3>만료 임박 항목이 없습니다</h3>
            <p>모든 근로자의 비자·여권·등록증이 90일 이상 여유가 있습니다.</p>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = items
    .map(
      ({ worker, kind, date, info }) => `
      <tr data-open-worker="${escapeHtml(worker.id)}">
        <td>
          <div class="worker-name-ko">${escapeHtml(worker.nameKo)}</div>
          <div class="worker-name-en">${escapeHtml(worker.nationality || "-")} · ${escapeHtml(worker.visaType || "-")}</div>
        </td>
        <td><strong>${escapeHtml(kind)}</strong></td>
        <td class="tabular">${escapeHtml(date)}</td>
        <td><span class="pill ${info.badgeClass} tabular">${escapeHtml(info.label)}</span></td>
        <td>
          <div>${escapeHtml(worker.companyName || "미배정")}</div>
          <div class="worker-name-en tabular">${escapeHtml(worker.phone || "-")}</div>
        </td>
      </tr>
    `
    )
    .join("");
}

// 연계 한국 기업 카드 그리드를 렌더링합니다.
function renderCompaniesGrid() {
  const grid = document.getElementById("companies-grid");
  if (state.companies.length === 0) {
    grid.innerHTML = `
      <div class="card empty-state" style="grid-column: 1 / -1;">
        <h3>등록된 연계 기업이 없습니다</h3>
        <p>'+ 기업 등록' 버튼을 눌러 채용 한국 기업 정보를 추가해 보세요.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = state.companies
    .map((c) => {
      const assignedCount = state.workers.filter(
        (w) => w.companyId === c.id || (w.companyName && w.companyName === c.name)
      ).length;

      return `
        <article class="company-card">
          <div class="company-card-head">
            <div>
              <h3>${escapeHtml(c.name)}</h3>
              <span class="worker-name-en">${escapeHtml(c.industry || "업종 미입력")}</span>
            </div>
            <!-- 클릭 시 해당 기업에 소속된 직원 목록 모달을 여는 취업 인원 버튼입니다. -->
            <button type="button" class="pill pill-info pill-clickable tabular" data-view-company-workers="${escapeHtml(c.id)}" title="소속 직원 목록 보기">취업 인원 ${assignedCount}명</button>
          </div>
          <div class="company-meta-list">
            <div>담당자: ${escapeHtml(c.manager || "-")} (${escapeHtml(c.phone || "-")})</div>
            <div>사업자번호: <span class="tabular">${escapeHtml(c.bizNumber || "-")}</span></div>
            <div>주소: ${escapeHtml(c.address || "-")}</div>
          </div>
          <div class="company-card-foot">
            <span class="worker-name-en">${escapeHtml((c.memo || "").slice(0, 32))}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-edit-company="${escapeHtml(c.id)}">상세/수정</button>
          </div>
        </article>
      `;
    })
    .join("");
}

// Firestore 타임스탬프를 한국어 날짜·시간 문자열로 변환합니다.
function formatTimestampKo(ts) {
  if (!ts) return "";
  try {
    const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

// 관리자 권한 목록을 렌더링합니다.
function renderAdminsList() {
  const listEl = document.getElementById("admins-list");
  const countEl = document.getElementById("admins-total-count");
  const addForm = document.getElementById("admin-add-form");
  const readonlyNotice = document.getElementById("admin-readonly-notice");

  const superEmail = normalizeEmail(SUPER_ADMIN_EMAIL);
  const isSuper = normalizeEmail(state.user?.email) === superEmail;

  addForm.classList.toggle("hidden", !isSuper);
  if (readonlyNotice) {
    readonlyNotice.classList.toggle("hidden", isSuper);
  }

  // 최고 관리자 문서(최근 접속 기록 등)가 있으면 함께 병합합니다.
  const superDoc = state.admins.find((a) => normalizeEmail(a.email) === superEmail);
  const subAdmins = state.admins
    .filter((a) => normalizeEmail(a.email) !== superEmail)
    .sort((a, b) => {
      const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return normalizeEmail(a.email).localeCompare(normalizeEmail(b.email));
    });

  const items = [
    {
      email: superEmail,
      memo: "최고 관리자 (기본 계정)",
      displayName: superDoc?.displayName || "",
      lastLoginAt: superDoc?.lastLoginAt || null,
      createdAt: superDoc?.createdAt || null,
      isSuper: true,
      autoRegistered: false
    },
    ...subAdmins.map((a) => ({ ...a, email: normalizeEmail(a.email), isSuper: false }))
  ];

  if (countEl) {
    countEl.textContent = `총 ${items.length}명`;
  }

  listEl.innerHTML = items
    .map((item) => {
      const createdStr = formatTimestampKo(item.createdAt);
      const lastLoginStr = formatTimestampKo(item.lastLoginAt);
      const metaParts = [];
      if (item.displayName && !(item.memo || "").includes(item.displayName)) {
        metaParts.push(`이름: ${item.displayName}`);
      }
      if (createdStr) {
        metaParts.push(`등록: ${createdStr}`);
      }
      if (lastLoginStr) {
        metaParts.push(`최근 접속: ${lastLoginStr}`);
      }

      const roleBadge = item.isSuper
        ? `<span class="pill pill-success">최고 관리자</span>`
        : item.autoRegistered
          ? `<span class="pill pill-info">자동 등록</span>`
          : `<span class="pill pill-neutral">보조 관리자</span>`;

      const actionHtml = item.isSuper
        ? roleBadge
        : isSuper
          ? `<div class="admin-item-actions">${roleBadge}<button type="button" class="btn btn-danger btn-sm" data-remove-admin="${escapeHtml(item.email)}">삭제</button></div>`
          : roleBadge;

      return `
        <div class="note-item admin-item">
          <div class="admin-item-info">
            <div class="admin-item-email">${escapeHtml(item.email)}</div>
            <div class="worker-name-en">${escapeHtml(item.memo || "보조 관리자")}</div>
            ${
              metaParts.length > 0
                ? `<div class="admin-item-meta tabular">${escapeHtml(metaParts.join(" · "))}</div>`
                : ""
            }
          </div>
          ${actionHtml}
        </div>
      `;
    })
    .join("");
}

// 전체 UI를 최신 상태에 맞게 다시 그립니다.
function renderAll() {
  renderDashboard();
  renderWorkersTable();
  renderExpiringTable();
  renderCompaniesGrid();
  renderAdminsList();
}

// 드로어 내부의 5개 탭 중 선택한 탭을 활성화합니다.
function switchDrawerTab(tabKey) {
  document.querySelectorAll(".drawer-tabs .tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabKey);
  });
  document.querySelectorAll(".tab-pane").forEach((pane) => {
    pane.classList.toggle("hidden", pane.dataset.pane !== tabKey);
  });
}

// 비자/여권/등록증 만료일 입력값에 맞춰 실시간 D-Day 배지를 갱신합니다.
function refreshFormExpiryBadges() {
  const mappings = [
    { inputId: "w-visaExpiry", badgeId: "badge-visaExpiry" },
    { inputId: "w-passportExpiry", badgeId: "badge-passportExpiry" },
    { inputId: "w-arcExpiry", badgeId: "badge-arcExpiry" }
  ];
  mappings.forEach(({ inputId, badgeId }) => {
    const val = document.getElementById(inputId).value;
    const info = getExpiryInfo(val);
    const badge = document.getElementById(badgeId);
    badge.className = `pill ${info.badgeClass} tabular`;
    badge.textContent = info.label;
  });
}

// 5번째 탭의 서류 이미지 미리보기를 렌더링합니다.
function renderDocPreviews() {
  Object.keys(state.editingWorkerDocs).forEach((key) => {
    const box = document.querySelector(`[data-preview-doc="${key}"]`);
    if (!box) return;
    const url = state.editingWorkerDocs[key];
    if (url) {
      box.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(key)}" />`;
    } else {
      box.textContent = "등록된 이미지 없음";
    }
  });
}

// 근로자별 상담 메모 목록을 불러와 렌더링합니다.
async function loadWorkerNotesUi(workerId) {
  const disabledNotice = document.getElementById("notes-section-disabled");
  const activeBox = document.getElementById("notes-section-active");
  const listEl = document.getElementById("worker-notes-list");

  if (!workerId) {
    disabledNotice.classList.remove("hidden");
    activeBox.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }

  disabledNotice.classList.add("hidden");
  activeBox.classList.remove("hidden");
  listEl.innerHTML = `<div class="worker-name-en">메모를 불러오는 중...</div>`;

  try {
    const notes = await getWorkerNotes(workerId);
    if (notes.length === 0) {
      listEl.innerHTML = `<div class="worker-name-en">아직 등록된 상담 메모가 없습니다.</div>`;
      return;
    }
    listEl.innerHTML = notes
      .map((n) => {
        const timeStr = n.createdAt?.toDate ? n.createdAt.toDate().toLocaleString("ko-KR") : "방금";
        return `
          <div class="note-item">
            <div class="note-meta">
              <span>${escapeHtml(n.author || "관리자")} · ${escapeHtml(timeStr)}</span>
              <button type="button" class="btn-icon" style="width:auto;height:auto;font-size:11px;" data-delete-note="${escapeHtml(n.id)}">삭제</button>
            </div>
            <div>${escapeHtml(n.content)}</div>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    listEl.innerHTML = `<div class="auth-error">메모를 불러오지 못했습니다.</div>`;
  }
}

// 기존에 단일 문자열로 저장된 성명을 공백 기준으로 성(last)과 이름(first)으로 분리합니다.
function splitFullName(fullName) {
  const normalized = String(fullName || "").trim();
  if (!normalized) return { last: "", first: "" };
  const parts = normalized.split(/\s+/);
  if (parts.length === 1) {
    return { last: parts[0], first: "" };
  }
  return {
    last: parts[0],
    first: parts.slice(1).join(" ")
  };
}

// 이력서 탭에서 사용하는 3가지 동적 목록(학력, 경력, 자격증)의 필드 스키마 정의입니다.
const DYNAMIC_LIST_CONFIGS = {
  education: {
    containerId: "education-history-list",
    fields: [
      { key: "period", label: "재학기간", placeholder: "예: 2018.03 ~ 2022.02" },
      { key: "school", label: "학교명", placeholder: "예: 하노이 공과대학교" },
      { key: "major", label: "전공", placeholder: "예: 기계공학" },
      { key: "location", label: "소재지", placeholder: "예: 베트남 하노이" }
    ]
  },
  career: {
    containerId: "career-history-list",
    fields: [
      { key: "company", label: "근무회사", placeholder: "예: (주)대한정밀" },
      { key: "period", label: "근무기간", placeholder: "예: 2021.03 ~ 2024.02" },
      { key: "role", label: "부서/직책", placeholder: "예: 생산팀 / 사원" },
      { key: "statusReason", label: "근무상태(퇴사이유)", placeholder: "예: 계약만료, 재직중" }
    ]
  },
  certification: {
    containerId: "certification-history-list",
    fields: [
      { key: "type", label: "자격 종류", placeholder: "예: 지게차 운전기능사" },
      { key: "issuer", label: "발급 기관", placeholder: "예: 한국산업인력공단" },
      { key: "acquiredDate", label: "취득 일자", placeholder: "예: 2023.06.15" },
      { key: "note", label: "기타 사항", placeholder: "예: 1종 보통, 자격번호 등" }
    ]
  }
};

// 지정된 동적 목록 유형(education, career, certification)에 맞는 단일 입력 행 DOM 요소를 생성합니다.
function createDynamicRowElement(listType, entry = {}) {
  const config = DYNAMIC_LIST_CONFIGS[listType];
  const row = document.createElement("div");
  row.className = "edu-history-row";

  config.fields.forEach(({ key, label, placeholder }) => {
    const wrap = document.createElement("div");
    wrap.className = "edu-field";

    const labelEl = document.createElement("span");
    labelEl.className = "edu-field-label";
    labelEl.textContent = label;

    const inputEl = document.createElement("input");
    inputEl.type = "text";
    inputEl.className = "form-input";
    inputEl.dataset.rowField = key;
    inputEl.placeholder = placeholder;
    inputEl.value = entry[key] || "";

    wrap.appendChild(labelEl);
    wrap.appendChild(inputEl);
    row.appendChild(wrap);
  });

  // 행 단위 삭제 버튼을 배치합니다.
  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "btn btn-danger btn-sm edu-remove-btn";
  removeBtn.dataset.removeDynamicRow = listType;
  removeBtn.textContent = "삭제";
  row.appendChild(removeBtn);

  return row;
}

// 전달받은 배열 데이터를 해당 동적 목록 컨테이너에 렌더링합니다. 비어 있으면 빈 입력 행 1개를 기본 제공합니다.
function renderDynamicRows(listType, items = []) {
  const config = DYNAMIC_LIST_CONFIGS[listType];
  const container = document.getElementById(config.containerId);
  if (!container) return;
  container.innerHTML = "";

  const list = Array.isArray(items) && items.length > 0 ? items : [{}];
  list.forEach((entry) => {
    container.appendChild(createDynamicRowElement(listType, entry));
  });
}

// 현재 폼의 동적 목록에서 입력된 행들을 객체 배열로 수집합니다. (모든 칸이 비어 있는 행은 제외)
function collectDynamicEntries(listType) {
  const config = DYNAMIC_LIST_CONFIGS[listType];
  const container = document.getElementById(config.containerId);
  if (!container) return [];

  const result = [];
  container.querySelectorAll(".edu-history-row").forEach((row) => {
    const entry = {};
    let hasValue = false;
    config.fields.forEach(({ key }) => {
      const val = row.querySelector(`[data-row-field="${key}"]`)?.value.trim() || "";
      entry[key] = val;
      if (val) hasValue = true;
    });
    if (hasValue) {
      result.push(entry);
    }
  });
  return result;
}

// 과거 자유 텍스트로 저장된 경력/자격증 문자열을 줄바꿈 단위로 분해해 첫 번째 컬럼에 복원합니다.
function parseLegacyTextEntries(text, primaryKey) {
  if (!text || typeof text !== "string") return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ [primaryKey]: line }));
}

// 근로자 등록/상세 슬라이드 드로어를 엽니다.
async function openWorkerDrawer(workerId = null) {
  state.editingWorkerId = workerId;
  state.editingWorkerDocs = {
    photoUrl: "",
    passportImageUrl: "",
    arcFrontUrl: "",
    arcBackUrl: ""
  };

  // 이전 드로어에서 생성된 임시(레거시) 비자, 한국어 수준, 배치 직무, 결혼 상태 옵션을 정리합니다.
  const visaSelect = document.getElementById("w-visaType");
  visaSelect.querySelectorAll('option[data-legacy-visa="true"]').forEach((opt) => opt.remove());
  const koreanSelect = document.getElementById("w-koreanLevel");
  koreanSelect.querySelectorAll('option[data-legacy-korean="true"]').forEach((opt) => opt.remove());
  const jobRoleSelect = document.getElementById("w-jobRole");
  jobRoleSelect.querySelectorAll('option[data-legacy-jobrole="true"]').forEach((opt) => opt.remove());
  const maritalSelect = document.getElementById("w-maritalStatus");
  maritalSelect.querySelectorAll('option[data-legacy-marital="true"]').forEach((opt) => opt.remove());

  dom.workerForm.reset();
  // 민감번호 입력칸은 기본 마스킹(password) 상태로 초기화합니다.
  document.getElementById("w-passportNumber").type = "password";
  document.getElementById("w-arcNumber").type = "password";

  const worker = workerId ? state.workers.find((w) => w.id === workerId) : null;
  refreshCompanySelectOptions(worker?.companyId || "");

  // 기존 등록 근로자의 체류자격 코드가 현재 목록에 없는 경우 값 유실을 막기 위해 임시 옵션을 추가합니다.
  if (worker?.visaType && !VISA_TYPES.some((item) => item.code === worker.visaType)) {
    const legacyOpt = document.createElement("option");
    legacyOpt.value = worker.visaType;
    legacyOpt.textContent = `${worker.visaType} (기존 등록값)`;
    legacyOpt.dataset.legacyVisa = "true";
    visaSelect.appendChild(legacyOpt);
  }

  // 기존 등록 근로자의 한국어 수준이 현재 옵션 목록에 없는 경우 값 유실을 막기 위해 임시 옵션을 추가합니다.
  if (worker?.koreanLevel && !KOREAN_LEVELS.includes(worker.koreanLevel)) {
    const legacyKoreanOpt = document.createElement("option");
    legacyKoreanOpt.value = worker.koreanLevel;
    legacyKoreanOpt.textContent = `${worker.koreanLevel} (기존 등록값)`;
    legacyKoreanOpt.dataset.legacyKorean = "true";
    koreanSelect.appendChild(legacyKoreanOpt);
  }

  // 기존에 자유 텍스트로 저장된 배치 직무가 현재 5가지 목록에 없는 경우 값 유실을 막기 위해 임시 옵션을 추가합니다.
  if (worker?.jobRole && !JOB_ROLES.includes(worker.jobRole)) {
    const legacyJobRoleOpt = document.createElement("option");
    legacyJobRoleOpt.value = worker.jobRole;
    legacyJobRoleOpt.textContent = `${worker.jobRole} (기존 등록값)`;
    legacyJobRoleOpt.dataset.legacyJobrole = "true";
    jobRoleSelect.appendChild(legacyJobRoleOpt);
  }

  // 기존 등록 근로자의 결혼 상태 값이 현재 옵션 목록에 없는 경우 값 유실을 막기 위해 임시 옵션을 추가합니다.
  if (worker?.maritalStatus && !MARITAL_STATUSES.includes(worker.maritalStatus)) {
    const legacyMaritalOpt = document.createElement("option");
    legacyMaritalOpt.value = worker.maritalStatus;
    legacyMaritalOpt.textContent = `${worker.maritalStatus} (기존 등록값)`;
    legacyMaritalOpt.dataset.legacyMarital = "true";
    maritalSelect.appendChild(legacyMaritalOpt);
  }

  const titleEl = document.getElementById("drawer-worker-title");
  const badgeEl = document.getElementById("drawer-worker-badge");
  const deleteBtn = document.getElementById("btn-delete-worker");
  const scanBtn = document.getElementById("btn-scan-resume");
  const printBtn = document.getElementById("btn-print-resume");
  const exportWordBtn = document.getElementById("btn-export-word");
  const printDocsBtn = document.getElementById("btn-print-docs");

  if (worker) {
    titleEl.textContent = `${worker.nameKo || "근로자"} 상세 정보`;
    badgeEl.textContent = worker.status || "구직대기";
    badgeEl.className = `pill ${getStatusBadgeClass(worker.status)}`;
    badgeEl.classList.remove("hidden");
    deleteBtn.classList.remove("hidden");
    scanBtn.classList.add("hidden");
    printBtn.classList.remove("hidden");
    exportWordBtn.classList.remove("hidden");
    printDocsBtn.classList.remove("hidden");

    // 폼 필드 이름과 동일한 키를 일괄 바인딩합니다.
    Array.from(dom.workerForm.elements).forEach((el) => {
      if (el.name && worker[el.name] !== undefined) {
        el.value = worker[el.name];
      }
    });

    // 성/이름 분리 이전에 등록된 단일 성명(nameKo, nameEn) 데이터를 각 입력칸에 자동 분배합니다.
    if (!worker.nameKoLast && !worker.nameKoFirst && worker.nameKo) {
      const ko = splitFullName(worker.nameKo);
      document.getElementById("w-nameKoLast").value = ko.last;
      document.getElementById("w-nameKoFirst").value = ko.first;
    }
    if (!worker.nameEnLast && !worker.nameEnFirst && worker.nameEn) {
      const en = splitFullName(worker.nameEn);
      document.getElementById("w-nameEnLast").value = en.last;
      document.getElementById("w-nameEnFirst").value = en.first;
    }

    state.editingWorkerDocs.photoUrl = worker.photoUrl || "";
    // 기존에 저장된 학력·경력·자격증 배열을 동적 입력 행으로 복원합니다. (과거 자유 텍스트 데이터도 자동 호환)
    renderDynamicRows("education", worker.educationHistory || []);
    const careerItems =
      Array.isArray(worker.careerEntries) && worker.careerEntries.length > 0
        ? worker.careerEntries
        : parseLegacyTextEntries(worker.careerHistory, "company");
    renderDynamicRows("career", careerItems);

    const certItems =
      Array.isArray(worker.certificationEntries) && worker.certificationEntries.length > 0
        ? worker.certificationEntries
        : parseLegacyTextEntries(worker.certifications, "type");
    renderDynamicRows("certification", certItems);
  } else {
    titleEl.textContent = "신규 근로자 등록";
    badgeEl.classList.add("hidden");
    deleteBtn.classList.add("hidden");
    scanBtn.classList.remove("hidden");
    printBtn.classList.add("hidden");
    exportWordBtn.classList.add("hidden");
    printDocsBtn.classList.add("hidden");
    document.getElementById("w-status").value = "구직대기";
    renderDynamicRows("education", []);
    renderDynamicRows("career", []);
    renderDynamicRows("certification", []);
  }

  refreshFormExpiryBadges();
  renderDocPreviews();
  switchDrawerTab("basic");
  dom.workerDrawerBackdrop.classList.remove("hidden");

  loadWorkerNotesUi(workerId);

  if (workerId) {
    try {
      const docs = await getWorkerDocuments(workerId);
      state.editingWorkerDocs = {
        photoUrl: docs.photoUrl || worker?.photoUrl || "",
        passportImageUrl: docs.passportImageUrl || "",
        arcFrontUrl: docs.arcFrontUrl || "",
        arcBackUrl: docs.arcBackUrl || ""
      };
      renderDocPreviews();
    } catch (err) {
      showToast("서류 이미지를 불러오지 못했습니다.", true);
    }
  }
}

// 스캔된 Word(.docx) 이력서 데이터를 신규 근로자 등록 폼의 각 탭 입력 필드에 자동 채웁니다.
function applyScannedResumeData(result) {
  let filledFieldCount = 0;
  const fields = result.fields || {};

  // 1·2·3번 탭의 일반 입력(input, select, textarea) 항목을 매칭하여 반영합니다.
  Object.entries(fields).forEach(([key, value]) => {
    if (!value) return;
    const el = dom.workerForm.elements[key];
    if (!el) return;

    if (el.tagName === "SELECT") {
      const hasOption = Array.from(el.options).some((opt) => opt.value === value);
      if (hasOption) {
        el.value = value;
        filledFieldCount += 1;
      }
    } else {
      el.value = value;
      filledFieldCount += 1;
    }
  });

  // 3번 탭의 동적 목록(학력·경력·자격증)을 반영합니다.
  const eduCount = Array.isArray(result.educationHistory) ? result.educationHistory.length : 0;
  if (eduCount > 0) {
    renderDynamicRows("education", result.educationHistory);
  }
  const careerCount = Array.isArray(result.careerEntries) ? result.careerEntries.length : 0;
  if (careerCount > 0) {
    renderDynamicRows("career", result.careerEntries);
  }
  const certCount = Array.isArray(result.certificationEntries) ? result.certificationEntries.length : 0;
  if (certCount > 0) {
    renderDynamicRows("certification", result.certificationEntries);
  }

  // 5번 탭의 증명사진 미리보기를 반영합니다.
  const hasPhoto = Boolean(result.photoUrl);
  if (hasPhoto) {
    state.editingWorkerDocs.photoUrl = result.photoUrl;
    renderDocPreviews();
  }

  // 비자 만료일 등 D-Day 배지를 즉시 갱신합니다.
  refreshFormExpiryBadges();

  if (filledFieldCount === 0 && eduCount === 0 && careerCount === 0 && certCount === 0 && !hasPhoto) {
    showToast("이력서 파일에서 인식된 내용이 없습니다. 표준 Word(.docx) 양식인지 확인해 주세요.", true);
    return;
  }

  const summaryParts = [];
  if (filledFieldCount > 0) summaryParts.push(`항목 ${filledFieldCount}개`);
  if (eduCount > 0) summaryParts.push(`학력 ${eduCount}건`);
  if (careerCount > 0) summaryParts.push(`경력 ${careerCount}건`);
  if (certCount > 0) summaryParts.push(`자격증 ${certCount}건`);
  if (hasPhoto) summaryParts.push("증명사진");

  showToast(`이력서 스캔 완료: ${summaryParts.join(" · ")} 자동 입력됨. 내용 확인 후 '저장하기'를 눌러주세요.`);
}

// 근로자 드로어를 닫습니다.
function closeWorkerDrawer() {
  dom.workerDrawerBackdrop.classList.add("hidden");
  state.editingWorkerId = null;
}

// 폼에서 근로자 데이터 객체를 추출해 저장합니다.
async function handleSaveWorker() {
  if (!dom.workerForm.reportValidity()) {
    switchDrawerTab("basic");
    return;
  }

  const payload = {};
  Array.from(dom.workerForm.elements).forEach((el) => {
    if (el.name) {
      payload[el.name] = el.value.trim();
    }
  });
  // 분리 입력받은 성과 이름을 조합하여 목록·검색·이력서 인쇄용 전체 성명 필드를 생성합니다.
  payload.nameKo = [payload.nameKoLast, payload.nameKoFirst].filter(Boolean).join(" ").trim();
  payload.nameEn = [payload.nameEnLast, payload.nameEnFirst].filter(Boolean).join(" ").trim();
  // 동적 입력된 학력·경력·자격증 목록을 구조화 배열로 저장하고, 하위 호환 요약 문자열도 함께 동기화합니다.
  payload.educationHistory = collectDynamicEntries("education");
  payload.careerEntries = collectDynamicEntries("career");
  payload.careerHistory = payload.careerEntries
    .map((c) => [c.company, c.period, c.role, c.statusReason].filter(Boolean).join(" / "))
    .join("\n");
  payload.certificationEntries = collectDynamicEntries("certification");
  payload.certifications = payload.certificationEntries
    .map((c) => [c.type, c.issuer, c.acquiredDate, c.note].filter(Boolean).join(" / "))
    .join("\n");
  // 증명사진은 목록과 이력서 인쇄에 바로 표시되도록 기본 문서에도 저장합니다.
  payload.photoUrl = state.editingWorkerDocs.photoUrl || "";

  const saveBtn = document.getElementById("btn-save-worker");
  saveBtn.disabled = true;
  saveBtn.textContent = "저장 중...";

  try {
    const savedId = await saveWorker(state.editingWorkerId, payload, state.user?.email);
    await saveWorkerDocuments(savedId, state.editingWorkerDocs, state.user?.email);
    showToast("근로자 정보가 저장되었습니다.");
    closeWorkerDrawer();
  } catch (err) {
    showToast(`저장 중 오류가 발생했습니다: ${err.message}`, true);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "저장하기";
  }
}

// 기업 등록/수정 모달을 엽니다.
function openCompanyModal(companyId = null) {
  state.editingCompanyId = companyId;
  dom.companyForm.reset();

  const company = companyId ? state.companies.find((c) => c.id === companyId) : null;
  const titleEl = document.getElementById("company-modal-title");
  const deleteBtn = document.getElementById("btn-delete-company");

  if (company) {
    titleEl.textContent = "연계 기업 정보 수정";
    deleteBtn.classList.remove("hidden");
    Array.from(dom.companyForm.elements).forEach((el) => {
      if (el.name && company[el.name] !== undefined) {
        el.value = company[el.name];
      }
    });
  } else {
    titleEl.textContent = "신규 연계 기업 등록";
    deleteBtn.classList.add("hidden");
  }

  dom.companyModalBackdrop.classList.remove("hidden");
}

// 선택한 연계 기업에 소속된 직원 목록 모달을 엽니다.
function openCompanyWorkersModal(companyId) {
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) return;

  const assignedWorkers = state.workers.filter(
    (w) => w.companyId === company.id || (w.companyName && w.companyName === company.name)
  );

  document.getElementById("company-workers-modal-title").textContent = `${company.name} 소속 직원 목록`;
  document.getElementById("company-workers-modal-count").textContent = `총 ${assignedWorkers.length}명`;

  const bodyEl = document.getElementById("company-workers-modal-body");
  if (assignedWorkers.length === 0) {
    bodyEl.innerHTML = `
      <div class="empty-state" style="padding: 40px 20px;">
        <h3>소속된 직원이 없습니다</h3>
        <p>근로자 상세 정보의 '4. 취업기업·메모' 탭에서 이 기업을 선택하면 여기에 표시됩니다.</p>
      </div>
    `;
  } else {
    const rowsHtml = assignedWorkers
      .map((w) => {
        const initial = (w.nameKo || w.nameEn || "?").slice(0, 1);
        const thumb = w.photoUrl
          ? `<img src="${escapeHtml(w.photoUrl)}" alt="${escapeHtml(w.nameKo)}" />`
          : escapeHtml(initial);
        return `
          <tr data-open-worker="${escapeHtml(w.id)}" title="클릭하여 직원 상세 정보 열기">
            <td>
              <div class="worker-cell">
                <div class="worker-thumb">${thumb}</div>
                <div>
                  <div class="worker-name-ko">${escapeHtml(w.nameKo || "-")}</div>
                  <div class="worker-name-en">${escapeHtml(w.nameEn || "-")}</div>
                </div>
              </div>
            </td>
            <td>
              <div>${escapeHtml(w.nationality || "-")}</div>
              <div class="worker-name-en tabular">${escapeHtml(w.phone || "-")}</div>
            </td>
            <td>
              <div><strong>${escapeHtml(w.visaType || "-")}</strong></div>
              <div class="worker-name-en">${escapeHtml(w.jobRole || "직무 미지정")}</div>
            </td>
            <td class="tabular">${escapeHtml(w.hireDate || "-")}</td>
            <td>
              <span class="pill ${getStatusBadgeClass(w.status)}">${escapeHtml(w.status || "구직대기")}</span>
            </td>
          </tr>
        `;
      })
      .join("");

    bodyEl.innerHTML = `
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>근로자</th>
              <th>국적 / 연락처</th>
              <th>비자 / 배치 직무</th>
              <th>입사일</th>
              <th>진행 상태</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  dom.companyWorkersModalBackdrop.classList.remove("hidden");
}

// 기업 정보를 저장합니다.
async function handleSaveCompany() {
  if (!dom.companyForm.reportValidity()) return;

  const payload = {};
  Array.from(dom.companyForm.elements).forEach((el) => {
    if (el.name) payload[el.name] = el.value.trim();
  });

  try {
    await saveCompany(state.editingCompanyId, payload, state.user?.email);
    showToast("기업 정보가 저장되었습니다.");
    dom.companyModalBackdrop.classList.add("hidden");
  } catch (err) {
    showToast(`기업 저장 실패: ${err.message}`, true);
  }
}

// 로그인한 관리자 세션에 맞춰 실시간 데이터 구독을 시작합니다.
function startAuthorizedSession(user) {
  state.user = user;
  dom.authScreen.classList.add("hidden");
  dom.appShell.classList.remove("hidden");

  document.getElementById("user-name").textContent = user.displayName || "관리자";
  document.getElementById("user-email").textContent = user.email || "";
  const avatarEl = document.getElementById("user-avatar");
  if (user.photoURL) {
    avatarEl.innerHTML = `<img src="${escapeHtml(user.photoURL)}" alt="프로필" />`;
  } else {
    avatarEl.textContent = (user.email || "A").slice(0, 1).toUpperCase();
  }

  clearSubscriptions();
  const handleFirestoreError = (err) => {
    showToast(`데이터 동기화 오류 (${err.code || err.message})`, true);
  };

  state.unsubscribers.push(
    subscribeWorkers((list) => {
      state.workers = list;
      renderAll();
    }, handleFirestoreError),
    subscribeCompanies((list) => {
      state.companies = list;
      renderAll();
    }, handleFirestoreError),
    subscribeAdmins((list) => {
      state.admins = list;
      renderAdminsList();
    }, handleFirestoreError),
    subscribeResumePresets((list) => {
      state.resumePresets = list;
      if (!dom.resumeOutputModalBackdrop.classList.contains("hidden")) {
        renderResumePresetsList();
      }
    }, handleFirestoreError)
  );

  // 로그인 성공 계정의 최근 접속 시각과 프로필명을 비동기로 갱신합니다.
  recordAdminLogin(user);

  // 최고 관리자 로그인 시 초기 1회에 한해 기존 이용 계정을 허용 목록에 자동 등록합니다.
  if (normalizeEmail(user.email) === normalizeEmail(SUPER_ADMIN_EMAIL)) {
    syncExistingAccountsToAdmins(user.email)
      .then((addedCount) => {
        if (addedCount > 0) {
          showToast(`기존 이용 계정 ${addedCount}건이 관리자 목록에 자동 등록되었습니다.`);
        }
      })
      .catch((err) => {
        console.error("기존 계정 자동 등록 중 오류:", err);
      });
  }
}

// 이력서 출력 항목 선택 모달의 24개 개별 체크박스를 그룹별로 렌더링합니다.
function renderResumeFieldChecklist() {
  const container = document.getElementById("resume-fields-checklist");
  if (!container) return;

  const selected = normalizeSelectedFields(state.resumeOutput.selectedFields);
  container.innerHTML = RESUME_FIELD_GROUPS.map(
    (group) => `
      <div class="resume-field-group">
        <h3 class="resume-field-group-title">${escapeHtml(group.title)}</h3>
        <div class="resume-field-grid">
          ${group.fields
            .map(({ key, label }) => {
              const checked = Boolean(selected[key]);
              return `
                <label class="resume-field-item${checked ? "" : " unchecked"}">
                  <input type="checkbox" data-resume-field="${escapeHtml(key)}" ${checked ? "checked" : ""} />
                  <span>${escapeHtml(label)}</span>
                </label>
              `;
            })
            .join("")}
        </div>
      </div>
    `
  ).join("");
}

// 우측 실시간 A4 미리보기와 선택 개수 배지를 현재 체크 상태에 맞춰 갱신합니다.
function renderResumeLivePreview() {
  const previewEl = document.getElementById("resume-output-live-preview");
  const countBadge = document.getElementById("resume-output-count-badge");
  const selected = normalizeSelectedFields(state.resumeOutput.selectedFields);

  if (countBadge) {
    const count = countSelectedFields(selected);
    countBadge.textContent = `${count} / ${RESUME_FIELD_KEYS.length} 항목 선택`;
  }

  if (previewEl && state.resumeOutput.payload) {
    previewEl.innerHTML = buildResumeHtml(state.resumeOutput.payload, selected);
  }

  saveLastSelectedFields(selected);
}

// Firestore에 저장된 이력서 출력 프리셋 원클릭 버튼 목록과 편집 바 상태를 렌더링합니다.
function renderResumePresetsList() {
  const listEl = document.getElementById("resume-presets-list");
  const updateBtn = document.getElementById("btn-resume-preset-update");
  const clearEditBtn = document.getElementById("btn-resume-preset-clear-edit");
  const hintEl = document.getElementById("resume-preset-edit-hint");
  if (!listEl) return;

  // 선택 중이던 프리셋이 다른 관리자 등에 의해 삭제된 경우 편집 상태를 초기화합니다.
  const activePreset = state.resumePresets.find((p) => p.id === state.resumeOutput.activePresetId) || null;
  if (!activePreset && state.resumeOutput.activePresetId) {
    state.resumeOutput.activePresetId = null;
  }

  if (state.resumePresets.length === 0) {
    listEl.innerHTML = `<span class="resume-presets-empty">등록된 프리셋이 없습니다. 아래에서 이름을 입력해 첫 프리셋을 등록해 보세요.</span>`;
  } else {
    listEl.innerHTML = state.resumePresets
      .map((preset) => {
        const isActive = preset.id === state.resumeOutput.activePresetId;
        const selectedCount = countSelectedFields(preset.fields);
        return `
          <div class="resume-preset-chip${isActive ? " active" : ""}">
            <button
              type="button"
              class="resume-preset-chip-apply"
              data-apply-resume-preset="${escapeHtml(preset.id)}"
              title="${escapeHtml(preset.name)} (${selectedCount}개 항목 선택)"
            >${escapeHtml(preset.name)}</button>
            <button
              type="button"
              class="resume-preset-chip-delete"
              data-delete-resume-preset="${escapeHtml(preset.id)}"
              aria-label="${escapeHtml(preset.name)} 프리셋 삭제"
              title="프리셋 삭제"
            >✕</button>
          </div>
        `;
      })
      .join("");
  }

  if (updateBtn) updateBtn.disabled = !activePreset;
  if (clearEditBtn) clearEditBtn.classList.toggle("hidden", !activePreset);
  if (hintEl) {
    hintEl.textContent = activePreset
      ? `현재 '${activePreset.name}' 프리셋을 편집 중입니다. 항목이나 이름을 수정한 뒤 '선택 프리셋 수정'을 눌러 저장하세요.`
      : "원하는 항목을 체크한 뒤 이름을 입력해 프리셋으로 등록하거나, 기존 프리셋을 클릭해 직접 편집할 수 있습니다.";
  }
}

// 이력서 출력 항목 선택 및 실시간 A4 미리보기 모달을 엽니다.
function openResumeOutputModal(payload, mode = "print") {
  state.resumeOutput.payload = payload;
  state.resumeOutput.mode = mode;
  state.resumeOutput.selectedFields = loadLastSelectedFields();

  // 현재 체크 상태와 완전히 일치하는 프리셋이 있으면 자동으로 선택 표시합니다.
  const matchedPreset = state.resumePresets.find((preset) =>
    areFieldSelectionsEqual(preset.fields, state.resumeOutput.selectedFields)
  );
  state.resumeOutput.activePresetId = matchedPreset ? matchedPreset.id : null;

  const nameInput = document.getElementById("resume-preset-name-input");
  if (nameInput) {
    nameInput.value = matchedPreset ? matchedPreset.name : "";
  }

  const workerBadge = document.getElementById("resume-output-worker-badge");
  if (workerBadge) {
    workerBadge.textContent = payload.nameKo || payload.nameEn || "근로자";
  }

  // 어떤 버튼으로 모달을 열었는지에 따라 기본 실행 버튼을 강조합니다.
  const confirmPrintBtn = document.getElementById("btn-confirm-resume-print");
  const confirmWordBtn = document.getElementById("btn-confirm-resume-word");
  if (confirmPrintBtn && confirmWordBtn) {
    confirmPrintBtn.className = `btn ${mode === "print" ? "btn-primary" : "btn-secondary"}`;
    confirmWordBtn.className = `btn ${mode === "word" ? "btn-primary" : "btn-secondary"}`;
  }

  renderResumePresetsList();
  renderResumeFieldChecklist();
  renderResumeLivePreview();
  dom.resumeOutputModalBackdrop.classList.remove("hidden");
}

// 이력서 출력 항목 선택 모달을 닫습니다.
function closeResumeOutputModal() {
  dom.resumeOutputModalBackdrop.classList.add("hidden");
}

// 이벤트 리스너를 한곳에서 바인딩합니다.
function bindEvents() {
  dom.btnGoogleLogin.addEventListener("click", async () => {
    dom.authError.classList.add("hidden");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      dom.authError.textContent = `Google 로그인 오류: ${err.message}`;
      dom.authError.classList.remove("hidden");
    }
  });

  dom.btnLogout.addEventListener("click", async () => {
    clearSubscriptions();
    await signOut(auth);
  });

  dom.btnMobileMenu.addEventListener("click", () => {
    dom.sidebar.classList.toggle("open");
  });

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.goto));
  });

  dom.globalSearchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    if (state.currentView === "dashboard" && state.searchQuery.trim()) {
      switchView("workers");
    }
    renderWorkersTable();
  });

  ["filter-status", "filter-visa", "filter-expiry"].forEach((id) => {
    document.getElementById(id).addEventListener("change", (e) => {
      const key = id.replace("filter-", "");
      state.filters[key] = e.target.value;
      renderWorkersTable();
    });
  });

  dom.btnExportCsv.addEventListener("click", () => {
    const target = getFilteredWorkers();
    if (target.length === 0) {
      showToast("내보낼 근로자 데이터가 없습니다.", true);
      return;
    }
    exportWorkersToCsv(target);
    showToast(`${target.length}명의 명단을 CSV 파일로 저장했습니다.`);
  });

  dom.btnAddWorker.addEventListener("click", () => openWorkerDrawer(null));
  dom.btnAddCompany.addEventListener("click", () => openCompanyModal(null));

  document.getElementById("btn-close-drawer").addEventListener("click", closeWorkerDrawer);
  document.getElementById("btn-cancel-drawer").addEventListener("click", closeWorkerDrawer);
  document.getElementById("btn-save-worker").addEventListener("click", handleSaveWorker);

  // 신규 근로자 등록: Word(.docx) 이력서 파일 스캔 버튼 및 파일 선택 이벤트입니다.
  const scanResumeBtn = document.getElementById("btn-scan-resume");
  const resumeDocxInput = document.getElementById("resume-docx-input");
  if (scanResumeBtn && resumeDocxInput) {
    scanResumeBtn.addEventListener("click", () => {
      resumeDocxInput.value = "";
      resumeDocxInput.click();
    });

    resumeDocxInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const originalLabel = scanResumeBtn.textContent;
      scanResumeBtn.disabled = true;
      scanResumeBtn.textContent = "스캔 중...";

      try {
        const scanned = await scanResumeDocx(file);
        applyScannedResumeData(scanned);
      } catch (err) {
        showToast(`이력서 스캔 실패: ${err.message}`, true);
      } finally {
        scanResumeBtn.disabled = false;
        scanResumeBtn.textContent = originalLabel;
        resumeDocxInput.value = "";
      }
    });
  }

  document.getElementById("btn-delete-worker").addEventListener("click", async () => {
    if (!state.editingWorkerId) return;
    if (!window.confirm("이 근로자의 모든 정보와 서류 이미지를 삭제하시겠습니까?")) return;
    try {
      await deleteWorker(state.editingWorkerId);
      showToast("근로자 정보가 삭제되었습니다.");
      closeWorkerDrawer();
    } catch (err) {
      showToast(`삭제 오류: ${err.message}`, true);
    }
  });

  // 현재 드로어 폼에 입력된 이력서 출력용 데이터를 일괄 수집합니다.
  const collectResumeOutputPayload = () => {
    const payload = {};
    Array.from(dom.workerForm.elements).forEach((el) => {
      if (el.name) payload[el.name] = el.value.trim();
    });
    // 분리 입력된 성과 이름을 조합하여 이력서 출력용 전체 성명을 구성합니다.
    payload.nameKo = [payload.nameKoLast, payload.nameKoFirst].filter(Boolean).join(" ").trim();
    payload.nameEn = [payload.nameEnLast, payload.nameEnFirst].filter(Boolean).join(" ").trim();
    // 현재 화면에 입력된 학력·경력·자격증 목록과 증명사진을 출력 데이터에 포함합니다.
    payload.educationHistory = collectDynamicEntries("education");
    payload.careerEntries = collectDynamicEntries("career");
    payload.certificationEntries = collectDynamicEntries("certification");
    payload.photoUrl = state.editingWorkerDocs.photoUrl || "";
    return payload;
  };

  document.getElementById("btn-print-resume").addEventListener("click", () => {
    openResumeOutputModal(collectResumeOutputPayload(), "print");
  });

  // 현재 근로자 이력서를 정식 Microsoft Word(.docx) 파일로 출력하기 전에 항목 선택 및 미리보기 모달을 엽니다.
  const exportWordBtnEl = document.getElementById("btn-export-word");
  if (exportWordBtnEl) {
    exportWordBtnEl.addEventListener("click", () => {
      openResumeOutputModal(collectResumeOutputPayload(), "word");
    });
  }

  // 이력서 출력 항목 선택 모달 닫기 및 취소 버튼
  document.getElementById("btn-close-resume-output-modal").addEventListener("click", closeResumeOutputModal);
  document.getElementById("btn-cancel-resume-output").addEventListener("click", closeResumeOutputModal);

  // 전체 선택 / 전체 해제 빠른 버튼
  document.getElementById("btn-resume-select-all").addEventListener("click", () => {
    state.resumeOutput.selectedFields = createAllSelectedFields(true);
    renderResumeFieldChecklist();
    renderResumeLivePreview();
  });
  document.getElementById("btn-resume-deselect-all").addEventListener("click", () => {
    state.resumeOutput.selectedFields = createAllSelectedFields(false);
    renderResumeFieldChecklist();
    renderResumeLivePreview();
  });

  // 24개 개별 항목 체크박스 변경 시 실시간 A4 미리보기를 즉시 갱신합니다.
  document.getElementById("resume-fields-checklist").addEventListener("change", (e) => {
    const checkbox = e.target.closest('input[type="checkbox"][data-resume-field]');
    if (!checkbox) return;
    const key = checkbox.dataset.resumeField;
    state.resumeOutput.selectedFields[key] = checkbox.checked;
    const itemLabel = checkbox.closest(".resume-field-item");
    if (itemLabel) {
      itemLabel.classList.toggle("unchecked", !checkbox.checked);
    }
    renderResumeLivePreview();
  });

  // Firestore 프리셋 원클릭 적용 및 삭제 이벤트 위임
  document.getElementById("resume-presets-list").addEventListener("click", async (e) => {
    const applyBtn = e.target.closest("[data-apply-resume-preset]");
    if (applyBtn) {
      const presetId = applyBtn.dataset.applyResumePreset;
      const preset = state.resumePresets.find((p) => p.id === presetId);
      if (!preset) return;

      state.resumeOutput.activePresetId = preset.id;
      state.resumeOutput.selectedFields = normalizeSelectedFields(preset.fields);
      const nameInput = document.getElementById("resume-preset-name-input");
      if (nameInput) nameInput.value = preset.name || "";

      renderResumePresetsList();
      renderResumeFieldChecklist();
      renderResumeLivePreview();
      showToast(`'${preset.name}' 프리셋을 적용했습니다.`);
      return;
    }

    const deleteBtn = e.target.closest("[data-delete-resume-preset]");
    if (deleteBtn) {
      const presetId = deleteBtn.dataset.deleteResumePreset;
      const preset = state.resumePresets.find((p) => p.id === presetId);
      if (!preset) return;
      if (!window.confirm(`'${preset.name}' 프리셋을 삭제하시겠습니까?\n(모든 관리자의 목록에서 함께 삭제됩니다.)`)) {
        return;
      }
      try {
        await deleteResumePreset(presetId);
        if (state.resumeOutput.activePresetId === presetId) {
          state.resumeOutput.activePresetId = null;
          const nameInput = document.getElementById("resume-preset-name-input");
          if (nameInput) nameInput.value = "";
        }
        showToast(`'${preset.name}' 프리셋이 삭제되었습니다.`);
      } catch (err) {
        showToast(`프리셋 삭제 오류: ${err.message}`, true);
      }
    }
  });

  // 현재 체크박스 상태를 새 Firestore 프리셋으로 등록합니다.
  document.getElementById("btn-resume-preset-save-new").addEventListener("click", async () => {
    const nameInput = document.getElementById("resume-preset-name-input");
    const name = nameInput?.value.trim() || "";
    if (!name) {
      showToast("등록할 프리셋 이름을 입력해 주세요.", true);
      nameInput?.focus();
      return;
    }

    const saveBtn = document.getElementById("btn-resume-preset-save-new");
    saveBtn.disabled = true;
    try {
      const createdId = await saveResumePreset(
        null,
        {
          name,
          fields: normalizeSelectedFields(state.resumeOutput.selectedFields)
        },
        state.user?.email
      );
      state.resumeOutput.activePresetId = createdId;
      renderResumePresetsList();
      showToast(`'${name}' 프리셋이 클라우드에 등록되었습니다.`);
    } catch (err) {
      showToast(`프리셋 등록 오류: ${err.message}`, true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  // 선택된 기존 Firestore 프리셋의 이름과 항목 구성을 현재 상태로 덮어쓰기 수정합니다.
  document.getElementById("btn-resume-preset-update").addEventListener("click", async () => {
    const presetId = state.resumeOutput.activePresetId;
    if (!presetId) return;

    const nameInput = document.getElementById("resume-preset-name-input");
    const name = nameInput?.value.trim() || "";
    if (!name) {
      showToast("수정할 프리셋 이름을 입력해 주세요.", true);
      nameInput?.focus();
      return;
    }

    const updateBtn = document.getElementById("btn-resume-preset-update");
    updateBtn.disabled = true;
    try {
      await saveResumePreset(
        presetId,
        {
          name,
          fields: normalizeSelectedFields(state.resumeOutput.selectedFields)
        },
        state.user?.email
      );
      showToast(`'${name}' 프리셋이 수정되었습니다.`);
    } catch (err) {
      showToast(`프리셋 수정 오류: ${err.message}`, true);
    } finally {
      updateBtn.disabled = !state.resumeOutput.activePresetId;
    }
  });

  // 현재 편집 중인 프리셋 선택 상태를 해제합니다.
  document.getElementById("btn-resume-preset-clear-edit").addEventListener("click", () => {
    state.resumeOutput.activePresetId = null;
    const nameInput = document.getElementById("resume-preset-name-input");
    if (nameInput) nameInput.value = "";
    renderResumePresetsList();
  });

  // 모달 하단 'A4 이력서 인쇄/PDF' 실행 버튼
  document.getElementById("btn-confirm-resume-print").addEventListener("click", () => {
    if (!state.resumeOutput.payload) return;
    printWorkerResume(state.resumeOutput.payload, state.resumeOutput.selectedFields);
  });

  // 모달 하단 '이력서 Word 출력' 실행 버튼
  const confirmWordBtnEl = document.getElementById("btn-confirm-resume-word");
  confirmWordBtnEl.addEventListener("click", async () => {
    if (!state.resumeOutput.payload) return;
    const originalLabel = confirmWordBtnEl.textContent;
    confirmWordBtnEl.disabled = true;
    confirmWordBtnEl.textContent = "생성 중...";
    try {
      const filename = await exportWorkerResumeDocx(
        state.resumeOutput.payload,
        state.resumeOutput.selectedFields
      );
      showToast(`Word 이력서(${filename})가 다운로드되었습니다.`);
    } catch (err) {
      showToast(`Word 출력 오류: ${err.message}`, true);
    } finally {
      confirmWordBtnEl.disabled = false;
      confirmWordBtnEl.textContent = originalLabel;
    }
  });

  // 등록된 서류 사본 이미지만 선별하여 A4 인쇄/PDF 출력을 실행합니다.
  document.getElementById("btn-print-docs").addEventListener("click", () => {
    const hasAnyDoc = Object.values(state.editingWorkerDocs).some((url) => Boolean(url));
    if (!hasAnyDoc) {
      showToast("인쇄할 등록된 서류 이미지가 없습니다.", true);
      return;
    }

    const payload = {};
    Array.from(dom.workerForm.elements).forEach((el) => {
      if (el.name) payload[el.name] = el.value.trim();
    });
    payload.nameKo = [payload.nameKoLast, payload.nameKoFirst].filter(Boolean).join(" ").trim();
    payload.nameEn = [payload.nameEnLast, payload.nameEnFirst].filter(Boolean).join(" ").trim();
    printWorkerDocuments(payload, state.editingWorkerDocs);
  });

  // 학력·경력·자격증 동적 목록의 행 추가 및 행 삭제 이벤트를 일괄 등록합니다.
  const dynamicListBindings = [
    { type: "education", addBtnId: "btn-add-education" },
    { type: "career", addBtnId: "btn-add-career" },
    { type: "certification", addBtnId: "btn-add-certification" }
  ];
  dynamicListBindings.forEach(({ type, addBtnId }) => {
    const config = DYNAMIC_LIST_CONFIGS[type];
    const addBtn = document.getElementById(addBtnId);
    const container = document.getElementById(config.containerId);
    if (addBtn && container) {
      addBtn.addEventListener("click", () => {
        container.appendChild(createDynamicRowElement(type));
      });
      // 최소 1행은 유지하며 마지막 행 삭제 시 입력값만 초기화합니다.
      container.addEventListener("click", (e) => {
        const removeBtn = e.target.closest(`[data-remove-dynamic-row="${type}"]`);
        if (!removeBtn) return;
        const row = removeBtn.closest(".edu-history-row");
        if (!row) return;

        if (container.querySelectorAll(".edu-history-row").length <= 1) {
          row.querySelectorAll("input").forEach((input) => {
            input.value = "";
          });
        } else {
          row.remove();
        }
      });
    }
  });

  document.querySelectorAll(".drawer-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchDrawerTab(btn.dataset.tab));
  });

  ["w-visaExpiry", "w-passportExpiry", "w-arcExpiry"].forEach((id) => {
    document.getElementById(id).addEventListener("change", refreshFormExpiryBadges);
  });

  document.getElementById("w-companyId").addEventListener("change", (e) => {
    const selected = state.companies.find((c) => c.id === e.target.value);
    if (selected) {
      document.getElementById("w-companyName").value = selected.name;
    }
  });

  // 민감번호 마스킹 토글 버튼
  document.querySelectorAll("[data-toggle-mask]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.toggleMask);
      if (!target) return;
      target.type = target.type === "password" ? "text" : "password";
    });
  });

  // 서류 이미지 자동 압축 업로드
  document.querySelectorAll(".doc-file-input").forEach((input) => {
    input.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      const key = input.dataset.docKey;
      if (!file || !key) return;
      try {
        const result = await compressImageFile(file);
        state.editingWorkerDocs[key] = result.dataUrl;
        renderDocPreviews();
        showToast(`이미지가 ${result.sizeKB}KB로 최적화되어 준비되었습니다.`);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        input.value = "";
      }
    });
  });

  // 서류 이미지 삭제 버튼: 등록된 이미지가 있을 때만 경고 확인 모달을 띄웁니다.
  const docDeleteBackdrop = document.getElementById("doc-delete-confirm-backdrop");
  const docDeleteMessage = document.getElementById("doc-delete-confirm-message");
  const closeDocDeleteModal = () => {
    state.pendingDeleteDocKey = null;
    docDeleteBackdrop.classList.add("hidden");
  };

  document.querySelectorAll(".doc-clear-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.docKey;
      // 등록된 이미지가 없으면 경고창을 띄우지 않습니다.
      if (!key || !state.editingWorkerDocs[key]) return;
      state.pendingDeleteDocKey = key;
      const docLabel = DOC_LABELS[key] || "서류";
      docDeleteMessage.textContent = `등록된 '${docLabel}' 이미지를 삭제하시겠습니까?`;
      docDeleteBackdrop.classList.remove("hidden");
    });
  });

  // 경고 확인 모달에서 '예'를 클릭한 경우에만 이미지를 삭제합니다.
  document.getElementById("btn-doc-delete-yes").addEventListener("click", () => {
    const key = state.pendingDeleteDocKey;
    if (key) {
      state.editingWorkerDocs[key] = "";
      renderDocPreviews();
      showToast(`${DOC_LABELS[key] || "서류"} 이미지가 삭제되었습니다. '저장하기'를 눌러 반영하세요.`);
    }
    closeDocDeleteModal();
  });

  document.getElementById("btn-doc-delete-no").addEventListener("click", closeDocDeleteModal);
  document.getElementById("btn-close-doc-delete-modal").addEventListener("click", closeDocDeleteModal);

  // 서류 이미지 클릭 시 크게 보기 라이트박스 열기
  document.querySelectorAll("[data-preview-doc]").forEach((box) => {
    box.addEventListener("click", () => {
      const key = box.dataset.previewDoc;
      const url = state.editingWorkerDocs[key];
      if (!url) return;
      dom.lightboxImg.src = url;
      dom.lightboxTitle.textContent = "서류 이미지 크게 보기";
      dom.lightboxBackdrop.classList.remove("hidden");
    });
  });

  document.getElementById("btn-close-lightbox").addEventListener("click", () => {
    dom.lightboxBackdrop.classList.add("hidden");
  });

  // 상담 메모 추가
  document.getElementById("btn-add-note").addEventListener("click", async () => {
    if (!state.editingWorkerId) return;
    const input = document.getElementById("new-note-input");
    const content = input.value.trim();
    if (!content) return;
    try {
      await addWorkerNote(state.editingWorkerId, content, state.user?.email);
      input.value = "";
      await loadWorkerNotesUi(state.editingWorkerId);
      showToast("상담 메모가 기록되었습니다.");
    } catch (err) {
      showToast(`메모 등록 오류: ${err.message}`, true);
    }
  });

  // 기업 모달 버튼
  document.getElementById("btn-close-company-modal").addEventListener("click", () => {
    dom.companyModalBackdrop.classList.add("hidden");
  });
  document.getElementById("btn-cancel-company-modal").addEventListener("click", () => {
    dom.companyModalBackdrop.classList.add("hidden");
  });
  // 연계 기업 소속 직원 목록 모달 닫기 버튼
  document.getElementById("btn-close-company-workers-modal").addEventListener("click", () => {
    dom.companyWorkersModalBackdrop.classList.add("hidden");
  });
  document.getElementById("btn-cancel-company-workers-modal").addEventListener("click", () => {
    dom.companyWorkersModalBackdrop.classList.add("hidden");
  });
  document.getElementById("btn-save-company").addEventListener("click", handleSaveCompany);
  document.getElementById("btn-delete-company").addEventListener("click", async () => {
    if (!state.editingCompanyId) return;
    if (!window.confirm("이 기업 정보를 삭제하시겠습니까?")) return;
    try {
      await deleteCompany(state.editingCompanyId);
      showToast("기업이 삭제되었습니다.");
      dom.companyModalBackdrop.classList.add("hidden");
    } catch (err) {
      showToast(`기업 삭제 오류: ${err.message}`, true);
    }
  });

  // 보조 관리자 추가 폼
  document.getElementById("admin-add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById("admin-email-input");
    const memoInput = document.getElementById("admin-memo-input");
    const normalized = normalizeEmail(emailInput.value);

    if (!normalized) return;
    if (normalized === normalizeEmail(SUPER_ADMIN_EMAIL)) {
      showToast("최고 관리자 계정은 이미 기본 등록되어 있습니다.", true);
      return;
    }
    const alreadyExists = state.admins.some((a) => normalizeEmail(a.email) === normalized);
    if (alreadyExists) {
      showToast("이미 등록된 관리자 계정입니다.", true);
      return;
    }

    try {
      await addAdminEmail(normalized, memoInput.value, state.user?.email);
      emailInput.value = "";
      memoInput.value = "";
      showToast("관리자 계정이 등록되었습니다. 이제 해당 계정으로 로그인할 수 있습니다.");
    } catch (err) {
      showToast(`관리자 등록 오류: ${err.message}`, true);
    }
  });

  // 동적 클릭 이벤트 위임 (근로자 열기, 기업 수정, 소속 직원 목록 보기, 메모 삭제, 관리자 삭제)
  document.body.addEventListener("click", async (e) => {
    const workerTarget = e.target.closest("[data-open-worker]");
    if (workerTarget) {
      // 소속 직원 목록 모달에서 클릭한 경우 모달을 닫고 근로자 상세 드로어를 엽니다.
      dom.companyWorkersModalBackdrop.classList.add("hidden");
      openWorkerDrawer(workerTarget.dataset.openWorker);
      return;
    }

    const companyWorkersTarget = e.target.closest("[data-view-company-workers]");
    if (companyWorkersTarget) {
      openCompanyWorkersModal(companyWorkersTarget.dataset.viewCompanyWorkers);
      return;
    }

    const companyTarget = e.target.closest("[data-edit-company]");
    if (companyTarget) {
      openCompanyModal(companyTarget.dataset.editCompany);
      return;
    }

    const noteDelTarget = e.target.closest("[data-delete-note]");
    if (noteDelTarget && state.editingWorkerId) {
      await deleteWorkerNote(state.editingWorkerId, noteDelTarget.dataset.deleteNote);
      await loadWorkerNotesUi(state.editingWorkerId);
      showToast("메모가 삭제되었습니다.");
      return;
    }

    const adminDelTarget = e.target.closest("[data-remove-admin]");
    if (adminDelTarget) {
      const email = adminDelTarget.dataset.removeAdmin;
      if (!window.confirm(`${email} 관리자 권한을 회수하시겠습니까?`)) return;
      await removeAdminEmail(email);
      showToast("관리자 권한이 삭제되었습니다.");
    }
  });
}

// 앱 시작점: 등록된 관리자 Google 계정만 워크스페이스 진입을 허용합니다.
function bootstrap() {
  initSelectOptions();
  bindEvents();

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      state.user = null;
      clearSubscriptions();
      dom.appShell.classList.add("hidden");
      dom.authScreen.classList.remove("hidden");
      return;
    }

    const isAllowed = await checkIsAdminEmail(user.email);
    if (!isAllowed) {
      // 등록되지 않은 계정은 즉시 로그아웃 처리하고 로그인 화면에 안내 메시지를 표시합니다.
      clearSubscriptions();
      state.user = null;
      dom.appShell.classList.add("hidden");
      dom.authScreen.classList.remove("hidden");
      dom.authError.textContent = `등록되지 않은 관리자 계정(${user.email || "알 수 없음"})입니다. 최고 관리자(${SUPER_ADMIN_EMAIL})에게 계정 등록을 요청해 주세요.`;
      dom.authError.classList.remove("hidden");
      await signOut(auth);
      return;
    }

    dom.authError.classList.add("hidden");
    startAuthorizedSession(user);
  });
}

bootstrap();
