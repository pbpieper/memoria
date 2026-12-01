import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      // The app, plus Lab pages that run on the same code (served at /lab/<name>/)
      input: {
        main: path.resolve(__dirname, 'index.html'),
        pyramid: path.resolve(__dirname, 'lab/pyramid/index.html'),
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
