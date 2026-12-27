import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * نسخة المريضة بتتشال منها شاشات العيادة خالص من الباكدج نفسه، مش بس من
 * القوائم — عشان النسخة تبقى أخف ومفيهاش كود الفريق.
 */
const STAFF_PAGES: Record<string, string[]> = {
  'src/pages/dashboard.tsx': ['DashboardPage'],
  'src/pages/agenda.tsx': ['TodayPage', 'QueuePage'],
  'src/pages/patients.tsx': ['PatientsPage', 'PatientFilePage'],
  'src/pages/team.tsx': ['DoctorsPage', 'TeamPage'],
  'src/pages/settings.tsx': ['SettingsPage', 'HoursPage', 'ClinicInfoPage', 'BookingSettingsPage', 'BackupPage', 'LogPage', 'SharedDbPage'],
  'src/pages/print-day.tsx': ['PrintDayPage'],
  'src/pages/revenue.tsx': ['RevenuePage'],
  'src/pages/scan.tsx': ['ScanPage'],
  'src/pages/upcoming.tsx': ['UpcomingPage'],
  'src/pages/my-schedule.tsx': ['MySchedulePage'],
  'src/pages/permissions.tsx': ['PermissionsPage'],
};

function patientOnly() {
  return {
    name: 'patient-only',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (process.env.VITE_APP_VARIANT !== 'patient') return null;
      const asked = source.replace(/^\.\//, '').replace(/^.*pages\//, 'pages/');
      for (const file of Object.keys(STAFF_PAGES)) {
        const key = file.replace('src/', '').replace('.tsx', '');
        if (asked === key) return `\0patient-stub:${file}`;
      }
      return null;
    },
    load(id: string) {
      if (!id.startsWith('\0patient-stub:')) return null;
      const file = id.slice('\0patient-stub:'.length);
      const names = STAFF_PAGES[file] ?? [];
      return names.map((name) => `export const ${name} = () => null;`).join('\n');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [patientOnly(), react()],
  build: { outDir: 'dist', assetsInlineLimit: 0 },
});
