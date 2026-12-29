import { useEffect, useState } from 'react';
import { useApp } from '../App';
import { familyRepo, formatPhone, usersRepo } from '../data/repo';
import { navigate } from '../router';
import { Button, Card, Field, Header, SectionTitle, Sheet, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ChangePassword } from './portal';

/**
 * صفحة الحساب: بيانات المريضة زي ما هي محفوظة — الاسم، رقم الموبايل (اسم
 * المستخدم)، وكلمة السر المقروءة، وتغييرها من هنا.
 */
export function AccountPage() {
  const { session, openBell, signOut } = useApp();
  const [username, setUsername] = useState(session.username);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [family, setFamily] = useState<Array<{ id: number; name: string; relation: string }>>([]);
  const [memberName, setMemberName] = useState('');
  const [memberOpen, setMemberOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (session.patientId) familyRepo.list(session.patientId).then(setFamily).catch(() => setFamily([]));
  }, [session.patientId]);

  useEffect(() => {
    (async () => {
      const user = await usersRepo.get(session.userId);
      if (!user) return;
      setUsername(user.username);
      setPassword(await usersRepo.passwordOf(user));
    })();
  }, [session.userId, pwOpen]);

  return (
    <div>
      <Header
        title="الحساب"
        actions={
          <>
            <button className="icon-btn" onClick={openBell} aria-label="التنبيهات">
              <Icon name="bell" size={18} />
            </button>
            <button className="icon-btn plum" onClick={signOut} aria-label="خروج">
              <Icon name="logout" size={18} />
            </button>
          </>
        }
      />
      <div className="screen">
        <Card>
          <div className="stack">
            <div>
              <div className="muted tiny">الاسم</div>
              <div className="bold">{session.name}</div>
            </div>
            <div>
              <div className="muted tiny">رقم الموبايل (اسم المستخدم)</div>
              <div className="bold" dir="ltr" style={{ textAlign: 'right' }}>{formatPhone(username)}</div>
            </div>
            <div>
              <div className="muted tiny">كلمة السر</div>
              <div className="row-between">
                <span className="bold" dir="ltr">{show ? password : '••••'}</span>
                <button className="icon-btn plain" onClick={() => setShow((value) => !value)} aria-label="إظهار كلمة السر">
                  <Icon name={show ? 'close' : 'eye'} size={16} />
                </button>
              </div>
            </div>
          </div>
        </Card>

        <SectionTitle>أفراد العيلة على الملف</SectionTitle>
        <Card>
          <div className="stack">
            {family.length === 0 ? <div className="muted small">لسه مفيش حد مضاف. ضيفي ابنك أو بنتك وتحجزي باسمهم.</div> : null}
            {family.map((member) => (
              <div className="row-between" key={member.id}>
                <span className="bold small">{member.name}{member.relation ? ` — ${member.relation}` : ''}</span>
                <button
                  className="icon-btn plain"
                  aria-label={`حذف ${member.name}`}
                  onClick={async () => {
                    await familyRepo.remove(member.id);
                    setFamily(await familyRepo.list(session.patientId ?? 0));
                    toast('اتشال من الملف');
                  }}
                ><Icon name="trash" size={16} /></button>
              </div>
            ))}
            <Button variant="ghost" block onClick={() => setMemberOpen(true)}><Icon name="plus" size={16} />إضافة فرد من العيلة</Button>
          </div>
        </Card>

        <SectionTitle>تغيير كلمة السر</SectionTitle>
        <Button block onClick={() => setPwOpen(true)}><Icon name="key" size={16} />كلمة سر جديدة</Button>

        <div style={{ marginTop: 16 }}>
          <Button variant="ghost" block onClick={() => navigate('/portal')}>رجوع لمواعيدي</Button>
        </div>
      </div>

      <Sheet open={memberOpen} onClose={() => setMemberOpen(false)} title="إضافة فرد من العيلة">
        <div className="stack">
          <Field label="الاسم" value={memberName} onChange={setMemberName} placeholder="مثال: يوسف" />
          <Button block onClick={async () => {
            try {
              await familyRepo.add(session.patientId ?? 0, memberName);
              setFamily(await familyRepo.list(session.patientId ?? 0));
              setMemberName('');
              setMemberOpen(false);
              toast('اتضاف على الملف');
            } catch (err) {
              toast((err as Error).message);
            }
          }}>إضافة</Button>
        </div>
      </Sheet>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title="تغيير كلمة السر">
        <ChangePassword onSaved={() => { setPwOpen(false); toast('تم تغيير كلمة السر'); }} />
      </Sheet>
    </div>
  );
}
