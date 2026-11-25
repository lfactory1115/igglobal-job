// Firebase 공식 CDN ES 모듈을 불러와 Spark 무료 요금제 기반 서비스(Auth, Firestore)를 초기화합니다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// Firebase 콘솔(igglobal-job)에서 발급받은 웹 앱 설정 객체입니다.
const firebaseConfig = {
  apiKey: "AIzaSyBgK3T23RedHXpixMmqpNB7SeiLv93B2Ns",
  authDomain: "igglobal-job.firebaseapp.com",
  projectId: "igglobal-job",
  storageBucket: "igglobal-job.firebasestorage.app",
  messagingSenderId: "24385712280",
  appId: "1:24385712280:web:7df94a15ada93151c260ed"
};

// Firebase 앱, 인증, Firestore 인스턴스를 생성합니다.
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Google 로그인 시 매번 계정을 선택할 수 있도록 옵션을 지정합니다.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// 기본 최고 관리자 이메일입니다. (Firestore 보안 규칙의 최고 관리자 계정과 일치해야 합니다.)
export const SUPER_ADMIN_EMAIL = "lfactory1115@gmail.com";

// 인증 관련 도우미 함수를 재내보냅니다.
export { signInWithPopup, signOut, onAuthStateChanged };
