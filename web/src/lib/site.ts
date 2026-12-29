/** The site's own name — not the clinic's. A clinic name in «بيانات العيادة» still wins wherever one is shown. */
export const SITE_NAME = 'Dr. Mahmoud Clinic';

/** What a screen shows: the clinic's own name when the sheet has one, the site name otherwise. */
export function displayName(clinicName?: string | null): string {
  const name = (clinicName ?? '').trim();
  return name || SITE_NAME;
}

/** Browser title: the site name always, with the clinic's own name in front when known. */
export function pageTitle(clinicName?: string | null): string {
  const name = (clinicName ?? '').trim();
  return name && name !== SITE_NAME ? `${name} — ${SITE_NAME}` : SITE_NAME;
}
