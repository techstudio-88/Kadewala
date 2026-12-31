import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({command})=>{
  if(command==='build'&&process.env.VERCEL_ENV==='production'&&(!process.env.VITE_SUPABASE_URL||!process.env.VITE_SUPABASE_PUBLISHABLE_KEY)) throw new Error('Set the Supabase URL and publishable key before production deployment.');
  return {plugins:[react()],server:{allowedHosts:['.e2b.app']}};
});
