import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, formatPhone, patientsRepo, usersRepo } from '../data/repo';
import type { BookingRow, Patient } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Field, Header, SectionTitle, Sheet, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { PatientCardView } from '../ui/patient-card';
import { ar, clock12, longDate, countAr } from '../lib/format';

export function PortalPage() {
  const { session, clinic } = useApp();
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    if (!session.patientId) return;
    setRows(await bookingsRepo.forPatient(session.patientId));
    setPatient((await patientsRepo.get(session.patientId)) ?? null);
  }, [session.patientId]);

  useEffect(() => { load(); }, [load]);

  const upcoming = rows.filter((row) => ['pending', 'booked', 'confirmed', 'arrived', 'in_room'].includes(row.status));
  const next = upcoming[0];

  return (
    <div>
      <Header title="حسابي" actions={<HeaderActions />} />
      <div className="screen">
        <div style={{ padding: '4px 2px 16px' }}>
          <div style={{ fontSize: 24, fontWeight: 800 }}>أهلاً {session.name.split(' ')[0]}</div>
          <div className="muted">{clinic.name.trim() ? clinic.name : ''}</div>
        </div>

        {next ? (
          <div style={{
            background: 'linear-gradient(150deg, #c2185b 0%, #a81450 60%, #8d1145 100%)',
            borderRadius: 26, padding: 20, color: '#fff', boxShadow: '0 16px 30px rgba(194,24,91,0.26)',
          }}>
            <div className="row-between">
              <span style={{ opacity: 0.9, fontWeight: 700 }}>موعدك القادم</span>
              <span className="chip" dir="ltr" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>{next.ref}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{next.visit_name}</div>
            <div style={{ opacity: 0.92, marginBottom: 14 }}>{longDate(next.date)} · {clock12(next.time)}</div>
            <Button variant="ghost" block onClick={() => navigate(`/pass/${next.id}`)}>كارت الحجز</Button>
          </div>
        ) : (
          <Card className="center">
            <div className="bold">لا يوجد موعد قادم</div>
            <div className="muted small">احجزي موعدك من الزر تحت</div>
          </Card>
        )}

        <div style={{ marginTop: 14 }}>
          <Button block onClick={() => navigate('/booking')}><Icon name="plus" size={16} />حجز موعد جديد</Button>
        </div>

        <SectionTitle meta={countAr(rows.length, 'موعد واحد', 'موعدان', 'مواعيد', 'موعداً')}>كل مواعيدي</SectionTitle>
        <div className="stack">
          {rows.map((row) => (
            <Card key={row.id} className="tight" onClick={() => navigate(`/pass/${row.id}`)}>
              <div className="row-between">
                <div>
                  <div className="bold">{row.visit_name}</div>
                  <div className="muted small">{longDate(row.date)} · {clock12(row.time)}</div>
                </div>
                <StatusChip status={row.status} />
              </div>
            </Card>
          ))}
          {rows.length === 0 ? <Card className="center muted">لا توجد مواعيد بعد</Card> : null}
        </div>

        <SectionTitle>كارت المريضة</SectionTitle>
        <Card>
          {patient ? <PatientCardView
            clinic={clinic}
            patient={patient}
            next={next ? { visit_name: next.visit_name, date: next.date, time: next.time } : null}
          /> : null}
        </Card>

        <div style={{ marginTop: 16 }}>
          <Button variant="ghost" block onClick={() => setPasswordOpen(true)}>تغيير كلمة السر</Button>
        </div>
        <div className="center" style={{ marginTop: 18 }}>
          {clinic.address.trim() ? (
            <div className="muted tiny" style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="pin" size={14} />
              {clinic.address}
            </div>
          ) : null}
          {clinic.phone.trim() ? (
            <div className="muted tiny" style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="phone" size={14} />
              <span dir="ltr">{formatPhone(clinic.phone)}</span>
            </div>
          ) : null}
        </div>
      </div>

      <Sheet open={passwordOpen} onClose={() => setPasswordOpen(false)} title="تغيير كلمة السر">
        <ChangePassword onSaved={() => { setPasswordOpen(false); toast('تم تغيير كلمة السر'); }} />
      </Sheet>
    </div>
  );
}

function ChangePassword({ onSaved }: { onSaved: () => void }) {
  const { session } = useApp();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  return (
    <div className="stack">
      <Field label="كلمة السر الجديدة" value={value} onChange={setValue} type="password" eye placeholder="٤ أرقام أو أكثر" />
      {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
      <Button block onClick={async () => {
        if (value.length < 4) { setError('كلمة السر ٤ أرقام أو أكثر'); return; }
        await usersRepo.setPassword(session.userId, value);
        onSaved();
      }}>حفظ</Button>
    </div>
  );
}
