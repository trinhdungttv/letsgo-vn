import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installStaleBuildNotice } from './lib/appVersion';
import { captureGoogleRedirect } from './lib/googleLogin';
import { Chart } from 'chart.js';
import { subscribeTheme, themeSnapshot } from './lib/theme';

// Sáng / tối: áp ngay trước lần vẽ đầu và giữ hẹn giờ tự đổi suốt lúc app mở. Chữ / lưới biểu đồ (canvas) đổi theo.
const chartColors = () => {
  const css = getComputedStyle(document.documentElement);
  Chart.defaults.color = css.getPropertyValue('--app-text-2').trim() || '#666';
  Chart.defaults.borderColor = css.getPropertyValue('--app-sep').trim() || 'rgba(0,0,0,0.1)';
};
subscribeTheme(() => { chartColors(); Object.values(Chart.instances).forEach(c => c.update('none')); });
themeSnapshot();

// App vừa deploy bản mới khi trang đang mở → các phần tải sau báo lỗi; hiện thanh "Tải lại trang" thay vì lỗi khó hiểu
installStaleBuildNotice();
// Vừa quay về từ trang Google → nhận mã đăng nhập và dọn khỏi địa chỉ trước khi App đọc hash (#/...)
captureGoogleRedirect();
chartColors();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
