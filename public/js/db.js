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
import { db, SUPER_ADMIN_EMAIL } from "./firebase-config.js?v=261207_10";

// 선택 A 정책에 따라 Google 로그인을 완료한 모든 계정의 접근을 허용합니다.
export async function checkIsAdminEmail(email) {
  return Boolean(email);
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
  const normalized = String(email).trim().toLowerCase();
  await setDoc(doc(db, "admins", normalized), {
    email: normalized,
    memo: memo || "",
    addedBy: actorEmail || "",
    createdAt: serverTimestamp()
  });
}

// 보조 관리자 이메일을 허용 목록에서 제거합니다.
export async function removeAdminEmail(email) {
  return deleteDoc(doc(db, "admins", email));
}
