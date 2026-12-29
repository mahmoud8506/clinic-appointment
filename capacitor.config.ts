import type { CapacitorConfig } from '@capacitor/cli';

/**
 * نسختان من نفس الكود: نسخة العيادة ونسخة المريضة. الفرق في اسم التطبيق
 * ومعرّفه بس، عشان النسختين يتنصبوا جنب بعض على نفس الموبايل.
 */
const patient = process.env.VITE_APP_VARIANT === 'patient';

const config: CapacitorConfig = {
  appId: patient ? 'com.clinic.appointment.patient' : 'com.clinic.appointment',
  appName: patient ? 'My Clinic Appointment' : 'My Clinic Appointment',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false },
};

export default config;
