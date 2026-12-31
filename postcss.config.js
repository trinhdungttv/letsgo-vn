import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import theme from './scripts/postcss-theme.js';

export default {
  // theme() phải chạy SAU tailwind (đổi màu trên CSS đã sinh ra)
  plugins: [tailwindcss(), theme(), autoprefixer()],
};
