// src/app/features/reservations/new-reservation.page.ts
import { Component, inject, signal, computed, OnDestroy } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';

// Angular common
import { NgIf, NgFor } from '@angular/common';

// Ionic standalone
import {
  IonContent, IonHeader, IonToolbar, IonTitle,
  IonItem, IonLabel, IonInput, IonButton, IonSelect, IonSelectOption,
  IonTextarea, IonDatetime, IonNote, IonList,
  IonSegment, IonSegmentButton, IonIcon
} from '@ionic/angular/standalone';

// ⚠️ IMPORT del service
import { ReservationsApi, Room, Table } from '../../core/reservations/reservations.service';

@Component({
  standalone: true,
  selector: 'app-new-reservation',
  templateUrl: './new-reservation.page.html',
  imports: [
    // Angular
    ReactiveFormsModule, NgIf, NgFor,
    // Ionic
    IonContent, IonHeader, IonToolbar, IonTitle,
    IonItem, IonLabel, IonInput, IonButton, IonSelect, IonSelectOption,
    IonTextarea, IonDatetime, IonNote, IonList,
    IonSegment, IonSegmentButton, IonIcon
  ]
})
export class NewReservationPage implements OnDestroy {
  private fb = inject(FormBuilder);
  private api = inject(ReservationsApi);
  private router = inject(Router);

  // Stato UI (signals semplici)
  loading = signal(false);
  rooms   = signal<Room[]>([]);
  tables  = signal<Table[]>([]);

  // Form reattivo
  form = this.fb.group({
    customer_first: [''],
    customer_last : [''],
    phone         : [''],
    email         : ['', Validators.email],
    party_size    : [1,  [Validators.required, Validators.min(1)]],
    start_at      : ['', [Validators.required]],  // ISO UTC (es. 2025-10-12T12:30:00.000Z)
    end_at        : [''],                         // opzionale (BE la calcola)
    room_id       : [null as number | null],
    table_id      : [null as number | null],
    notes         : ['']
  });


// Forza MAIUSCOLO live su un controllo del form (nome, cognome, note)
forceUpper(ctrl: 'customer_first' | 'customer_last' | 'notes', ev: any) {
  const raw = (ev?.detail?.value ?? '').toString();
  const upper = raw.toLocaleUpperCase('it-IT');
  if (raw !== upper) {
    this.form.patchValue({ [ctrl]: upper } as any, { emitEvent: false });
  }
}

  // Stepper coperti
  minParty = 1;
  maxParty = 20;
  incParty() {
    const cur = Number(this.form.value.party_size || 1);
    const next = Math.min(this.maxParty, cur + 1);
    this.form.patchValue({ party_size: next });
  }
  decParty() {
    const cur = Number(this.form.value.party_size || 1);
    const next = Math.max(this.minParty, cur - 1);
    this.form.patchValue({ party_size: next });
  }

  // === Selettore veloce data/ora ==================================================
  // 7 giorni (oggi → +6)
  days = signal<{ iso: string; weekday: string; day: string; month: string }[]>(
    buildNextDays(7)
  );

  // giorno selezionato (YYYY-MM-DD)
  selectedDateISO = signal(this.days()[0].iso);

  // slot orari (personalizzabili)
  lunchSlots  = buildTimeRange('12:00', '15:00', 30); // ogni 30'
  dinnerSlots = buildTimeRange('19:00', '22:30', 30);

  // ora selezionata (HH:mm)
  selectedTime = signal<string | null>(null);

  // calendario avanzato (fallback)
  showAdvanced = signal(false);

  // Etichetta “Oggi: martedì 14/10/2025”
  now = signal(new Date());
  private clock?: any;
  graceMinutes = 10; // margine per slot troppo vicini

  todayLabel = computed(() =>
    new Intl.DateTimeFormat('it-IT', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(this.now())
  );

  // label umana per il giorno selezionato
  selectedDateHuman = computed(() =>
    new Intl.DateTimeFormat('it-IT', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(new Date(this.selectedDateISO() + 'T00:00:00'))
  );

  // valorizzazione per il datetime avanzato
  advancedValue = computed(() => {
    const d = this.selectedDateISO();
    const t = this.selectedTime();
    return t ? `${d}T${t}:00` : `${d}T12:00:00`; // default mezzogiorno
  });

  // Utility giorno “oggi” in YYYY-MM-DD
  private todayISO(): string {
    const d = this.now();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }
  isToday(dateISO: string) {
    return dateISO === this.todayISO();
  }

  // true se lo slot è passato (solo per oggi), con margine
  isSlotDisabled(dateISO: string, hhmm: string): boolean {
    if (!this.isToday(dateISO)) return false;
    const [h, m] = hhmm.split(':').map(Number);
    const slotMin = h * 60 + m;

    const now = this.now();
    const nowMin = now.getHours() * 60 + now.getMinutes();

    return slotMin <= nowMin + this.graceMinutes;
  }

  onSelectDate(ev: CustomEvent) {
    const val = (ev.detail as any).value as string;
    this.selectedDateISO.set(val);
    this.selectedTime.set(null);
    this.form.patchValue({ start_at: '' }); // pulisco: serve anche per validazione
  }

  onSelectTime(t: string) {
    // Evita click su slot disabilitati (es. race UI/clock)
    if (this.isSlotDisabled(this.selectedDateISO(), t)) return;

    this.selectedTime.set(t);
    // Combino data + ora locale e salvo in ISO UTC nel form
    const isoUTC = localDateTimeToUTCISO(this.selectedDateISO(), t);
    this.form.patchValue({ start_at: isoUTC });
  }

  toggleAdvanced() {
    this.showAdvanced.set(!this.showAdvanced());
  }

  // Quando l'utente sceglie dal calendario avanzato
  onAdvancedPick(ev: CustomEvent) {
    const isoLocal = (ev.detail as any).value as string; // es. "2025-10-14T20:00:00"
    if (!isoLocal) return;
    const [d, time] = isoLocal.split('T');
    const hhmm = (time || '').slice(0, 5); // "HH:mm"
    this.selectedDateISO.set(d);
    this.selectedTime.set(hhmm);
    const isoUTC = localDateTimeToUTCISO(d, hhmm);
    this.form.patchValue({ start_at: isoUTC });
  }

  // Helper getter per validazioni UI
  get startCtrl() { return this.form.controls.start_at; }
  get emailCtrl() { return this.form.controls.email; }
  get partyCtrl() { return this.form.controls.party_size; }

  constructor() {
    // 1) Carica le SALE appena entro in pagina
    this.loadRooms();

    // 2) Reazione al cambio SALA → carica TAVOLI della sala selezionata
    this.form.get('room_id')!.valueChanges.subscribe(async (roomId) => {
      // reset del tavolo selezionato
      this.form.patchValue({ table_id: null }, { emitEvent: false });

      if (!roomId) {
        console.log('[NewReservation] room_id nullo → svuoto tables');
        this.tables.set([]);
        return;
      }

      try {
        console.log('[NewReservation] ▶️ chiamata listTablesByRoom(', roomId, ')');
        const rows = await this.api.listTablesByRoom(Number(roomId)).toPromise();
        console.log('[NewReservation] ◀️ risposta listTablesByRoom →', rows);
        this.tables.set(rows || []);
        console.log('[NewReservation] tavoli caricati:', this.tables().length);
      } catch (e) {
        console.warn('[NewReservation] listTablesByRoom KO', e);
        this.tables.set([]);
      }
    });

    // 3) Debug: vedere i cambi di data/ora
    this.form.get('start_at')!.valueChanges.subscribe(v =>
      console.log('⏰ [NewReservation] start_at →', v)
    );

    // 4) Clock per aggiornare "adesso" (disabilita/abilita slot dinamicamente)
    this.clock = setInterval(() => this.now.set(new Date()), 60_000);
  }

  ngOnDestroy() {
    if (this.clock) clearInterval(this.clock);
  }

  async loadRooms() {
    try {
      console.log('[NewReservation] ▶️ chiamata listRooms()');
      const rows = await this.api.listRooms().toPromise();
      console.log('[NewReservation] ◀️ risposta rooms →', rows);
      this.rooms.set(rows || []);
      console.log('[NewReservation] sale caricate:', this.rooms().length);

      // UX: se ho almeno una sala, posso pre-selezionarla per velocizzare
      if (this.rooms().length && !this.form.value.room_id) {
        const firstId = this.rooms()[0].id;
        console.log('[NewReservation] pre-seleziono room_id =', firstId);
        this.form.patchValue({ room_id: firstId });
        // NB: la patch scatena la valueChanges e quindi carica i tavoli
      }
    } catch (e) {
      console.warn('[NewReservation] listRooms KO', e);
      this.rooms.set([]);
    }
  }

  async onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    try {
      // Costruisco DTO "pulito"
      const v = this.form.value;
      const dto = {
        customer_first: v.customer_first?.trim() || null,
        customer_last : v.customer_last?.trim() || null,
        phone         : v.phone?.trim() || null,
        email         : v.email?.trim() || null,
        party_size    : v.party_size!,
        start_at      : v.start_at!,          // ISO UTC; il BE calcola end_at
        end_at        : v.end_at || null,     // opzionale (non necessaria)
        notes         : v.notes?.trim() || null,
        table_id      : v.table_id || null
      };

      console.log('📨 [NewReservation] create →', dto);
      const res = await this.api.create(dto);
      console.log('✅ [NewReservation] created →', res);

      // Dopo salvataggio → vai alla lista
      this.router.navigateByUrl('/reservations');

    } catch (e: any) {
      console.error('💥 [NewReservation] create KO', e);
      alert(e?.error?.message || e?.message || 'Errore creazione prenotazione');
    } finally {
      this.loading.set(false);
    }
  }
}

// ========================= Helper functions (fuori dalla classe) =========================

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// Costruisce N giorni da oggi
function buildNextDays(n: number) {
  const out: { iso: string; weekday: string; day: string; month: string }[] = [];
  const fmtWeek = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
  const fmtDay  = new Intl.DateTimeFormat('it-IT', { day: '2-digit' });
  const fmtMon  = new Intl.DateTimeFormat('it-IT', { month: '2-digit' });
  const fmtIso  = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  for (let i = 0; i < n; i++) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i);
    out.push({
      iso: fmtIso(d),
      weekday: fmtWeek.format(d), // es. "mar"
      day: fmtDay.format(d),      // "14"
      month: fmtMon.format(d)     // "10"
    });
  }
  return out;
}

// Crea slot orari tra start e end inclusi, step in minuti (formato "HH:mm")
function buildTimeRange(startHHmm: string, endHHmm: string, stepMin: number) {
  const [sh, sm] = startHHmm.split(':').map(Number);
  const [eh, em] = endHHmm.split(':').map(Number);
  const t = new Date(); t.setSeconds(0, 0);
  t.setHours(sh, sm, 0, 0);
  const end = new Date(); end.setSeconds(0, 0);
  end.setHours(eh, em, 0, 0);
  const out: string[] = [];
  while (t <= end) {
    out.push(`${pad(t.getHours())}:${pad(t.getMinutes())}`);
    t.setMinutes(t.getMinutes() + stepMin);
  }
  return out;
}

// Converte data (YYYY-MM-DD) + ora (HH:mm) locale in ISO UTC per il BE
function localDateTimeToUTCISO(dateISO: string, hhmm: string) {
  const [H, M] = hhmm.split(':').map(Number);
  const [Y, Mo, D] = dateISO.split('-').map(Number);
  const d = new Date(Y, (Mo - 1), D, H, M, 0, 0); // locale
  return d.toISOString(); // ISO con 'Z' (UTC)
}
