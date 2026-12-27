/**
 * نسختان من نفس الكود: نسخة العيادة (فريق + مريضة) ونسخة المريضة لوحدها.
 * الفرق في البناء بس — مشروع واحد، والفرع بيتحدد وقت البناء.
 */
export const IS_PATIENT_APP = import.meta.env.VITE_APP_VARIANT === 'patient';
