import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: the staff surface is published under a sub-path of the clinic site.
export default defineConfig({ plugins: [react()], base: '/clinic-appointment/web/' });
