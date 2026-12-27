import { useEffect, useRef, useState } from 'react';
import { HeaderActions } from '../App';
import { bookingsRepo, patientsRepo } from '../data/repo';
import { navigate } from '../router';
import { Button, Card, Field, Header, SectionTitle, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, toLatin } from '../lib/format';

type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };

/**
 * Scanning at the desk: the patient card's QR carries her file, the pass carries
 * the booking reference. The camera is used when the browser allows it; typing
 * the number always works, so the desk is never stuck.
 */
export function ScanPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const [camera, setCamera] = useState<'idle' | 'on' | 'blocked' | 'unsupported'>('idle');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function resolve(raw: string) {
    const value = toLatin(raw.trim());
    if (!value) return;
    setBusy(true);
    setError('');
    try {
      if (value.startsWith('patient:')) {
        const id = Number(value.split(':')[1]);
        const patient = await patientsRepo.get(id);
        if (!patient) throw new Error('مفيش ملف بالكارت ده');
        navigate(`/patient/${id}`);
        return;
      }
      const booking = await bookingsRepo.byRef(value);
      if (!booking) {
        const patient = await patientsRepo.byPhoneOrFile(value);
        if (patient) { navigate(`/patient/${patient.id}`); return; }
        throw new Error('مفيش حجز أو ملف بالرقم ده');
      }
      if (booking.queue_no) {
        toast(`${booking.patient_name} مسجل حضورها قبل كده · دور ${ar(booking.queue_no)}`);
        navigate(`/patient/${booking.patient_id}`);
        return;
      }
      const number = await bookingsRepo.arrive(booking.id);
      toast(`تم تسجيل حضور ${booking.patient_name} · دور ${ar(number)}`);
      navigate('/queue');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function startCamera() {
    setError('');
    const Detector = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    if (!Detector) { setCamera('unsupported'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamera('on');
      const detector = new Detector({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes[0]?.rawValue) {
            if (timerRef.current) window.clearInterval(timerRef.current);
            streamRef.current?.getTracks().forEach((track) => track.stop());
            setCamera('idle');
            await resolve(codes[0].rawValue);
          }
        } catch {
          /* a frame that cannot be read is normal */
        }
      }, 500);
    } catch {
      setCamera('blocked');
    }
  }

  return (
    <div>
      <Header title="مسح الكارت" onBack backTo="/today" actions={<HeaderActions />} />
      <div className="screen">
        {camera === 'on' ? (
          <Card style={{ padding: 8 }}>
            <video ref={videoRef} playsInline muted style={{ width: '100%', borderRadius: 18, background: '#000' }} />
            <div className="muted tiny center" style={{ marginTop: 8 }}>وجّه الكاميرا على كارت المريضة</div>
          </Card>
        ) : (
          <Card className="center">
            <div className="bold">امسح كارت المريضة أو كارت الحجز</div>
            <div className="muted small" style={{ marginBottom: 10 }}>الحضور يتسجل ورقم الدور يظهر على طول.</div>
            <div style={{ padding: '0 8px' }}>
              <Button block onClick={startCamera}><span className="btn-inline"><Icon name="scan" size={16} /><span>فتح الكاميرا</span></span></Button>
            </div>
            {camera === 'blocked' ? (
              <div className="notice" style={{ marginTop: 10 }}>
                <Icon name="alert" size={16} />
                المتصفح رفض الكاميرا. اكتب رقم الحجز أو رقم الملف تحت.
              </div>
            ) : null}
            {camera === 'unsupported' ? (
              <div className="notice" style={{ marginTop: 10 }}>
                <Icon name="alert" size={16} />
                المتصفح ده مش بيدعم قراءة الكارت بالكاميرا — اكتب الرقم تحت.
              </div>
            ) : null}
          </Card>
        )}

        <SectionTitle meta="رقم الحجز مثل A-٢٧-١ أو رقم الملف">إدخال يدوي</SectionTitle>
        <div className="stack">
          <Field label="الكارت" value={typed} onChange={setTyped} placeholder="A-27-1" />
          <Button block disabled={busy || !typed.trim()} onClick={() => resolve(typed)}>بحث وتسجيل الحضور</Button>
        </div>

        {error ? <div className="notice" style={{ marginTop: 12 }}><Icon name="alert" size={16} />{error}</div> : null}
      </div>
    </div>
  );
}
