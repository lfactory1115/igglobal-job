// Cloud Firestore 데이터베이스 입출력(CRUD) 및 실시간 구독을 담당하는 모듈입니다.
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { db, SUPER_ADMIN_EMAIL } from "./firebase-config.js?v=261220_1";

// 화이트리스트 전환 이전(개방형 테스트 기간)에 한 번이라도 Google 로그인 이력이 확인된 기존 계정 목록입니다.
// 최고 관리자 최초 접속 시 1회만 admins 컬렉션으로 자동 이관되며, 이후 수동 삭제 시 재등록되지 않습니다.
const LEGACY_AUTH_ACCOUNTS = [
  { email: "igpartners02@gmail.com", displayName: "안보라" },
  { email: "lanphuong2001tlb@gmail.com", displayName: "프" },
  { email: "igpartners82@gmail.com", displayName: "Partners IG" },
  { email: "htw120423@gmail.com", displayName: "황기수" }
];

// 이메일 문자열의 공백을 제거하고 소문자로 정규화합니다.
export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

// 화이트리스트 정책에 따라 최고 관리자 또는 admins 컬렉션에 등록된 계정인지 검증합니다.
export async function checkIsAdminEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  if (normalized === normalizeEmail(SUPER_ADMIN_EMAIL)) return true;

  try {
    const snap = await getDoc(doc(db, "admins", normalized));
    return snap.exists();
  } catch (err) {
    console.error("관리자 권한 검증 실패:", err);
    return false;
  }
}

// 로그인에 성공한 관리자의 최근 접속 시각과 Google 프로필 이름을 기록합니다.
export async function recordAdminLogin(user) {
  const normalized = normalizeEmail(user?.email);
  if (!normalized) return;

  try {
    const ref = doc(db, "admins", normalized);
    if (normalized === normalizeEmail(SUPER_ADMIN_EMAIL)) {
      await setDoc(
        ref,
        {
          email: normalized,
          memo: "최고 관리자 (기본 계정)",
          displayName: user.displayName || "",
          isSuper: true,
          lastLoginAt: serverTimestamp()
        },
        { merge: true }
      );
      return;
    }

    await setDoc(
      ref,
      {
        displayName: user.displayName || "",
        lastLoginAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("최근 접속 기록 갱신 생략:", err);
  }
}

// 화이트리스트 전환 시 기존 로그인 계정 및 DB 활동 계정을 초기 1회에 한해 admins 컬렉션에 자동 등록합니다.
export async function syncExistingAccountsToAdmins(actorEmail) {
  const actor = normalizeEmail(actorEmail);
  const superEmail = normalizeEmail(SUPER_ADMIN_EMAIL);
  if (actor !== superEmail) return 0;

  const migrationRef = doc(db, "system", "adminMigration");
  const migrationSnap = await getDoc(migrationRef);
  if (migrationSnap.exists() && migrationSnap.data()?.completed === true) {
    return 0;
  }

  // 기존 등록 계정, 과거 로그인 계정, DB 생성/수정 이력 계정을 취합합니다.
  const [adminsSnap, workersSnap, companiesSnap] = await Promise.all([
    getDocs(collection(db, "admins")),
    getDocs(collection(db, "workers")),
    getDocs(collection(db, "companies"))
  ]);

  const existingAdmins = new Set(adminsSnap.docs.map((d) => normalizeEmail(d.id)));
  const candidates = new Map();

  // 1) 과거 Firebase Auth 로그인 이력이 있는 계정을 우선 후보에 추가합니다.
  LEGACY_AUTH_ACCOUNTS.forEach((acc) => {
    const normalized = normalizeEmail(acc.email);
    if (normalized && normalized !== superEmail) {
      candidates.set(normalized, acc.displayName || "");
    }
  });

  // 2) 기존 근로자 및 기업 문서의 작성자/수정자 이메일도 누락 없이 후보에 추가합니다.
  const collectEmail = (raw) => {
    const normalized = normalizeEmail(raw);
    if (normalized && normalized.includes("@") && normalized !== superEmail && !candidates.has(normalized)) {
      candidates.set(normalized, "");
    }
  };
  workersSnap.docs.forEach((d) => {
    const data = d.data();
    collectEmail(data.createdBy);
    collectEmail(data.updatedBy);
  });
  companiesSnap.docs.forEach((d) => {
    const data = d.data();
    collectEmail(data.createdBy);
    collectEmail(data.updatedBy);
  });

  // 아직 admins 컬렉션에 없는 후보 계정만 일괄 등록합니다.
  let addedCount = 0;
  const tasks = [];
  candidates.forEach((displayName, email) => {
    if (existingAdmins.has(email)) return;
    addedCount += 1;
    const memoText = displayName
      ? `${displayName} (기존 이용 계정 자동 등록)`
      : "기존 이용 계정 (자동 등록)";
    tasks.push(
      setDoc(doc(db, "admins", email), {
        email,
        displayName: displayName || "",
        memo: memoText,
        autoRegistered: true,
        addedBy: actor,
        createdAt: serverTimestamp()
      })
    );
  });

  await Promise.all(tasks);

  // 초기 자동 등록 완료 플래그를 저장하여 추후 삭제된 계정이 다시 등록되지 않도록 방지합니다.
  await setDoc(migrationRef, {
    completed: true,
    migratedCount: addedCount,
    completedBy: actor,
    completedAt: serverTimestamp()
  });

  return addedCount;
}

// 근로자 목록을 실시간 구독합니다. (수정일 내림차순)
export function subscribeWorkers(onData, onError) {
  const q = query(collection(db, "workers"), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(list);
    },
    onError
  );
}

// 근로자 기본 정보 및 이력서·기업 매칭 정보를 저장(신규 생성 또는 수정)합니다.
export async function saveWorker(workerId, payload, userEmail) {
  const data = {
    ...payload,
    updatedAt: serverTimestamp(),
    updatedBy: userEmail || ""
  };

  if (workerId) {
    await setDoc(doc(db, "workers", workerId), data, { merge: true });
    return workerId;
  }

  data.createdAt = serverTimestamp();
  data.createdBy = userEmail || "";
  const created = await addDoc(collection(db, "workers"), data);
  return created.id;
}

// 근로자 문서와 하위 서류 이미지/메모를 함께 정리하여 삭제합니다.
export async function deleteWorker(workerId) {
  const docsSnap = await getDocs(collection(db, "workers", workerId, "documents"));
  const notesSnap = await getDocs(collection(db, "workers", workerId, "notes"));

  const deletions = [
    ...docsSnap.docs.map((d) => deleteDoc(d.ref)),
    ...notesSnap.docs.map((d) => deleteDoc(d.ref))
  ];
  await Promise.all(deletions);
  await deleteDoc(doc(db, "workers", workerId));
}

// 특정 근로자의 압축 서류 이미지(여권 사본, 외국인등록증 앞/뒤 등)를 조회합니다.
export async function getWorkerDocuments(workerId) {
  if (!workerId) return {};
  const snap = await getDoc(doc(db, "workers", workerId, "documents", "files"));
  return snap.exists() ? snap.data() : {};
}

// 특정 근로자의 서류 이미지를 하위 문서에 저장합니다.
export async function saveWorkerDocuments(workerId, docsPayload, userEmail) {
  if (!workerId) return;
  await setDoc(
    doc(db, "workers", workerId, "documents", "files"),
    {
      ...docsPayload,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail || ""
    },
    { merge: true }
  );
}

// 근로자별 상담/면접/비자 연장 메모 목록을 조회합니다.
export async function getWorkerNotes(workerId) {
  if (!workerId) return [];
  const q = query(collection(db, "workers", workerId, "notes"), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// 근로자별 상담 메모를 추가합니다.
export async function addWorkerNote(workerId, content, userEmail) {
  return addDoc(collection(db, "workers", workerId, "notes"), {
    content,
    author: userEmail || "",
    createdAt: serverTimestamp()
  });
}

// 근로자별 상담 메모를 삭제합니다.
export async function deleteWorkerNote(workerId, noteId) {
  return deleteDoc(doc(db, "workers", workerId, "notes", noteId));
}

// 연계 한국 기업(구인처) 목록을 실시간 구독합니다.
export function subscribeCompanies(onData, onError) {
  const q = query(collection(db, "companies"), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(list);
    },
    onError
  );
}

// 연계 기업 정보를 저장(생성 또는 수정)합니다.
export async function saveCompany(companyId, payload, userEmail) {
  const data = {
    ...payload,
    updatedAt: serverTimestamp(),
    updatedBy: userEmail || ""
  };

  if (companyId) {
    await setDoc(doc(db, "companies", companyId), data, { merge: true });
    return companyId;
  }

  data.createdAt = serverTimestamp();
  const created = await addDoc(collection(db, "companies"), data);
  return created.id;
}

// 연계 기업을 삭제합니다.
export async function deleteCompany(companyId) {
  return deleteDoc(doc(db, "companies", companyId));
}

// 추가 관리자 이메일 목록을 실시간 구독합니다.
export function subscribeAdmins(onData, onError) {
  return onSnapshot(
    collection(db, "admins"),
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({ email: d.id, ...d.data() }));
      onData(list);
    },
    onError
  );
}

// 최고 관리자가 새 보조 관리자 이메일을 허용 목록에 등록합니다.
export async function addAdminEmail(email, memo, actorEmail) {
  const normalized = normalizeEmail(email);
  await setDoc(doc(db, "admins", normalized), {
    email: normalized,
    memo: String(memo || "").trim(),
    autoRegistered: false,
    addedBy: normalizeEmail(actorEmail),
    createdAt: serverTimestamp()
  });
}

// 보조 관리자 이메일을 허용 목록에서 제거합니다.
export async function removeAdminEmail(email) {
  return deleteDoc(doc(db, "admins", normalizeEmail(email)));
}

// 이력서 출력 항목 프리셋 목록을 실시간 구독합니다. (등록 시각 오름차순 정렬)
export function subscribeResumePresets(onData, onError) {
  return onSnapshot(
    collection(db, "resumePresets"),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
          const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
          if (timeA !== timeB) return timeA - timeB;
          return String(a.name || "").localeCompare(String(b.name || ""), "ko");
        });
      onData(list);
    },
    onError
  );
}

// 이력서 출력 항목 프리셋을 저장(신규 등록 또는 기존 프리셋 수정)합니다.
export async function saveResumePreset(presetId, payload, userEmail) {
  const data = {
    name: String(payload?.name || "").trim(),
    fields: payload?.fields || {},
    updatedAt: serverTimestamp(),
    updatedBy: normalizeEmail(userEmail)
  };

  if (presetId) {
    await setDoc(doc(db, "resumePresets", presetId), data, { merge: true });
    return presetId;
  }

  data.createdAt = serverTimestamp();
  data.createdBy = normalizeEmail(userEmail);
  const created = await addDoc(collection(db, "resumePresets"), data);
  return created.id;
}

// 이력서 출력 항목 프리셋을 삭제합니다.
export async function deleteResumePreset(presetId) {
  if (!presetId) return;
  return deleteDoc(doc(db, "resumePresets", presetId));
}
