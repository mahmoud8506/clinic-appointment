import { useState } from 'react';
import { Button, Card, Field } from '../ui/components';
import { checkPasscode } from '../lib/passcode';

/** شاشة القفل: بتظهر أول ما التطبيق يفتح لو الدكتور حط رقم سري. */
export function LockScreen({ onOpen }: { onOpen: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (await checkPasscode(pin)) {
      onOpen();
      return;
    }
    setError('الرقم غلط');
    setPin('');
  }

  return (
    <form onSubmit={submit}>
      <div className="screen" style={{ paddingTop: 48 }}>
        <Card>
          <div className="center" style={{ display: 'grid', gap: 6 }}>
            <div className="bold" style={{ fontSize: 20 }}>قفل التطبيق</div>
            <div className="muted small">اكتب الرقم السري عشان تفتح</div>
          </div>
          <div style={{ marginTop: 16 }}>
            <Field label="الرقم السري" value={pin} onChange={(value) => { setPin(value.replace(/\D/g, '').slice(0, 8)); setError(''); }} inputMode="numeric" autoFocus />
          </div>
          {error ? <div className="notice" style={{ marginTop: 10 }}>{error}</div> : null}
          <div style={{ marginTop: 14 }}>
            <Button type="submit" block disabled={pin.length < 4}>فتح</Button>
          </div>
        </Card>
      </div>
    </form>
  );
}
