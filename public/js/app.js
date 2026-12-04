// IG Global Job 외국인 근로자 인력관리 웹 애플리케이션 메인 컨트롤러입니다.
import {
  auth,
  googleProvider,
  SUPER_ADMIN_EMAIL,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "./firebase-config.js?v=261204_3";
import {
  VISA_TYPES,
  WORKER_STATUSES,
  KOREAN_LEVELS,
  JOB_ROLES,
  escapeHtml,
  getExpiryInfo,
  getMostUrgentExpiry,
  maskArcNumber,
  maskPassportNumber,
  getStatusBadgeClass,
  compressImageFile,
  exportWorkersToCsv
} from "./utils.js?v=261204_3";
import {
  checkIsAdminEmail,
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
  removeAdminEmail
} from "./db.js?v=261204_3";
import { printWorkerResume } from "./resume-print.js?v=261204_3";

// 애플리케이션 전역 상태를 한곳에서 관리합니다.
const state = {
  user: null,
  workers: [],
  companies: [],
  admins: [],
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
  unsubscribers: []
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
            <span class="pill pill-info tabular">배정 ${assignedCount}명</span>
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

// 관리자 권한 목록을 렌더링합니다.
function renderAdminsList() {
  const listEl = document.getElementById("admins-list");
  const isSuper = state.user?.email === SUPER_ADMIN_EMAIL;
  const addForm = document.getElementById("admin-add-form");
  addForm.classList.toggle("hidden", !isSuper);

  const items = [
    { email: SUPER_ADMIN_EMAIL, memo: "최고 관리자 (기본 계정)", isSuper: true },
    ...state.admins.filter((a) => a.email !== SUPER_ADMIN_EMAIL).map((a) => ({ ...a, isSuper: false }))
  ];

  listEl.innerHTML = items
    .map(
      (item) => `
      <div class="note-item" style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
        <div>
          <div style="font-weight: 600;">${escapeHtml(item.email)}</div>
          <div class="worker-name-en">${escapeHtml(item.memo || "보조 관리자")}</div>
        </div>
        ${
          item.isSuper
            ? `<span class="pill pill-success">최고 관리자</span>`
            : isSuper
              ? `<button type="button" class="btn btn-danger btn-sm" data-remove-admin="${escapeHtml(item.email)}">삭제</button>`
              : `<span class="pill pill-neutral">관리자</span>`
        }
      </div>
    `
    )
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

// 근로자 등록/상세 슬라이드 드로어를 엽니다.
async function openWorkerDrawer(workerId = null) {
  state.editingWorkerId = workerId;
  state.editingWorkerDocs = {
    photoUrl: "",
    passportImageUrl: "",
    arcFrontUrl: "",
    arcBackUrl: ""
  };

  // 이전 드로어에서 생성된 임시(레거시) 비자, 한국어 수준, 배치 직무 옵션을 정리합니다.
  const visaSelect = document.getElementById("w-visaType");
  visaSelect.querySelectorAll('option[data-legacy-visa="true"]').forEach((opt) => opt.remove());
  const koreanSelect = document.getElementById("w-koreanLevel");
  koreanSelect.querySelectorAll('option[data-legacy-korean="true"]').forEach((opt) => opt.remove());
  const jobRoleSelect = document.getElementById("w-jobRole");
  jobRoleSelect.querySelectorAll('option[data-legacy-jobrole="true"]').forEach((opt) => opt.remove());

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

  const titleEl = document.getElementById("drawer-worker-title");
  const badgeEl = document.getElementById("drawer-worker-badge");
  const deleteBtn = document.getElementById("btn-delete-worker");
  const printBtn = document.getElementById("btn-print-resume");

  if (worker) {
    titleEl.textContent = `${worker.nameKo || "근로자"} 상세 정보`;
    badgeEl.textContent = worker.status || "구직대기";
    badgeEl.className = `pill ${getStatusBadgeClass(worker.status)}`;
    badgeEl.classList.remove("hidden");
    deleteBtn.classList.remove("hidden");
    printBtn.classList.remove("hidden");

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
  } else {
    titleEl.textContent = "신규 근로자 등록";
    badgeEl.classList.add("hidden");
    deleteBtn.classList.add("hidden");
    printBtn.classList.add("hidden");
    document.getElementById("w-status").value = "구직대기";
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
    }, handleFirestoreError)
  );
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

  document.getElementById("btn-print-resume").addEventListener("click", () => {
    const payload = {};
    Array.from(dom.workerForm.elements).forEach((el) => {
      if (el.name) payload[el.name] = el.value.trim();
    });
    payload.photoUrl = state.editingWorkerDocs.photoUrl || "";
    printWorkerResume(payload);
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

  // 서류 이미지 삭제 버튼
  document.querySelectorAll(".doc-clear-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.docKey;
      state.editingWorkerDocs[key] = "";
      renderDocPreviews();
    });
  });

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
    try {
      await addAdminEmail(emailInput.value, memoInput.value, state.user?.email);
      emailInput.value = "";
      memoInput.value = "";
      showToast("보조 관리자가 등록되었습니다.");
    } catch (err) {
      showToast(`관리자 등록 오류: ${err.message}`, true);
    }
  });

  // 동적 클릭 이벤트 위임 (근로자 열기, 기업 수정, 메모 삭제, 관리자 삭제)
  document.body.addEventListener("click", async (e) => {
    const workerTarget = e.target.closest("[data-open-worker]");
    if (workerTarget) {
      openWorkerDrawer(workerTarget.dataset.openWorker);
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

// 앱 시작점: Google 로그인을 완료한 모든 사용자를 워크스페이스로 진입시킵니다.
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

    await checkIsAdminEmail(user.email);
    dom.authError.classList.add("hidden");
    startAuthorizedSession(user);
  });
}

bootstrap();
