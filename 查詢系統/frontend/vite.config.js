import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0', // 允許所有網路介面連線
    port: 5173,      // 你可以自訂 port，預設是 5173
  },
})
