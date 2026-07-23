import axios from 'axios';

const api = axios.create({ baseURL: '/api', withCredentials: true });

// AUTH_REQUIRED(세션 만료/서버 재시작 등)를 받으면 LoginGate가 로그인 화면으로 되돌리도록
// 콜백을 등록해둔다. CONFIRM_REQUIRED는 개별 화면의 재확인 모달이 알아서 처리하므로 여기서는
// AUTH_REQUIRED만 구분해서 반응한다.
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const code = error.response?.data?.code;
    if (code === 'AUTH_REQUIRED' && onUnauthorized) onUnauthorized();
    const message = error.response?.data?.error || error.message || '알 수 없는 오류가 발생했습니다.';
    const wrapped = new Error(message);
    wrapped.code = code;
    return Promise.reject(wrapped);
  },
);

export default api;
