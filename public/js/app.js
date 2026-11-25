// 문서의 DOM 트리가 모두 구성된 뒤 초기 상태 표시 로직을 실행합니다.
document.addEventListener("DOMContentLoaded", () => {
  // 상태 메시지를 출력할 대상 요소를 조회합니다.
  const statusElement = document.getElementById("app-status");
  if (!statusElement) {
    return;
  }

  // 현재 접속 호스트 정보를 함께 표시하여 배포 환경을 쉽게 구분할 수 있도록 합니다.
  const currentHost = window.location.hostname || "localhost";
  statusElement.textContent = `정적 웹 앱이 정상적으로 로드되었습니다. (접속 호스트: ${currentHost})`;
});
