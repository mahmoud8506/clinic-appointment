import { useEffect, useState } from 'react';
import { useApp } from '../App';
import { formatPhone, usersRepo } from '../data/repo';
import { navigate } from '../router';
import { Button, Card, Header, SectionTitle, Sheet, useToast } from '../ui/components';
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
  const toast = useToast();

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

        <SectionTitle>تغيير كلمة السر</SectionTitle>
        <Button block onClick={() => setPwOpen(true)}><Icon name="key" size={16} />كلمة سر جديدة</Button>

        <div style={{ marginTop: 16 }}>
          <Button variant="ghost" block onClick={() => navigate('/portal')}>رجوع لمواعيدي</Button>
        </div>
      </div>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title="تغيير كلمة السر">
        <ChangePassword onSaved={() => { setPwOpen(false); toast('تم تغيير كلمة السر'); }} />
      </Sheet>
    </div>
  );
}
