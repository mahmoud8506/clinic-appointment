import { useState } from 'react';
import { API_URL, getConfig, setConfig, staffLogin, type StaffSession } from '../lib/sheet';
import type { Session } from '../App';
import { SITE_NAME } from '../lib/site';

export default function Login({ onSignedIn }: { onSignedIn: (session: Session) => void }) {
  const stored = getConfig();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [key, setKey] = useState(stored.key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!key.trim()) {
      setError('مفتاح العيادة مطلوب الأول.');
      return;
    }
    setBusy(true);
    try {
      setConfig({ url: API_URL, key: key.trim() });
      const session: StaffSession = await staffLogin(username.trim(), password);
      onSignedIn({ role: session.role, name: session.name, permissions: session.permissions });
    } catch (failure) {
      const code = (failure as { code?: string }).code;
      if (code === 'bad_login') setError('اسم المستخدم أو كلمة السر غلط.');
      else if (code === 'bad_key') setError('مفتاح العيادة غلط.');
      else setError((failure as Error).message || 'مش قادر أدخل.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <div className="brand">
          <div className="logo">ع</div>
          <div>
            <div className="who-name" dir="ltr">{SITE_NAME}</div>
            <div className="meta">دخول الفريق</div>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="u">اسم المستخدم</label>
          <input id="u" className="field" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </div>
        <div>
          <label className="label" htmlFor="p">كلمة السر</label>
          <input id="p" className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        {!stored.key && (
          <details open>
            <summary className="meta" style={{ cursor: 'pointer' }}>مفتاح العيادة (أول مرة بس على المتصفح ده)</summary>
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              <div>
                <label className="label" htmlFor="key">مفتاح العيادة</label>
                <input id="key" className="field" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} />
              </div>
              <div className="meta">بيتلزق مرة واحدة على كل متصفح، ومش محفوظ في الكود.</div>
            </div>
          </details>
        )}
        {error && <div className="err-line">{error}</div>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'بيدخل…' : 'دخول'}</button>
        <div className="meta" style={{ textAlign: 'center' }}>نفس حساب الفريق اللي في البرنامج — كل حد بيشوف الصفحات المسموحة لدوره</div>
      </form>
    </div>
  );
}
