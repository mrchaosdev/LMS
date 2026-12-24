import { defineConfig } from "vite";

// Khung chạy được máy chủ nội dung trả ở /player/, tên tệp cố định, không script nội tuyến.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      input: "frame.html",
      output: { entryFileNames: "frame.js" },
    },
  },
});
