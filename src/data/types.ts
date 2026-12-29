export type Role = 'doctor' | 'secretary' | 'patient';

/** الحالات الستة الثابتة في التطبيق — مش صفوف في قاعدة البيانات. */
export type BookingStatus =
  | 'pending'
  | 'booked'
  | 'arrived'
  | 'in_room'
  | 'done'
  | 'cancelled'
  | 'no_show';

export interface Clinic {
  id: number;
  name: string;
  doctor_name: string;
  logo: string | null;
  doctor_title: string;
  specialty: string;
  phone: string;
  address: string;
  exam_minutes: number;
  slot_capacity: number;
  whatsapp_template: string;
  /** رسالة التذكير قبل الموعد — نص لوحده، بيتعدل من «الحجز والتواصل». */
  whatsapp_reminder: string;
  lat: number | null;
  lng: number | null;
  /** لينك كود الباب — فاضي يعني اللينك الافتراضي للتطبيق. */
  door_link: string;
  theme?: string | null;
  /** التخصص يظهر في سطر واحد أو سطرين في شاشة الدخول. */
  specialty_lines?: number | null;
}

export interface WorkHours {
  dow: number;
  is_open: number;
  p1_from: string | null;
  p1_to: string | null;
  p2_from: string | null;
  p2_to: string | null;
}

export interface Doctor {
  id: number;
  name: string;
  title: string;
  specialty: string;
  phone: string;
  is_active: number;
}

export interface VisitType {
  id: number;
  name: string;
  minutes: number;
  price: number | null;
  sort: number;
  is_active: number;
}

export interface Service {
  id: number;
  name: string;
  price: number | null;
  sort: number;
  is_active: number;
}

export interface Patient {
  id: number;
  file_no: string;
  name: string;
  phone: string;
  birth_year: number | null;
  notes: string;
  is_active: number;
  created_at: string;
}

export interface User {
  id: number;
  role: Role;
  username: string;
  password: string;
  pass_hash: string;
  password_enc?: string | null;
  name: string;
  patient_id: number | null;
  is_active: number;
  last_login: string | null;
}

export interface Booking {
  id: number;
  ref: string;
  patient_id: number;
  visit_type_id: number;
  doctor_id: number | null;
  date: string;
  time: string;
  status: BookingStatus;
  queue_no: number | null;
  /** ترتيب الحضور اللي في قائمة الانتظار (بيتغير بالسحب). */
  queue_order: number | null;
  notes: string;
  price: number | null;
  source: string;
  created_at: string;
}

export interface LineItem {
  id: number;
  label: string;
  amount: number;
  service_id?: number | null;
}

export interface BookingRow extends Booking {
  /** اسم اللي الزيارة له لو الحجز لفرد من العيلة — فاضي يعني الحجز لصاحبة الملف */
  for_name?: string;
  patient_name: string;
  patient_phone: string;
  file_no: string;
  visit_name: string;
}

export interface Visit {
  id: number;
  patient_id: number;
  booking_id: number | null;
  visit_type_id: number;
  date: string;
  price: number | null;
  status: string;
  notes: string;
}

export interface VisitRow extends Visit {
  visit_name: string;
  /** اللي اتقبض على الزيارة دي فعلًا */
  paid?: number;
  /** اسم المريضة — أول حاجة في صف «زيارات الفترة» */
  patient_name?: string;
}

export interface PatientRow extends Patient {
  visits_count: number;
  next_date: string | null;
  next_status: BookingStatus | null;
  last_date: string | null;
  total_revenue: number;
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'قيد التنفيذ',
  booked: 'محجوز',
  arrived: 'وصلت العيادة',
  in_room: 'في الكشف',
  done: 'خلصت',
  cancelled: 'ملغي',
  no_show: 'لم يحضر',
};

/** حالات الحجز بالترتيب اللي بيشوفه الدكتور، وكل واحدة بلونها. */
export const STATUS_FLOW: BookingStatus[] = ['pending', 'booked', 'arrived', 'in_room', 'done', 'cancelled', 'no_show'];

/** كل حالة ممكن تظهر على حجز — كل واحدة ليها عدّاد، ومجموعهم = الكل. */
export const COUNTER_ORDER: BookingStatus[] = ['pending', 'booked', 'arrived', 'in_room', 'done', 'cancelled'];

/**
 * الحالات ثابتة في التطبيق: الاسم واللون والترتيب — مش صفوف في قاعدة البيانات.
 */
export const STATUS_COLOR: Record<BookingStatus, 'pink' | 'purple' | 'green' | 'blue' | 'grey' | 'red'> = {
  pending: 'pink',
  booked: 'purple',
  arrived: 'green',
  in_room: 'blue',
  done: 'grey',
  cancelled: 'red',
  no_show: 'red',
};

export const STATUS_TONE: Record<BookingStatus, 'green' | 'rose' | 'plum' | 'muted'> = {
  pending: 'rose',
  booked: 'plum',
  arrived: 'green',
  in_room: 'green',
  done: 'muted',
  cancelled: 'muted',
  no_show: 'muted',
};

/** موعد شخصي للطبيب — مش حجز عيادة، ومش داخل في أي عدّاد. */
export interface PersonalEventRow {
  id: number;
  title: string;
  date: string;
  time: string;
  note: string;
  created_at: string;
}
