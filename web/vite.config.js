// Cấu hình Vite bật HTTPS nội bộ để mở được Camera thật trên iPhone và Android
import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

export default defineConfig({
  plugins: [basicSsl()],
  server: {
    host: true, // Cho phép điện thoại cùng Wi-Fi truy cập vào máy tính
    port: 5173,
  },
});
