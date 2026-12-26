import { hashPassword, usersRepo } from './data/repo';
import type { Role } from './data/types';

export interface Session {
  userId: number;
  role: Role;
  name: string;
  patientId: number | null;
  username: string;
}

const KEY = 'clinic.session';

export function currentSession(): Session | null {
  const raw = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  sessionStorage.setItem(KEY, JSON.stringify(session));
  localStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
}

export async function signInStaff(username: string, password: string): Promise<Session> {
  const user = await usersRepo.byUsername(username);
  if (!user || user.role === 'patient' || user.pass_hash !== hashPassword(password)) {
    throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  await usersRepo.touchLogin(user.id);
  const session: Session = { userId: user.id, role: user.role, name: user.name, patientId: null, username: user.username };
  saveSession(session);
  return session;
}

export async function signInPatient(phone: string, password: string): Promise<Session> {
  const user = await usersRepo.byUsername(phone);
  if (!user || user.role !== 'patient' || user.pass_hash !== hashPassword(password)) {
    throw new Error('رقم الموبايل أو كلمة السر غير صحيحة');
  }
  await usersRepo.touchLogin(user.id);
  const session: Session = { userId: user.id, role: 'patient', name: user.name, patientId: user.patient_id, username: user.username };
  saveSession(session);
  return session;
}
