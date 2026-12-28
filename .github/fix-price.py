# -*- coding: utf-8 -*-
# Patient pass page: no price / money row at all
import sys, pathlib

p = pathlib.Path('src/pages/booking.tsx')
s = p.read_text(encoding='utf-8')
if 'PriceBlock' not in s and 'canMoney' not in s:
    print('already patched')
    sys.exit(0)

reps = [
    ("import { bookingsRepo, clinicRepo, itemsRepo, patientsRepo, slotsRepo, usersRepo, visitTypesRepo, whatsapp } from '../data/repo';",
     "import { bookingsRepo, clinicRepo, patientsRepo, slotsRepo, usersRepo, visitTypesRepo, whatsapp } from '../data/repo';"),
    ("import { STATUS_LABEL, type BookingRow, type Clinic, type LineItem, type Patient, type PatientRow, type VisitType } from '../data/types';",
     "import { STATUS_LABEL, type BookingRow, type Clinic, type Patient, type PatientRow, type VisitType } from '../data/types';"),
    ("import { BookingEditorSheet, PriceBlock } from '../ui/booking-editor';",
     "import { BookingEditorSheet } from '../ui/booking-editor';"),
    ("  const canMoney = (app?.canSeeMoney ?? false) && !guest && session?.role !== 'patient';\n", ""),
    ("  const [items, setItems] = useState<LineItem[]>([]);\n", ""),
    ("    setItems(await itemsRepo.forBooking(id));\n", ""),
    ("""        {canMoney ? (
          <Card>
            <PriceBlock price={booking.price} items={items} />
          </Card>
        ) : null}

""", ""),
]
for old, new in reps:
    if s.count(old) != 1:
        sys.exit('anchor count=%d for: %s' % (s.count(old), old.split('\n')[0][:60]))
    s = s.replace(old, new)
p.write_text(s, encoding='utf-8')
print('price row removed from the patient pass page')
